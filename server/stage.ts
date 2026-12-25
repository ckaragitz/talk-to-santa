/** Splits Santa's streamed script into spoken segments, stage cues, and things to remember. */
export const CUES = new Set(['wave', 'laugh', 'big_laugh', 'point_up', 'clap', 'think', 'surprise', 'thumbs_up', 'peekaboo', 'nod', 'shake_head', 'listen', 'glasses', 'hat', 'yawn', 'dance', 'look_around', 'cocoa', 'cookie', 'wrap', 'bells', 'teddy', 'list', 'book', 'candy_cane', 'elf', 'happy', 'excited', 'gentle', 'curious', 'proud', 'surprised', 'sleepy', 'warm'])

export interface Cue { name: string; at: number }
export interface Segment { text: string; cues: Cue[] }
export interface Script { segments: Segment[]; name?: string; bye?: boolean }

/** "Wave, wave, wave!" sounds like a stage direction read aloud. Once is enough. */
const CHANT = /\b(wave|waving|clap|clapping|dance|dancing|jump|jumping|nod|laugh)\b(?:[,.!…]*\s+\1\b)+/gi, MOVES = /^(wave|waving|clap|clapping|dance|dancing|jump|jumping|nod|laugh)\b(?:[.!…]+\s*|$)/i

const END = /(?<!\b(?:Mrs|Mr|Ms|Dr|St))[.!?…]+["'”’)]*\s+$/

export class StageParser {
  private raw = ''
  private text = ''
  private cues: Cue[] = []
  private first = true
  private last = ''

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
    else if (CUES.has(c)) this.cues.push({ name: c, at: this.text.length })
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
