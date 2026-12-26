import type { Performance as Actor } from '../santa/performance.ts'
import { Utterance, type Sound } from './audio.ts'
import { dangling, Ears } from './ears.ts'
import { call, NetError, pcm, say, type Take } from './net.ts'
import { tender } from '../../server/tender.ts'
import { DANCED, SHOWS } from './shows.ts'

export interface Ticket { token: string; minutes: number; ears: string | null; hello: string }
export type Heard = { kind: 'said' | 'babble' | 'quiet' | 'note' | 'ending'; text?: string }
/** Most of these words, in his order and close together. Loose words are not enough, or "hello Santa" would pass for an echo of his own hello. */
export function repeats(his: string[], heard: string[]) {
  const span = heard.length + (heard.length > 4 ? 2 : heard.length > 2 ? 1 : 0)
  for (let i = 0; i < his.length; i++) {
    let row = new Array(span + 1).fill(0); const near = his.slice(i, i + span)
    for (const x of heard) { const next = [0]; for (let k = 0; k < span; k++) next.push(near[k] === x ? row[k] + 1 : Math.max(row[k + 1], next[k])); row = next }
    if (row[span] / heard.length >= 0.6) return true
  }
  return false
}
/** What is left of the words once Santa's own, picked up from the speaker, are taken out: runs of three or more in his order, and the scraps right next to them. */
export function without(his: string[], text: string) {
  const parts = text.split(/\s+/).filter((x) => clean(x).length), h = parts.map((x) => clean(x).join(' ')), mine = h.map(() => false), at = (i: number, n: number) => { for (let k = 0; k + n <= his.length; k++) { let j = 0; while (j < n && his[k + j] === h[i + j]) j++; if (j === n) return true } return false }
  for (let i = 0; i < h.length; i++) { let n = 0; while (i + n < h.length && at(i, n + 1)) n++; if (n >= 3) for (let j = 0; j < n; j++) mine[i + j] = true }
  if (!mine.some(Boolean)) return { rest: text, own: 0 }
  for (let i = 0; i < h.length;) { if (mine[i]) { i++; continue } let j = i; while (j < h.length && !mine[j]) j++; if (j - i <= 2 && h.slice(i, j).every((x) => his.includes(x))) mine.fill(true, i, j); i = j }
  return { rest: parts.filter((_, i) => !mine[i]).join(' '), own: mine.filter(Boolean).length }
}
export interface Events { see?(): string | undefined; words(who: 'santa' | 'child', text: string): void; name(n: string): void; ended(why: 'bye' | 'budget' | 'trouble'): void; hearing(ok: boolean): void; timing(ms: Record<string, number>): void }

const clean = (s: string) => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}' ]/gu, ' ').split(/\s+/).filter(Boolean)
const same = (a: string, b: string) => clean(a).join(' ') === clean(b).join(' ')
const NOW = /\b(santa|stop|no more|enough|quiet|shh+|too loud|all done|help)\b/i
/** Words that are surely for him, however far away. */
const HIS = /\b(santa|claus|rudolph|reindeers?|el(?:f|ves)|north pole|ho ho)\b/i
/** Nothing but a hello, which his own hello answers. */
const HI = /^[^\p{L}]*(?:(?:hi+|hiya|hello+|hey+|santa|claus|merry|happy|christmas|ho|to|you|there|good|morning|afternoon|evening)\b[^\p{L}]*)+$/iu
interface Turn {
  abort: AbortController; u: Utterance; heard?: Heard; body: Record<string, unknown>; done: boolean; at: number; /** when the server last said anything */ fresh: number
  /** started on a guess that she has finished talking; silent until that is certain */ spec: boolean; hm: Utterance | null; /** how often her words were added to this same thought, and since when */ folds: number; first: number; /** the camera still that went along */ see?: string
}

