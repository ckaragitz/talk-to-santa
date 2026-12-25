import * as THREE from 'three'
import type { Asset } from './asset.ts'
import { cloth } from './cloth.ts'
import type { Uniforms } from './stage.ts'

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3()
const basis = (dir: THREE.Vector3, side: THREE.Vector3) => {
  X.copy(dir).normalize(); Z.copy(side).addScaledVector(X, -side.dot(X)).normalize(); Y.crossVectors(Z, X)
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z))
}

/** Where a hand should be: wrist position (cm, in chest space), finger direction, palm normal, finger curl 0..1, elbow pole. */
export interface HandPose { p: THREE.Vector3; dir: THREE.Vector3; palm: THREE.Vector3; curl: number[]; spread: number; pole: THREE.Vector3; /** where the thumb points (along fingers, along palm, toward pinky) and how much that overrides its curl */ thumb: THREE.Vector3; thumbK: number }

interface Arm { side: 'Left' | 'Right'; s: number; clav: number; up: number; fore: number; hand: number; S: THREE.Vector3; E: THREE.Vector3; W: THREE.Vector3; la: number; lf: number; bindUp: THREE.Quaternion; bindFore: THREE.Quaternion; bindHand: THREE.Quaternion; fingers: number[][]; curlAxis: THREE.Vector3[]; thumbDir: THREE.Vector3; pinky: THREE.Vector3; pose: HandPose; rest: HandPose }

/** The coat, gloves and trim on a small skeleton. The bind pose is the resting call pose; arms are placed by two-bone IK. */
export class Body {
  readonly bones: THREE.Bone[] = []
  readonly skeleton: THREE.Skeleton
  readonly arms: Arm[] = []
  readonly root = new THREE.Group()
  /** how far the left and right arm are from resting, 0..1 */ readonly lift = { value: new THREE.Vector2() }
  private index: Record<string, number> = {}
  private inv: THREE.Matrix4[] = []

