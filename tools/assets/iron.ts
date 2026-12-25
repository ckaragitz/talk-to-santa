/**
 * Last step after pack.py: node --import tsx tools/assets/iron.ts
 * Smooths the coat where it was crumpled behind the resting sleeves, and writes it back into santa.bin. Run it once per pack.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import * as THREE from 'three'
import { unpack } from '../../src/santa/asset.ts'

/** Irons the cloth that hides behind a resting sleeve. It was crumpled there, and shows as soon as the arm lifts. */
function iron(g: THREE.BufferGeometry, arms: Set<number>) {
  const P = g.getAttribute('position') as THREE.BufferAttribute, N = g.getAttribute('normal') as THREE.BufferAttribute, A = g.getAttribute('aAo'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), ix = g.index!.array, n = P.count
  // the same point can be stored several times along a seam: treat it as one, or the seam would open
  const key = new Map<number, number>(), id = new Int32Array(n).fill(-1); let m = 0; const p: number[] = [], ao: number[] = [], arm: number[] = []
  for (let i = 0; i < n; i++) {
    const X = P.getX(i), Y = P.getY(i); if (Math.abs(X) < 8 || Y > -18 || Y < -78) continue // nowhere near a sleeve
    const k = (Math.round(X * 500) + 65536) * 2 ** 34 + (Math.round(Y * 500) + 65536) * 2 ** 17 + Math.round(P.getZ(i) * 500) + 65536; let j = key.get(k)
    if (j === undefined) { key.set(k, (j = m++)); p.push(P.getX(i), P.getY(i), P.getZ(i)); ao.push(A.getX(i)); let w = 0; for (let q = 0; q < 4; q++) if (arms.has(si.getComponent(i, q))) w += sw.getComponent(i, q); arm.push(w) } id[i] = j
  }
  const near: Set<number>[] = Array.from({ length: m }, () => new Set()); for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [id[ix[i]], id[ix[i + 1]], id[ix[i + 2]]]; if (a < 0 || b < 0 || c < 0) continue; near[a].add(b).add(c); near[b].add(a).add(c); near[c].add(a).add(b) }
  const ring = near.map((s, i) => { s.delete(i); return [...s] })
  // how much each point may move: where the sleeve's shadow lies on his side, fading out around it
  let k = new Float32Array(m); for (let i = 0; i < m; i++) { const y = p[i * 3 + 1], x = Math.abs(p[i * 3]); k[i] = ao[i] < 0.8 && x > 11 && y < -24 && y > -70 ? 1 : 0 }
  for (let r = 0; r < 14; r++) { const o = new Float32Array(m); for (let i = 0; i < m; i++) { let s = k[i]; for (const j of ring[i]) s += k[j]; o[i] = s / (ring[i].length + 1) } if (r < 5) for (let i = 0; i < m; i++) o[i] = Math.min(1, o[i] * 1.5); k = o }
  const work: number[] = []; for (let i = 0; i < m; i++) { if (Math.abs(p[i * 3]) < 9 || p[i * 3 + 1] > -19 || p[i * 3 + 1] < -77) k[i] = 0; k[i] *= 1 - 0.65 * arm[i]; if (k[i] > 0.01) work.push(i) }
  // smooth, then push back out by the same measure, so nothing shrinks
  for (let r = 0; r < 90; r++) { const f = r % 2 ? -0.52 : 0.5, d = new Float32Array(work.length * 3); work.forEach((i, w) => { const q = ring[i]; for (let c = 0; c < 3; c++) { let s = 0; for (const j of q) s += p[j * 3 + c]; d[w * 3 + c] = (s / q.length - p[i * 3 + c]) * f * k[i] } }); work.forEach((i, w) => { for (let c = 0; c < 3; c++) p[i * 3 + c] += d[w * 3 + c] }) }
  const nn = new Float32Array(m * 3); for (let i = 0; i < ix.length; i += 3) { if (id[ix[i]] < 0 || id[ix[i + 1]] < 0 || id[ix[i + 2]] < 0) continue; const [a, b, c] = [id[ix[i]] * 3, id[ix[i + 1]] * 3, id[ix[i + 2]] * 3], ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const t of [a, b, c]) { nn[t] += x; nn[t + 1] += y; nn[t + 2] += z } }
  const v = new THREE.Vector3(), o = new THREE.Vector3()
  for (let i = 0; i < n; i++) { const j = id[i]; if (j < 0) continue; const w = Math.min(1, k[j] * 2.5); if (w < 0.01) continue; P.setXYZ(i, p[j * 3], p[j * 3 + 1], p[j * 3 + 2]); o.fromBufferAttribute(N, i); v.set(nn[j * 3], nn[j * 3 + 1], nn[j * 3 + 2]).normalize(); if (v.dot(o) < 0) v.negate(); o.lerp(v, w).normalize(); N.setXYZ(i, o.x, o.y, o.z) }
}

const DIR = 'public/assets/santa/', head = JSON.parse(readFileSync(DIR + 'santa.json', 'utf8')), bin = new Uint8Array(gunzipSync(readFileSync(DIR + 'santa.bin')))
const get = (n: string): any => unpack(bin, head.arrays['b.coat.' + n]), g = new THREE.BufferGeometry()
g.setAttribute('position', new THREE.BufferAttribute(get('pos'), 3)); g.setAttribute('normal', new THREE.BufferAttribute(get('nrm'), 3, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(get('si'), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(get('sw'), 4, true)); g.setAttribute('aAo', new THREE.BufferAttribute(get('ao'), 1, true)); g.setIndex(new THREE.BufferAttribute(get('index'), 1))
iron(g, new Set(head.meta.bones.map((b: { name: string }, i: number) => (/Arm|Hand/.test(b.name) ? i : -1)).filter((i: number) => i >= 0)))
/** The byte planes of pack.py: all first bytes, then all second bytes, and so on. */
function put(name: string, a: Float32Array | Int8Array) {
  const [, , off, len, mode] = head.arrays['b.coat.' + name], raw = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), size = a.BYTES_PER_ELEMENT, n = a.length
  if (mode !== (size > 1 ? 'p' : '') || raw.length !== len) throw new Error('unexpected packing of ' + name)
  for (let b = 0; b < size; b++) for (let i = 0; i < n; i++) bin[off + b * n + i] = raw[i * size + b]
}
put('pos', g.getAttribute('position').array as Float32Array); put('nrm', g.getAttribute('normal').array as Int8Array)
const out = gzipSync(bin, { level: 9 }); writeFileSync(DIR + 'santa.bin', out); head.size = out.length; writeFileSync(DIR + 'santa.json', JSON.stringify(head)); console.log('coat ironed,', out.length, 'bytes')