/** The back-and-forth of the call: who is speaking, who is listening, and never leaving dead air. */
export class Talk {
  private turn: Turn | null = null; private ears: Ears; private takes = new Map<string, Take>(); private ticket: Ticket | null = null; private live = false; private over = false; private started = 0
  /** a still that was taken for an answer he never gave: it goes with the next one */ private unseen: string | undefined
  private recent = ''; private stoppedAt = 0; private heardAt = 0; private cutAt = 0; private since = 0; private quiets = 0; private babbled = 0; private pending = ''; /** her words that he is already answering, before their final spelling arrived */ private owed = ''
  private bye = false; private closing = false; private last = 0; private fails = 0; private hellos = 0; private unsettled = false; private aside: Utterance | null = null
  /** the speaker can be heard in the microphone, so he does not listen while he talks */ private leaky = false; private wiped = true; /** since when somebody has been waiting for an answer, and talking without a pause */ private wanted = 0; private talking = 0; private latest = ''; private barged = -1e9; private filled = -1e9;
  constructor(private actor: Actor, private snd: Sound, private on: Events) {
    this.ears = new Ears(snd.ctx, { partial: (t) => this.partial(t), eager: (t) => this.eager(t), resumed: () => this.resumed(), final: (t) => this.final(t), state: (ok) => on.hearing(ok) })
    actor.onSound = (s) => snd.foley(s)
  }
  get speaking() { return !!this.turn?.u.started && !this.turn.u.finished && !this.turn.u.stopped }
  get listening() { return this.live && !this.turn }
  /** a new microphone after the old one went away */ relisten(s: MediaStream) { this.ears.swap(s) }
  setMuted(m: boolean) { this.ears.muted = m; if (m) this.ears.level = 0 }
  load(takes: Take[]) { for (const t of takes) if (t.audio) this.takes.set(t.id, t) }

  /** Fetch his greeting while the phone is still ringing, so he speaks the moment she answers. */
  prepare(t: Ticket) { this.ticket = t; this.begin({ hello: t.hello }, undefined, true) }
  /** Learn how loud the room is while the phone is still ringing. */
  tune(stream: MediaStream | null) { if (stream?.getAudioTracks().length) void this.ears.tune(stream).catch(() => {}) }
  async answer(stream: MediaStream | null, names: string[]) {
    this.live = true; this.started = this.since = performance.now(); this.actor.stop(); this.actor.mood = 'excited'; this.actor.play('wave')
    const ho = this.pick('ho'); if (ho) this.interject(ho); else this.free(this.turn)
    if (stream?.getAudioTracks().length) await this.ears.open(stream, this.ticket!.ears, this.ticket!.token, ['Santa', 'Rudolph', 'reindeer', 'presents', 'cookies', 'cocoa', ...names].slice(0, 20)).catch(() => this.on.hearing(false)); else this.on.hearing(false)
  }
  private lastPick = ''
  private pick(kind: string) { const a = [...this.takes.values()].filter((t) => t.id.startsWith(kind) && (kind !== 'hm' || t.id !== this.lastPick)); return a.length ? a[(Math.random() * a.length) | 0] : undefined }
  /** A short sound of his own while the real answer is on its way. */
  private interject(t: Take) {
    const u = new Utterance(this.snd, false, { cue: (n) => this.cue(n), start: () => {}, track: (m) => { this.actor.mode = 'speaking'; this.actor.speak(m, () => this.snd.now) }, words: (w) => { this.recent = (this.recent + ' ' + w).slice(-400) } })
    u.seg(0, t.text, []); u.take(0, t); u.close(); this.aside = u
  }
  /** The elves sing, a duck quacks or the dance begins when he has finished his sentence: under his voice it would be lost. */
  private next: { turn: Turn | null; name: string } | null = null; private shown = ''
  private show(name: string) {
    this.next = null; const me = this.cutAt, s = SHOWS[name]
    void this.snd.show(s.file, () => this.live && !this.over && this.cutAt === me && !this.turn).then((ok) => { if (!ok || !this.live) return; this.shown = name; this.recent = `${this.recent} ${s.heard}`.slice(-400); this.actor.play(s.clip); if (s.caption) this.on.words('santa', s.caption) })
  }
  /** "Santa says" goes on by itself: while they are busy clapping, nobody says a word. How many rounds so far. */
  private rounds = 0
  private cue(n: string) { if (n in SHOWS) { if (this.next?.turn !== this.turn || this.next?.name !== 'freeze_dance') this.next = { turn: this.turn, name: n }; void this.snd.learn(SHOWS[n].file) } else if (n === 'chuckle') this.actor.chuckle(1.9); else if (n === 'elf') { this.actor.elves.summon(); this.actor.play('elf') } else this.actor.play(n) }

