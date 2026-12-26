import { call } from './net.ts'

/** Words that nearly always have more coming: "I got a", "Santa, um", "my doggy and". Some end a sentence too ("yes I can!"), so a full stop settles those. */
const MORE = new Set('a an the and or but so um uh er of my your our their got gotta gonna because if'.split(' ')), MAYBE = new Set("to in on at for with from is are am was were i we they he she can will want wanna have has get like then it's that's i'm there's he's she's".split(' '))
export function dangling(t: string) { const w = t.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}' ]/gu, ' ').trim().split(/\s+/).at(-1)!; return /(-|–|—|,|\.\.|…)\s*$/.test(t) || MORE.has(w) || (MAYBE.has(w) && !/[.!?]\s*$/.test(t)) }

export interface Hearing { partial(t: string): void; eager(t: string): void; resumed(): void; final(t: string): void; state(ok: boolean): void }
const HOST = 'wss://api.elevenlabs.io/v1/speech-to-text/realtime'

/** Listens to the child: a live level meter, and words as they are spoken. */
export class Ears {
  level = 0; /** seconds of voice heard since last cleared, and time since voice was last heard */ voiced = 0; silent = 99
  muted = false; /** his own voice gets into the microphone: while he talks, pass on only what is louder than that */ guard = false; /** how loud he is right now, on his way out of the speaker */ his = 0; /** when somebody was last heard above him */ over = -1e9
  /** how loud the room itself is, a party for instance, and when a voice last stood out from it */ room = 0; private rooms: number[] = []; private stood = 0; private nearAt = -1e9
  private floor = 0.006; private env = 0; private lately: number[] = []; private run = 0; private leak = 0; private learnt = 0; private above = 0; private hang = 0; private line: { p: Int16Array; keep: boolean }[] = []; private ws: WebSocket | null = null; private back: Int16Array[] = []; private shut = false; private tries = 0; private node: AudioWorkletNode | null = null; private src: MediaStreamAudioSourceNode | null = null; private rec: any = null; private barred = false
  constructor(private ctx: AudioContext, private on: Hearing, private url = (window as any).__EARS_URL__ ?? HOST) {}

