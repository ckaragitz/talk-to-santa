import Anthropic from '@anthropic-ai/sdk'
import { config } from './config.ts'
import { check, safeLine } from './guard.ts'
import { APP, definition, ensureSanta } from './santa.ts'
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
type Kind = 'call' | 'photo'
export async function callsToday(agent: string, stopAt: number, kind: Kind = 'call') {
  let n = 0; for await (const s of claude().beta.sessions.list({ agent_id: agent, 'created_at[gte]': new Date(Date.now() - 864e5).toISOString(), include_archived: true, limit: 100 })) if ((s.metadata?.kind ?? 'call') === kind && ++n >= stopAt) break
  return n
}

/** Only for measuring: with SANTA_COMPARE set, a call may ask for one of these minds instead of Santa's usual one. */
const MINDS: Record<string, any> = { opus: { id: 'claude-opus-5-6', effort: 'low' }, opusfast: { id: 'claude-opus-5-5', effort: 'low', speed: 'fast' }, sonnet: { id: 'claude-sonnet-5-6', effort: 'low' }, haiku: { id: 'claude-haiku-5-5', effort: 'low' } }
/** The fast lane has its own rate limit. After it has been full, new calls take the ordinary one for a while. */
let ordinaryUntil = 0
const plainModel = () => { const { speed: _, ...model } = definition().model; return model }
const newCall = async (agent: string, environment: string, mind?: unknown, kind: Kind = 'call') => (await claude().beta.sessions.create({ agent: process.env.SANTA_COMPARE && typeof mind === 'string' && Object.hasOwn(MINDS, mind) ? { type: 'agent_with_overrides', id: agent, model: MINDS[mind] } : Date.now() < ordinaryUntil ? { type: 'agent_with_overrides', id: agent, model: plainModel() } : agent, environment_id: environment, title: kind === 'photo' ? 'Santa read a wish list' : 'Santa call', metadata: { app: APP, kind: process.env.SANTA_REHEARSAL ? 'test' : kind }, budget: { type: 'limit', max_list_cost: { amount: String(config.callCents), currency: 'USD' } } })).id
let turnstile: Promise<unknown> = Promise.resolve()
/** How many calls today's limit still allows, as of the last one that began. */
export let left = 0
/** One at a time, so that ringing on many devices at once cannot slip past the daily limit. */
export function startCall(mind?: unknown, kind: Kind = 'call'): Promise<string | null> {
  const go = turnstile.then(async () => {
    const { agent, environment } = await santaIds(), most = kind === 'photo' ? config.photosPerDay : config.callsPerDay, used = await callsToday(agent, most, kind)
    if (used >= most) return null
    const id = await newCall(agent, environment, mind, kind)
    // near the limit, another copy of this server may have let someone in at the same moment: look again, and step back if so
    if (used + 10 > most && (await callsToday(agent, most + 1, kind)) > most) { await remove(id).catch(() => {}); return null }
    if (kind === 'call') left = most - used - 1
    return id
  }); turnstile = go.catch(() => {}); return go
}

/** Calls hold a child's words and camera stills. They are deleted as soon as they no longer count towards the daily limit. */
const remove = (id: string) => claude().beta.sessions.delete(id, {}, { timeout: 8000, maxRetries: 0 })
export async function tidy(most = 60) {
  // whichever Santa took the call. Nothing is looked up or changed here except calls that are over
  const old: string[] = []; for await (const s of claude().beta.sessions.list({ 'created_at[lt]': new Date(Date.now() - 864e5).toISOString(), include_archived: true, limit: 100 })) if (s.metadata?.app === APP && old.push(s.id) >= most) break
  let n = 0; const until = Date.now() + 40_000, next = async () => { for (let id; (id = old.pop()) && Date.now() < until;) try { await remove(id); n++ } catch (e) { console.error('a finished call could not be deleted:', (e as Error).message) } }
  await Promise.all([next(), next(), next(), next()]); return n
}