  /** Nothing of his is playing over it, and we are sure she has finished: let him speak. */
  private free(t: Turn | null) { if (t && !this.aside && !(t.spec && t.heard)) t.u.release() }
  send(h: Heard, folds = 0, first = performance.now()) {
    if (this.over || (this.closing && h.kind !== 'ending')) return
    const was = this.turn; if (was) this.cut(was, false); if (h.kind !== 'quiet') this.quiets = 0; if (h.text && h.kind === 'said') this.on.words('child', h.text); this.begin({ heard: h }, h, false, folds, first)
  }
  private begin(body: Record<string, unknown>, heard: Heard | undefined, held: boolean, folds = 0, first = performance.now()) {
    if (this.snd.singing) this.actor.endShow(); this.snd.stopShow(); this.shown = ''; const now = performance.now(), t: Turn = { abort: new AbortController(), done: false, at: now, fresh: now, heard, body, spec: held, hm: null, folds, first, u: null as any }
    t.u = new Utterance(this.snd, held || !!this.aside, {
      cue: (n) => this.cue(n), start: () => {}, track: (m) => { if (this.turn === t) { this.actor.mode = 'speaking'; this.actor.speak(m, () => this.snd.now) } },
      words: (w) => { this.recent = (this.recent + ' ' + w).slice(-400); this.on.words('santa', w) },
    })
    // if an earlier answer may still be running up there, this one also tells it to stop
    const interrupted = this.unsettled; this.unsettled = true; this.owed = ''
    this.turn = t; this.ears.voiced = 0; this.talking = 0; if (held && heard) this.wanted ||= now; if (this.live) this.actor.mode = 'thinking'; if (heard && heard.kind !== 'note' && heard.kind !== 'ending') { t.see = this.on.see?.() ?? this.unseen; this.unseen = undefined } void this.stream(t, { token: this.ticket!.token, takes: !!this.pick('ho'), interrupted, ...body, see: t.see })
  }
  private async stream(t: Turn, body: unknown) {
    let why = '', wordy = false
    try {
      for await (const l of say(body, t.abort.signal)) {
        if (this.turn !== t) return
        t.fresh = performance.now()
        if (l.t === 'seg') { if (l.text) wordy = true; t.u.seg(l.i, l.text, l.cues); const ho = l.take && this.pick('ho'); if (ho) { this.fails = 0; t.u.take(l.i, ho) } }
        else if (l.t === 'pcm') { if (l.a) this.fails = 0; t.u.sound(l.i, pcm(l.a), l.c ? { chars: l.c, start: l.s!, end: l.e! } : undefined) }
        else if (l.t === 'end') t.u.end(l.i)
        else if (l.t === 'name') this.on.name(l.name)
        else if (l.t === 'bye') this.bye = true
        else if (l.t === 'over') why = l.why
        else if (l.t === 'done') { if (!why) this.unsettled = false; this.on.timing(l.ms) }
      }
    } catch (e) { if (t.abort.signal.aborted) return; why = e instanceof NetError && (e.code === 'call_over' || e.code === 'locked') ? 'ended' : 'error' }
    if (this.turn === t) this.settle(t, why || (wordy && !t.u.hasSound ? 'error' : ''))
  }
  /** The server has said all it will for this turn. If he was left without a voice, cover for him. */
  private settle(t: Turn, why: string) {
    if (t.done) return
    const silent = !t.u.hasSound, parting = this.bye || t.heard?.kind === 'ending'
    // his hello carries her name and presents, so it is worth asking for again
    if (why === 'error' && silent && t.body.hello && this.hellos++ < 2) { t.u.stop(); t.fresh = performance.now(); setTimeout(() => { if (this.turn === t && !this.over) this.begin(t.body, undefined, !this.live) }, 400); return }
    t.done = true
    if (why === 'budget' || why === 'ended') { this.last = 1; this.say('bye', t) }
    else if (why === 'error' && silent) { if (parting || ++this.fails >= 3) { this.last = 1; this.say('bye', t) } else this.say('snow', t) }
    if (parting) this.last = 1
    t.u.close()
  }
  private say(id: string, t: Turn) { const k = this.takes.get(id); if (k) t.u.append(k, [{ name: id === 'bye' ? 'wave' : 'look_around', at: 0 }]) }
  /** Stop him. If the server is still working on his answer, `tell` it now, unless new words follow at once and carry the news themselves. */
  private cut(t: Turn, tell = true) { if (t.see && !t.u.started) this.unseen = t.see; t.abort.abort(); t.u.stop(); this.aside?.stop(); this.aside = null; if (this.turn === t) this.turn = null; this.next = null; this.pending = ''; this.actor.hush(); this.cutAt = performance.now(); if (tell && this.unsettled && this.ticket) void call('hush', { token: this.ticket.token }).catch(() => {}) }

