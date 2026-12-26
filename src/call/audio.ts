import { visemes, type Mouth, type Timing } from '../santa/visemes.ts'
import { pcm, type Cue, type Take } from './net.ts'
import { BEAT, DANCE, halts } from './shows.ts'

const RATE = 24000
export type Foley = 'stomp' | 'shake' | 'bells' | 'sip' | 'munch' | 'ribbon' | 'paper' | 'check' | 'snuffle' | 'shimmer'

/** Small sounds from his desk, brought up to where a phone speaker can be heard over a room. */
const LOUD: Partial<Record<Foley, number>> = { sip: 5, munch: 3, ribbon: 5, paper: 3.5, check: 3, shimmer: 2.4, snuffle: 3.5 }

export class Sound {
  readonly ctx = new AudioContext({ latencyHint: 'interactive' })
  readonly out: GainNode; private bus: GainNode; private meter: AnalyserNode; private all: AnalyserNode; private buf = new Float32Array(512); private fx: GainNode; private desk: GainNode; private ringing = 0; private bell: GainNode | null = null
  constructor() {
    const c = this.ctx; this.out = c.createGain(); this.out.connect(c.destination); this.all = c.createAnalyser(); this.all.fftSize = 512; this.out.connect(this.all)
    // his chest and the wooden room: a little low warmth, a touch of clarity, and a short soft echo
    this.bus = c.createGain(); const low = c.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 190; low.gain.value = 3.2; const air = c.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 5200; air.gain.value = 1.2
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 2.6; comp.attack.value = 0.008; comp.release.value = 0.18; const up = c.createGain(); up.gain.value = 1.25
    const room = c.createConvolver(); room.buffer = this.roomTone(); const wet = c.createGain(); wet.gain.value = 0.07; this.meter = c.createAnalyser(); this.meter.fftSize = 512
    this.bus.connect(low).connect(air).connect(comp).connect(up).connect(this.out); up.connect(room).connect(wet).connect(this.out); this.bus.connect(this.meter)
    this.fx = c.createGain(); this.fx.gain.value = 0.9; this.desk = this.fx; this.fx.connect(this.out); void this.fetchBells()
  }
  /** What is reaching the ears right now. */
  get now() { return this.ctx.currentTime - Math.min(0.25, this.ctx.outputLatency || this.ctx.baseLatency || 0) }
  /** Everything that leaves the speaker: his voice, his bells, the elves. */
  get loud() { return this.rms(this.all) }
  private rms(m: AnalyserNode) { m.getFloatTimeDomainData(this.buf); let s = 0; for (const v of this.buf) s += v * v; return Math.sqrt(s / this.buf.length) }
  get level() { return Math.min(1, this.rms(this.meter) * 6) }
  resume() { return this.ctx.state === 'running' ? Promise.resolve() : this.ctx.resume() }
  piece(f: Float32Array, at: number, to: AudioNode = this.bus) { const b = this.ctx.createBuffer(1, f.length, RATE); b.copyToChannel(f as Float32Array<ArrayBuffer>, 0); const s = this.ctx.createBufferSource(); s.buffer = b; s.connect(to); s.start(at); return s }
  channel() { const g = this.ctx.createGain(); g.connect(this.bus); return g }

