/** Loads the packed Santa asset (see tools/assets/pack.py). */
export interface StrandMeta { name: string; n: number; m: number; lo: number[]; hi: number[]; width: number; chest: number; bone: number }
export interface EyeMeta { c: number[]; r: number; axis: number[]; apex: number }
export interface BoneMeta { name: string; parent: number; head: number[] }
export interface Meta {
  groups: [string, number, number][]
  morphs: { names: string[]; offset: number[]; scale: number[] }
  eyes: EyeMeta[]
  landmarks: Record<string, number[]>
  hatBones: number[][]
  pom: number[]
  strands: StrandMeta[]
  sh: number[][]
  bones?: BoneMeta[]
  bodyMeshes?: string[]
}
type Arr = Float32Array | Uint16Array | Int16Array | Uint8Array | Int8Array | Uint32Array
const TYPES: Record<string, any> = { float32: Float32Array, uint16: Uint16Array, int16: Int16Array, uint8: Uint8Array, int8: Int8Array, uint32: Uint32Array, float16: Uint16Array }

/** Setting up is done in small steps. Between them the page gets a turn, so that typing never has to wait for Santa. */
export type Pace = () => Promise<void>
export interface Asset { meta: Meta; get<T extends Arr = Float32Array>(name: string): T; has(name: string): boolean }

/** Undo the packing in tools/assets/pack.py: byte planes, and hairs stored as second differences. */
export function unpack(bin: Uint8Array, [type, shape, off, len, mode]: [string, number[], number, number, string]): Arr {
  const T = TYPES[type], size = T.BYTES_PER_ELEMENT, n = shape.reduce((a, b) => a * b, 1), raw = bin.subarray(off, off + len), bytes = new Uint8Array(len)
  if (size === 1) bytes.set(raw); else for (let b = 0; b < size; b++) for (let i = 0, p = b * n; i < n; i++) bytes[i * size + b] = raw[p + i]
  if (mode[0] !== 'd') return new T(bytes.buffer)
  const z = new Uint16Array(bytes.buffer), [N, M] = mode.slice(1).split(',').map(Number), out = new Uint16Array(n)
  for (let c = 0; c < 4; c++) for (let s = 0; s < N; s++) {
    let v = 0, step = 0
    for (let m = 0; m < M; m++) { const e = z[(c * M + m) * N + s], d = e & 1 ? -((e + 1) >> 1) : e >> 1; if (m === 0) v = d; else { step = m === 1 ? d : step + d; v += step } out[(s * M + m) * 4 + c] = c < 3 ? (v & 0xffff) << 3 : v & 0xffff }
  }
  return out
}

/** Changes whenever the files do, so that no phone keeps an old Santa. */
export const EDITION = '?v=3'
export async function loadAsset(base: string, onProgress?: (f: number) => void, pace?: Pace, name = 'santa'): Promise<Asset> {
  let total = 13e6
  const [head, bin] = await Promise.all([
    fetch(base + name + '.json' + EDITION).then((r) => { if (!r.ok) throw new Error('Could not load Santa'); return r.json() }).then((j) => { total = j.size; return j }),
    fetch(base + name + '.bin' + EDITION).then(async (r) => {
      if (!r.ok || !r.body) throw new Error('Could not load Santa')
      let got = 0
      const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({ transform(v, c) { got += v.length; onProgress?.(Math.min(0.98, got / total)); c.enqueue(v) } })
      return new Uint8Array(await new Response(r.body.pipeThrough(count).pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
    }),
  ])
  const ready = new Map<string, Arr>(); let t = performance.now()
  if (pace) for (const n in head.arrays) { ready.set(n, unpack(bin, head.arrays[n])); if (performance.now() - t > 8) { await pace(); t = performance.now() } }
  // everyone who asks gets a copy of their own
  return { meta: head.meta, has: (n) => n in head.arrays, get: <T extends Arr = Float32Array>(name: string) => { const a = ready.get(name); ready.delete(name); return (a ?? unpack(bin, head.arrays[name])) as T } }
}
