import * as THREE from 'three'
import { cloth, fluff, type Stuff } from './cloth.ts'
import { LIGHTS, NOISE } from './glsl.ts'
import { headMaterial } from './head.ts'
import { Rudolph } from './rudolph.ts'
import type { Santa } from './santa.ts'

const FLOOR = -74
const ease = (x: number) => x * x * (3 - 2 * x)
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))

/** One elf's looks. `kind` picks the face and haircut in elf.bin. */
interface Looks { kind: 0 | 1 | 2; suit: string; trim: string; hair: string; tone: string; iris: string; freckles: number; gift: string }
const HEAD = 0.74, rgb = (c: string) => { const q = new THREE.Color(c); return new THREE.Vector3(q.r, q.g, q.b) }
const flatTex = (r: number, g: number, b: number) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t }

/** A small workshop elf on a proper joint chain: hips, spine, neck, two-segment arms and legs, a scanned face and a floppy hat. */
class Elf {
  readonly root = new THREE.Group()
  private j: Record<string, THREE.Group> = {}
  private load = new THREE.Group()
  private open = { value: 0 }; private blink = { value: 0 }
  private hat: THREE.Group[] = []
  constructor(santa: Santa, o: Looks) {
    const u = santa.stage.u, of = (stuff: Stuff, color: string, rough = 0.6, scale = 1) => cloth('PAINT', u, {}, { color, rough, stuff, scale })
    const S = new THREE.SphereGeometry(1, 28, 22), felt = of('FELTED', o.suit, 0.92), tr = of('FELTED', o.trim, 0.92), wool = of('FLEECE', '#f2ede2', 0.95, 2.6), knit = of('KNIT', '#efe8da', 0.95), gold = cloth('GOLD', u), hide = cloth('PAINT', u, { normal: santa.tex.leather }, { color: '#3b2114', rough: 0.45 })
    const joint = (n: string, parent: THREE.Object3D, x: number, y: number, z: number) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); this.j[n] = g; return g }
    const m = (g: THREE.BufferGeometry, mat: THREE.Material, p: THREE.Object3D, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => { const q = new THREE.Mesh(g, mat); q.position.set(x, y, z); q.scale.set(sx, sy, sz); q.rotation.set(rx, ry, rz); q.frustumCulled = false; p.add(q); return q }
    const limb = (r0: number, r1: number, l: number) => { const c: THREE.Vector2[] = []; for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI * 0.5; c.push(new THREE.Vector2(Math.sin(a) * r0, Math.cos(a) * r0)) } for (let i = 1; i < 10; i++) { const k = i / 10; c.push(new THREE.Vector2(r0 + (r1 - r0) * k + 0.16 * Math.sin(k * 17), -l * k)) } for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI * 0.5; c.push(new THREE.Vector2(Math.cos(a) * r1, -l - Math.sin(a) * r1)) } return new THREE.LatheGeometry(c, 24) }
    const hips = joint('hips', this.root, 0, 24, 0), chest = joint('chest', hips, 0, 4, 0), neck = joint('neck', chest, 0, 13.2, 0)
    // a felt tunic: fitted shoulders, a little tummy, and a skirt that falls in soft pleats
    { const g = new THREE.LatheGeometry(new THREE.SplineCurve([[9.7, -7.6], [9.5, -6.2], [8.6, -3], [7.5, -0.4], [7.7, 2.5], [7.7, 6], [7.0, 9], [5.6, 11.6], [3.4, 13.4], [2.4, 14.2]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(40), 72), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const y = p.getY(i), a = Math.atan2(p.getX(i), p.getZ(i)), k = 1 + 0.075 * clamp(-(y + 0.6) / 6) * Math.sin(a * 11 + Math.sin(a * 3)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k) } g.computeVertexNormals(); m(g, felt, chest, 0, 0, 0, 1, 1, 0.82) }
    // collar with pointed leaves lying on his shoulders
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283, sh = new THREE.Shape([[-1.9, 0], [1.9, 0], [1.5, -2.2], [0, -4.6], [-1.5, -2.2]].map(([x, y]) => new THREE.Vector2(x, y))), g = new THREE.ExtrudeGeometry(sh, { depth: 0.18, bevelEnabled: true, bevelSize: 0.16, bevelThickness: 0.14, bevelSegments: 2 }); const h = new THREE.Group(); h.rotation.y = a; chest.add(h); m(g, tr, h, 0, 13.0, 3.0 + 0.5 * Math.abs(Math.sin(a)), 1, 1, 1, -0.92); m(S, gold, h, 0, 9.6, 6.1 + 0.4 * Math.abs(Math.sin(a)), 0.34) }
    m(new THREE.TorusGeometry(7.65, 0.8, 10, 48), hide, chest, 0, -0.3, 0, 1, 0.82, 1.3, Math.PI / 2); m(new THREE.TorusGeometry(1.25, 0.28, 8, 4), gold, chest, 0, -0.3, 6.75, 1, 1, 1, 0, 0, Math.PI / 4); for (const y of [3.2, 6.6]) m(S, hide, chest, 0, y, 6.4 - (y > 5 ? 0.35 : 0), 0.6, 0.6, 0.32)
    this.face(santa, neck, o)
    // hat: a fleece brim, then soft felt that flops over
    const H = new THREE.Group(); H.position.set(0, 6.2, 0.4); H.scale.setScalar(HEAD / 0.74); neck.add(H)
    fluff(m(new THREE.TorusGeometry(6.1, 1.2, 14, 56), wool, H, 0, 5.8, -0.5, 1, 1.16, 1.15, Math.PI / 2 - 0.24), 0.75, 6)
    let hp: THREE.Object3D = H; const R = [6.7, 6.3, 4.3, 2.4, 0.7]; [6.2, 5.6, 5.4, 5].forEach((l, i) => {
      const g = new THREE.Group(); g.position.set(0, i ? [6.2, 5.6, 5.4][i - 1] : 5.5, i ? 0 : -0.5); hp.add(g); this.hat.push(g); const c: THREE.Vector2[] = []; for (let k = 0; k <= 7; k++) c.push(new THREE.Vector2(R[i] + (R[i + 1] - R[i]) * (k / 7) + 0.12 * Math.sin(k * 2.1 + i), l * (k / 7))); for (let k = 1; k <= 6; k++) { const a = (k / 6) * 1.57; c.push(new THREE.Vector2(Math.cos(a) * R[i + 1], l + Math.sin(a) * R[i + 1] * 0.8)) }
      m(new THREE.LatheGeometry(c, 36), felt, g, 0, 0, 0, 1, 1, i ? 1 : 1.16); hp = g }); fluff(m(S, wool, hp, 0, 5.8, 0, 1.45), 0.8, 6)
    for (const s of [-1, 1]) {
      const k = s < 0 ? 'R' : 'L', a = joint('arm' + k, chest, s * 5.6, 10.9, 0); m(limb(2.45, 2.0, 8), felt, a); const f = joint('fore' + k, a, 0, -8, 0); m(limb(2.05, 1.8, 7), felt, f); fluff(m(new THREE.TorusGeometry(1.75, 0.6, 10, 26), wool, f, 0, -7, 0, 1, 1, 1, Math.PI / 2), 0.5, 5)
      // knitted mittens
      const mit = new THREE.CapsuleGeometry(1, 1.5, 10, 22), mp = mit.getAttribute('position'); for (let i = 0; i < mp.count; i++) { const y = mp.getY(i); mp.setX(i, mp.getX(i) * (1.55 + 0.18 * y)); mp.setZ(i, mp.getZ(i) * 0.95) } mit.computeVertexNormals(); m(mit, knit, f, 0, -9.5, 0.2, 1); m(new THREE.CapsuleGeometry(0.58, 1.2, 8, 14), knit, f, -s * 1.65, -9.0, 0.7, 1, 1, 1, 0, 0, -s * 0.62)
      const l = joint('leg' + k, hips, s * 3.1, 0, 0); m(limb(2.7, 2.0, 10), tr, l); const c = joint('calf' + k, l, 0, -10, 0); for (let i = 0; i < 5; i++) m(new THREE.CylinderGeometry(2.0 - i * 0.07, 1.93 - i * 0.07, 2.05, 20), i % 2 ? tr : knit, c, 0, -1 - i * 2, 0)
      const ft = joint('foot' + k, c, 0, -11, 0); m(S, hide, ft, 0, -1.2, 2.0, 2.3, 1.9, 4.3); fluff(m(new THREE.TorusGeometry(1.9, 0.6, 10, 24), wool, ft, 0, 0.9, 0, 1, 1, 1, Math.PI / 2), 0.5, 4); m(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -1.3, 5.3], [0, -0.7, 7.4], [0, 0.9, 8.0], [0, 1.7, 7.1]].map((q) => new THREE.Vector3(...(q as [number, number, number])))), 18, 0.62, 8), hide, ft); m(S, gold, ft, 0, 1.9, 6.9, 0.7)
    }
    this.load.position.set(0, 6, 11); chest.add(this.load); const box = of('PAPER', o.gift, 0.4), rib = of('SATIN', '#e6cf8e', 0.35); m(new THREE.BoxGeometry(15, 9, 10), box, this.load); m(new THREE.BoxGeometry(2, 9.2, 10.2), rib, this.load); m(new THREE.BoxGeometry(15.2, 9.2, 2), rib, this.load); m(new THREE.BoxGeometry(10, 7, 8), of('PAPER', '#a5121c', 0.4), this.load, 1, 8, 0, 1, 1, 1, 0, 0.3); m(new THREE.BoxGeometry(1.6, 7.2, 8.2), rib, this.load, 1, 8, 0, 1, 1, 1, 0, 0.3); for (const s of [-1, 1]) m(new THREE.TorusGeometry(1.5, 0.45, 8, 20), rib, this.load, 1 + s * 1.4, 12.2, 0, 1, 1, 0.6, 0, 0.3, s * 0.5)
    this.root.visible = false
  }

  /** The head: a scanned human face with an elf's ears, sharing Santa's skin and eye shaders, and a few hundred ribbons of hair. */
  private face(santa: Santa, neck: THREE.Object3D, o: Looks) {
    const A = santa.folk, u = santa.stage.u, i = o.kind, meta = A.meta as unknown as { groups: [string, number, number][]; folk: { eyes: { c: number[]; axis: number[] }[] }[] }, who = meta.folk[i], g = new THREE.BufferGeometry(), v = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2])
    const metres = (n: string, k: number) => { const a = A.get<Int16Array>(n), f = new Float32Array(a.length); for (let q = 0; q < a.length; q++) f[q] = a[q] / k; return new THREE.BufferAttribute(f, 3) }
    g.setAttribute('position', metres('pos' + i, 1500)); g.setAttribute('normal', new THREE.BufferAttribute(A.get<Int8Array>('nrm' + i), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(A.get<Uint16Array>('uv'), 2, true))
    g.setAttribute('aOpen', new THREE.BufferAttribute(A.get<Int16Array>('open' + i), 3, true)); g.setAttribute('aBlink', new THREE.BufferAttribute(A.get<Int16Array>('blink' + i), 3, true)); g.setIndex(new THREE.BufferAttribute(A.get<Uint16Array>('index'), 1)); meta.groups.forEach(([, a, c], k) => g.addGroup(a, c, k))
    const hair = { value: rgb(o.hair) }, own = { ...u, uAlbedo: { value: santa.tex.elfSkin }, uOrm: { value: santa.tex.elfMask }, uNormal: { value: flatTex(128, 128, 255) }, uWrinkle: { value: flatTex(128, 128, 0) }, uDetail: { value: santa.tex.detail }, uSmile: { value: 0 }, uBrow: { value: 0 }, uFlush: { value: 0 }, uMouth: this.open, uPupil: { value: 0.5 }, uOpen: this.open, uBlink: this.blink,
      uEyeC: { value: who.eyes.map((e) => v(e.c)) }, uEyeAx: { value: who.eyes.map((e) => v(e.axis)) }, uEyeM: { value: [new THREE.Matrix3(), new THREE.Matrix3()] }, uTone: { value: v(o.tone.split(' ').map(Number)) }, uHair: hair, uIris: { value: rgb(o.iris) }, uFreckle: { value: o.freckles } }
    const H = new THREE.Group(); H.scale.setScalar(HEAD); H.position.set(0, 6.2, 0.4); neck.add(H)
    const f = new THREE.Mesh(g, meta.groups.map(([n]) => headMaterial(n, own, true))); f.frustumCulled = false; H.add(f)
    const h = new THREE.BufferGeometry(); h.setAttribute('position', metres('h.pos' + i, 900)); h.setAttribute('aTan', new THREE.BufferAttribute(A.get<Int8Array>('h.tan' + i), 3, true)); h.setAttribute('normal', new THREE.BufferAttribute(A.get<Int8Array>('h.nrm' + i), 3, true)); h.setAttribute('aLock', new THREE.BufferAttribute(A.get<Uint8Array>('h.uv' + i), 3, true)); h.setIndex(new THREE.BufferAttribute(A.get<Uint16Array>('h.index' + i), 1))
    const hm = new THREE.Mesh(h, new THREE.ShaderMaterial({ name: 'elf-hair', uniforms: { ...u, uHair: hair }, side: THREE.DoubleSide, vertexShader: HAIR_VERT, fragmentShader: LIGHTS + NOISE + HAIR_FRAG })); hm.frustumCulled = false; H.add(hm)
  }

  /** run: stride phase 0..n, amt 0..1 running, wave 0..1, carry, look: head yaw */
  pose(o: { run: number; amt: number; wave: number; carry: boolean; look: number; t: number; hop?: number; nod?: number; /** mouth open, 0..1 */ sing?: number }) {
    this.open.value = o.sing ?? 0
    const { j } = this, p = o.run * Math.PI * 2, a = o.amt, s = Math.sin
    this.load.visible = o.carry
    j.hips.position.y = 24 + a * 1.7 * Math.abs(s(p)) - (1 - a) * 0.2 + (o.hop ?? 0) * 6; j.hips.rotation.set(a * 0.16, a * 0.18 * s(p), a * 0.05 * s(p * 1)); j.chest.rotation.set((o.carry ? -0.16 : 0.03) + 0.015 * s(o.t * 2.2), -a * 0.34 * s(p), 0.04 * (1 - a) * s(o.t * 1.6))
    for (const [k, ph] of [['L', 0], ['R', Math.PI]] as const) {
      const q = p + ph, sw = s(q); j['leg' + k].rotation.x = -a * (0.18 + 1.0 * sw); j['calf' + k].rotation.x = a * (0.35 + 1.0 * Math.max(0, s(q - 1.35)) * 1.25) + 0.02; j['foot' + k].rotation.x = a * 0.4 * s(q + 0.7)
      const side = k === 'L' ? 1 : -1; if (o.carry) { j['arm' + k].rotation.set(-0.85 + a * 0.06 * sw, 0, side * 0.24); j['fore' + k].rotation.set(-0.75, 0, -side * 0.5) } else { j['arm' + k].rotation.set(a * 0.95 * sw - 0.1, 0, side * (0.16 + 0.04 * s(o.t * 2))); j['fore' + k].rotation.set(-0.35 - a * 1.0, 0, 0) }
    }
    if (o.wave > 0 && !o.carry) { const w = ease(clamp(o.wave)); j.armL.rotation.set(j.armL.rotation.x * (1 - w), 0, j.armL.rotation.z * (1 - w) + 2.45 * w); j.foreL.rotation.set(-0.35 * (1 - w), 0, (0.35 + 0.5 * s(o.t * 11)) * w) }
    j.neck.rotation.set(-a * 0.14 + (o.nod ?? 0), o.look + a * 0.16 * s(p), 0.10 * (1 - a) * s(o.t * 2.1) + 0.14 * o.wave)
    const b = (o.t * 0.31 + this.root.id * 0.37) % 1, bl = b < 0.035 ? Math.sin((b / 0.035) * Math.PI) : 0; this.blink.value = bl
    this.hat.forEach((h, i) => h.rotation.set(-(0.1 + a * 0.24) + a * 0.10 * s(p * 2 - i * 0.7), 0, i ? 0.34 + 0.07 * s(o.t * 2.4 - i * 0.8) + a * 0.12 * s(p - i * 0.8) : 0.05))
  }
}