  private roomTone() { const c = this.ctx, n = Math.floor(c.sampleRate * 0.5), b = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate; lp += ((Math.random() * 2 - 1) - lp) * 0.35; d[i] = lp * Math.exp(-t * 11) } } return b }
  private tone(f: number, at: number, d: number, v: number, type: OscillatorType = 'sine', to: AudioNode = this.desk) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + d); o.connect(g).connect(to); o.start(at); o.stop(at + d + 0.02) }
  private noise(at: number, d: number, v: number, f: number, q: number, to?: number) { const c = this.ctx, n = Math.ceil(c.sampleRate * d), b = c.createBuffer(1, n, c.sampleRate), x = b.getChannelData(0); for (let i = 0; i < n; i++) x[i] = Math.random() * 2 - 1; const s = c.createBufferSource(); s.buffer = b; const p = c.createBiquadFilter(); p.type = 'bandpass'; p.frequency.setValueAtTime(f, at); if (to) p.frequency.exponentialRampToValueAtTime(to, at + d); p.Q.value = q; const g = c.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + d * 0.25); g.gain.linearRampToValueAtTime(0, at + d); s.connect(p).connect(g).connect(this.desk); s.start(at) }
  foley(n: Foley) {
    const t = this.ctx.currentTime + 0.01, r = Math.random, g = (this.desk = this.ctx.createGain()); g.gain.value = LOUD[n] ?? 1; g.connect(this.fx)
    if (n === 'shake') { if (!this.jingle(0.72, 2.45)) for (const at of [0.17, 0.52, 0.87, 1.24, 1.6, 1.95]) this.clink(t + at, 0.09) }
    else if (n === 'bells') { if (!this.jingle(0.45, 0.5)) this.clink(t, 0.05) }
    else if (n === 'sip') { this.noise(t, 0.42, 0.12, 900, 2.5, 2600); this.tone(190, t + 0.62, 0.12, 0.07) }
    else if (n === 'munch') for (let i = 0; i < 3; i++) this.noise(t + i * 0.05 + r() * 0.02, 0.05, 0.22, 1700 + r() * 1200, 1.2)
    else if (n === 'ribbon') this.noise(t, 0.34, 0.07, 2600, 1.4, 5200)
    else if (n === 'paper') { this.noise(t, 0.26, 0.10, 3200, 0.8, 1800); this.noise(t + 0.12, 0.2, 0.06, 4600, 1) }
    // Rudolph: the bells on his collar, and two soft puffs through a big nose
    else if (n === 'snuffle') { if (!this.jingle(0.45, 0.5)) this.clink(t, 0.05); for (const [at, d, v] of [[0.95, 0.16, 0.10], [1.22, 0.13, 0.08], [1.46, 0.34, 0.13]]) { this.noise(t + at, d, v, 620, 1.1, 340); this.noise(t + at, d, v * 0.4, 1500, 0.9, 900) } }
    else if (n === 'stomp') { this.tone(150, t, 0.16, 0.5); this.tone(92, t, 0.2, 0.5); this.noise(t, 0.09, 0.3, 420, 0.8, 180) }
    else if (n === 'shimmer') for (let i = 0; i < 18; i++) { const at = t + i * 0.075 + r() * 0.03, f = 523.25 * 2 ** ([0, 2, 4, 7, 9][i % 5] / 12 + (i < 10 ? Math.floor(i / 5) : Math.floor((19 - i) / 5)) + 1); this.tone(f, at, 1.1, 0.032); this.tone(f * 2.76, at, 0.3, 0.008) }
    else { this.noise(t, 0.09, 0.09, 3800, 2, 2600); this.noise(t + 0.1, 0.16, 0.12, 3000, 2, 5200); this.tone(1568, t + 0.24, 0.5, 0.05); this.tone(2093, t + 0.32, 0.6, 0.05) }
  }
  /** One stroke of small bells, made on the spot, for as long as the recording is not here yet. */
  private clink(t: number, v: number) { for (let i = 0; i < 9; i++) { const at = t + Math.random() * 0.05, f = 2300 + Math.random() * 3300; this.tone(f, at, 0.3 + Math.random() * 0.3, v); this.tone(f * 1.51, at, 0.2, v * 0.5) } }
  /** His sleigh bells: a real strap of bells (tools/assets/bells.py). */
  private strap: AudioBuffer | null = null; private ringsTill = 0
  private async fetchBells() { try { const r = await fetch('/assets/sounds/bells.mp3'); if (r.ok) this.strap = await this.ctx.decodeAudioData(await r.arrayBuffer()) } catch { /* the made ones do */ } }
  get jingling() { return this.ctx.currentTime < this.ringsTill }
  private jingle(v: number, secs: number) {
    const b = this.strap; if (!b) return false; const c = this.ctx, t = c.currentTime + 0.01, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.setValueAtTime(v, t); if (secs < b.duration) { g.gain.setValueAtTime(v, t + secs * 0.6); g.gain.exponentialRampToValueAtTime(0.001, t + secs) }
    s.connect(g).connect(this.out); s.start(t); s.stop(t + Math.min(secs, b.duration)); this.ringsTill = Math.max(this.ringsTill, t + secs); return true
  }
  /** Recordings that have the stage to themselves (see shows.ts; made by tools/assets/elves.py and zoo.py), fetched ahead of time. */
  private reels = new Map<string, Promise<AudioBuffer | null>>(); private act: { gain: GainNode; src: AudioBufferSourceNode[]; from: number; until: number; halts: [number, number][] } | null = null
  learn(file = 'elves') {
    let p = this.reels.get(file)
    if (!p) this.reels.set(file, (p = fetch(`/assets/sounds/${file}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((b) => this.ctx.decodeAudioData(b)).catch(() => { this.reels.delete(file); return null })))
    return p
  }
  get singing() { return !!this.act && this.ctx.currentTime < this.act.until }
  /** The dance music has stopped: everybody stands still. */
  get frozen() { const t = this.now; return !!this.act?.halts.some(([a, b]) => t >= a && t < b) }
  /** How many beats have been danced. The music's own clock, so that feet and tune never drift apart. */
  get beat() { const k = this.act, t = this.now; return k?.halts.length ? Math.max(0, k.halts.reduce((s, [a, b]) => s - Math.min(b - a, Math.max(0, t - a)), t - k.from) - 0.03) / BEAT : 0 }
  /** True once it is really playing. Never quieter because the microphone hears something: that would mostly be the song itself. */
  async show(file: string, wanted: () => boolean = () => true) {
    const b = await this.learn(file); if (!b || !wanted()) return false; if (this.singing) return true
    const c = this.ctx, gain = c.createGain(), t = c.currentTime + 0.03, dance = file === 'polka', src: AudioBufferSourceNode[] = [], still = dance ? halts() : [], part = (from: number, to: number, at: number) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.setValueAtTime(1, at + to - from - 0.03); g.gain.linearRampToValueAtTime(0, at + to - from); s.connect(g).connect(gain); s.start(at, from, to - from); src.push(s) }
    gain.connect(this.out); let until = t + b.duration - (file === 'elves' ? 0.5 : 0.05)
    if (dance) {
      DANCE.forEach(([from, to], i) => { const at = t + (i ? still[i - 1][1] : 0); part(from, Math.min(to, b.duration), at); until = at + Math.min(to, b.duration) - from })
      // ice: three glassy notes when the music stops
      for (const [a] of still) [2637, 3520, 5274].forEach((f, i) => this.tone(f, t + a + i * 0.06, 1.3, 0.05, 'sine', gain))
    } else part(0, b.duration, t)
    this.act = { gain, src, from: t, until, halts: still.map(([x, y]) => [t + x, t + y]) }; return true
  }
  stopShow() { const k = this.act; this.act = null; if (!k) return; const t = this.ctx.currentTime; k.gain.gain.cancelScheduledValues(t); k.gain.gain.setTargetAtTime(0, t, 0.09); setTimeout(() => { for (const s of k.src) try { s.stop() } catch { /* already over */ } k.gain.disconnect() }, 600) }
  /** "Jingle Bells" on a little music box, round and round until someone answers. */
  ring() {
    const notes: [number, number][] = [[76, 1], [76, 1], [76, 2], [76, 1], [76, 1], [76, 2], [76, 1], [79, 1], [72, 1.5], [74, 0.5], [76, 4]], beat = 0.21; let at = this.ctx.currentTime + 0.05; const id = ++this.ringing, bell = (this.bell = this.ctx.createGain()); bell.gain.value = 0.5; bell.connect(this.out)
    const round = () => { if (this.ringing !== id) return; for (const [m, d] of notes) { const f = 440 * 2 ** ((m + 5 - 69) / 12); this.tone(f, at, 0.7, 0.16, 'sine', bell); this.tone(f * 2, at, 0.4, 0.05, 'sine', bell); this.tone(f * 4.02, at, 0.16, 0.025, 'sine', bell); if (d >= 1) { this.tone(4200, at, 0.07, 0.012, 'sine', bell); this.tone(5300, at, 0.06, 0.01, 'sine', bell) } at += d * beat } at += beat * 3; setTimeout(round, Math.max(0, (at - this.ctx.currentTime - 0.4) * 1000)) }; round()
  }
  /** The notes already queued go silent with their own volume knob, so they cannot come back over his hello. */
  stopRing() { const b = this.bell; this.ringing++; this.bell = null; if (!b) return; const t = this.ctx.currentTime; b.gain.setValueAtTime(0.5, t); b.gain.linearRampToValueAtTime(0, t + 0.08); setTimeout(() => b.disconnect(), 200) }
  /** One small bell for each touch, stepping up a tune, soft enough not to talk over him. */
  private step = 0; private lastTouch = 0
  touch() { const t = this.ctx.currentTime + 0.005; if (t - this.lastTouch < 0.05) return; if (t - this.lastTouch > 3) this.step = 0; this.lastTouch = t; const tune = [0, 4, 7, 12, 7, 9, 12, 16, 12, 14, 16, 19], f = 1046.5 * 2 ** (tune[this.step++ % tune.length] / 12); this.tone(f, t, 0.5, 0.05, 'sine', this.fx); this.tone(f * 2.76, t, 0.16, 0.012, 'sine', this.fx) }
  chime(up: boolean) { const t = this.ctx.currentTime + 0.02; (up ? [659, 988, 1319] : [784, 587, 440]).forEach((f, i) => this.tone(f, t + i * 0.11, 0.35, 0.1, 'sine', this.out)) }
}

/** Where the voice begins, less a small breath; the whole length when there is only silence. */
export function hush(f: Float32Array) { for (let i = 0; i < f.length; i++) if (Math.abs(f[i]) > 0.015) return Math.max(0, i - Math.round(RATE * 0.03)); return f.length }

interface Seg { /** seconds of opening silence left out */ skip: number; awake: boolean; text: string; cues: { at: number; name: string; fired: boolean }[]; parts: { s: number; d: number; at: number }[]; len: number; timing: Timing; track: Mouth[]; ended: boolean; said?: boolean; wait: Float32Array[] }

/** One thing Santa says: sound, mouth and gestures on a single clock. */
export class Utterance {
  private segs: Seg[] = []; private play = 0; private free = 0; private node: GainNode; private src: AudioBufferSourceNode[] = []; private closed = false; private ch = 0
  started = false; finished = false; stopped = false; track: Mouth[] = []; spoken = ''
  constructor(private snd: Sound, private held: boolean, private on: { cue(n: string): void; start(): void; track(t: Mouth[]): void; words(s: string): void }) { this.node = snd.channel() }

  seg(i: number, text: string, cues: Cue[]) {
    const c = cues.map((q) => ({ name: q.name, at: text ? q.at / text.length : 0, fired: false })), ho = /\bho[,.!]? ho[,.!]? ho\b/i.exec(text)
    if (ho) c.push({ name: 'chuckle', at: ho.index / text.length, fired: false })
    this.segs[i] = { skip: 0, awake: false, text, cues: c, parts: [], len: 0, timing: { chars: [], start: [], end: [] }, track: [], ended: false, wait: [] }
  }
  sound(i: number, f: Float32Array, t?: Timing) {
    const s = this.segs[i]; if (!s || this.stopped) return
    if (t?.chars.length) { s.timing.chars.push(...t.chars); s.timing.start.push(...t.start); s.timing.end.push(...t.end) }
    // he answers the moment there is a voice to hear; silence between his sentences is kept, because it sounds natural
    if (!s.awake && f.length) { if (this.segs.some((x) => x && x !== s && x.awake)) s.awake = true; else { const k = hush(f); s.skip += k / RATE; s.awake = k < f.length; f = f.subarray(k) } }
    if (f.length) { s.wait.push(f); s.len += f.length / RATE } this.pump()
  }
  /** Add a ready-made line after whatever he has said so far. */
  append(t: Take, cues: Cue[]) { this.segs = this.segs.filter(Boolean); for (const x of this.segs) x.ended = true; const i = this.segs.length; this.seg(i, t.text, cues); this.take(i, t) }
  take(i: number, t: Take) { this.sound(i, pcm(t.audio), t.timing); this.end(i) }
  end(i: number) { if (this.segs[i]) this.segs[i].ended = true; this.pump() }
  close() { this.closed = true; this.segs = Array.from(this.segs, (s) => s ?? { skip: 0, awake: false, text: '', cues: [], parts: [], len: 0, timing: { chars: [], start: [], end: [] }, track: [], ended: true, wait: [] }); for (const s of this.segs) s.ended = true; this.pump() }
  /** Keep quiet a little longer, if he has not begun. */
  hold() { if (!this.started) this.held = true }
  release() { if (this.held) { this.held = false; this.pump() } }
  /** His first words are written, so their sound is a moment away. */
  get coming() { return this.segs.some((s) => !!s?.text) }
  /** He has another sentence to say after this one. */
  get more() { return this.play < this.segs.length - 1 }
  get hasSound() { return this.segs.some((s) => s?.wait.length || s?.parts.length) }

  /** Put whatever has arrived onto the timeline, in order, without gaps. */
  private pump() {
    if (this.held || this.stopped) return
    const now = this.snd.ctx.currentTime
    for (; this.ch < this.segs.length; this.ch++) {
      const s = this.segs[this.ch]; if (!s) return
      while (s.wait.length) {
        const f = s.wait.shift()!, d = f.length / RATE, at = Math.max(this.free + (s.parts.length ? 0 : this.started ? 0.12 : 0), now + (s.parts.length ? 0.03 : 0.05))
        const from = s.parts.at(-1); s.parts.push({ s: from ? from.s + from.d : s.skip, d, at }); this.free = at + d
        const n = this.snd.piece(f, at, this.node); this.src.push(n); n.onended = () => { this.src = this.src.filter((x) => x !== n) }
        if (!this.started) { this.started = true; this.on.start() }
      }
      if (s.parts.length) this.retime()
      if (!s.ended) return
    }
  }
  private when(s: Seg, t: number) { let p = s.parts[0]; for (const q of s.parts) if (q.s <= t) p = q; return p.at + Math.max(p === s.parts[0] ? 0 : -1, t - p.s) }
  private retime() { const s = this.segs[this.ch]; if (s.timing.chars.length) { const T = s.timing; s.track = visemes({ chars: T.chars, start: T.start.map((x) => this.when(s, x)), end: T.end.map((x) => this.when(s, x)) }) } this.track = this.segs.slice(0, this.ch + 1).flatMap((x) => x.track); this.on.track(this.track) }

  /** Called every frame: fires gestures on the words they belong to. */
  update() {
    if (this.stopped || this.finished) return
    this.pump(); const now = this.snd.now
    for (; this.play < this.segs.length; this.play++) {
      const s = this.segs[this.play]; if (!s) return
      const n = s.timing.chars.length, t0 = s.parts[0]?.at, silent = s.ended && !s.parts.length
      if (this.held || (t0 === undefined && !silent) || (t0 !== undefined && now < t0 - 0.22)) return
      if (s.text && !s.said) { s.said = true; this.spoken += ' ' + s.text; this.on.words(s.text) }
      for (const c of s.cues) if (!c.fired) { const k = Math.min(n - 1, Math.floor(c.at * n)), at = silent ? now : c.at === 0 ? t0! - 0.2 : c.at * n < n - 0.5 || s.ended ? (n ? this.when(s, s.timing.start[k]) - 0.12 : t0! + c.at * s.len) : Infinity; if (now >= at) { c.fired = true; this.on.cue(c.name) } }
      const e = s.parts.at(-1); if (!s.ended || (e && now < e.at + e.d)) return
      for (const c of s.cues) if (!c.fired) { c.fired = true; this.on.cue(c.name) }
    }
    if (this.closed) this.finished = true
  }
  stop(fade = 0.14) { if (this.stopped) return; this.stopped = true; const t = this.snd.ctx.currentTime; this.node.gain.setValueAtTime(1, t); this.node.gain.linearRampToValueAtTime(0, t + fade); setTimeout(() => { for (const s of this.src) try { s.stop() } catch { /* already over */ } this.node.disconnect() }, fade * 1000 + 60) }
}
