/** Local stand-ins for Anthropic and ElevenLabs. They test this app's plumbing, not Santa's words or voice. */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { definition } from '../server/santa.ts'

export interface World { /** an interrupted answer still arrives whole */ finishAnyway?: boolean; openDelay: number; startDelay: number; retrying: number; filterAgent: boolean; delStatus: (id: string) => number; ttsFail: (text: string) => boolean; oldCalls: any[]; badPictures?: boolean; url: string; close(): void; seen: { created: any[]; sent: { sid: string; events: any[] }[]; tts: any[]; interrupts: number; calls: string[] }; script: (text: string) => string | { text: string; drop?: number; stop?: string; error?: boolean; hang?: number }; callsToday: number; agents: any[]; environments: any[]; delay: number; voiceStatus: (model: string) => number; /** largest random network delay (ms) for messages; whether sent messages are echoed on the stream */ lag: number; echoes: boolean; /** count new sessions towards today's calls */ countCreated: boolean; voiceLimit: number; voicePeak: number }
const read = async (r: IncomingMessage) => { const c: Buffer[] = []; for await (const d of r) c.push(d as Buffer); const s = Buffer.concat(c).toString(); return s ? JSON.parse(s) : {} }

export async function world(port = 0): Promise<World> {
  const seen: World['seen'] = { created: [], sent: [], tts: [], interrupts: 0, calls: [] }, streams = new Map<string, Set<ServerResponse>>(), live = new Map<string, { stop: boolean }>(); let n = 0
  const w: World = { openDelay: 0, startDelay: 0, retrying: 0, filterAgent: false, delStatus: () => 200, ttsFail: () => false, oldCalls: [], url: '', close: () => { srv.closeAllConnections(); srv.close() }, seen, script: () => '[wave] Ho ho ho! Merry Christmas! [curious] Who is calling me today?', callsToday: 0, agents: [{ id: 'agent_other', metadata: {} }, { id: 'agent_santa', version: 1, metadata: definition().metadata }], environments: [{ id: 'env_pole', metadata: { app: 'talk-to-santa' } }], delay: 4, voiceStatus: () => 200, lag: 0, echoes: true, countCreated: false, voiceLimit: 3, voicePeak: 0 }
  let talking = 0
  const past = new Map<string, any[]>(), lines = new Map<string, Promise<void>>(), sid0 = (m: RegExpExecArray) => m[1]
  /** One turn, in the documented order: running, the message taken up, previews, the finished message, idle. */
  async function turn(sid: string, ev: any, put: (e: any) => void) {
    const me = { stop: false }, rest = () => new Promise((f) => setTimeout(f, w.delay)); if (w.startDelay && /second/.test(ev.content.at(-1).text)) await new Promise((f) => setTimeout(f, w.startDelay)); live.set(sid, me); await rest()
    put({ type: 'session.status_running', id: 'r' + ++n }); if (w.echoes) put({ ...ev, processed_at: new Date().toISOString() })
    const out = w.script(ev.content.at(-1).text), o = typeof out === 'string' ? { text: out } : out as any, mid = `sevt_m${++n}`; await rest()
    for (let i = 0; i < w.retrying; i++) { put({ type: 'session.error', id: 'q' + ++n, error: { type: 'model_rate_limited_error', message: 'fast', retry_status: { type: 'retrying' } } }); await new Promise((f) => setTimeout(f, 800)) }
    if (o.error) { put({ type: 'session.error', id: 'x' + n, error: { type: 'overloaded_error', message: 'busy', retry_status: { type: 'exhausted' } } }); live.delete(sid); return }
    if (o.text && !me.stop) {
      put({ type: 'event_start', event: { type: 'agent.message', id: mid } }); const parts = o.text.match(/[\s\S]{1,7}/g)!, keep = parts.length - (o.drop ?? 0)
      for (let i = 0; i < keep && !me.stop; i++) { await rest(); if (o.hang === i) for (const s of streams.get(sid) ?? []) s.destroy(); put({ type: 'event_delta', event_id: mid, delta: { type: 'content_delta', index: 0, content: { type: 'text', text: parts[i] } } }) }
      if (!me.stop || w.finishAnyway) put({ type: 'agent.message', id: mid, content: [{ type: 'text', text: o.text }] })
    }
    live.delete(sid); put({ type: 'session.status_idle', id: 'i' + ++n, stop_reason: { type: o.stop ?? 'end_turn' } })
  }
  const srv = createServer(async (req, res) => {
    const u = new URL(req.url!, 'http://x'), p = u.pathname, json = (o: unknown, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }; seen.calls.push(`${req.method} ${p}`)
    const kept = p.startsWith('/v1/agents') ? w.agents : p.startsWith('/v1/environments') ? w.environments : null
    if (kept && req.method === 'GET') return json({ data: kept, next_page: null, has_more: false })
    if (kept) {
      const b = await read(req), old = kept.find((x) => p.endsWith('/' + x.id))
      if (!old) { const x = { ...b, id: `made_${++n}`, version: 1, created_at: new Date(Date.now() + n).toISOString() }; kept.push(x); return json(x) }
      if (b.version !== old.version) return json({ error: { type: 'conflict_error', message: 'version' } }, 409)
      Object.assign(old, b, { version: old.version + 1, metadata: { ...old.metadata, ...b.metadata } }); return json(old)
    }
    if (p === '/v1/sessions' && u.searchParams.has('created_at[lt]')) return json({ data: w.oldCalls.filter((x) => !w.filterAgent || x.agent?.id === u.searchParams.get('agent_id')), next_page: null, prev_page: null, has_more: false })
    if (/^\/v1\/sessions\/[^/]+$/.test(p) && req.method === 'DELETE') { const id = p.split('/')[3], ds = w.delStatus(id); if (ds < 0) return; if (ds !== 200) return json({ type: 'error', error: { type: 'x', message: 'no' } }, ds); for (const x of seen.created) if (x.id === id) x.gone = true; w.oldCalls = w.oldCalls.filter((x) => x.id !== id); return json({ id, type: 'session_deleted' }) }
    if (p === '/v1/sessions' && req.method === 'GET') return json({ data: [...Array.from({ length: w.callsToday }, (_, i) => ({ id: 'old' + i })), ...(w.countCreated ? seen.created.filter((x) => !x.gone) : [])], next_page: null, prev_page: null, has_more: false })
    if (p === '/v1/sessions') { const b = await read(req); b.id = `sesn_${++n}`; seen.created.push(b); return json({ id: b.id, status: 'idle' }) }
    let m = /^\/v1\/sessions\/([^/]+)\/events\/stream$/.exec(p)
    if (m) { const sid = m[1]; if (w.openDelay) await new Promise((f) => setTimeout(f, w.openDelay)); res.writeHead(200, { 'content-type': 'text/event-stream' }); res.flushHeaders(); res.write(': hi\n\n'); if (!streams.has(sid)) streams.set(sid, new Set()); streams.get(sid)!.add(res); req.on('close', () => streams.get(sid)?.delete(res)); return }
    m = /^\/v1\/sessions\/([^/]+)\/events$/.exec(p)
    if (m && req.method === 'POST') {
      const sid = m[1], b = await read(req); if (w.badPictures && b.events.some((e: any) => e.content?.some((c: any) => c.type === 'image'))) return json({ type: 'error', error: { type: 'invalid_request_error', message: 'Could not process image' } }, 400); seen.sent.push({ sid, events: b.events }); if (w.lag) await new Promise((f) => setTimeout(f, Math.random() * w.lag))
      const put = (e: any) => { if (e.id && e.type !== 'user.interrupt') { const h = past.get(sid) ?? []; past.set(sid, [...h.filter((x) => x.id !== e.id), e]) } for (const s of streams.get(sid) ?? []) s.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`) }
      const evs = b.events.map((e: any) => ({ ...e, id: `sevt_${++n}`, processed_at: null })); json({ data: evs })
      for (const ev of evs) {
        if (ev.type === 'user.interrupt') { seen.interrupts++; const l = live.get(sid); if (l) l.stop = true; continue }
        const line = lines.get(sid) ?? Promise.resolve(), busy = live.has(sid); if (w.echoes && busy) put(ev)
        lines.set(sid, line.then(() => turn(sid, ev, put)))
      }
      return
    }
    if (m && req.method === 'GET') { const t = u.searchParams.getAll('types[]').concat(u.searchParams.getAll('types')), h = (past.get(sid0(m)) ?? []).filter((e) => !t.length || t.includes(e.type)); return json({ data: u.searchParams.get('order') === 'desc' ? [...h].reverse() : h, next_page: null }) }
    if (p === '/v1/messages') { await read(req); return json({ id: 'msg_1', type: 'message', role: 'assistant', model: 'x', stop_reason: 'end_turn', content: [{ type: 'text', text: '{"items":["a red train","<b>fuzzy bear</b>"]}' }], usage: { input_tokens: 1, output_tokens: 1 } }) }
    if (p === '/v1/voices') return json({ voices: [{ voice_id: 'v_bob', name: 'Bob' }, { voice_id: 'v_santa', name: 'Santa Claus (talk-to-santa)' }] })
    if (p === '/v1/single-use-token/realtime_scribe') return json({ token: 'sutkn_test' })
    if (/^\/v1\/text-to-speech\//.test(p)) {
      const b = await read(req); seen.tts.push({ ...b, voice: p.split('/')[3] }); const st = w.voiceStatus(b.model_id); if (st < 0) return // accepted, never answered
      if (w.ttsFail(b.text)) return json({ detail: 'no' }, 400)
      if (st !== 200) return json({ detail: 'no' }, st)
      if (talking >= w.voiceLimit) return json({ detail: 'too many at once' }, 429)
      w.voicePeak = Math.max(w.voicePeak, ++talking); let free = () => { talking--; free = () => {} }; res.on('finish', () => free()); res.on('close', () => free())
      res.writeHead(200, { 'content-type': 'application/json' }); const chars: string[] = [...b.text], per = 0.062, at = chars.map((_, i) => i * per)
      for (let i = 0; i < chars.length; i += 12) {
        const c = chars.slice(i, i + 12), k = Math.round(c.length * per * 24000), pcm = Buffer.alloc(k * 2); for (let j = 0; j < k; j++) { const t = i * per + j / 24000, ch = chars[Math.min(chars.length - 1, Math.floor(t / per))], on = /[aeiouy]/i.test(ch) ? 1 : /[a-z]/i.test(ch) ? 0.35 : 0; pcm.writeInt16LE(Math.round(on * 7000 * (Math.sin(2 * Math.PI * 112 * t) + 0.5 * Math.sin(2 * Math.PI * 224 * t) + 0.35 * Math.sin(2 * Math.PI * 560 * t)) * 0.55), j * 2) }
        await new Promise((f) => setTimeout(f, w.delay)); if (res.destroyed) return
        res.write(JSON.stringify({ audio_base64: pcm.toString('base64'), alignment: { characters: c, character_start_times_seconds: at.slice(i, i + 12), character_end_times_seconds: at.slice(i, i + 12).map((x) => x + per) }, normalized_alignment: null }) + '\n\n')
      }
      return void res.end()
    }
    json({ error: { type: 'not_found_error', message: p } }, 404)
  })
  await new Promise<void>((f) => srv.listen(port, '127.0.0.1', f)); w.url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`; return w
}
export function useWorld(w: World) { Object.assign(process.env, { ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: w.url, ELEVENLABS_API_KEY: 'test', ELEVENLABS_BASE_URL: w.url, FAMILY_CODE: 'Jingle Bells 2026', NO_PROXY: '127.0.0.1,localhost' }) }