const HAIR_VERT = /* glsl */ `
attribute vec3 aTan, aLock; varying vec3 vP, vT, vN, vL;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vT = normalize(mat3(modelMatrix) * aTan); vN = normalize(mat3(modelMatrix) * normal); vL = aLock; gl_Position = projectionMatrix * viewMatrix * w; }`
const HAIR_FRAG = /* glsl */ `
varying vec3 vP, vT, vN, vL; uniform vec3 uHair;
void main() {
  float e = abs(vL.x * 2. - 1.), s = vn(vec2(vL.x * 9. + vL.z * 90., vL.y * 1.6)), f = vn(vec2(vL.x * 30. + vL.z * 50., vL.y * 3.));
  if (s < smoothstep(.62, 1.05, e) * .62 + smoothstep(.82, 1., vL.y) * .40) discard;                                   // ragged, hair-thin edges
  vec3 T = normalize(vT + .16 * (f - .5) * cross(vT, vN)), N = normalize(vN), V = normalize(cameraPosition - vP), alb = uHair * (.62 + .55 * f) * (.80 + .4 * vL.z); float ao = mix(.30, 1., smoothstep(0., .4, vL.y)) * (1. - .35 * e);
  vec3 c = alb * irradiance(N) * ao * 1.2;
  #define HL(L, C, k) { float d = dot(T, L), wr = clamp((dot(N, L) + .4) / 1.4, 0., 1.); vec3 h = normalize(L + V); float a = dot(normalize(T + N * .12), h), b = dot(normalize(T - N * .18), h); c += C * k * wr * (alb * (.35 + .65 * sqrt(max(1. - d * d, 0.))) + .10 * powr(max(1. - a * a, 0.), 70.) + (uHair + .05) * .35 * powr(max(1. - b * b, 0.), 18.)); }
  HL(uKeyDir, uKeyCol, ao) HL(uFillDir, uFillCol, ao) HL(uFireDir, uFireCol, ao * .7) HL(uLampDir, uLampCol, ao * .7)
  gl_FragColor = vec4(c, 1.);
}`

