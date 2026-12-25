import Anthropic from '@anthropic-ai/sdk'
import { config } from './config.ts'
import { check, safeLine } from './guard.ts'
import { StageParser, type Script, type Segment } from './stage.ts'

let made: { key: string; c: Anthropic } | null = null
export function claude() { const key = config.anthropicKey + (process.env.ANTHROPIC_BASE_URL ?? ''); if (made?.key !== key) made = { key, c: new Anthropic({ apiKey: config.anthropicKey, maxRetries: 2, timeout: 45_000 }) }; return made.c }

export const APP = 'talk-to-santa'
let ids: { key: string; p: Promise<{ agent: string; environment: string }> } | null = null
/** The agent is created once by `npm run setup`; here it is only looked up, and remembered while the server is warm. */
export function santaIds() {
  if (config.agentId && config.environmentId) return Promise.resolve({ agent: config.agentId, environment: config.environmentId })
  const key = config.anthropicKey; if (ids?.key === key) return ids.p
  const p = (async () => {
    const c = claude(), mine = async (list: AsyncIterable<any>) => { for await (const x of list) if (x.metadata?.app === APP && !x.archived_at) return x.id as string; return '' }
    const [agent, environment] = await Promise.all([config.agentId || mine(c.beta.agents.list()), config.environmentId || mine(c.beta.environments.list())])
    if (!agent || !environment) throw new Error('Santa has not been set up yet: run npm run setup')
    return { agent, environment }
  })(); p.catch(() => { ids = null }); ids = { key, p }; return p
}

/** Counting today's calls needs no database: Anthropic already keeps the list. */
export async function callsToday(agent: string, stopAt: number) {
  let n = 0; for await (const s of claude().beta.sessions.list({ agent_id: agent, 'created_at[gte]': new Date(Date.now() - 864e5).toISOString(), include_archived: true, limit: Math.min(100, stopAt) })) if (s.metadata?.kind !== 'test' && ++n >= stopAt) break
  return n
}

export async function startCall() {
  const { agent, environment } = await santaIds()
  if ((await callsToday(agent, config.callsPerDay)) >= config.callsPerDay) return null
  const s = await claude().beta.sessions.create({ agent, environment_id: environment, title: 'Santa call', metadata: { app: APP, kind: process.env.SANTA_REHEARSAL ? 'test' : 'call' }, budget: { type: 'limit', max_list_cost: { amount: String(config.callCents), currency: 'USD' } } })
  return s.id
}

export const interrupt = (sid: string) => claude().beta.sessions.events.send(sid, { events: [{ type: 'user.interrupt' }] }).catch(() => {})

export type Line = { segment: Segment } | { name: string } | { bye: true } | { over: 'budget' | 'ended' | 'error' }

/** Send one turn and yield Santa's reply, sentence by sentence, as it is written. */
export async function* reply(sid: string, text: string, o: { signal: AbortSignal; afterInterrupt?: boolean; onFirst?: () => void }): AsyncGenerator<Line> {
  const ev = claude().beta.sessions.events, open = ev.stream(sid, { event_deltas: ['agent.message'] }, { signal: o.signal }), send = () => ev.send(sid, { events: [{ type: 'user.message', content: [{ type: 'text', text }] }] })
  // the two requests race side by side to save a round trip; after an interruption the order matters, so then they take turns
  let stream: Awaited<typeof open>, sent: Awaited<ReturnType<typeof send>>
  if (o.afterInterrupt) await open
  const both = await Promise.allSettled([open, send()])
  if (both[0].status === 'rejected') throw both[0].reason
  stream = both[0].value
  try { if (both[1].status === 'rejected') throw both[1].reason; sent = both[1].value } catch (e) { stream.controller.abort(); if (e instanceof Anthropic.BadRequestError) { yield { over: 'budget' }; return } throw e }
  const mineId = (sent as any).data?.[0]?.id as string | undefined
  const parser = new StageParser(), fed = new Map<string, string>(); let mine = !o.afterInterrupt, spoke = false, cut = false, before = '', skips = 0
  const lines = function* (s: Script): Generator<Line> {
    if (cut) return
    for (const seg of s.segments) {
      if (check(seg.text) || check(before + ' ' + seg.text)) { cut = true; yield { segment: safeLine(text) }; void interrupt(sid); return }
      before = seg.text.slice(-160); if (seg.text) spoke = true; yield { segment: seg }
    }
    if (s.name) yield { name: s.name }
    if (s.bye) yield { bye: true }
  }
  try {
    for await (const e of stream as AsyncIterable<any>) {
      if (e.type === 'user.message' && (!mineId || e.id === mineId)) mine = true
      else if (e.type === 'event_start' && e.event?.type === 'agent.message' && mine) fed.set(e.event.id, '')
      else if (e.type === 'event_delta' && fed.has(e.event_id) && e.delta?.content?.type === 'text') { const d = e.delta.content.text as string; if (!fed.get(e.event_id)) o.onFirst?.(); fed.set(e.event_id, fed.get(e.event_id)! + d); yield* lines(parser.push(d)) }
      else if (e.type === 'agent.message' && mine) {
        // the finished message is the truth; previews may have dropped its tail
        const full = (e.content as any[]).filter((b) => b.type === 'text').map((b) => b.text).join(''), had = fed.get(e.id) ?? ''
        if (full.startsWith(had) && full.length > had.length) { o.onFirst?.(); yield* lines(parser.push(full.slice(had.length))) }
        fed.delete(e.id); yield* lines(parser.push(' ')); yield* lines(parser.end())
      } else if (e.type === 'session.status_terminated') { yield { over: 'ended' }; return }
      else if (e.type === 'session.status_idle') {
        if (e.stop_reason?.type === 'budget_reached') { yield { over: 'budget' }; return }
        if (!mine || (!spoke && o.afterInterrupt && skips++ < 1)) continue // that was the interrupted turn winding down
        return
      } else if (e.type === 'session.error' && !spoke && e.error?.retry_status?.type !== 'retrying') { yield { over: 'error' }; return }
    }
  } finally { stream.controller.abort() }
}