  constructor(asset: Asset, u: Uniforms, tex: Record<string, THREE.Texture>, scene: THREE.Scene, shadow: THREE.Scene) {
    const B = asset.meta.bones!
    B.forEach((b, i) => {
      const o = new THREE.Bone(); this.index[b.name] = i; this.bones.push(o)
      const h = new THREE.Vector3(...(b.head as [number, number, number]))
      if (b.parent >= 0) { this.bones[b.parent].add(o); o.position.copy(h).sub(new THREE.Vector3(...(B[b.parent].head as [number, number, number]))) } else { this.root.add(o); o.position.copy(h) }
      this.inv.push(new THREE.Matrix4().makeTranslation(-h.x, -h.y, -h.z))
    })
    this.root.updateMatrixWorld(true)
    this.skeleton = new THREE.Skeleton(this.bones, this.inv)
    scene.add(this.root)
    const mats: Record<string, THREE.ShaderMaterial> = {
      coat: cloth('VELVET', u, { normal: tex.velvet }, { ao: true, scale: 1.6, jiggle: true, lift: this.lift }), gloves: cloth('WOOL', u, { normal: tex.wool }, { ao: true, scale: 0.5, lift: this.lift }),
      belt: cloth('LEATHER', u, { normal: tex.leather }, { ao: true, jiggle: true }), buckle: cloth('GOLD', u, {}, { ao: true, jiggle: true }), fur: cloth('FELT', u, {}, { ao: true, jiggle: true }),
    }
    const flat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    for (const k of asset.meta.bodyMeshes!) {
      const g = new THREE.BufferGeometry(), a = <T extends Float32Array | Int8Array | Uint8Array | Uint16Array>(n: string) => asset.get<T>(`b.${k}.${n}`)
      g.setAttribute('position', new THREE.BufferAttribute(a('pos'), 3)); g.setAttribute('normal', new THREE.BufferAttribute(a<Int8Array>('nrm'), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(a('uv'), 2))
      g.setAttribute('skinIndex', new THREE.BufferAttribute(a<Uint8Array>('si'), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(a<Uint8Array>('sw'), 4, true)); g.setAttribute('aAo', new THREE.BufferAttribute(a<Uint8Array>('ao'), 1, true))
      g.setIndex(new THREE.BufferAttribute(a<Uint16Array>('index'), 1))
      const m = new THREE.SkinnedMesh(g, mats[k] ?? mats.fur), d = new THREE.SkinnedMesh(g, flat)
      for (const o of [m, d]) { o.bind(this.skeleton, new THREE.Matrix4()); o.frustumCulled = false }
      scene.add(m); if (k === 'coat' || k === 'gloves') shadow.add(d)
    }
    const at = (n: string) => new THREE.Vector3(...(B[this.index[n]].head as [number, number, number]))
    for (const side of ['Left', 'Right'] as const) {
      const S = at(side + 'Arm'), E = at(side + 'ForeArm'), W = at(side + 'Hand'), i1 = at(side + 'HandIndex1'), p1 = at(side + 'HandPinky1'), m1 = at(side + 'HandMiddle1'), s = side === 'Left' ? 1 : -1
      const dir = m1.clone().sub(W).normalize(), palm = new THREE.Vector3().crossVectors(i1.clone().sub(p1), dir).normalize().multiplyScalar(-s)
      const pole = E.clone().sub(S.clone().add(W).multiplyScalar(0.5))
      const rest: HandPose = { p: W.clone(), dir: dir.clone(), palm: palm.clone(), curl: [0.15, 0.3, 0.34, 0.38, 0.42], spread: 0, pole: pole.clone().normalize(), thumb: new THREE.Vector3(1, 0, 0), thumbK: 0 }
      const names = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'], thumb = at(side + 'HandThumb3').sub(at(side + 'HandThumb1')).normalize(), pinky = new THREE.Vector3().crossVectors(dir, palm).multiplyScalar(s),
        // the thumb closes against the fingertips, not back along the wrist
        thumbAxis = new THREE.Vector3().crossVectors(thumb, dir.clone().multiplyScalar(0.7).addScaledVector(palm, 0.7).addScaledVector(pinky, 0.22)).normalize()
      this.arms.push({
        side, s, clav: this.index[side + 'Shoulder'], up: this.index[side + 'Arm'], fore: this.index[side + 'ForeArm'], hand: this.index[side + 'Hand'], S, E, W, la: S.distanceTo(E), lf: E.distanceTo(W),
        bindUp: basis(E.clone().sub(S), pole), bindFore: basis(W.clone().sub(E), pole), bindHand: basis(dir, palm), fingers: names.map((f) => [1, 2, 3].map((k) => this.index[`${side}Hand${f}${k}`])),
        curlAxis: names.map((_, i) => (i ? new THREE.Vector3().crossVectors(dir, palm).normalize() : thumbAxis)), thumbDir: thumb, pinky: pinky.normalize(), pose: { ...rest, thumb: new THREE.Vector3(1, 0, 0), p: rest.p.clone(), dir: rest.dir.clone(), palm: rest.palm.clone(), curl: [...rest.curl], pole: rest.pole.clone() }, rest,
      })
    }
  }

  bone(n: string) { return this.bones[this.index[n]] }

  /** Solve arms and fingers from their target poses, then refresh matrices. */
  solve() {
    this.root.updateMatrixWorld(true)
    const q = new THREE.Quaternion(), pw = new THREE.Quaternion()
    for (const a of this.arms) {
      // the shoulder rises with the arm, as a real one does
      const rise = THREE.MathUtils.smoothstep(a.pose.p.y, a.rest.p.y + 8, a.rest.p.y + 40); this.bones[a.clav].quaternion.setFromAxisAngle(Z.set(0, 0, 1), a.s * 0.22 * rise); this.bones[a.clav].updateMatrixWorld(true)
      const parent = this.bones[a.up].parent!, S = new THREE.Vector3().setFromMatrixPosition(this.bones[a.up].matrixWorld)
      const chest = this.bones[this.index.Spine2], cq = chest.getWorldQuaternion(new THREE.Quaternion()), c0 = new THREE.Vector3().setFromMatrixPosition(this.inv[this.index.Spine2]).negate()
      const T = a.pose.p.clone().sub(c0).applyQuaternion(cq).add(new THREE.Vector3().setFromMatrixPosition(chest.matrixWorld))
      const d = T.clone().sub(S), L = Math.min(d.length(), (a.la + a.lf) * 0.985); d.normalize(); T.copy(S).addScaledVector(d, L)
      const pole = a.pose.pole.clone().applyQuaternion(cq); pole.addScaledVector(d, -pole.dot(d)).normalize()
      const x = (a.la * a.la - a.lf * a.lf + L * L) / (2 * L), h = Math.sqrt(Math.max(0, a.la * a.la - x * x)), E = S.clone().addScaledVector(d, x).addScaledVector(pole, h)
      { const e = E.clone().sub(new THREE.Vector3().setFromMatrixPosition(chest.matrixWorld)).applyQuaternion(cq.clone().invert()).add(c0).distanceTo(a.E), w = a.pose.p.distanceTo(a.rest.p); this.lift.value.setComponent(a.s > 0 ? 0 : 1, Math.max(THREE.MathUtils.smoothstep(e, 1.5, 8), 0.8 * THREE.MathUtils.smoothstep(w, 5, 16))) }
      const up = basis(E.clone().sub(S), pole).multiply(a.bindUp.clone().invert()), fd = T.clone().sub(E), fore = basis(fd, pole).multiply(a.bindFore.clone().invert())
      const hand = basis(a.pose.dir.clone().applyQuaternion(cq), a.pose.palm.clone().applyQuaternion(cq)).multiply(a.bindHand.clone().invert())
      // share the wrist's roll with the forearm so the sleeve twists like a real one
      const rel = fore.clone().invert().multiply(hand), ax = a.W.clone().sub(a.E).normalize(), tw = 2 * Math.atan2(rel.x * ax.x + rel.y * ax.y + rel.z * ax.z, rel.w), t = Math.atan2(Math.sin(tw), Math.cos(tw))
      fore.multiply(q.setFromAxisAngle(ax, t * 0.5))
      parent.getWorldQuaternion(pw); this.bones[a.up].quaternion.copy(pw.invert()).multiply(up)
      this.bones[a.fore].quaternion.copy(up.clone().invert()).multiply(fore)
      this.bones[a.hand].quaternion.copy(fore.clone().invert()).multiply(hand)
      a.fingers.forEach((f, i) => f.forEach((b, k) => {
        const c = a.pose.curl[i] * (i ? [1.25, 1.5, 0.95][k] : [0.5, 0.65, 0.7][k])
        this.bones[b].quaternion.setFromAxisAngle(a.curlAxis[i], c)
        if (k === 0 && !i && a.pose.thumbK > 0) { const t = a.pose.thumb, to = a.rest.dir.clone().multiplyScalar(t.x).addScaledVector(a.rest.palm, t.y).addScaledVector(a.pinky, t.z).normalize(); this.bones[b].quaternion.slerp(q.setFromUnitVectors(a.thumbDir, to), a.pose.thumbK) }
        if (k === 0 && i) this.bones[b].quaternion.premultiply(q.setFromAxisAngle(a.rest.palm, a.s * a.pose.spread * (i - 2.5) * -0.12))
      }))
    }
    this.root.updateMatrixWorld(true)
  }

  /** Rigid transform of a bone relative to its bind pose, for things pinned to it (fur, beard). */
  pin(name: string, out: THREE.Matrix4) { const i = this.index[name]; return out.multiplyMatrices(this.bones[i].matrixWorld, this.inv[i]) }
}