type Bit = { elf: Elf; t: number; dur: number; step: (t: number, e: Elf) => void }

/** Little scenes the elves play in the background. They never overlap more than two at a time. */
export class Elves {
  private cast: Elf[]
  private bits: Bit[] = []
  private turn = 0
  onJingle?: () => void
  readonly rudolph: Rudolph
  constructor(private santa: Santa) {
    this.cast = ([
      { kind: 0, suit: '#17492a', trim: '#8c1420', hair: '#8a5424', tone: '1 .98 .97', iris: '#2f5b3c', freckles: 0.9, gift: '#2b559c' },
      { kind: 1, suit: '#7c1420', trim: '#174d2a', hair: '#2a160c', tone: '.52 .41 .34', iris: '#3a2010', freckles: 0, gift: '#1b6b3d' },
      { kind: 2, suit: '#1d5349', trim: '#d9c9a6', hair: '#5b3216', tone: '.93 .88 .82', iris: '#3f5f78', freckles: 0.35, gift: '#6a3890' },
    ] as Looks[]).map((o) => new Elf(santa, o))
    for (const e of this.cast) santa.stage.farScene.add(e.root)
    this.rudolph = new Rudolph(santa)
  }
  get busy() { return this.bits.length > 0 || this.rudolph.here }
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
    this.rudolph.leave(); for (const b of this.bits) b.elf.root.visible = false; this.bits = []
    for (const side of [-1, 1]) {
      const z = -24, up0 = this.narrow ? 38 : 0, x = side * Math.min(76, this.edge(z) - (this.narrow ? 26.5 : 31)), size = this.narrow ? 0.75 : 1, beat = 60 / 212
      this.add(dur, (t, e) => {
        const up = ease(clamp(t / 0.5)) * ease(clamp((dur - t) / 0.4)), b = (t - 0.12) / beat, on = b > 0 && b < 32 && !(b > 14.6 && b < 16), k = on ? 0.25 + 0.75 * Math.abs(Math.sin((b % 1) * Math.PI)) : 0, sway = Math.sin(b * Math.PI / 2) * side
        e.root.scale.setScalar(size); e.root.position.set(x + sway * 1.6 * up, -122 + up * (45 + up0) + Math.abs(Math.sin(b * Math.PI / 2)) * 1.6 * up, z); e.root.rotation.set(0, -side * 0.16, side * -0.06 * up + sway * 0.05)
        e.pose({ run: 0, amt: 0, wave: b > 31 ? 1 : 0, carry: false, look: -side * 0.12 + sway * 0.1, t, nod: 0.05 * Math.sin(b * Math.PI), sing: k })
      })
    }
  }
  /** Two of them dance beside him: they hop on the beat, swing about, and throw an arm up in turn. */
  dance() {
    this.rudolph.leave(); for (const b of this.bits) b.elf.root.visible = false; this.bits = []; const beat = 60 / 132
    for (const side of [-1, 1]) {
      const z = -24, up0 = this.narrow ? 38 : 0, x = side * Math.min(76, this.edge(z) - (this.narrow ? 26.5 : 31)), size = this.narrow ? 0.75 : 1, dur = 60
      this.add(dur, (t, e) => {
        const up = ease(clamp(t / 0.5)) * ease(clamp((dur - t) / 0.4)), b = t / beat, hop = Math.abs(Math.sin(b * Math.PI)), sway = Math.sin(b * Math.PI / 2) * side, bar = Math.floor(b / 4) % 4
        e.root.scale.setScalar(size); e.root.position.set(x + sway * 3 * up, -122 + up * (45 + up0) + hop * 3.4 * up, z); e.root.rotation.set(0, -side * 0.16 + (bar === 3 ? 0.5 * Math.sin(b * Math.PI) : 0.18 * sway), sway * 0.12)
        e.pose({ run: b / 2, amt: 0.35, wave: bar % 2 ? clamp(0.5 + 0.5 * sway * side * 2) : 0, carry: false, look: sway * 0.2, t, nod: 0.12 * Math.sin(b * Math.PI * 2), sing: 0.35 * hop })
      })
    }
  }
  /** Whatever they were singing or dancing is over: down they go. */
  rest() { for (const b of this.bits) b.t = Math.max(b.t, b.dur - 0.4) }
  /** Called when Santa mentions or summons them. */
  summon() { if (this.rudolph.here) return; this.onJingle?.(); const r = Math.random(); if (r < 0.4) this.chase(); else if (r < 0.75) { this.peek(); if (Math.random() < 0.5) this.dash() } else this.dash() }

  /** The most famous reindeer of all puts his head in. The elves make room for him. */
  reindeer(side = -1) { for (const b of this.bits) b.elf.root.visible = false; this.bits = []; this.rudolph.visit(side) }

  update(dt: number) {
    this.rudolph.update(dt)
    for (const b of this.bits) { b.t += dt; b.elf.root.visible = b.t >= 0 && b.t < b.dur; if (b.elf.root.visible) b.step(b.t, b.elf) }
    this.bits = this.bits.filter((b) => b.t < b.dur); this.santa.stage.farActive = this.rudolph.here || this.bits.some((b) => b.t >= 0)
  }
}
