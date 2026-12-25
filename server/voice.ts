import { config } from './config.ts'

export interface Timing { chars: string[]; start: number[]; end: number[] }
export interface Chunk { audio: string; timing?: Timing }
export const RATE = 24000
export const VOICE_NAME = 'Santa Claus (talk-to-santa)'
/** Best first. The deep one measured lower and slower than the first design. */
const PREFER = ['Santa Claus deep (talk-to-santa)', VOICE_NAME]
/** Used by Voice Design when the account has no Santa yet. */
export const VOICE_BRIEF = 'Santa Claus. A very old, very jolly man with a deep, round, resonant baritone and a warm, slightly gravelly twinkle. Bouncy, bright and playful, like the host of a favorite kids TV show talking to the whole family. Lively pace, wide musical range, a big smile in every word, rich belly laugh. Never slow, breathy, whispery, intimate or scary. Clean studio recording, American English.'
export const VOICE_SAMPLE = '[laughs] Ho, ho, ho! Merry Christmas, everybody! The elves are dancing, the cookies are ready, and the reindeer are playing in the snow! And do you know who is wearing my hat? Rudolph! [laughs] Ho, ho, ho!'

const OLD_AND_WARM = 'pqHfZKP75CvOlQylNhV4'
/** Every request has an end: a sound that never comes must not hold up the rest of the call. */
export const patience = { lookup: 4000, speech: 9000 }
const api = (path: string, init: RequestInit = {}, ms = patience.lookup) => fetch(config.elevenBase + path, { ...init, signal: AbortSignal.any([AbortSignal.timeout(ms), ...(init.signal ? [init.signal] : [])]), headers: { 'xi-api-key': config.elevenKey, 'content-type': 'application/json', ...init.headers } })

let found: { key: string; id: Promise<string> } | null = null
/** The chosen voice, else a voice named Santa in the account, else an old, warm stock voice. */
export function voiceId(): Promise<string> {
  if (config.voiceId) return Promise.resolve(config.voiceId)
  const key = config.elevenBase + config.elevenKey; if (found?.key === key) return found.id
  const id = (async () => { try { const r = await api('/v1/voices'); if (r.ok) { const v = ((await r.json()) as any).voices as { voice_id: string; name: string }[]; const s = PREFER.map((n) => v.find((x) => x.name === n)).find(Boolean) ?? v.find((x) => /\bsanta\b|\bclaus\b/i.test(x.name)); if (s) return s.voice_id } else found = null } catch { found = null /* ask again next time */ } return OLD_AND_WARM })()
  found = { key, id }; return id
}

const HO = /\bho(?:[,.!]?\s+ho){2,}\b[.!,]*/gi
/** What the voice model reads: laughter cues where it understands them, and a big, slow belly laugh every time. */
export function direct(text: string, model: string, calm = false) {
  const acts = /^eleven_v[34]/.test(model)
  const said = text.replace(HO, acts ? '[laughs] Ho, ho, ho!' : 'Hoh, hoh, hohhh!').replace(/\bhee hee( hee)?\b/gi, acts ? '[laughs] Hee hee hee' : 'Hee hee')
  return acts ? `[deep voice] [${calm ? 'reassuring' : 'cheerfully'}] ${said}` : said
}

/** ElevenLabs plans allow only a few requests at once. Live speech goes first; ready-made lines use what is left and always leave a lane free. */
let busy = 0; const line: { go: () => void; spare: boolean }[] = []
const room = (spare: boolean) => busy < (spare ? Math.max(1, config.voiceLines - 1) : config.voiceLines)
function next() { for (const spare of [false, true]) { const i = line.findIndex((x) => x.spare === spare); if (i >= 0 && room(spare)) { busy++; line.splice(i, 1)[0].go(); return } } }
async function enter(spare: boolean, signal?: AbortSignal) {
  signal?.throwIfAborted(); if (room(spare) && !line.some((x) => !x.spare || spare)) { busy++; return }
  await new Promise<void>((f, no) => {
    const x = { spare, go: () => { signal?.removeEventListener('abort', quit); f() } }, quit = () => { const i = line.indexOf(x); if (i >= 0) line.splice(i, 1); no(signal!.reason) }
    line.push(x); signal?.addEventListener('abort', quit, { once: true })
  })
}
const leave = () => { busy--; next() }
const nap = (ms: number, signal?: AbortSignal) => new Promise<void>((f, no) => { const quit = () => { clearTimeout(k); no(signal!.reason) }, k = setTimeout(() => { signal?.removeEventListener('abort', quit); f() }, ms); signal?.addEventListener('abort', quit, { once: true }) })

export interface Manner { previous?: string; signal?: AbortSignal; calm?: boolean; /** can wait: nobody is listening for it right now */ spare?: boolean }
/** Stream speech with the timing of every character, for lip sync. */
export async function* speak(text: string, o: Manner = {}): AsyncGenerator<Chunk> { await enter(!!o.spare, o.signal); try { yield* voiced(text, o) } finally { leave() } }

