/** Splits Santa's streamed script into spoken segments, stage cues, and things to remember. */
export const CUES = new Set(['wave', 'laugh', 'big_laugh', 'point_up', 'clap', 'think', 'surprise', 'thumbs_up', 'peekaboo', 'nod', 'shake_head', 'listen', 'glasses', 'hat', 'yawn', 'dance', 'look_around', 'cocoa', 'cookie', 'wrap', 'bells', 'teddy', 'list', 'book', 'candy_cane', 'elf', 'rudolph', 'snow', 'carol', 'nose', 'reach', 'stomp', 'fly', 'freeze_dance', 'cow', 'pig', 'horse', 'sheep', 'duck', 'dog', 'cat', 'owl', 'happy', 'excited', 'gentle', 'curious', 'proud', 'surprised', 'sleepy', 'warm'])

export interface Cue { name: string; at: number }
export interface Segment { text: string; cues: Cue[] }
export interface Script { segments: Segment[]; name?: string; bye?: boolean }

/** "Wave, wave, wave!" sounds like a stage direction read aloud. Once is enough. */
const CHANT = /\b(wave|waving|clap|clapping|dance|dancing|jump|jumping|nod|laugh)\b(?:[,.!…]*\s+\1\b)+/gi, MOVES = /^(wave|waving|clap|clapping|dance|dancing|jump|jumping|nod|laugh)\b(?:[.!…]+\s*|$)/i

/** If he says that the elves are singing, they had better be: then the song plays even when he forgot to ask for it. */
const SINGING = /\b(?:elf|elves|pip|juniper|tumble|they)\b[^.!?]{0,30}\b(?:sing|sings|singing|carol|carols|caroling)\b|\b(?:hear|listen to|here comes?|hear comes?)\b[^.!?]{0,20}\b(?:singing|elves|song|choir|carol)\b|\b(?:elfos?|duendes?|lutins?|elfen|wichtel)\b[^.!?]{0,30}\b(?:cant|chant|sing)\p{L}*/iu, NOT_NOW = /\b(?:can|could|will|would|do|does|did|not|don't|love|loves|like|likes|want|always|last night|yesterday)\b[^.!?]{0,24}\bsing\b/i

/** The same for Rudolph: when Santa calls him in, he comes. */
const HIM = /\b(?:here comes|here is|here's|look,? it's|look who|say (?:hi|hello) to|come (?:on )?in|come here|come say hello)\b[^.!?]{0,24}\brudolph\b|\brudolph\b[^.!?]{0,12}\b(?:is here|come (?:on )?in|come here|come say hello)\b/i

/** And for the dance: once he has said how it goes, the music has to come. */
const DANCING = /\b(?:when|until|if|as soon as) the music (?:stops|is off|goes quiet)\b/i

const END = /(?<!\b(?:Mrs|Mr|Ms|Dr|St))[.!?…]+["'”’)]*\s+$/

export class StageParser {
  private raw = ''
  private text = ''
  private cues: Cue[] = []
  private first = true
  private last = ''
  private sang = false
  private came = false

  /** Feed streamed text; returns whatever became complete. */
  push(delta: string): Script {
    this.raw += delta
    const out: Script = { segments: [] }
    while (this.raw) {
      const i = this.raw.search(/[[*<{(]/)
      if (i < 0) { this.say(this.raw, out); this.raw = ''; break }
      if (i > 0) { this.say(this.raw.slice(0, i), out); this.raw = this.raw.slice(i) }
      // a whole <tag>…</tag> is the app's business, never speech
      const tag = /^<([a-z_]+)>/i.exec(this.raw)?.[1]
      if (tag) { const e = this.raw.indexOf(`</${tag}>`); if (e < 0) break; this.raw = this.raw.slice(e + tag.length + 3); continue }
      const close = { '[': ']', '*': '*', '<': '>', '{': '}', '(': ')' }[this.raw[0]]!, j = this.raw.indexOf(close, 1)
      if (j < 0) break // never spoken: wait for the other half
      if (this.raw[0] === '[') this.cue(this.raw.slice(1, j), out)
      this.raw = this.raw.slice(j + 1)
    }
    return out
  }

  end(): Script {
    const out: Script = { segments: [] }
    // a bracket that never closed: keep the cue, lose the stray mark, and never read a tag aloud
    for (let guard = 0; this.raw && guard < 50; guard++) {
      const c = /^\[\s*([a-z_]+)/i.exec(this.raw), rest = c ? this.raw.slice(c[0].length) : /^<\/?[a-z_]/i.test(this.raw) ? '' : this.raw.slice(1)
      if (c) this.cue(c[1], out)
      this.raw = ''; const more = this.push(rest); out.segments.push(...more.segments); out.name ??= more.name; out.bye ||= more.bye
    }
    this.flush(out); return out
  }

  private cue(body: string, out: Script) {
    const m = /^\s*name\s*:\s*([^\]]{1,40})$/i.exec(body)
    if (m) { const n = cleanName(m[1]); if (n) out.name = n; return }
    const c = body.trim().toLowerCase().replace(/[\s-]+/g, '_')
    if (c === 'bye') out.bye = true
    else if ((c === 'carol' || c === 'freeze_dance') && this.sang) return
    else if (CUES.has(c)) { if (c === 'carol' || c === 'freeze_dance') this.sang = true; if (c === 'rudolph') { if (this.came) return; this.came = true } this.cues.push({ name: c, at: this.text.length }) }
  }

  private say(s: string, out: Script) {
    for (const ch of s.replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F\u200D_#`~|]/gu, '').replace(/[\r\n]+/g, ' ').replace(/\s*[—–]\s*/g, ', ')) {
      if (ch === ' ' && (!this.text || this.text.endsWith(' '))) continue
      if (/[,.!?]/.test(ch) && this.text.endsWith(' ')) this.text = this.text.slice(0, -1)
      this.text += ch
      // the very first words go out at once so he starts speaking sooner; later ones are kept in natural breaths
      if (END.test(this.text) && (this.first || this.text.length > 24)) this.flush(out)
    }
  }

  private flush(out: Script) {
    let text = this.text.trim().replace(CHANT, '$1')
    const again = MOVES.exec(text)?.[1].toLowerCase(); if (again && again === this.last) text = text.slice(MOVES.exec(text)![0].length)
    if (text) this.last = /([a-z]+)[^a-z]*$/i.exec(text)?.[1].toLowerCase() ?? ''
    if (!this.sang && DANCING.test(text)) { this.sang = true; this.cues.push({ name: 'freeze_dance', at: text.length }) }
    if (!this.sang && SINGING.test(text) && !NOT_NOW.test(text)) { this.sang = true; this.cues.push({ name: 'carol', at: text.length }) }
    if (!this.came && HIM.test(text) && !NOT_NOW.test(text)) { this.came = true; this.cues.push({ name: 'rudolph', at: Math.max(0, text.search(/rudolph/i)) }) }
    if (/[\p{L}\p{N}]/u.test(text)) { out.segments.push({ text, cues: this.cues.map((c) => ({ name: c.name, at: Math.min(c.at, text.length) })) }); this.first = false }
    else if (this.cues.length) out.segments.push({ text: '', cues: this.cues.map((c) => ({ name: c.name, at: 0 })) })
    this.text = ''; this.cues = []
  }
}

/** A first name and nothing else. */
export function cleanName(s: unknown) {
  const n = String(s ?? '').normalize('NFC').replace(/[^\p{L}\p{M}' -]/gu, '').replace(/\s+/g, ' ').trim().split(' ')[0].slice(0, 24)
  return n ? n[0].toLocaleUpperCase() + n.slice(1) : ''
}
