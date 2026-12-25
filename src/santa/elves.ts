import * as THREE from 'three'
import { cloth } from './cloth.ts'
import type { Santa } from './santa.ts'

const FLOOR = -74
const ease = (x: number) => x * x * (3 - 2 * x)
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))

/** A small workshop elf on a proper joint chain: hips, spine, neck, two-segment arms and legs, and a floppy hat. */
class Elf {
  readonly root = new THREE.Group()
  private j: Record<string, THREE.Group> = {}
  private load = new THREE.Group()
  private lids: THREE.Mesh[] = []
  private smile!: THREE.Mesh; private mouth!: THREE.Mesh
  private hat: THREE.Group[] = []
  constructor(santa: Santa, suit: string, trim: string, hairCol: string, giftCol: string) {
    const u = santa.stage.u, P = (c: string, r = 0.6) => cloth('PAINT', u, {}, { color: c, rough: r }), W = (c: string) => cloth('PAINT', u, { normal: santa.tex.wool }, { color: c, rough: 0.9, scale: 2 })
    const S = new THREE.SphereGeometry(1, 28, 22), skin = P('#f3bd9b', 0.62), felt = W(suit), tr = W(trim), white = W('#fbf7f0'), gold = cloth('GOLD', u), hair = P(hairCol, 0.7)
    const joint = (n: string, parent: THREE.Object3D, x: number, y: number, z: number) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); this.j[n] = g; return g }
    const m = (g: THREE.BufferGeometry, mat: THREE.Material, p: THREE.Object3D, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, mat); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(rx, ry, rz); o.frustumCulled = false; p.add(o); return o }
    const limb = (r0: number, r1: number, l: number) => { const c: THREE.Vector2[] = []; for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI * 0.5; c.push(new THREE.Vector2(Math.sin(a) * r0, Math.cos(a) * r0)) } for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI * 0.5; c.push(new THREE.Vector2(Math.cos(a) * r1, -l - Math.sin(a) * r1)) } return new THREE.LatheGeometry(c, 20) }
    const hips = joint('hips', this.root, 0, 24, 0), chest = joint('chest', hips, 0, 4, 0), neck = joint('neck', chest, 0, 13.2, 0)
    m(new THREE.LatheGeometry([[0, -7], [9.6, -7.4], [9.9, -6.6], [8.6, -2], [8.0, 3], [7.0, 8.5], [5.2, 12.6], [2.6, 14], [0, 14.2]].map(([x, y]) => new THREE.Vector2(x, y)), 36), felt, chest, 0, 0, 0, 1, 1, 0.84)
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; m(new THREE.ConeGeometry(2.4, 4.6, 4), tr, chest, Math.sin(a) * 5.6, 11.4, Math.cos(a) * 5.0, 1, 1, 0.4, Math.PI + 0.35 * Math.cos(a), a, 0) }
    m(new THREE.TorusGeometry(8.45, 0.85, 10, 40), P('#3a2013', 0.4), chest, 0, 0, 0, 1, 0.84, 1.5, Math.PI / 2); m(new THREE.TorusGeometry(1.3, 0.35, 8, 20), gold, chest, 0, 0, 7.6); m(S, gold, chest, 0, 4.6, 6.7, 0.75); m(S, gold, chest, 0, 8.0, 6.1, 0.75)
    // head: soft and doll-like. Big shiny dark eyes, button nose, rosy cheeks and a proper smile.
    const H = new THREE.Group(); H.position.y = 9.2; neck.add(H); const night = P('#1a0f0a', 0.04), pink = P('#f2a08c', 0.7), lip = P('#8c2f2c', 0.45), glint = new THREE.MeshBasicMaterial({ color: '#ffffff' })
    { const g = new THREE.SphereGeometry(1, 48, 36), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 + 0.07 * Math.exp(-(((y + 0.38) / 0.36) ** 2)); p.setXYZ(i, p.getX(i) * 8.8 * k, y * (y > 0 ? 8.1 : 7.7), p.getZ(i) * 8.0 * k) } g.computeVertexNormals(); m(g, skin, H) }
    m(S, skin, H, 0, -1.7, 8.35, 0.95, 0.8, 0.8)
    for (const s of [-1, 1]) {
      const cheek = m(S, pink, H, s * 5.5, -3.0, 6.0, 1.9, 1.45, 0.75, 0, s * 0.74, 0); cheek.renderOrder = 1
      const e = new THREE.Group(); e.position.set(s * 3.35, 0.35, 7.0); e.rotation.y = s * 0.36; H.add(e); m(S, night, e, 0, 0, 0, 1.42, 1.92, 0.75); m(S, glint, e, -0.38, 0.72, 0.62, 0.44, 0.52, 0.2); m(S, glint, e, 0.45, -0.7, 0.62, 0.2, 0.22, 0.12)
      // a happy closed eye for blinks: a skin lid that drops with a little lash curve
      this.lids.push(m(S, skin, e, 0, 0.05, 0.1, 1.7, 0.01, 0.95)); m(new THREE.TorusGeometry(1.45, 0.13, 8, 20, Math.PI * 0.62), night, e, 0, 0.55, 0.32, 1, 1, 1, 0, 0, Math.PI * 0.19)
      m(new THREE.CapsuleGeometry(0.3, 1.5, 6, 12), hair, H, s * 3.4, 3.6, 7.0, 1, 1, 0.7, -0.3, 0, Math.PI / 2 + s * -0.24)
      const ear = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(s * 2.6, 0.7, -0.5), new THREE.Vector3(s * 4.9, 2.5, -1.2)]), g = new THREE.TubeGeometry(ear, 24, 1, 14), p = g.getAttribute('position'), c = new THREE.Vector3(); for (let i = 0; i <= 24; i++) { ear.getPointAt(i / 24, c); const r = 2.35 * Math.pow(1 - (i / 24) ** 2.2, 0.6) + 0.12; for (let k = 0; k <= 14; k++) { const q = i * 15 + k; p.setXYZ(q, c.x + (p.getX(q) - c.x) * r, c.y + (p.getY(q) - c.y) * r, c.z + (p.getZ(q) - c.z) * r * 0.45) } } g.computeVertexNormals(); m(g, skin, H, s * 7.7, -1.2, 0); m(S, pink, H, s * 9.6, -0.6, 0.45, 1.5, 0.95, 0.35, 0, 0, s * 0.45)
      for (let i = 0; i < 5; i++) m(S, hair, H, s * (7.2 - i * 0.15), 3.2 - i * 1.5, 3.6 - i * 1.9, 1.9, 2.1, 1.9)
    }
    for (let i = -2; i <= 2; i++) m(S, hair, H, i * 1.9 + 0.6, 4.6 - Math.abs(i) * 0.25, 6.6 - Math.abs(i) * 0.5, 1.5, 1.7, 1.2, 0, 0, i * 0.3 + 0.35)
    this.mouth = m(S, P('#6b1a1e', 0.5), H, 0, -4.15, 6.95, 1.35, 1, 0.75); this.mouth.visible = false
    this.smile = m(new THREE.TorusGeometry(2.35, 0.2, 8, 28, Math.PI * 0.72), lip, H, 0, -2.5, 7.75, 1, 0.85, 1, 0.42, 0, Math.PI * 1.14)
    m(new THREE.TorusGeometry(8.0, 1.6, 14, 44), white, H, 0, 5.1, -0.5, 1, 0.97, 1, Math.PI / 2 - 0.14)
    let hp: THREE.Object3D = H; [[7.8, 6.3, 6.5], [6.3, 4.3, 6.5], [4.3, 2.3, 6], [2.3, 0.6, 5.5]].forEach(([a, b, l], i) => { const g = new THREE.Group(); g.position.set(0, i ? [6.5, 6.5, 6][i - 1] : 5.4, i ? 0 : -0.5); hp.add(g); this.hat.push(g); m(new THREE.CylinderGeometry(b, a, l, 26, 1), felt, g, 0, l / 2); m(S, felt, g, 0, l, 0, b); hp = g }); m(S, white, hp, 0, 6.2, 0, 1.9)
    for (const s of [-1, 1]) {
      const k = s < 0 ? 'R' : 'L', a = joint('arm' + k, chest, s * 6.1, 10.8, 0); m(limb(2.7, 2.2, 8), felt, a); const f = joint('fore' + k, a, 0, -8, 0); m(limb(2.2, 2.0, 7), felt, f); m(new THREE.TorusGeometry(1.8, 0.75, 8, 20), tr, f, 0, -7, 0, 1, 1, 1, Math.PI / 2); m(S, white, f, 0, -9.4, 0.2, 2.0, 2.4, 1.7); m(S, white, f, -s * 1.3, -8.6, 0.8, 0.7, 1.3, 0.7, 0, 0, -s * 0.5)
      const l = joint('leg' + k, hips, s * 3.4, 0, 0); m(limb(2.9, 2.2, 10), tr, l); const c = joint('calf' + k, l, 0, -10, 0); for (let i = 0; i < 5; i++) m(new THREE.CylinderGeometry(2.2 - i * 0.07, 2.13 - i * 0.07, 2.05, 18), i % 2 ? tr : white, c, 0, -1 - i * 2, 0)
      const ft = joint('foot' + k, c, 0, -11, 0); m(S, felt, ft, 0, -1.2, 2.2, 2.5, 2.0, 4.6); const curl = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -1.2, 5.6], [0, -0.4, 8.2], [0, 1.8, 8.9], [0, 2.8, 7.5]].map((q) => new THREE.Vector3(...(q as [number, number, number])))), 18, 0.75, 8); m(curl, felt, ft); m(S, gold, ft, 0, 3.0, 7.2, 0.85)
    }
    this.load.position.set(0, 6, 11); chest.add(this.load); const box = P(giftCol, 0.3), rib = P('#f3e3b0', 0.25); m(new THREE.BoxGeometry(15, 9, 10), box, this.load); m(new THREE.BoxGeometry(2, 9.2, 10.2), rib, this.load); m(new THREE.BoxGeometry(15.2, 9.2, 2), rib, this.load); m(new THREE.BoxGeometry(10, 7, 8), P('#b3101c', 0.3), this.load, 1, 8, 0, 1, 1, 1, 0, 0.3); m(new THREE.BoxGeometry(1.6, 7.2, 8.2), rib, this.load, 1, 8, 0, 1, 1, 1, 0, 0.3); for (const s of [-1, 1]) m(new THREE.TorusGeometry(1.5, 0.5, 8, 20), rib, this.load, 1 + s * 1.4, 12.4, 0, 1, 1, 1, 0, 0.3, s * 0.5)
    this.root.visible = false
  }

  /** run: stride phase 0..n, amt 0..1 running, wave 0..1, carry, look: head yaw */
  pose(o: { run: number; amt: number; wave: number; carry: boolean; look: number; t: number; hop?: number; nod?: number; /** mouth open, 0..1 */ sing?: number }) {
    this.mouth.visible = (o.sing ?? 0) > 0; this.smile.visible = !this.mouth.visible; this.mouth.scale.set(1.45 - 0.35 * (o.sing ?? 0), 0.35 + 1.25 * (o.sing ?? 0), 0.75)
    const { j } = this, p = o.run * Math.PI * 2, a = o.amt, s = Math.sin
    this.load.visible = o.carry
    j.hips.position.y = 24 + a * 1.7 * Math.abs(s(p)) - (1 - a) * 0.2 + (o.hop ?? 0) * 6; j.hips.rotation.set(a * 0.16, a * 0.18 * s(p), a * 0.05 * s(p * 1)); j.chest.rotation.set((o.carry ? -0.16 : 0.03) + 0.015 * s(o.t * 2.2), -a * 0.34 * s(p), 0.04 * (1 - a) * s(o.t * 1.6))
    for (const [k, ph] of [['L', 0], ['R', Math.PI]] as const) {
      const q = p + ph, sw = s(q); j['leg' + k].rotation.x = -a * (0.18 + 1.0 * sw); j['calf' + k].rotation.x = a * (0.35 + 1.0 * Math.max(0, s(q - 1.35)) * 1.25) + 0.02; j['foot' + k].rotation.x = a * 0.4 * s(q + 0.7)
      const side = k === 'L' ? 1 : -1; if (o.carry) { j['arm' + k].rotation.set(-0.85 + a * 0.06 * sw, 0, side * 0.24); j['fore' + k].rotation.set(-0.75, 0, -side * 0.5) } else { j['arm' + k].rotation.set(a * 0.95 * sw - 0.1, 0, side * (0.16 + 0.04 * s(o.t * 2))); j['fore' + k].rotation.set(-0.35 - a * 1.0, 0, 0) }
    }
    if (o.wave > 0 && !o.carry) { const w = ease(clamp(o.wave)); j.armL.rotation.set(j.armL.rotation.x * (1 - w), 0, j.armL.rotation.z * (1 - w) + 2.45 * w); j.foreL.rotation.set(-0.35 * (1 - w), 0, (0.35 + 0.5 * s(o.t * 11)) * w) }
    j.neck.rotation.set(-a * 0.14 + (o.nod ?? 0), o.look + a * 0.16 * s(p), 0.10 * (1 - a) * s(o.t * 2.1) + 0.14 * o.wave)
    const b = (o.t * 0.31 + this.root.id * 0.37) % 1, bl = b < 0.035 ? Math.sin((b / 0.035) * Math.PI) : 0; for (const l of this.lids) l.scale.y = 0.01 + 2.05 * bl
    this.hat.forEach((h, i) => h.rotation.set(-(0.1 + a * 0.24) + a * 0.10 * s(p * 2 - i * 0.7), 0, i ? 0.34 + 0.07 * s(o.t * 2.4 - i * 0.8) + a * 0.12 * s(p - i * 0.8) : 0.05))
  }
}

