import type { Performance as Actor } from '../santa/performance.ts'
import { Utterance, type Sound } from './audio.ts'
import { Ears } from './ears.ts'
import { call, NetError, pcm, say, type Take } from './net.ts'

export interface Ticket { token: string; minutes: number; ears: string | null; hello: string }
export type Heard = { kind: 'said' | 'babble' | 'quiet' | 'note' | 'ending'; text?: string }
export interface Events { words(who: 'santa' | 'child', text: string): void; name(n: string): void; ended(why: 'bye' | 'budget' | 'trouble'): void; hearing(ok: boolean): void; timing(ms: Record<string, number>): void }

const clean = (s: string) => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}' ]/gu, ' ').split(/\s+/).filter(Boolean)
interface Turn { abort: AbortController; u: Utterance; heard?: Heard; done: boolean; at: number; spec: boolean; hm: Utterance | null }

/** The back-and-forth of the call: who is speaking, who is listening, and never leaving dead air. */
export class Talk {
  private turn: Turn | null = null; private ears: Ears; private takes = new Map<string, Take>(); private ticket: Ticket | null = null; private live = false; private recent = ''; private bye = false; private quiets = 0; private since = 0; private started = 0; private pending = ''; private closing = false; private fails = 0; private over = false; private last = 0; private cutAt = 0; private heardAt = 0; private aside: Utterance | null = null; private hms = 0
  constructor(private actor: Actor, private snd: Sound, private on: Events) {
    this.ears = new Ears(snd.ctx, { partial: (t) => this.partial(t), eager: (t) => this.eager(t), resumed: () => this.resumed(), final: (t) => this.final(t), state: (ok) => on.hearing(ok) })
    actor.onSound = (s) => snd.foley(s)
  }
  get speaking() { return !!this.turn?.u.started && !this.turn.u.finished && !this.turn.u.stopped }
  get listening() { return this.live && !this.turn }
  setMuted(m: boolean) { this.ears.muted = m; if (m) this.ears.level = 0 }
  load(takes: Take[]) { for (const t of takes) if (t.audio) this.takes.set(t.id, t) }

  /** Fetch his greeting while the phone is still ringing, so he speaks the moment she answers. */
  prepare(t: Ticket) { this.ticket = t; this.begin({ hello: t.hello }, undefined, true) }
  async answer(stream: MediaStream | null, names: string[]) {
    this.live = true; this.started = this.since = performance.now(); this.actor.stop(); this.actor.mood = 'excited'; this.actor.play('wave')
    const ho = this.pick('ho'); if (ho) this.interject(ho); else this.turn?.u.release()
    if (stream?.getAudioTracks().length) await this.ears.open(stream, this.ticket!.ears, this.ticket!.token, ['Santa', 'Rudolph', 'reindeer', 'presents', 'cookies', 'cocoa', ...names].slice(0, 20)).catch(() => this.on.hearing(false)); else this.on.hearing(false)
  }
  private pick(kind: string) { const a = [...this.takes.values()].filter((t) => t.id.startsWith(kind)); return a.length ? a[(Math.random() * a.length) | 0] : undefined }
  /** A short sound of his own while the real answer is on its way. */
  private interject(t: Take) {
    const u = new Utterance(this.snd, false, { cue: (n) => this.cue(n), start: () => {}, track: (m) => { this.actor.mode = 'speaking'; this.actor.speak(m, () => this.snd.now) }, words: (w) => { this.recent = (this.recent + ' ' + w).slice(-400) } })
    u.seg(0, t.text, []); u.take(0, t); u.close(); this.aside = u
  }
  private cue(n: string) { if (n === 'chuckle') this.actor.chuckle(1.9); else if (n === 'elf') { this.actor.elves.summon(); this.actor.play('elf') } else this.actor.play(n) }

  send(h: Heard) { if (this.over) return; const was = this.turn; if (was) this.cut(was); if (h.kind !== 'quiet') this.quiets = 0; if (h.text && h.kind === 'said') this.on.words('child', h.text); this.begin({ heard: h, interrupted: !!was }, h, false) }
  private begin(body: Record<string, unknown>, heard: Heard | undefined, held: boolean) {
    const abort = new AbortController(), t: Turn = { abort, done: false, at: performance.now(), heard, spec: held, hm: null, u: null as any }
    t.u = new Utterance(this.snd, held || !!this.aside, {
      cue: (n) => this.cue(n), start: () => { this.fails = 0 }, track: (m) => { if (this.turn === t) { this.actor.mode = 'speaking'; this.actor.speak(m, () => this.snd.now) } },
      words: (w) => { this.recent = (this.recent + ' ' + w).slice(-400); this.on.words('santa', w) },
    })
    this.turn = t; this.ears.voiced = 0; if (this.live) this.actor.mode = 'thinking'; void this.stream(t, { token: this.ticket!.token, takes: this.takes.has('ho1'), ...body })
  }
  private async stream(t: Turn, body: unknown) {
    let why = ''
    try {
      for await (const l of say(body, t.abort.signal)) {
        if (this.turn !== t) return
        if (l.t === 'seg') { t.u.seg(l.i, l.text, l.cues); const ho = l.take && this.pick('ho'); if (ho) t.u.take(l.i, ho) }
        else if (l.t === 'pcm') t.u.sound(l.i, pcm(l.a), l.c ? { chars: l.c, start: l.s!, end: l.e! } : undefined)
        else if (l.t === 'end') t.u.end(l.i)
        else if (l.t === 'name') this.on.name(l.name)
        else if (l.t === 'bye') this.bye = true
        else if (l.t === 'over') why = l.why
        else if (l.t === 'done') this.on.timing(l.ms)
      }
    } catch (e) { if (t.abort.signal.aborted) return; why = e instanceof NetError && (e.code === 'call_over' || e.code === 'locked') ? 'ended' : 'error' }
    if (this.turn !== t) return
    if (why === 'budget' || why === 'ended') { this.last = 1; this.say('bye', t) } else if (why === 'error' && !t.u.hasSound) { if (++this.fails >= 3) { this.last = 1; this.say('bye', t) } else this.say('snow', t) }
    t.done = true; t.u.close()
  }
  private say(id: string, t: Turn) { const k = this.takes.get(id); if (k) t.u.append(k, [{ name: id === 'bye' ? 'kiss' : 'look_around', at: 0 }]) }
  private cut(t: Turn, tell = true) { t.abort.abort(); t.u.stop(); this.aside?.stop(); this.aside = null; if (this.turn === t) this.turn = null; this.actor.hush(); this.cutAt = performance.now(); if (tell && this.ticket) void call('hush', { token: this.ticket.token }).catch(() => {}) }