async function* voiced(text: string, o: Manner): AsyncGenerator<Chunk> {
  const voice = await voiceId(); let lastError = ''
  for (const model of [...new Set([config.voiceModel, 'eleven_flash_v2_5'])]) {
    const said = direct(text, model, o.calm), ask = () => api(`/v1/text-to-speech/${encodeURIComponent(voice)}/stream/with-timestamps?output_format=pcm_${RATE}`, {
      method: 'POST', signal: o.signal, body: JSON.stringify({ text: said, model_id: model, voice_settings: { stability: o.calm ? 0.6 : 0.42, similarity_boost: 0.85, style: o.calm ? 0.2 : 0.45, use_speaker_boost: true, speed: 1.02 }, ...(o.previous && !/^eleven_v[34]/.test(model) ? { previous_text: o.previous.slice(-200) } : {}) }),
    }, patience.speech)
    // a lane can take a moment to clear, or another copy of this server may be using it: wait a moment rather than lose the sentence
    let r = await ask(); for (let n = 0; r.status === 429 && n < 7; n++) { await r.body?.cancel(); await nap(50 * 1.7 ** n, o.signal); r = await ask() }
    if (!r.ok || !r.body) { lastError = `voice ${r.status}`; await r.body?.cancel(); if (r.status === 401 || r.status === 402 || r.status === 429) break; continue }
    const dec = new TextDecoder(), spoken = spokenOnly(); let buf = ''
    const parse = (l: string): Chunk | null => { const s = l.replace(/^data:\s*/, '').trim(); if (!s || s[0] !== '{') return null; const j = JSON.parse(s), a = j.alignment; return { audio: j.audio_base64 ?? '', timing: a ? spoken({ chars: a.characters, start: a.character_start_times_seconds, end: a.character_end_times_seconds }) : undefined } }
    for await (const b of r.body as unknown as AsyncIterable<Uint8Array>) { buf += dec.decode(b, { stream: true }); let i: number; while ((i = buf.indexOf('\n')) >= 0) { const c = parse(buf.slice(0, i)); buf = buf.slice(i + 1); if (c) yield c } }
    const c = parse(buf); if (c) yield c
    return
  }
  throw new Error(lastError || 'voice unavailable')
}

/** Voice cues such as [laughs] come back with timings, sometimes split between chunks. They are not words, so the lips must not follow them. */
export function spokenOnly() {
  let deep = false, last = ' '
  return (t: Timing): Timing => { const o: Timing = { chars: [], start: [], end: [] }; t.chars.forEach((c, i) => { if (c === '[') deep = true; else if (c === ']') deep = false; else if (!deep && !(c === ' ' && last === ' ')) { last = c; o.chars.push(c); o.start.push(t.start[i]); o.end.push(t.end[i]) } }); return o }
}

export async function whole(text: string): Promise<Chunk> {
  const parts: Buffer[] = [], t: Timing = { chars: [], start: [], end: [] }
  for await (const c of speak(text, { spare: true })) { if (c.audio) parts.push(Buffer.from(c.audio, 'base64')); if (c.timing) { t.chars.push(...c.timing.chars); t.start.push(...c.timing.start); t.end.push(...c.timing.end) } }
  return { audio: Buffer.concat(parts).toString('base64'), timing: t }
}

/** Little reactions and belly laughs, made once and played instantly so there is never dead air. */
export const JOLLY = [
  { id: 'ho1', text: 'Ho ho ho!' }, { id: 'ho2', text: 'Ho ho ho! Ho ho!' }, { id: 'ho3', text: 'Ho ho ho ho!' },
  { id: 'hm1', text: 'Let me think!' }, { id: 'hm2', text: 'Let me see!' },
  { id: 'snow', text: 'Ho ho! The snow is so loud up here! Say that one more time?' },
  { id: 'bye', text: 'The reindeer are calling me! That was so much fun! Merry Christmas, everybody! Bye bye!' },
]
type Take = Chunk & { id: string; text: string }
let jolly: { key: string; got: Map<string, Take>; p: Promise<Take[]> | null; again: number } | null = null
/** Each is bought once. Any that failed are tried again, but not more than once a minute. */
export function jollyTakes(): Promise<Take[]> {
  const key = config.elevenBase + config.voiceId + config.voiceModel; if (jolly?.key !== key) jolly = { key, got: new Map(), p: null, again: 0 }
  const me = jolly, all = () => JOLLY.filter((j) => me.got.has(j.id)).map((j) => me.got.get(j.id)!), missing = JOLLY.filter((j) => !me.got.has(j.id)); if (me.p) return me.p
  if (!missing.length || (me.got.size && Date.now() < me.again)) return Promise.resolve(all())
  me.p = Promise.allSettled(missing.map(async (j) => { me.got.set(j.id, { ...j, ...(await whole(j.text)) }) })).then((r) => { me.p = null; me.again = Date.now() + 60_000; if (!me.got.size) throw (r[0] as PromiseRejectedResult).reason; return all() })
  me.p.catch(() => {}); return me.p
}

export async function earsToken() {
  const r = await api('/v1/single-use-token/realtime_scribe', { method: 'POST' }); if (!r.ok) throw new Error(`ears ${r.status}`)
  return ((await r.json()) as { token: string }).token
}