type Bit = { elf: Elf; t: number; dur: number; step: (t: number, e: Elf) => void }

/** Little scenes the elves play in the background. They never overlap more than two at a time. */
export class Elves {
  private cast: Elf[]
  private bits: Bit[] = []
  private turn = 0
  onJingle?: () => void
  constructor(private santa: Santa) {
    this.cast = [new Elf(santa, '#1c6b34', '#c2182b', '#8a4a1f', '#2f5fae'), new Elf(santa, '#a5182a', '#1f7a3e', '#d9a441', '#1d7a45'), new Elf(santa, '#2a7a6a', '#f0e6d2', '#5a2c18', '#7a3fa0')]
    for (const e of this.cast) santa.stage.farScene.add(e.root)
  }
  get busy() { return this.bits.length > 0 }
  private free() { for (let i = 0; i < this.cast.length; i++) { const e = this.cast[(this.turn + i) % this.cast.length]; if (!this.bits.some((b) => b.elf === e)) { this.turn = (this.turn + i + 1) % this.cast.length; return e } } return null }
  private add(dur: number, step: Bit['step'], delay = 0) { const elf = this.free(); if (elf) this.bits.push({ elf, t: -delay, dur, step }) }

  /** half-width of the visible room at a given depth */
  private edge(z: number) { const c = this.santa.stage.camera; return Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * (c.position.z - z) * c.aspect + 16 }