  /** His own voice coming back through the microphone is not the child talking. */
  private echo(t: string) { const w = clean(t); if (!w.length) return true; const said = new Set(clean(this.recent)); return (this.speaking || !!this.aside || performance.now() - this.since < 1200) && w.filter((x) => said.has(x)).length / w.length >= 0.6 }
  private partial(t: string) {
    if (!this.live || this.over || this.echo(t)) return
    this.heardAt = performance.now(); this.quiets = 0
    if (this.speaking && clean(t).length >= 3 && this.ears.voiced > 0.6 && !this.bye) { this.cut(this.turn!); this.actor.mode = 'listening' }
  }
  private eager(t: string) { if (!this.live || this.over || this.turn || this.echo(t) || this.closing) return; this.begin({ heard: { kind: 'said', text: t } }, { kind: 'said', text: t }, true) }
  private resumed() { const t = this.turn; if (t?.spec && t.heard && !t.u.started) { this.cut(t); this.actor.mode = 'listening' } }
  private final(t: string) {
    if (!this.live || this.over || this.echo(t)) return
    this.heardAt = performance.now(); const cur = this.turn
    if (cur?.spec && cur.heard) { if (clean(cur.heard.text!).join(' ') === clean(t).join(' ')) { cur.spec = false; this.quiets = 0; this.on.words('child', t); cur.u.release(); return } this.send({ kind: 'said', text: t }); return }
    if (this.speaking) { this.pending = (this.pending + ' ' + t).trim().slice(-300); return }
    // still thinking: fold the new words into the same thought
    if (cur && cur.heard?.kind === 'said') { this.send({ kind: 'said', text: `${cur.heard.text} ${t}` }); return }
    if (cur && !cur.heard) { this.pending = t; return }
    this.send({ kind: 'said', text: t })
  }

  hurry() { if (!this.closing && !this.over) { this.closing = true; this.send({ kind: 'ending' }) } }
  update(visible: boolean) {
    const now = performance.now(), a = this.actor; a.childVoice = this.speaking ? 0 : this.ears.level; a.voice = this.speaking || this.aside ? this.snd.level : 0
    if (this.aside) { this.aside.update(); if (this.aside.finished) { this.aside = null; this.turn?.u.release(); if (!this.turn?.u.started) { a.hush(); a.mode = this.turn ? 'thinking' : 'listening' } } }
    const t = this.turn; if (!this.live) return
    if (t) {
      t.u.update(); const wait = now - t.at
      if (t.spec && t.heard && wait > 900) { t.spec = false; this.on.words('child', t.heard.text!); t.u.release() }
      // thinking out loud beats silence
      if (!t.u.started && !t.hm && !this.aside && t.heard && !t.spec && wait > 1100 && t.heard.kind !== 'quiet') { const k = this.pick('hm'); if (k && this.hms++ % 3 !== 2) { this.interject(k); t.hm = this.aside } }
      if (t.u.finished) {
        this.turn = null; a.hush(); a.mode = 'listening'; if (['surprised', 'curious', 'thinking', 'sleepy'].includes(a.mood)) a.mood = 'happy'; this.since = now; this.ears.voiced = 0
        if (this.bye || this.last) { this.over = true; a.play('wave'); setTimeout(() => this.on.ended(this.bye ? 'bye' : this.fails >= 3 ? 'trouble' : 'budget'), 1900); return }
        if (this.pending) { const p = this.pending; this.pending = ''; this.send({ kind: 'said', text: p }) }
      }
      return
    }
    if (this.over || !visible) { this.since = now; return }
    if (!this.closing && now - this.started > (this.ticket!.minutes * 60 - 50) * 1000) { this.hurry(); return }
    // happy babble with no words in it still deserves an answer
    if (this.ears.voiced > 0.9 && this.ears.silent > 1.7 && now - this.heardAt > 2500 && now - this.cutAt > 1500) { this.send({ kind: 'babble' }); return }
    if (this.ears.level > 0.08) this.since = now
    const wait = [9000, 14000, 22000][this.quiets]; if (wait && now - this.since > wait) { this.quiets++; this.send({ kind: 'quiet' }) }
  }
  hangUp() { this.over = true; this.live = false; if (this.turn) this.cut(this.turn); this.aside?.stop(); this.aside = null; this.ears.close(); this.actor.hush(); this.actor.mode = 'idle'; this.actor.onSound = undefined }
}
