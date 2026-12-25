import Anthropic from '@anthropic-ai/sdk'
import { config } from './config.ts'
import { check, safeLine } from './guard.ts'
import { APP, ensureSanta } from './santa.ts'
import { StageParser, type Script, type Segment } from './stage.ts'

let made: { key: string; c: Anthropic } | null = null
export function claude() { const key = config.anthropicKey + (process.env.ANTHROPIC_BASE_URL ?? ''); if (made?.key !== key) made = { key, c: new Anthropic({ apiKey: config.anthropicKey, maxRetries: 2, timeout: 45_000 }) }; return made.c }

let ids: { key: string; p: Promise<{ agent: string; environment: string }> } | null = null
/** Looked up (and on the very first call, created) once, then remembered while the server is warm. Only reachable with the family code. */
export function santaIds() {
  if (config.agentId && config.environmentId) return Promise.resolve({ agent: config.agentId, environment: config.environmentId })
  const key = config.anthropicKey; if (ids?.key === key) return ids.p
  const p = ensureSanta(claude()).then((x) => ({ agent: config.agentId || x.agent, environment: config.environmentId || x.environment }))
  p.catch(() => { ids = null }); ids = { key, p }; return p
}

/** Counting today's calls needs no database: Anthropic already keeps the list. */
export async function callsToday(agent: string, stopAt: number) {
  let n = 0; for await (const s of claude().beta.sessions.list({ agent_id: agent, 'created_at[gte]': new Date(Date.now() - 864e5).toISOString(), include_archived: true, limit: Math.min(100, stopAt) })) if (s.metadata?.kind !== 'test' && ++n >= stopAt) break
  return n
}

const newCall = async (agent: string, environment: string) => (await claude().beta.sessions.create({ agent, environment_id: environment, title: 'Santa call', metadata: { app: APP, kind: process.env.SANTA_REHEARSAL ? 'test' : 'call' }, budget: { type: 'limit', max_list_cost: { amount: String(config.callCents), currency: 'USD' } } })).id
let turnstile: Promise<unknown> = Promise.resolve()
/** One at a time, so that ringing on many devices at once cannot slip past the daily limit. */
export function startCall(): Promise<string | null> {
  const go = turnstile.then(async () => {
    const { agent, environment } = await santaIds()
    return (await callsToday(agent, config.callsPerDay)) >= config.callsPerDay ? null : newCall(agent, environment)
  }); turnstile = go.catch(() => {}); return go
}

export const interrupt = (sid: string) => claude().beta.sessions.events.send(sid, { events: [{ type: 'user.interrupt' }] }, { timeout: 9000 }).catch(() => {})

export type Line = { segment: Segment } | { name: string } | { bye: true } | { over: 'budget' | 'ended' | 'error' }

/** How long (ms) to wait for his turn to begin once an earlier one has wound down, and for any sign of an answer at all. */
export const wait = { settle: 1200, answer: 11_000, poll: 600 }

/**
 * Send one turn and yield Santa's reply, sentence by sentence, as it is written.
 * It never relies on one exact order of events, because silence is the worst thing that can happen: every wait has an end.
 */