  /** On a phone the room is narrow, so they pop up higher, beside his head. */
  private get narrow() { return this.santa.stage.camera.aspect < 0.8 }

  dash(dir = Math.random() < 0.5 ? 1 : -1, carry = Math.random() < 0.7) {
    const z = -58 - Math.random() * 26, v = 82 + Math.random() * 22, E = this.edge(z), stop = !carry || Math.random() < 0.45, L = (2 * E) / v, up = this.narrow ? 26 : 0, spot = (Math.random() < 0.5 ? 1 : -1) * Math.max(this.narrow ? 31 : 44, Math.min(68, E - 26)), mid = (E + spot * dir) / v, hold = stop ? 1.6 : 0
    this.add(L + hold, (t, e) => {
      const tt = t < mid ? t : t < mid + hold ? mid : t - hold, slow = stop ? clamp(Math.min(Math.abs(t - mid) / 0.28, 1)) * (t > mid && t < mid + hold ? clamp((t - mid - hold + 0.3) / 0.3) : 1) : 1, k = t > mid && t < mid + hold ? (t - mid) / hold : 0
      e.root.scale.setScalar(this.narrow ? 0.8 : 1); e.root.position.set(dir * (tt * v - E), FLOOR + up + (this.narrow ? 11 : 0), z); const face = k ? ease(clamp(Math.min(k / 0.25, (1 - k) / 0.2))) : 0; e.root.rotation.y = dir * (Math.PI / 2) * (1 - face * 0.92)
      e.pose({ run: (tt * v) / 46, amt: k ? 1 - face : Math.max(0.6, slow), wave: k ? ease(clamp((k - 0.12) / 0.25)) * clamp((0.9 - k) / 0.15) : 0, carry, look: k ? 0 : -dir * 0.35 * clamp(1 - Math.abs(t - mid) / 0.8), t, hop: k && !carry ? 0.55 * Math.abs(Math.sin(k * 9)) * face : 0, nod: carry && k ? 0.22 * Math.sin(k * 16) : 0 })
    })
  }
  peek(side = Math.random() < 0.5 ? 1 : -1) {
    const z = -24, up0 = this.narrow ? 38 : 0, x = side * Math.min(57, this.edge(z) - (this.narrow ? 26.5 : 31)), size = this.narrow ? 0.75 : 1
    this.add(4.2, (t, e) => { const up = ease(clamp(t / 0.55)) * ease(clamp((4.2 - t) / 0.4)), dip = Math.sin(clamp((t - 0.45) / 0.35) * Math.PI) * 2.2; e.root.scale.setScalar(size); e.root.position.set(x, -122 + up * (45 + up0) + dip * 0.6, z); e.root.rotation.set(0, -side * 0.12, side * -0.10 * up); e.pose({ run: 0, amt: 0, wave: clamp((t - 0.8) / 0.4) * clamp((3.5 - t) / 0.4), carry: false, look: -side * 0.15 + 0.12 * Math.sin(t * 1.7), t }) })
  }
  chase(dir = Math.random() < 0.5 ? 1 : -1) { this.dash(dir, true); const z = -66, v = 96, E = this.edge(z); this.add((2 * E) / v, (t, e) => { e.root.position.set(dir * (t * v - E), FLOOR + (this.narrow ? 26 : 0), z); e.root.rotation.y = dir * Math.PI / 2; e.pose({ run: (t * v) / 44, amt: 1, wave: 0.0, carry: false, look: 0, t }) }, 0.7) }
  /** Two of them pop up on either side of him and sing, mouths and bounces on the beat of the recording. */
  sing(dur: number) {
    for (const b of this.bits) b.elf.root.visible = false; this.bits = []
    for (const side of [-1, 1]) {
      const z = -24, up0 = this.narrow ? 38 : 0, x = side * Math.min(76, this.edge(z) - (this.narrow ? 26.5 : 31)), size = this.narrow ? 0.75 : 1, beat = 60 / 212
      this.add(dur, (t, e) => {
        const up = ease(clamp(t / 0.5)) * ease(clamp((dur - t) / 0.4)), b = (t - 0.12) / beat, on = b > 0 && b < 32 && !(b > 14.6 && b < 16), k = on ? 0.25 + 0.75 * Math.abs(Math.sin((b % 1) * Math.PI)) : 0, sway = Math.sin(b * Math.PI / 2) * side
        e.root.scale.setScalar(size); e.root.position.set(x + sway * 1.6 * up, -122 + up * (45 + up0) + Math.abs(Math.sin(b * Math.PI / 2)) * 1.6 * up, z); e.root.rotation.set(0, -side * 0.16, side * -0.06 * up + sway * 0.05)
        e.pose({ run: 0, amt: 0, wave: b > 31 ? 1 : 0, carry: false, look: -side * 0.12 + sway * 0.1, t, nod: 0.05 * Math.sin(b * Math.PI), sing: k })
      })
    }
  }
  /** Called when Santa mentions or summons them. */
  summon() { this.onJingle?.(); const r = Math.random(); if (r < 0.4) this.chase(); else if (r < 0.75) { this.peek(); if (Math.random() < 0.5) this.dash() } else this.dash() }

  update(dt: number) {
    for (const b of this.bits) { b.t += dt; b.elf.root.visible = b.t >= 0 && b.t < b.dur; if (b.elf.root.visible) b.step(b.t, b.elf) }
    this.bits = this.bits.filter((b) => b.t < b.dur); this.santa.stage.farActive = this.bits.some((b) => b.t >= 0)
  }
}
