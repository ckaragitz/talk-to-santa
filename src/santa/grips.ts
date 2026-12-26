import * as THREE from 'three'
import type { PropName } from './props.ts'

export type Side = 'Left' | 'Right'
type V3 = [number, number, number]
const v = (a: V3) => new THREE.Vector3(...a)

/** A wrist pose that puts the glove exactly on something, in the space of that thing. */
export interface Grip { w: THREE.Vector3; d: THREE.Vector3; n: THREE.Vector3; curl: number[]; open: number[]; thumb: THREE.Vector3 | null }

/** Offsets from wrist to contact point, measured on the glove: along the fingers, out of the palm, toward the little finger. */
export const PINCH: V3 = [9.75, 6.35, -3.2]
const FIST: V3 = [8.7, 3.1, 0.6]

export function grip(side: Side, at: V3 | THREE.Vector3, d: V3, n: V3, off: V3, curl: number[], thumb: V3 | null = null, open = [0.05, 0.12, 0.1, 0.1, 0.12]): Grip {
  const D = v(d).normalize(), N = v(n); N.addScaledVector(D, -N.dot(D)).normalize()
  const pinky = new THREE.Vector3().crossVectors(D, N).multiplyScalar(side === 'Left' ? 1 : -1), p = Array.isArray(at) ? v(at) : at.clone()
  return { w: p.addScaledVector(D, -off[0]).addScaledVector(N, -off[1]).addScaledVector(pinky, -off[2]), d: D, n: N, curl, open, thumb: thumb ? v(thumb) : null }
}
const mir = (a: V3): V3 => [-a[0], a[1], a[2]]

/** Fingertips and thumb on either side of a thin edge. `into` points into the object, `front` is the finger side. */
export function pinch(side: Side, at: V3 | THREE.Vector3, into: V3, front: V3, gap = 0): Grip {
  const e = v(into).normalize(), f = v(front); f.addScaledVector(e, -f.dot(e)).normalize()
  const d = e.clone().add(f), n = e.clone().sub(f)
  return grip(side, at, d.toArray() as V3, n.toArray() as V3, PINCH, [0.42 - gap, 0.48 - gap * 0.6, 0.5 - gap * 0.6, 0.62 - gap, 0.72 - gap], null, [0.02, 0.22, 0.24, 0.3, 0.36])
}
/** The same, closed round something thick: the curls and the small shift of the wrist were fitted so every fingertip touches it and none goes in. */
function clasp(side: Side, at: V3, into: V3, front: V3, curl: number[], deeper: number, forward: number): Grip { const g = pinch(side, at, into, front); g.w.addScaledVector(v(into), deeper).addScaledVector(v(front), forward); g.curl = curl; g.open = curl.map((c, i) => (i ? Math.min(c - 0.3, 0) : c - 0.3)); return g }
/** Finger and thumb set down on a surface, the other fingers tucked in so they stay above it. `into` points into the surface, `along` is where the fingers lead; `steep` is how upright the fingers stand on it. */
export function press(side: Side, at: V3 | THREE.Vector3, into: V3, along: V3, steep = 0.63, flat = 0.75): Grip {
  const e = v(into).normalize(), f = v(along); f.addScaledVector(e, -f.dot(e)).normalize()
  const s = Math.sqrt(1 - steep * steep), a = (-steep * flat) / s, b = Math.sqrt(Math.max(0, 1 - flat * flat - a * a)), g = new THREE.Vector3().crossVectors(e, f), m = side === 'Left' ? 1 : -1
  // of the two ways to lean, the one with the little finger away from the surface
  const d = e.clone().multiplyScalar(steep).addScaledVector(f, s), n = e.clone().multiplyScalar(flat).addScaledVector(f, a).addScaledVector(g, b); if (new THREE.Vector3().crossVectors(d, n).multiplyScalar(m).dot(e) > 0) n.addScaledVector(g, -2 * b)
  return grip(side, at, d.toArray() as V3, n.toArray() as V3, [9.3, 6.1, -3.1], [0.42, 0.48, 0.75, 0.85, 0.9], null, [0.02, 0.22, 0.55, 0.65, 0.7])
}
/** Fingers wrapped round an upright cylinder, thumb closing from the other side. */
const wrap = (side: Side, at: V3, r: number, curl: number): Grip => grip(side, at, [0, 0, 1], side === 'Left' ? [-1, 0, 0] : [1, 0, 0], [8.4, r + 1.75, 0.7], [0.1, curl, curl, curl, curl + 0.04], [-0.12, 0.93, -0.34])
/** A closed fist round a thin rod. */
const fist = (side: Side, at: V3, d: V3, n: V3, r = 0.8): Grip => grip(side, at, d, n, [FIST[0], FIST[1] + r * 0.4, FIST[2]], [0.2, 0.82, 0.8, 0.82, 0.88], [0.62, 0.72, 0.30], [0.02, 0.2, 0.2, 0.2, 0.22])
/** An open palm resting flat on a side: the fingers straight, so they lie along it and not in it. */
const palm = (side: Side, at: V3, d: V3, n: V3): Grip => grip(side, at, d, n, [8.2, 3.25, 0.6], [0.1, -0.1, -0.09, -0.06, -0.1], [0.55, 0.12, -0.83], [0.02, -0.06, -0.05, -0.02, -0.06])