  /** His own voice coming back through the microphone is not the child talking. Once he has stopped, a voice in the room means it is really her; while he talks, a voice louder than his echo does. */
  private echo(t: string) {
    const w = clean(t); if (!w.length) return true
    if (!this.fromHim) return false
    if (!this.snd.singing && performance.now() - this.ears.over < 2500) return !without(clean(this.recent), t).rest
    if (w.length < 3 && (this.speaking || this.aside || this.snd.jingling)) return !HIS.test(t) || !without(clean(this.recent), t).rest // too short to tell, unless it is about him and not from him
    const e = repeats(clean(this.recent), w.slice(-14)); if (e && w.length >= 3 && !this.snd.singing) this.leaky = true; return e
  }
  /** He is making the sound himself, or was a moment ago and nobody has spoken since. */
  private get fromHim() { return this.speaking || !!this.aside || this.snd.singing || this.snd.jingling || (performance.now() - this.stoppedAt < 3000 && this.ears.voiced < 0.2) }
  /** Her words alone: without his own, and only the latest when the room never stops talking. */
  private hers(t: string) {
    const { rest, own } = without(clean(this.recent), t); if (own && this.fromHim && !this.snd.singing) this.leaky = true
    const w = (own && (rest || this.fromHim) ? rest : t).split(/\s+/); return w.slice(-30).join(' ').trim()
  }
  /** Stop waiting for a pause: answer what we have. */
  private commit(t: Turn) { t.spec = false; this.owed = t.heard!.text!; this.on.words('child', this.owed); this.free(t); this.ears.flush() }
  /** Half a sentence ("I got a…"), kept until the rest arrives or she has clearly stopped. */
  private half = ''; private halfAt = 0; private halfSince = 0
  private whole(t: string) { return this.half && performance.now() - this.halfAt < 5000 ? `${this.half.replace(/[\s.,…–—-]+$/, '')} ${t}` : t }
  /** People talking to each other at a party: too far away, and nothing about him in it. */
  private stray(t: string) { return !this.ears.near && !HIS.test(t) }
  /** Somebody is talking straight to him while he talks: louder than his own echo and than the party, and more than a stray word. */
  private direct(t: string) { const now = performance.now(); return !this.bye && !this.greeted(t) && now - this.ears.over < 2000 && now - this.barged > 3000 && (clean(t).length > 1 || NOW.test(t)) }
  /** She says hello while he is still saying his: the rest of it is his answer. */
  private greeted(t: string) { const u = this.turn; return !!u?.body.hello && (!u.u.started || u.u.more) && HI.test(t) }
  private get deaf() { return !this.live || this.over || this.closing }
  private partial(t: string) {
    if (this.deaf || this.snd.singing || this.echo(t) || !(t = this.hers(t)) || this.stray(t)) return
    const now = performance.now(); this.heardAt = now; this.quiets = 0; this.latest = t; if (!this.turn) this.talking ||= now
    if (this.speaking && this.direct(t)) { this.barged = now; this.cut(this.turn!); this.actor.mode = 'listening' }
  }
  private eager(t: string) { if (this.deaf || this.snd.singing || this.turn || this.echo(t) || !(t = this.hers(t)) || this.stray(t)) return; t = this.whole(t); this.begin({ heard: { kind: 'said', text: t } }, { kind: 'said', text: t }, true) }
  private resumed() { const t = this.turn; if (!t?.spec || !t.heard || t.u.started) return; if (this.wanted && performance.now() - this.wanted > 2500) { this.commit(t); return } this.cut(t); this.actor.mode = 'listening' }
  private final(t: string) {
    if (this.deaf || this.echo(t) || !(t = this.hers(t)) || (this.stray(t) && !(this.turn?.spec && this.turn.heard) && !this.owed)) return
    // the song goes on through small talk, which gets its answer afterwards. Whoever needs him gets him now
    if (this.snd.singing && !this.turn && !(NOW.test(t) && this.ears.near) && !tender(t)) { this.pending = `${this.pending} ${t}`.trim().slice(-300); return }
    if (this.greeted(t)) return
    const now = performance.now(), cur = this.turn, owed = this.owed; this.heardAt = now; this.owed = ''; t = this.whole(t)
    // little ones stop in the middle of a sentence: give her a moment to find the rest
    if (!owed && dangling(t) && (!cur || (cur.spec && cur.heard && !cur.u.started)) && (!this.half || now - this.halfSince < 4000)) { if (cur) this.cut(cur); if (!this.half) this.halfSince = now; this.half = t; this.halfAt = now; this.actor.mode = 'listening'; return }
    this.half = ''; this.ears.spend()
    if (cur?.spec && cur.heard) { if (same(cur.heard.text!, t)) { cur.spec = false; this.quiets = 0; this.on.words('child', t); this.free(cur); return } this.send({ kind: 'said', text: t }, cur.folds, cur.first); return }
    if (owed && (same(owed, t) || repeats(clean(owed), clean(t)))) return // he is already answering this
    // somebody at the phone may interrupt him. Anything else waits until he has finished his sentence
    if (this.speaking && this.direct(t)) { this.send({ kind: 'said', text: t }); return }
    if (this.speaking) { this.pending = `${this.pending} ${t}`.trim().slice(-300); return }
    if (cur?.heard?.kind === 'said') {
      // still thinking: fold the new words into the same thought, but not forever, or a slow talker would never get an answer
      const all = clean(t).join(' ').startsWith(clean(cur.heard.text!).join(' ')) ? t : `${cur.heard.text} ${t}`
      if (cur.folds < 2 && now - cur.first < 2500) this.send({ kind: 'said', text: all }, cur.folds + 1, cur.first); else this.pending = `${this.pending} ${t}`.trim().slice(-300)
      return
    }
    if (cur) { this.pending = `${this.pending} ${t}`.trim().slice(-300); return }
    this.send({ kind: 'said', text: t })
  }

