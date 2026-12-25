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

export interface Asset { meta: Meta; get<T extends Arr = Float32Array>(name: string): T; has(name: string): boolean }

export async function loadAsset(base: string, onProgress?: (f: number) => void): Promise<Asset> {
  const [head, bin] = await Promise.all([
    fetch(base + 'santa.json').then((r) => r.json()),
    fetch(base + 'santa.bin').then(async (r) => {
      if (!r.ok || !r.body) throw new Error('Could not load Santa')
      const total = 12e6, parts: Uint8Array[] = []
      let got = 0
      const reader = r.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        parts.push(value); got += value.length; onProgress?.(Math.min(0.98, got / total))
      }
      const out = new Uint8Array(got)
      let o = 0
      for (const p of parts) { out.set(p, o); o += p.length }
      return out.buffer
    }),
  ])
  return {
    meta: head.meta,
    has: (n) => n in head.arrays,
    get(name) {
      const [t, shape, off] = head.arrays[name]
      return new TYPES[t](bin, off, shape.reduce((a: number, b: number) => a * b, 1))
    },
  }
}
