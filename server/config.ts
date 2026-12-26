import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const env = (...names: string[]) => { for (const n of names) { const v = process.env[n]?.trim(); if (v) return v } return '' }
const num = (n: string, d: number) => { const v = Number(process.env[n]); return Number.isFinite(v) && v > 0 ? v : d }

/** Read on every use so tests and local runs can change it. Keys never leave the server. */
export const config = {
  get anthropicKey() { return env('ANTHROPIC_API_KEY', 'cma') },
  get elevenKey() { return env('ELEVENLABS_API_KEY', 'elevenlabs') },
  get elevenBase() { return env('ELEVENLABS_BASE_URL') || 'https://api.elevenlabs.io' },
  get familyCode() { return env('FAMILY_CODE') },
  get agentId() { return env('SANTA_AGENT_ID') },
  get environmentId() { return env('SANTA_ENVIRONMENT_ID') },
  get voiceId() { return env('SANTA_VOICE_ID') },
  get voiceModel() { return env('SANTA_VOICE_MODEL') || 'eleven_v4_turbo' },
  /** how many voice requests the ElevenLabs plan allows at once */
  get voiceLines() { return Math.round(num('VOICE_LINES', 3)) },
  /** hard ceiling per call, enforced by Anthropic */
  get callCents() { return Math.round(num('CALL_BUDGET_CENTS', 150)) },
  get callMinutes() { return num('CALL_MINUTES', 20) },
  get callsPerDay() { return Math.round(num('CALLS_PER_DAY', 25)) },
  /** wish lists read from a photo, counted like calls */
  get photosPerDay() { return Math.round(num('PHOTOS_PER_DAY', 20)) },
  get secure() { return env('NODE_ENV') === 'production' || !!env('VERCEL') },
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url')
const key = () => createHash('sha256').update(`talk-to-santa|${env('SESSION_SECRET')}|${config.familyCode}|${config.anthropicKey}`).digest()
const mac = (s: string) => createHmac('sha256', key()).update(s).digest()

/** Signed, expiring, self-contained tokens: the only "session store" this app has. */
export function sign(kind: string, data: Record<string, unknown>, seconds: number) {
  const body = b64(JSON.stringify({ ...data, k: kind, x: Math.floor(Date.now() / 1000) + seconds, r: b64(randomBytes(6)) })); return `${body}.${b64(mac(body))}`
}
export function verify<T>(kind: string, token: unknown): (T & { x: number }) | null {
  if (typeof token !== 'string' || token.length > 60_000) return null
  const [body, sig, extra] = token.split('.'); if (!body || !sig || extra !== undefined) return null
  const want = mac(body), got = Buffer.from(sig, 'base64url'); if (got.length !== want.length || !timingSafeEqual(got, want)) return null
  try { const d = JSON.parse(Buffer.from(body, 'base64url').toString()); return d.k === kind && d.x > Date.now() / 1000 ? d : null } catch { return null }
}
const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
/** Shorter codes are refused altogether: wrong guesses are slowed down, but a very short code would still fall. */
export const codeReady = () => norm(config.familyCode).length >= 7
/** Family codes are forgiving about capitals, spaces and dashes, and compared in constant time. */
export function codeMatches(given: unknown) {
  const h = (s: string) => createHash('sha256').update(norm(s)).digest()
  return typeof given === 'string' && given.length < 200 && codeReady() && timingSafeEqual(h(given), h(config.familyCode))
}

/** Best-effort limiter. Serverless instances do not share it, so the real spending limits are the budget and daily cap. */
const hits = new Map<string, number[]>()
export function limited(id: string, max: number, seconds: number, peek = false) {
  const t = Date.now(), a = (hits.get(id) ?? []).filter((x) => t - x < seconds * 1000); if (hits.size > 5000) hits.clear()
  if (a.length >= max) { hits.set(id, a); return true } if (peek) return false
  a.push(t); hits.set(id, a); return false
}
/** The last one was fine after all: it does not count. */
export const forgive = (id: string) => { hits.get(id)?.pop() }
export const resetLimits = () => hits.clear()