export async function* reply(sid: string, text: string, o: { signal: AbortSignal; afterInterrupt?: boolean; onFirst?: () => void }): AsyncGenerator<Line> {
  const ev = claude().beta.sessions.events, words = { type: 'user.message' as const, content: [{ type: 'text' as const, text }] }
  // "stop" and the new words travel together, so a late "stop" can never silence the new answer
  const send = async (stop: boolean) => ((await ev.send(sid, { events: stop ? [{ type: 'user.interrupt' }, words] : [words] }, { signal: o.signal, timeout: 9000, maxRetries: 1 })) as any).data?.find((e: any) => e.type === 'user.message')?.id as string | undefined
  // listen first, then speak: anything said before the stream is open would be lost
  const stream = await ev.stream(sid, { event_deltas: ['agent.message'] }, { signal: o.signal })
  let mineId: string | undefined
  try { mineId = await send(!!o.afterInterrupt) } catch (e) { stream.controller.abort(); if (e instanceof Anthropic.BadRequestError) { yield { over: 'budget' }; return } throw e }

  let parser = new StageParser(), fed = new Map<string, string>(), before = '', spoke = false, cut = false
  /** ours to speak; our words were taken up; an answer came; our words are waiting in line; asked twice */
  let mine = !o.afterInterrupt, begun = false, answered = false, queued = false, again = false, held: any = null
  const lines = function* (s: Script): Generator<Line> {
    if (cut) return
    for (const seg of s.segments) {
      if (check(seg.text) || check(before + ' ' + seg.text)) { cut = spoke = true; yield { segment: safeLine(text) }; void interrupt(sid); return }
      before = seg.text.slice(-160); if (seg.text) spoke = true; yield { segment: seg }
    }
    if (s.name) yield { name: s.name }
    if (s.bye) yield { bye: true }
  }
  /** The finished message is the truth; previews may have dropped its tail. */
  const finish = function* (e: any): Generator<Line> {
    const full = (e.content as any[]).filter((b) => b.type === 'text').map((b) => b.text).join(''), had = fed.get(e.id) ?? ''; answered = true
    if (full.startsWith(had) && full.length > had.length) { o.onFirst?.(); yield* lines(parser.push(full.slice(had.length))) }
    fed.delete(e.id); yield* lines(parser.push(' ')); yield* lines(parser.end())
  }
  const rest = function* (): Generator<Line> { if (fed.size) { yield* lines(parser.push(' ')); yield* lines(parser.end()); fed.clear() } }

  const events = (stream as AsyncIterable<any>)[Symbol.asyncIterator](); let next = events.next(), until = Date.now() + wait.answer; next.catch(() => {})
  try {
    for (;;) {
      let clock: ReturnType<typeof setTimeout> | undefined
      const got = await Promise.race([next, new Promise<'late'>((f) => { clock = setTimeout(f, Math.max(0, until - Date.now()), 'late') })]).catch(() => null).finally(() => clearTimeout(clock))
      if (o.signal.aborted) return
      if (got === 'late') {
        if (held) { yield* finish(held); return }
        if (answered || spoke) { yield* rest(); return }
        if (again || begun) { yield { over: 'error' }; return }
      }
      if (got === null || (got !== 'late' && got.done)) {
        // the line dropped: his answer is still in the history
        for (let n = 0; n < 8 && !answered && !o.signal.aborted; n++) {
          const past: any[] = []; let found = false; for await (const e of ev.list(sid, { order: 'desc', limit: 20, types: ['user.message', 'agent.message'] }, { signal: o.signal })) { if ((found = e.id === mineId) || past.length > 20) break; past.push(e) }
          const a = found && past.reverse().find((e) => e.type === 'agent.message'); if (a) yield* finish(a); else await new Promise((f) => setTimeout(f, wait.poll))
        }
        if (!answered) yield { over: 'error' }
        return
      }
      const e = got === 'late' ? null : got.value; if (e) { next = events.next(); next.catch(() => {}); if (begun) until = Date.now() + wait.answer }
      const idle = e?.type === 'session.status_idle'
      if (e?.type === 'user.message' && (!mineId || e.id === mineId)) { queued = true; if (e.processed_at || !o.afterInterrupt || again) { mine = begun = true; until = Date.now() + wait.answer } }
      else if (e?.type === 'session.status_running') { if (queued) { mine = begun = true; until = Date.now() + wait.answer } }
      else if (e?.type === 'event_start' && e.event?.type === 'agent.message') { if (mine) { fed.set(e.event.id, ''); until = Date.now() + wait.answer } }
      else if (e?.type === 'event_delta' && fed.has(e.event_id) && e.delta?.content?.type === 'text') { const d = e.delta.content.text as string; if (!fed.get(e.event_id)) o.onFirst?.(); fed.set(e.event_id, fed.get(e.event_id)! + d); until = Date.now() + wait.answer; yield* lines(parser.push(d)) }
      else if (e?.type === 'agent.message') { if (mine) yield* finish(e); else if (queued) held = e }
      else if (e?.type === 'session.status_terminated') { yield { over: 'ended' }; return }
      else if (e?.type === 'session.error' && !spoke && e.error?.retry_status?.type !== 'retrying') { yield { over: 'error' }; return }
      else if (idle && e.stop_reason?.type === 'budget_reached') { yield* rest(); yield { over: 'budget' }; return }
      else if (idle && (answered || spoke)) { yield* rest(); return }
      else if (idle && !begun) { mine = true; until = Date.now() + wait.settle } // the interrupted turn has wound down: ours is next
      else if (idle || got === 'late') {
        // our own turn ended without a word (stopped by a late "stop", or refused): ask once more, then let the app cover for him
        if (again) { yield { over: 'error' }; return }
        again = true; begun = queued = false; mine = true; parser = new StageParser(); fed = new Map(); until = Date.now() + wait.answer; mineId = await send(false)
      }
    }
  } finally { stream.controller.abort() }
}