export const interrupt = (sid: string) => claude().beta.sessions.events.send(sid, { events: [{ type: 'user.interrupt' }] }, { timeout: 9000 }).catch(() => {})

export type Line = { segment: Segment } | { name: string } | { bye: true } | { over: 'budget' | 'ended' | 'error' }

/** How long (ms) to wait for his turn to begin once an earlier one has wound down, and for any sign of an answer at all. */
export const wait = { settle: 1200, answer: 11_000, poll: 600 }

/**
 * Send one turn and yield Santa's reply, sentence by sentence, as it is written.
 * It never relies on one exact order of events, because silence is the worst thing that can happen: every wait has an end.
 */
export async function* reply(sid: string, text: string, o: { signal: AbortSignal; afterInterrupt?: boolean; see?: string; onFirst?: () => void; mark?: (k: string) => void }): AsyncGenerator<Line> {
  const ev = claude().beta.sessions.events, said = { type: 'text' as const, text }
  const plainly = { type: 'user.message' as const, content: [said] }, words = o.see ? { type: 'user.message' as const, content: [{ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: o.see } }, said] } : plainly
  // "stop" and the new words travel together, so a late "stop" can never silence the new answer
  const send = async (stop: boolean, words: any = plainly) => ((await ev.send(sid, { events: stop ? [{ type: 'user.interrupt' }, words] : [words] }, { signal: o.signal, timeout: 9000, maxRetries: 1 })) as any).data?.find((e: any) => e.type === 'user.message')?.id as string | undefined
  // both at once saves a trip. Should his words ever win the race, they are still in the history (see missed)
  let isSent = false, tardy = false; const opening = ev.stream(sid, { event_deltas: ['agent.message'] }, { signal: o.signal }).then((s) => { o.mark?.('open'); tardy = isSent; return s }), sending = send(!!o.afterInterrupt, words).catch((e) => { if (o.see && e instanceof Anthropic.BadRequestError) return send(!!o.afterInterrupt); throw e }); // a picture that cannot be read is left out
  opening.catch(() => {}); let mineId: string | undefined
  try { mineId = await sending; isSent = true } catch (e) { void opening.then((s) => s.controller.abort()).catch(() => {}); if (e instanceof Anthropic.BadRequestError) { yield { over: 'budget' }; return } throw e }
  const stream = await opening

  o.mark?.('sent'); let parser = new StageParser(), fed = new Map<string, string>(), before = '', spoke = false, cut = false
  /** ours to speak; our words were taken up; an answer came; our words are waiting in line; asked twice */
  let mine = !o.afterInterrupt, begun = false, answered = false, queued = false, again = false, patient = false, held: any = null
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
  /** Look it up: our answer, if there is one, or whether our words are still waiting in line. An answer older than our words is not ours. */
  const history = async (): Promise<{ answer?: any; waiting?: boolean; taken?: boolean }> => {
    const past: any[] = []; let ours: any; for await (const e of ev.list(sid, { order: 'desc', limit: 20, types: ['user.message', 'agent.message'] }, { signal: o.signal })) { if (e.id === mineId) { ours = e; break } if (past.length > 20) break; past.push(e) }
    if (!ours) return {}; if (ours.processed_at === null) return { waiting: true }
    return { taken: true, answer: past.reverse().find((e) => e.type === 'agent.message' && !(ours.processed_at && e.processed_at && e.processed_at < ours.processed_at)) }
  }, missed = async () => (await history()).answer
  const rest = function* (): Generator<Line> { if (fed.size) { yield* lines(parser.push(' ')); yield* lines(parser.end()); fed.clear() } }

  // the line opened after our words had arrived: he may have answered already
  if (tardy) { const h = await history().catch(() => null); if (h?.answer) { try { yield* finish(h.answer) } finally { stream.controller.abort() } return } if (h?.taken) mine = begun = true; else if (h?.waiting) queued = true }
  const events = (stream as AsyncIterable<any>)[Symbol.asyncIterator](); let next = events.next(), until = Date.now() + wait.answer; next.catch(() => {})
  try {
    for (;;) {
      let clock: ReturnType<typeof setTimeout> | undefined
      const got = await Promise.race([next, new Promise<'late'>((f) => { clock = setTimeout(f, Math.max(0, until - Date.now()), 'late') })]).catch(() => null).finally(() => clearTimeout(clock))
      if (o.signal.aborted) return
      if (got === 'late') {
        // our words may still be waiting in line, and what we are holding may be the answer to earlier ones
        if (!begun && !spoke && !answered && !patient) { const h = await history().catch(() => null); if (h?.waiting) { patient = true; held = null; mine = false; queued = true; until = Date.now() + wait.answer; continue } if (h?.answer) held = h.answer }
        if (held) { yield* finish(held); return }
        if (answered || spoke) { yield* rest(); return }
        if (again || begun) { yield { over: 'error' }; return }
      }
      if (got === null || (got !== 'late' && got.done)) {
        // the line dropped: his answer is still in the history
        for (let n = 0; n < 8 && !answered && !o.signal.aborted; n++) {
          const a = await missed(); if (a) yield* finish(a); else await new Promise((f) => setTimeout(f, wait.poll))
        }
        if (!answered) yield { over: 'error' }
        return
      }
      const e = got === 'late' ? null : got.value; if (e) { next = events.next(); next.catch(() => {}); if (begun) until = Date.now() + wait.answer }
      const idle = e?.type === 'session.status_idle'
      if (e?.type === 'user.message' && (!mineId || e.id === mineId)) { queued = true; if (e.processed_at || !o.afterInterrupt || again) { mine = begun = true; until = Date.now() + wait.answer } }
      else if (e?.type === 'user.message') { if (e.processed_at) mine = false } // an earlier question that arrived late: the words that follow answer that one
      else if (e?.type === 'session.status_running') { o.mark?.('running'); if (queued) { mine = begun = true; until = Date.now() + wait.answer } }
      else if (e?.type === 'event_start' && e.event?.type === 'agent.message') { if (mine) { o.mark?.('writing'); fed.set(e.event.id, ''); until = Date.now() + wait.answer } }
      else if (e?.type === 'event_delta' && fed.has(e.event_id) && e.delta?.content?.type === 'text') { const d = e.delta.content.text as string; if (!fed.get(e.event_id)) o.onFirst?.(); fed.set(e.event_id, fed.get(e.event_id)! + d); until = Date.now() + wait.answer; yield* lines(parser.push(d)) }
      else if (e?.type === 'agent.message') { if (mine) yield* finish(e); else if (queued) held = e }
      else if (e?.type === 'session.status_terminated') { yield { over: 'ended' }; return }
      else if (e?.type === 'session.error' && ['model_rate_limited_error', 'model_overloaded_error'].includes(e.error?.type) && (ordinaryUntil = Date.now() + 900_000) && e.error.retry_status?.type === 'retrying') continue
      else if (e?.type === 'session.error' && !spoke && e.error?.retry_status?.type !== 'retrying') { yield { over: 'error' }; return }
      else if (idle && e.stop_reason?.type === 'budget_reached') { yield* rest(); yield { over: 'budget' }; return }
      else if (idle && (answered || spoke)) { yield* rest(); return }
      else if (idle && !begun) { mine = true; until = Date.now() + wait.settle } // the interrupted turn has wound down: ours is next
      else if (idle || got === 'late') {
        const a = await missed().catch(() => undefined); if (a) { yield* finish(a); return }
        // our own turn ended without a word (stopped by a late "stop", or refused): ask once more, then let the app cover for him
        if (again) { yield { over: 'error' }; return }
        again = true; begun = queued = false; mine = true; parser = new StageParser(); fed = new Map(); until = Date.now() + wait.answer; mineId = await send(false)
      }
    }
  } finally { stream.controller.abort() }
}
