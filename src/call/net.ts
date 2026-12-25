import type { Timing } from '../santa/visemes.ts'

export class NetError extends Error { constructor(readonly code: string, readonly status: number) { super(code) } }
export async function call<T = any>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let r: Response
  try { r = await fetch('/api/' + path, body === undefined ? { signal } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal }) } catch (e) { if (signal?.aborted) throw e; throw new NetError('offline', 0) }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new NetError(j.error ?? 'busy', r.status); return j
}

export interface Take { id: string; text: string; audio: string; timing?: Timing }
export interface Cue { name: string; at: number }
export type Line =
  | { t: 'seg'; i: number; text: string; cues: Cue[]; take?: 'ho' } | { t: 'pcm'; i: number; a: string; c?: string[]; s?: number[]; e?: number[] }
  | { t: 'end'; i: number; mute?: boolean } | { t: 'name'; name: string } | { t: 'bye' } | { t: 'over'; why: 'budget' | 'ended' | 'error' } | { t: 'done'; ms: Record<string, number> }

/** Santa's reply, line by line, as it is spoken into existence. */
export async function* say(body: unknown, signal: AbortSignal): AsyncGenerator<Line> {
  const r = await fetch('/api/say', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })
  if (!r.ok || !r.body) throw new NetError((await r.json().catch(() => ({}))).error ?? 'busy', r.status)
  const rd = r.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = ''
  for (;;) { const { done, value } = await rd.read(); if (done) return; buf += value; let i: number; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l) yield JSON.parse(l) } }
}

export function pcm(b64: string) { const s = atob(b64), n = s.length >> 1, f = new Float32Array(n); for (let i = 0; i < n; i++) { const v = s.charCodeAt(2 * i) | (s.charCodeAt(2 * i + 1) << 8); f[i] = (v > 32767 ? v - 65536 : v) / 32768 } return f }