export const GRIPS: Partial<Record<PropName, Partial<Record<Side, Grip>>>> & Record<string, Partial<Record<Side, Grip>>> = {
  mug: { Right: wrap('Right', [0, 5.6, 0], 4.15, 0.27) },
  teddy: { Left: wrap('Left', [0.6, 5.6, 0.6], 4.6, 0.25) },
  cookie: { Left: pinch('Left', [0, 3.0, 0], [0, -1, 0], [0, 0, 1], 0.03) },
  gift: { Left: palm('Left', [7, 5.4, -3.2], [0, -0.05, 1], [-1, 0, 0]), Right: palm('Right', [-7, 5.4, -3.2], [0, -0.05, 1], [1, 0, 0]) },
  bells: { Left: fist('Left', [0, 0.5, 0], [0, 0, 1], [-1, 0, 0], 1) },
  // fitted to the cane's own thickness, so the fingers close right round it
  cane: { Right: grip('Right', [0, -3.4, 0], [0, 0, 1], [1, 0, 0], [6.78, 4.12, 0.6], [0.4, 0.95, 1.05, 1.02, 0.9], [0.55, 0.8, 0.26], [0.02, 0.2, 0.2, 0.2, 0.22]) },
  list: { Left: { ...fist('Left', [1.5, 0.4, -0.2], [0, 1, 0], [0, 0, 1], 0.6), thumb: v([0.86, 0.18, -0.48]) } },
  // held like a pen: between the tips of finger and thumb, the shaft passing over the web of the hand and out behind it
  quill: { Right: grip('Right', [0, 6, 0], [0.397, 0.05, 0.916], [0.038, -0.999, 0.038], [8.8, 5.2, -4.0], [0.42, 0.48, 0.5, 0.62, 0.72], null, [0.05, 0.25, 0.4, 0.5, 0.6]) },
  // the storybook: shut, by its spine and its open edge; then held open by both sides
  bookSpine: { Right: clasp('Right', [1.6, -2.5, 0.98], [1, 0, 0], [0, 0, 1], [-0.2, 0.143, 0.173, 0.6, 0.433], -0.514, -0.84) },
  bookShut: { Left: clasp('Left', [14, -2.5, 0.98], [-1, 0, 0], [0, 0, 1], [-0.24, 0.12, 0.15, 0.7, 0.5], 0.73, -0.8) },
  book: { Left: clasp('Left', [14.6, -2.5, -0.05], [-1, 0, 0], [0, 0, 1], [0.2, 0.31, 0.32, 0.58, 0.42], 0.6, 0.2), Right: clasp('Right', mir([14.6, -2.5, -0.05]), [1, 0, 0], [0, 0, 1], [0.2, 0.31, 0.32, 0.58, 0.42], 0.6, 0.2) },
}

/** Rotation that points an object's -Y axis (quill nib, cane foot) along `into` with +Z toward `front`. */
export function aim(into: V3, front: V3) {
  const y = v(into).normalize().negate(), z = v(front); z.addScaledVector(y, -z.dot(y)).normalize()
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z))
}
export const rot = (x: number, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z))
