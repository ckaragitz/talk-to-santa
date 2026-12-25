/** Local stand-ins for Anthropic and ElevenLabs. They test this app's plumbing, not Santa's words or voice. */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { definition } from '../server/santa.ts'

export interface World { url: string; close(): void; seen: { created: any[]; sent: { sid: string; events: any[] }[]; tts: any[]; interrupts: number; calls: string[] }; script: (text: string) => string | { text: string; drop?: number; stop?: string; error?: boolean }; callsToday: number; agents: any[]; environments: any[]; delay: number; voiceStatus: (model: string) => number; voiceLimit: number; voicePeak: number }
const read = async (r: IncomingMessage) => { const c: Buffer[] = []; for await (const d of r) c.push(d as Buffer); const s = Buffer.concat(c).toString(); return s ? JSON.parse(s) : {} }

export async function world(port = 0): Promise<World> {
  const seen: World['seen'] = { created: [], sent: [], tts: [], interrupts: 0, calls: [] }, streams = new Map<string, Set<ServerResponse>>(), live = new Map<string, { stop: boolean }>(); let n = 0
  const w: World = { url: '', close: () => { srv.closeAllConnections(); srv.close() }, seen, script: () => '[wave] Ho ho ho! Merry Christmas! [curious] Who is calling me today?', callsToday: 0, agents: [{ id: 'agent_other', metadata: {} }, { id: 'agent_santa', version: 1, metadata: definition().metadata }], environments: [{ id: 'env_pole', metadata: { app: 'talk-to-santa' } }], delay: 4, voiceStatus: () => 200, voiceLimit: 3, voicePeak: 0 }
  let talking = 0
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
    if (p === '/v1/sessions' && req.method === 'GET') return json({ data: Array.from({ length: w.callsToday }, (_, i) => ({ id: 'old' + i })), next_page: null, prev_page: null, has_more: false })
    if (p === '/v1/sessions') { const b = await read(req); seen.created.push(b); return json({ id: `sesn_${++n}`, status: 'idle' }) }
    let m = /^\/v1\/sessions\/([^/]+)\/events\/stream$/.exec(p)
    if (m) { const sid = m[1]; res.writeHead(200, { 'content-type': 'text/event-stream' }); res.flushHeaders(); res.write(': hi\n\n'); if (!streams.has(sid)) streams.set(sid, new Set()); streams.get(sid)!.add(res); req.on('close', () => streams.get(sid)?.delete(res)); return }
    m = /^\/v1\/sessions\/([^/]+)\/events$/.exec(p)
    if (m && req.method === 'POST') {
      const sid = m[1], b = await read(req); seen.sent.push({ sid, events: b.events }); const put = (e: any) => { for (const s of streams.get(sid) ?? []) s.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`) }, id = `sevt_${++n}`, ev = b.events[0]
      json({ data: [{ ...ev, id, processed_at: null }] })
      if (ev.type === 'user.interrupt') { seen.interrupts++; const l = live.get(sid); if (l) l.stop = true; return }
      const text = ev.content[0].text; if (live.has(sid)) await new Promise<void>((f) => { const k = setInterval(() => { if (!live.has(sid)) { clearInterval(k); f() } }, 2) })
      const me = { stop: false }; live.set(sid, me); const rest = () => new Promise((f) => setTimeout(f, w.delay)); await rest()
      put({ type: 'user.message', id, content: ev.content }); put({ type: 'session.status_running', id: 'r' + n }); const out = w.script(text), o = typeof out === 'string' ? { text: out } : out, mid = `sevt_m${++n}`
      if ((o as any).error) { put({ type: 'session.error', id: 'x' + n, error: { type: 'overloaded_error', message: 'busy', retry_status: { type: 'exhausted' } } }); live.delete(sid); return }
      if (o.text) { put({ type: 'event_start', event: { type: 'agent.message', id: mid } }); const parts = o.text.match(/[\s\S]{1,7}/g)!, keep = parts.length - (o.drop ?? 0); for (let i = 0; i < keep && !me.stop; i++) { await rest(); put({ type: 'event_delta', event_id: mid, delta: { type: 'content_delta', index: 0, content: { type: 'text', text: parts[i] } } }) } if (!me.stop) put({ type: 'agent.message', id: mid, content: [{ type: 'text', text: o.text }] }) }
      put({ type: 'session.status_idle', id: 'i' + ++n, stop_reason: { type: o.stop ?? 'end_turn' } }); live.delete(sid); return
    }
    if (p === '/v1/messages') { await read(req); return json({ id: 'msg_1', type: 'message', role: 'assistant', model: 'x', stop_reason: 'end_turn', content: [{ type: 'text', text: '{"items":["a red train","<b>fuzzy bear</b>"]}' }], usage: { input_tokens: 1, output_tokens: 1 } }) }
    if (p === '/v1/voices') return json({ voices: [{ voice_id: 'v_bob', name: 'Bob' }, { voice_id: 'v_santa', name: 'Santa Claus (talk-to-santa)' }] })
    if (p === '/v1/single-use-token/realtime_scribe') return json({ token: 'sutkn_test' })
    if (/^\/v1\/text-to-speech\//.test(p)) {
      const b = await read(req); seen.tts.push({ ...b, voice: p.split('/')[3] }); const st = w.voiceStatus(b.model_id); if (st !== 200) return json({ detail: 'no' }, st)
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
