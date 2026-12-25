import type { IncomingMessage, ServerResponse } from 'node:http'
import { handle } from './app.ts'

/** Runs the web-standard handler behind plain Node HTTP: locally, in a container, or on Vercel. */
export async function api(req: IncomingMessage, res: ServerResponse) {
  const gone = new AbortController(); let rd: ReadableStreamDefaultReader<Uint8Array> | undefined, open = true; res.on('close', () => { if (!res.writableEnded) { gone.abort(); void rd?.cancel().catch(() => {}) } })
  const h = new Headers(); for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && !k.startsWith(':')) h.set(k, Array.isArray(v) ? v.join(', ') : v)
  const has = req.method !== 'GET' && req.method !== 'HEAD'
  const body = has ? new ReadableStream<Uint8Array>({ start(c) { req.on('data', (d) => { if (!open) return; c.enqueue(new Uint8Array(d)); if (c.desiredSize! <= 0) req.pause() }); req.on('end', () => { if (open) { open = false; c.close() } }); req.on('error', () => { if (open) { open = false; c.error(new Error('gone')) } }) }, pull() { req.resume() }, cancel() { open = false; req.resume() } }) : undefined
  let r: Response
  try { r = await handle(new Request(new URL(req.url ?? '/', 'http://' + (req.headers.host ?? 'localhost')), { method: req.method, headers: h, body, signal: gone.signal, ...(has && { duplex: 'half' }) } as RequestInit)) }
  catch (e) { console.error('request failed:', (e as Error).message); r = new Response('{"error":"bad_request"}', { status: 400, headers: { 'content-type': 'application/json' } }) }
  open = false; req.resume()
  const out: Record<string, string | string[]> = Object.fromEntries(r.headers), cookies = r.headers.getSetCookie(); if (cookies.length) out['set-cookie'] = cookies // several cookies stay several
  res.writeHead(r.status, out); res.flushHeaders()
  if (r.body) { rd = r.body.getReader(); try { for (;;) { const { done, value } = await rd.read(); if (done || gone.signal.aborted) { if (!done) await rd.cancel(); break } if (!res.write(value)) await new Promise<void>((f) => { const go = () => { res.off('drain', go); res.off('close', go); f() }; res.once('drain', go); res.once('close', go) }) } } catch { /* the caller hung up */ } }
  res.end()
}

export const SECURITY: Record<string, string> = {
  'content-security-policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' https://api.elevenlabs.io wss://api.elevenlabs.io; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'permissions-policy': 'camera=(self), microphone=(self), geolocation=(), payment=()',
  'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'x-robots-tag': 'noindex, nofollow',
  'strict-transport-security': 'max-age=31536000',
}