  /** Say goodbye and end. Once he has begun his goodbye, nothing replaces it. */
  hurry() { if (this.over || this.turn?.heard?.kind === 'ending') return; this.closing = true; this.send({ kind: 'ending' }) }
  update(visible: boolean) {
    const now = performance.now(), a = this.actor; a.childVoice = this.speaking ? 0 : this.ears.level; a.voice = this.speaking || this.aside ? this.snd.level : 0; a.frozen = this.snd.frozen; a.tune = this.snd.beat
    if (this.aside) { this.aside.update(); if (this.aside.finished) { this.aside = null; this.stoppedAt = now; this.wiped = false; this.free(this.turn); if (!this.turn?.u.started) { a.hush(); a.mode = this.turn ? 'thinking' : 'listening' } } }
    this.ears.his = this.snd.loud; this.ears.guard = this.leaky && !this.snd.singing && (this.speaking || !!this.aside || now - this.stoppedAt < 300)
    if (!this.wiped && now - this.stoppedAt > 250) { this.wiped = true; this.ears.voiced = 0 } // the last of his own voice
    const t = this.turn; if (!this.live) return
    if (t) {
      t.u.update(); const wait = now - Math.max(t.at, this.started)
      if (t.spec && t.heard && wait > 900) this.commit(t)
      // a small sound beats a long silence. Rarely: his real answer is nearly always on its way, and the same little word again and again is worse
      if (!t.u.started && !t.hm && !this.aside && t.heard && !t.spec && !t.u.coming && wait > 2000 && now - this.filled > 45_000 && t.heard.kind === 'said' && !tender(t.heard.text)) { const k = this.pick('hm'); if (k) { this.filled = now; this.lastPick = k.id; t.u.hold(); this.interject(k); t.hm = this.aside } }
      if (!t.done && now - Math.max(t.fresh, this.started) > 9000) { t.abort.abort(); this.unsettled = true; this.settle(t, 'error') }
      if (this.turn === t && t.u.finished) {
        this.turn = null; a.hush(); a.mode = 'listening'; if (['surprised', 'curious', 'thinking', 'sleepy', 'excited'].includes(a.mood)) a.mood = 'happy'; this.since = this.stoppedAt = now; this.wiped = false; this.wanted = 0; this.ears.voiced = 0; this.rounds = /\bsanta says\b/i.test(t.u.spoken) ? this.rounds + 1 : 0
        if (this.bye || this.last) { this.over = true; a.play('wave'); setTimeout(() => { if (this.live) this.on.ended(this.bye || this.closing ? 'bye' : this.fails >= 3 ? 'trouble' : 'budget') }, 1900); return }
        if (this.next?.turn === t) this.show(this.next.name)
        else if (this.pending) { const p = this.pending; this.pending = ''; this.send({ kind: 'said', text: p }) }
      }
      return
    }
    if (this.snd.singing) { this.since = this.stoppedAt = now; this.ears.voiced = 0; this.talking = 0; this.wiped = false; return }
    if (this.shown) {
      const n = this.shown; this.shown = ''
      // whoever really needed him has been answered already; the rest was happy noise
      if (n === 'freeze_dance' && !this.over) { a.endShow(); this.pending = ''; this.send({ kind: 'note', text: DANCED }); return }
      if (this.pending) { const p = this.pending; this.pending = ''; this.send({ kind: 'said', text: p }); return }
    }
    if (this.over || !visible) { this.since = now; return }
    if (this.half && now - Math.max(this.halfAt, this.heardAt) > 1200) { const h = this.half; this.half = ''; this.send({ kind: 'said', text: h }); return } // that was all
    if (this.talking && now - this.talking > 8000 && now - this.heardAt < 1500 && this.latest) { this.wanted = now; const all = this.whole(this.latest); this.half = ''; this.begin({ heard: { kind: 'said', text: all } }, { kind: 'said', text: all }, true); this.commit(this.turn!); return } // a very long story
    if (this.talking && now - this.heardAt > 4000) this.talking = 0
    if (!this.closing && now - this.started > (this.ticket!.minutes * 60 - 50) * 1000) { this.hurry(); return }
    // happy babble or crying with no words in it still deserves an answer, even if the room never goes quiet
    const v = this.ears.voiced; if (now - this.heardAt > 2500 && now - this.cutAt > 1500 && now - this.babbled > 8000 && ((v > 0.9 && this.ears.silent > 1.7) || (v > 4 && now - this.babbled > 20_000))) { this.babbled = now; this.send({ kind: 'babble' }); return }
    if (this.rounds && this.rounds < 9 && now - Math.max(this.stoppedAt, this.heardAt) > 5000) { this.send({ kind: 'quiet' }); return }
    if (this.ears.level > 0.08) this.since = now
    const pause = [9000, 14000, 22000][this.quiets]; if (pause && now - this.since > pause) { this.quiets++; this.send({ kind: 'quiet' }) }
  }
  hangUp() { this.snd.stopShow(); this.actor.frozen = false; this.actor.endShow(); this.over = true; this.live = false; if (this.turn) this.cut(this.turn); this.aside?.stop(); this.aside = null; this.ears.close(); this.actor.hush(); this.actor.mode = 'idle'; this.actor.onSound = undefined }
}
