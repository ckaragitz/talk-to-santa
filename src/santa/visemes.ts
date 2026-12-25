/** Turns text with per-character timings into mouth shapes. */
export type Shape = Record<string, number>
export interface Mouth { t: number; s: Shape }
export interface Timing { chars: string[]; start: number[]; end: number[] }

const REST: Shape = {}
const V: Record<string, Shape> = {
  aa: { jawOpen: 0.42, mouthLowerDown: 0.35, mouthUpperUp: 0.18 }, eh: { jawOpen: 0.26, mouthStretch: 0.28, mouthLowerDown: 0.38, mouthUpperUp: 0.2 }, ih: { jawOpen: 0.15, mouthStretch: 0.36, mouthLowerDown: 0.34, mouthUpperUp: 0.16, mouthSmile: 0.12 },
  oh: { jawOpen: 0.34, mouthFunnel: 0.62, mouthPucker: 0.18 }, oo: { jawOpen: 0.14, mouthPucker: 0.78, mouthFunnel: 0.3 }, w: { jawOpen: 0.08, mouthPucker: 0.85 },
  mbp: { mouthClose: 0.12, mouthPress: 0.42, mouthRollLower: 0.34, mouthRollUpper: 0.26 }, fv: { jawOpen: 0.06, mouthRollLower: 0.72, mouthUpperUp: 0.32, mouthLowerDown: 0.05 },
  th: { jawOpen: 0.15, mouthLowerDown: 0.3, mouthUpperUp: 0.12 }, l: { jawOpen: 0.2, mouthLowerDown: 0.34, mouthStretch: 0.1 }, tdn: { jawOpen: 0.1, mouthLowerDown: 0.36, mouthUpperUp: 0.16, mouthStretch: 0.12 },
  s: { jawOpen: 0.04, mouthStretch: 0.36, mouthLowerDown: 0.42, mouthUpperUp: 0.24 }, sh: { jawOpen: 0.08, mouthFunnel: 0.55, mouthPucker: 0.25, mouthLowerDown: 0.22 }, r: { jawOpen: 0.12, mouthFunnel: 0.36, mouthPucker: 0.3 }, kg: { jawOpen: 0.17, mouthLowerDown: 0.24, mouthStretch: 0.12 }, h: { jawOpen: 0.24, mouthLowerDown: 0.18 },
}
const DI: Record<string, string[]> = {
  th: ['th'], sh: ['sh'], ch: ['sh'], ph: ['fv'], wh: ['w'], ck: ['kg'], ng: ['kg'], qu: ['kg', 'w'], ee: ['ih'], ea: ['ih'], ie: ['ih'], ey: ['ih'], ei: ['eh', 'ih'], ai: ['eh', 'ih'], ay: ['eh', 'ih'], oo: ['oo'], ou: ['aa', 'oo'], ow: ['oh', 'oo'], oa: ['oh', 'oo'], oy: ['oh', 'ih'], oi: ['oh', 'ih'], au: ['oh'], aw: ['oh'], ew: ['oo'], ue: ['oo'], ar: ['aa', 'r'], or: ['oh', 'r'], er: ['r'], ir: ['r'], ur: ['r'], gh: [],
}
const MONO: Record<string, string[]> = { a: ['aa'], e: ['eh'], i: ['ih'], o: ['oh'], u: ['oh'], y: ['ih'], b: ['mbp'], p: ['mbp'], m: ['mbp'], f: ['fv'], v: ['fv'], l: ['l'], t: ['tdn'], d: ['tdn'], n: ['tdn'], s: ['s'], z: ['s'], x: ['kg', 's'], c: ['kg'], k: ['kg'], g: ['kg'], q: ['kg'], j: ['sh'], r: ['r'], w: ['w'], h: ['h'] }
const letter = (c?: string) => !!c && /[a-z']/i.test(c)

export function visemes({ chars, start, end }: Timing): Mouth[] {
  const out: Mouth[] = [{ t: (start[0] ?? 0) - 0.06, s: REST }]
  for (let i = 0; i < chars.length; ) {
    const c = chars[i].toLowerCase(), pair = c + (chars[i + 1] ?? '').toLowerCase()
    if (!letter(c)) { const d = end[i] - start[i]; if (d > 0.09 || !letter(chars[i + 1])) out.push({ t: start[i] + Math.min(0.07, d * 0.5), s: REST }); i++; continue }
    let list = DI[pair], n = 2
    if (!list) { n = 1; list = MONO[c] ?? [] }
    // a final silent e, and doubled letters, add no movement
    if (n === 1 && c === 'e' && letter(chars[i - 1]) && !letter(chars[i + 1]) && i > 2 && !/[aeiouhw]/i.test(chars[i - 1])) list = []
    if (n === 1 && c === (chars[i - 1] ?? '').toLowerCase()) list = []
    const a = start[i], b = end[Math.min(i + n - 1, chars.length - 1)]
    list.forEach((v, k) => out.push({ t: a + ((k + 0.35) / list!.length) * (b - a), s: V[v] }))
    i += n
  }
  const last = end.at(-1) ?? 0
  out.push({ t: last + 0.09, s: REST })
  return out
}

/** Mouth shape at time t, with coarticulation: lips lead, jaw follows, closures always fully close. */
export function sample(track: Mouth[], t: number, from: { i: number }, out: Shape) {
  for (const k in out) out[k] = 0
  if (!track.length) return out
  while (from.i < track.length - 1 && track[from.i + 1].t <= t) from.i++
  while (from.i > 0 && track[from.i].t > t) from.i--
  const lead = 0.045
  for (let o = -1; o <= 2; o++) {
    const m = track[from.i + o]; if (!m) continue
    const p = track[from.i + o - 1]?.t ?? m.t - 0.12, n = track[from.i + o + 1]?.t ?? m.t + 0.12, x = t + lead - m.t, w = x < 0 ? 1 + x / Math.min(0.13, Math.max(0.045, m.t - p) * 1.15) : 1 - x / Math.min(0.16, Math.max(0.045, n - m.t) * 1.15)
    if (w <= 0) continue
    const k = w * w * (3 - 2 * w); for (const s in m.s) out[s] = Math.max(out[s] ?? 0, m.s[s] * k)
  }
  return out
}
