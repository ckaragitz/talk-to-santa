import * as THREE from 'three'
import { EDITION, loadAsset, type Asset, type Pace } from './asset.ts'
import { Head } from './head.ts'
import { Strands, undercoat } from './strands.ts'
import { Stage } from './stage.ts'
import { cloth } from './cloth.ts'
import { Body } from './body.ts'

const V = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2])
/** Neck joint: the head pitches, turns and tilts around this point. */
export const NECK = new THREE.Vector3(0, -8.5, 1.5)

/** Everything visible: Santa plus the stage he is on. Animation lives in performance.ts. */
export class Santa {
  readonly head: Head
  readonly strands: Strands[] = []
  /** Head rotation (radians) and offset, written by the performance layer. */
  readonly headRot = new THREE.Euler(0, 0, 0, 'YXZ')
  readonly hatRot = [new THREE.Euler(), new THREE.Euler(), new THREE.Euler()]
  readonly headM = new THREE.Matrix4()
  readonly chestM = new THREE.Matrix4()
  readonly body: Body
  private neckM = new THREE.Matrix4()
  private hatM: THREE.IUniform = { value: [0, 1, 2, 3].map(() => new THREE.Matrix4()) }
  private hatPivots: THREE.Vector3[]
  private glasses = new THREE.Group()
  private pomM = new THREE.Matrix4()
  private detail = 1

  static async load(canvas: HTMLCanvasElement, base = '/assets/santa/', onProgress?: (f: number) => void, pace?: Pace) {
    const tl = new THREE.TextureLoader()
    const T = (n: string, repeat = false) => tl.loadAsync(base + n + EDITION).then((t) => {
      t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
      return pace ? (t.image as HTMLImageElement).decode().then(() => t, () => t) : t
    })
    const [asset, albedo, normal, wrinkle, orm, detail, room, velvet, wool, leather, woodD, woodN, elfSkin, elfMask, folk] = await Promise.all([
      loadAsset(base, onProgress, pace), T('skin_albedo.webp'), T('skin_normal.webp'), T('skin_wrinkle.webp'), T('skin_orm.webp'), T('skin_detail.webp', true), T('room.webp'),
      T('velvet_n.webp', true), T('wool_n.webp', true), T('leather_n.webp', true), T('wood_d.webp', true), T('wood_n.webp', true), T('elf_skin.webp'), T('elf_mask.webp'), loadAsset(base, undefined, pace, 'elf'),
    ])
    await pace?.(); const tex = { albedo, normal, wrinkle, orm, detail, room, velvet, wool, leather, woodD, woodN, elfSkin, elfMask }, santa = new Santa(canvas, asset, tex, folk)
    await santa.finish(pace); if (pace) for (const t of Object.values(tex)) { santa.stage.renderer.initTexture(t); await pace() }
    return santa
  }

  readonly stage: Stage
  private constructor(canvas: HTMLCanvasElement, readonly asset: Asset, readonly tex: Record<string, THREE.Texture>, /** the elves' faces and hair */ readonly folk: Asset) {
    const stage = (this.stage = new Stage(canvas, asset, tex.room)), u = stage.u, m = asset.meta
    this.head = new Head(asset, tex, u)
    stage.scene.add(this.head.group)
    this.hatPivots = m.hatBones.map(V)

    const hg = new THREE.BufferGeometry()
    hg.setAttribute('position', new THREE.BufferAttribute(asset.get('hat.pos'), 3)); hg.setAttribute('uv', new THREE.BufferAttribute(asset.get('hat.uv'), 2))
    hg.setAttribute('aHat', new THREE.BufferAttribute(asset.get('hat.weight'), 4)); hg.setIndex(new THREE.BufferAttribute(asset.get<Uint16Array>('hat.index'), 1)); hg.computeVertexNormals()
    this.weld(hg)
    const hat = new THREE.Mesh(hg, cloth('VELVET', u, { normal: tex.velvet }, { hat: this.hatM, scale: 1.0 }))
    const bg = new THREE.BufferGeometry()
    bg.setAttribute('position', new THREE.BufferAttribute(asset.get('band.pos'), 3)); bg.setAttribute('uv', new THREE.BufferAttribute(asset.get('band.uv'), 2))
    bg.setIndex(new THREE.BufferAttribute(asset.get<Uint16Array>('band.index'), 1)); bg.computeVertexNormals()
    const band = new THREE.Mesh(bg, cloth('FELT', u)); band.matrixAutoUpdate = false; band.matrix = this.headM
    for (const o of [hat, band]) { o.frustumCulled = false; stage.scene.add(o) }
    const flat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    const headShadow = new THREE.Mesh(this.head.mesh.geometry, flat); headShadow.matrixAutoUpdate = false; headShadow.matrix = this.headM; headShadow.frustumCulled = false
    const bandShadow = new THREE.Mesh(bg, flat); bandShadow.matrixAutoUpdate = false; bandShadow.matrix = this.headM; bandShadow.frustumCulled = false
    const hatShadow = new THREE.Mesh(hg, cloth('FELT', u, {}, { hat: this.hatM })); hatShadow.frustumCulled = false
    ;(hatShadow.material as THREE.ShaderMaterial).fragmentShader = 'void main(){ gl_FragColor = vec4(1.); }'
    stage.shadowScene.add(headShadow, bandShadow, hatShadow)

    this.body = new Body(asset, u, tex, stage.scene, stage.shadowScene)
    // a solid core so the pom-pom never looks hollow
    const core = new THREE.Mesh(new THREE.SphereGeometry(m.pom[3] * 0.92, 32, 24).translate(m.pom[0], m.pom[1], m.pom[2]), cloth('FELT', u)); core.matrixAutoUpdate = false; core.matrix = this.pomM; core.frustumCulled = false; stage.scene.add(core)
  }
  /** Hair, fur and glasses: the slow half, one tuft at a time. */
  private async finish(pace?: Pace) {
    const { stage, asset } = this, u = stage.u
    for (const s of asset.meta.strands) {
      const g = new Strands(asset, s, u, { root: this.head.rootTex })
      this.strands.push(g); stage.scene.add(g.mesh); stage.shadowScene.add(g.depth); await pace?.()
    }
    stage.scene.add(undercoat(asset, u, this.head.rootTex))
    this.buildGlasses()
    this.update()
  }