  /** While the phone rings: only measure how loud the room is. Nothing is kept and nothing is sent. */
  tune(stream: MediaStream) { return (this.tuned ??= this.wire(stream)) }
  private tuned: Promise<void> | null = null; private answered = false
  async open(stream: MediaStream, token: string | null, callToken: string, terms: string[]) { this.answered = true; await this.tune(stream).catch(() => { this.tuned = null; return this.tune(stream) }); this.connect(token, callToken, terms) }
  private async wire(stream: MediaStream) {
    await this.ctx.audioWorklet.addModule('/mic.js'); if (this.shut) return; this.src = this.ctx.createMediaStreamSource(stream); this.node = new AudioWorkletNode(this.ctx, 'mic', { numberOfOutputs: 0 })
    this.node.port.onmessage = (e) => this.heard(new Int16Array(e.data.pcm), e.data.level); this.src.connect(this.node)
  }
  /** The microphone was taken away (a phone call, a headset) and is back: carry on with the new one. */
  swap(stream: MediaStream) { if (this.shut || !this.node) return; this.src?.disconnect(); this.src = this.ctx.createMediaStreamSource(stream); this.src.connect(this.node) }
  /** Was that somebody at the phone, and not the party behind them? In a quiet home everybody counts. */
  get near() { return this.room < 0.006 || performance.now() - this.nearAt < 4000 }
  private rung = 0
  private around(rms: number) { const r = this.rooms; r.push(rms); if (!this.answered) this.rung = Math.min(r.length, 240); if (r.length > 240) { r.shift(); if (this.answered && this.rung) this.rung-- } if (r.length > 20 && (r.length % 8 === 0 || r.length === 240)) this.room = [...r].sort((a, b) => a - b)[Math.floor(r.length * 0.3)] }
  /** Those words are dealt with: the next ones have to prove themselves again. */
  spend() { if (performance.now() - this.nearAt > 800) this.nearAt = -1e9 }
  /** The chatter of a room is steady and somebody close by is about twice as loud, so the quieter moments of the last seconds tell the two apart. */
  private listenAround(rms: number) {
    if (this.answered && this.rung && this.rooms.length - this.rung > 40) { this.rooms.splice(0, this.rung); this.rung = 0 } // what was heard over the ringing has served its time
    this.around(rms)
    if (!this.tuned && this.rooms.length === 24 && this.room >= 0.006) this.voiced = 0 // until now the party itself passed for a voice
    this.stood = rms > this.room * 2.2 && rms > this.floor * 2 ? this.stood + 1 : 0; if (this.stood > 2) this.nearAt = performance.now()
  }
  /** How much of his voice comes back is measured all the time, so a person talking over him stands out by being louder than that. */
  private louder(rms: number) {
    this.lately.push(this.his); if (this.lately.length > 9) this.lately.shift(); const env = (this.env = Math.max(...this.lately)) // his echo comes late, by up to 0.4 s with some speakers
    if (env < 0.01) { this.above = Math.max(0, this.above - 0.02); this.run = 0; return null } // he is quiet
    const back = Math.sqrt(Math.max(0, rms * rms - 4 * this.room * this.room)) / env, first = this.learnt < 12, by = rms - Math.max(this.leak * env * 1.3 + this.floor * 1.2 + 0.002, this.room * 2.2); this.run = !first && by > 0 ? this.run + 1 : 0
    const hers = this.run > 1; if (env > 0.03) { this.learnt++; this.leak += this.run ? this.leak * 0.012 + 0.0003 : (back - this.leak) * (back > this.leak ? (first ? 0.4 : 0.25) : this.his > env * 0.5 ? 0.012 : 0) }
    this.above = Math.max(0, Math.min(1, this.above + (hers ? 0.05 : -0.02))); if (this.above > 0.12) this.over = this.nearAt = performance.now(); return hers
  }
  private heard(p: Int16Array, rms: number) {
    if (!this.answered && this.tuned) { this.around(rms); return }
    if (this.muted) { this.level = 0; p.fill(0); this.silent += 0.05; this.pass(p); return }
    const hers = this.louder(rms); if (hers === null) { this.floor += (rms - this.floor) * (rms < this.floor ? 0.08 : 0.0025); this.listenAround(rms) }
    const l = hers === false ? 0 : Math.max(0, Math.min(1, (rms - (hers ? this.leak * this.env : Math.max(this.floor * 2.2, this.room * 2))) * 9)); this.level = Math.max(l, this.level * 0.8); if (l > 0.06) { this.voiced += 0.05; this.silent = 0 } else this.silent += 0.05
    if (!this.guard) { this.drain(0); this.pass(p); return }
    // a quarter of a second behind, so that the beginning of her first word is not lost
    if (hers ?? l > 0.06) { this.hang = 14; for (const x of this.line) x.keep = true } this.line.push({ p, keep: this.hang-- > 0 }); this.drain(5)
  }
  private drain(n: number) { while (this.line.length > n) { const x = this.line.shift()!; if (!x.keep) x.p.fill(0); this.pass(x.p) } }
  private pass(p: Int16Array) { if (this.ws?.readyState === 1) { if (this.back.length) { for (const b of this.back) this.send(b); this.back = [] } this.send(p) } else { this.back.push(p); if (this.back.length > 80) this.back.shift() } }
  /** He is answering these words now: whatever comes next is a new thought. With less than 0.3 s of sound in it, the service would hang up instead. */
  flush() { if (this.ws?.readyState === 1) this.send(new Int16Array(5600), true) }
  private send(p: Int16Array, commit = false) { const b = new Uint8Array(p.buffer); let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); this.ws!.send(JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: btoa(s), commit, sample_rate: 16000 })) }

  private async connect(token: string | null, callToken: string, terms: string[]) {
    if (this.shut) return
    try {
      token ??= (await call<{ ears: string }>('ears', { token: callToken })).ears; if (this.shut) return // hung up meanwhile
      const q = new URLSearchParams({ model_id: 'scribe_v3_live', token, audio_format: 'pcm_16000', commit_strategy: 'turn_prediction', end_of_turn_silence_ms: '900', eager_end_of_turn_threshold: '0.35', filter_background_audio: 'true', no_verbatim: 'true', language_code: (navigator.language || 'en').split('-')[0].toLowerCase() }); for (const t of terms) q.append('keyterms', t)
      const ws = (this.ws = new WebSocket(`${this.url}?${q}`)); let ok = false; const slow = setTimeout(() => { if (!ok) ws.close() }, 5000)
      ws.onmessage = (e) => { let m: any; try { m = JSON.parse(e.data) } catch { return } const t = String(m.text ?? '').trim()
        switch (m.message_type) {
          case 'session_started': { ok = true; clearTimeout(slow); this.tries = 0; const r = this.rec; this.rec = null; r?.abort?.(); this.on.state(true); break } // the good ears are back
          case 'partial_transcript': if (t) { this.on.partial(t); if (m.turn_probability >= 0.6 && !dangling(t)) this.on.eager(t) } break
          case 'eager_end_of_turn': if (t && !dangling(t)) this.on.eager(t); break
          case 'turn_resumed': this.on.resumed(); break
          case 'committed_transcript': case 'committed_transcript_with_timestamps': if (t) this.on.final(t); break
        } }
      ws.onclose = () => { clearTimeout(slow); if (this.ws === ws) this.ws = null; if (!this.shut) this.retry(callToken, terms, ok) }
    } catch { this.retry(callToken, terms, false) }
  }
  private retry(callToken: string, terms: string[], was: boolean) {
    if (this.shut) return
    if (!was) this.tries++; if (this.tries >= 2 && !this.browserEars()) this.on.state(false)
    setTimeout(() => void this.connect(null, callToken, terms), Math.min(8000, 250 * 2 ** this.tries)) // never give up while the call lasts
  }
  /** If the good ears are unreachable, use the ones built into the browser. */
  private browserEars() {
    const R = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition; if (!R || this.rec || this.barred) return !!this.rec
    const r = (this.rec = new R()); r.continuous = true; r.interimResults = true; r.lang = navigator.language
    r.onresult = (e: any) => { const x = e.results[e.results.length - 1], t = x[0].transcript.trim(); if (t && !this.muted) (x.isFinal ? this.on.final(t) : this.on.partial(t)) }
    r.onstart = () => this.on.state(true); r.onend = () => { if (!this.shut && this.rec === r) setTimeout(() => { if (this.rec === r) try { r.start() } catch { /* still running */ } }, 300) }; r.onerror = (e: any) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { this.rec = null; this.barred = true; this.on.state(false) } }
    try { r.start(); return true } catch { this.rec = null; return false }
  }
  close() { this.shut = true; this.ws?.close(); this.ws = null; this.src?.disconnect(); this.node?.disconnect(); const r = this.rec; this.rec = null; r?.abort?.() }
}
