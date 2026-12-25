import { call } from './net.ts'

/** Words that nearly always have more coming: "I got a", "Santa, um", "my doggy and". Some end a sentence too ("yes I can!"), so a full stop settles those. */
const MORE = new Set('a an the and or but so um uh er of my your our their got gotta gonna because if'.split(' ')), MAYBE = new Set("to in on at for with from is are am was were i we they he she can will want wanna have has get like then it's that's i'm there's he's she's".split(' '))
export function dangling(t: string) { const w = t.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}' ]/gu, ' ').trim().split(/\s+/).at(-1)!; return /(-|–|—|,|\.\.|…)\s*$/.test(t) || MORE.has(w) || (MAYBE.has(w) && !/[.!?]\s*$/.test(t)) }

export interface Hearing { partial(t: string): void; eager(t: string): void; resumed(): void; final(t: string): void; state(ok: boolean): void }
const HOST = 'wss://api.elevenlabs.io/v1/speech-to-text/realtime'

/** Listens to the child: a live level meter, and words as they are spoken. */
export class Ears {
  level = 0; /** seconds of voice heard since last cleared, and time since voice was last heard */ voiced = 0; silent = 99
  muted = false; /** do not listen just now: it would only be Santa's own voice coming out of the speaker */ deaf = false; private floor = 0.006; private ws: WebSocket | null = null; private back: Int16Array[] = []; private shut = false; private tries = 0; private node: AudioWorkletNode | null = null; private src: MediaStreamAudioSourceNode | null = null; private rec: any = null; private barred = false
  constructor(private ctx: AudioContext, private on: Hearing, private url = (window as any).__EARS_URL__ ?? HOST) {}

  async open(stream: MediaStream, token: string | null, callToken: string, terms: string[]) {
    await this.ctx.audioWorklet.addModule('/mic.js'); this.src = this.ctx.createMediaStreamSource(stream); this.node = new AudioWorkletNode(this.ctx, 'mic', { numberOfOutputs: 0 })
    this.node.port.onmessage = (e) => this.heard(new Int16Array(e.data.pcm), e.data.level); this.src.connect(this.node); this.connect(token, callToken, terms)
  }
  /** The microphone was taken away (a phone call, a headset) and is back: carry on with the new one. */
  swap(stream: MediaStream) { if (this.shut || !this.node) return; this.src?.disconnect(); this.src = this.ctx.createMediaStreamSource(stream); this.src.connect(this.node) }
  private heard(p: Int16Array, rms: number) {
    if (this.muted || this.deaf) { this.level = 0; p.fill(0); this.silent += 0.05 }
    else { this.floor += (rms - this.floor) * (rms < this.floor ? 0.08 : 0.0025); const l = Math.max(0, Math.min(1, (rms - this.floor * 2.2) * 9)); this.level = Math.max(l, this.level * 0.8); if (l > 0.06) { this.voiced += 0.05; this.silent = 0 } else this.silent += 0.05 }
    if (this.ws?.readyState === 1) { if (this.back.length) { for (const b of this.back) this.send(b); this.back = [] } this.send(p) } else { this.back.push(p); if (this.back.length > 80) this.back.shift() }
  }
  /** He is answering these words now: whatever comes next is a new thought. */
  flush() { if (this.ws?.readyState === 1) this.send(new Int16Array(800), true) }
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