  /** Average normals across the UV seam of the hat. */
  private weld(g: THREE.BufferGeometry) {
    const n = g.getAttribute('normal'), a = 129
    for (let i = 0; i < n.count / a; i++) {
      const p = i * a, q = p + a - 1, x = n.getX(p) + n.getX(q), y = n.getY(p) + n.getY(q), z = n.getZ(p) + n.getZ(q), l = Math.hypot(x, y, z)
      n.setXYZ(p, x / l, y / l, z / l); n.setXYZ(q, x / l, y / l, z / l)
    }
  }

  /** Small gold half-moon spectacles resting low on the nose. */
  private buildGlasses() {
    const u = this.stage.u, L = this.asset.meta.landmarks, gold = cloth('GOLD', u), g = this.glasses
    const y = L.eyeL[1] - 2.05, z = L.tip[2] - 1.15, r = 1.62, wire = 0.075
    const add = (geo: THREE.BufferGeometry) => { const o = new THREE.Mesh(geo, gold); o.frustumCulled = false; g.add(o); return o }
    for (const s of [-1, 1]) {
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 56; i++) {
        const a = (i / 56) * Math.PI * 2, sx = Math.cos(a), sy = Math.sin(a)
        const px = sx * r * 1.14, py = sy > 0 ? Math.min(sy * r, 0.62) : sy * r * 0.98
        pts.push(new THREE.Vector3(s * 2.72 + px, y + py, z - 0.075 * (px + 1.6) * (s * px > 0 ? 1.15 : 0.3) - Math.max(0, s * px) * 0.22))
      }
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.slice(0, -1), true, 'catmullrom', 0.5), 112, wire, 8, true))
      const hinge = new THREE.Vector3(s * 4.62, y + 0.42, z - 0.85)
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([hinge, new THREE.Vector3(s * 6.3, y + 1.0, z - 3.2), new THREE.Vector3(s * 8.4, y + 1.9, z - 8.5), new THREE.Vector3(s * 8.9, y + 2.0, z - 12)]), 40, wire * 0.9, 8))
    }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.98, y + 0.35, z - 0.05), new THREE.Vector3(-0.5, y + 0.95, z + 0.12), new THREE.Vector3(0.5, y + 0.95, z + 0.12), new THREE.Vector3(0.98, y + 0.35, z - 0.05)]), 24, wire, 8))
    g.matrixAutoUpdate = false; g.matrix = this.headM; this.stage.scene.add(g)
  }

  setDetail(f: number) { if (Math.abs(f - this.detail) < 0.01) return; this.detail = f; for (const s of this.strands) s.setDetail(f) }

  /** Recompute matrices after the performance layer has written rotations and weights. */
  update() {
    this.body.solve()
    this.body.pin('Neck', this.neckM)
    const R = new THREE.Matrix4().makeRotationFromEuler(this.headRot)
    this.headM.copy(this.neckM).multiply(new THREE.Matrix4().makeTranslation(NECK)).multiply(R).multiply(new THREE.Matrix4().makeTranslation(NECK.clone().negate()))
    this.head.group.matrix.copy(this.headM); this.head.group.matrixWorldNeedsUpdate = true
    this.body.pin('Spine2', this.chestM); this.stage.u.uChestM.value.copy(this.chestM)
    const B = this.stage.u.uB.value as THREE.Matrix4[], H = this.hatM.value as THREE.Matrix4[]
    B[0].copy(this.headM); H[0].copy(this.headM)
    this.hatPivots.forEach((p, i) => {
      const L = new THREE.Matrix4().makeTranslation(p).multiply(new THREE.Matrix4().makeRotationFromEuler(this.hatRot[i])).multiply(new THREE.Matrix4().makeTranslation(p.clone().negate()))
      H[i + 1].copy(H[i]).multiply(L); B[i + 1].copy(H[i + 1])
    })
    this.pomM.copy(H[3])
    B[4].copy(this.chestM); this.body.pin('Spine1', B[5]); this.body.pin('LeftForeArm', B[6]); this.body.pin('RightForeArm', B[7])
    this.head.evaluate()
  }
}
