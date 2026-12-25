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
/** Fingers wrapped round an upright cylinder, thumb closing from the other side. */
const wrap = (side: Side, at: V3, r: number, curl: number): Grip => grip(side, at, [0, 0, 1], side === 'Left' ? [-1, 0, 0] : [1, 0, 0], [8.4, r + 1.75, 0.7], [0.1, curl, curl, curl, curl + 0.04], [-0.12, 0.93, -0.34])
/** A closed fist round a thin rod. */
const fist = (side: Side, at: V3, d: V3, n: V3, r = 0.8): Grip => grip(side, at, d, n, [FIST[0], FIST[1] + r * 0.4, FIST[2]], [0.2, 0.82, 0.8, 0.82, 0.88], [0.62, 0.72, 0.30], [0.02, 0.2, 0.2, 0.2, 0.22])
/** An open palm resting flat on a side. */
const palm = (side: Side, at: V3, d: V3, n: V3): Grip => grip(side, at, d, n, [8.2, 2.05, 0.6], [0.1, 0.05, 0.03, 0.04, 0.08], [0.55, 0.12, -0.83])

export const GRIPS: Partial<Record<PropName, Partial<Record<Side, Grip>>>> & Record<string, Partial<Record<Side, Grip>>> = {
  mug: { Right: wrap('Right', [0, 5.6, 0], 4.15, 0.27) },
  teddy: { Left: wrap('Left', [0.6, 5.6, 0.6], 4.6, 0.25) },
  cookie: { Left: pinch('Left', [0, 3.0, 0], [0, -1, 0], [0, 0, 1], 0.03) },
  gift: { Left: palm('Left', [7, 5.4, -1.6], [-0.05, -0.05, 1], [-1, 0, 0]), Right: palm('Right', [-7, 5.4, -1.6], [0.05, -0.05, 1], [1, 0, 0]) },
  bells: { Left: fist('Left', [0, 0.5, 0], [0, 0, 1], [-1, 0, 0], 1) },
  cane: { Right: fist('Right', [0, -3.4, 0], [0, 0, 1], [1, 0, 0], 0.9) },
  list: { Left: { ...fist('Left', [1.5, 0.4, -0.2], [0, 1, 0], [0, 0, 1], 0.6), thumb: v([0.86, 0.18, -0.48]) } },
  quill: { Right: pinch('Right', [0, 6.4, 0], [0, -1, 0], [0, 0, 1]) },
  // the storybook: lifted by its top edge, then held open by both sides
  bookTop: { Right: pinch('Right', [11, 9.4, 0.6], [0, -1, 0], [0, 0, 1], 0.12) },
  book: { Left: pinch('Left', [14.7, -2.5, -0.1], [-1, 0, 0], [0, 0, 1], 0.06), Right: pinch('Right', mir([14.7, -2.5, -0.1]), [1, 0, 0], [0, 0, 1], 0.06) },
}

/** Rotation that points an object's -Y axis (quill nib, cane foot) along `into` with +Z toward `front`. */
export function aim(into: V3, front: V3) {
  const y = v(into).normalize().negate(), z = v(front); z.addScaledVector(y, -z.dot(y)).normalize()
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z))
}
export const rot = (x: number, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z))
