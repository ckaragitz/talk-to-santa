import * as THREE from 'three'
import { cloth, type Stuff } from './cloth.ts'
import type { Santa } from './santa.ts'

export const DESK_Y = -51
export type PropName = 'mug' | 'cookie' | 'gift' | 'bells' | 'teddy' | 'list' | 'quill' | 'book' | 'cane'
type Side = 'Left' | 'Right'

interface Prop { obj: THREE.Group; home: THREE.Matrix4; held: Side | 'both' | null; offset: THREE.Matrix4; from: THREE.Matrix4; back: number; stowed: boolean }

const M = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1))
/** A flat band of ribbon bent along a curve, a little rolled at its edges. */
const loop = (c: THREE.Curve<THREE.Vector3>, w: number) => { const n = 40, m = 6, P: number[] = [], I: number[] = []; for (let i = 0; i <= n; i++) { const p = c.getPointAt(i / n), t = c.getTangentAt(i / n), pinch = 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, Math.max(0, i / n))) ** 0.6; for (let k = 0; k <= m; k++) { const z = (k / m) * 2 - 1, q = -0.16 * z * z; P.push(p.x - t.y * q, p.y + t.x * q, z * w * pinch); if (i && k) { const b = i * (m + 1) + k; I.push(b, b - 1, b - m - 2, b, b - m - 2, b - m - 1) } } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((P.length / 3) * 2), 2)); g.setIndex(I); g.computeVertexNormals(); return g }
const lathe = (pts: number[][], seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg)

/** Santa's desk and everything on it. Props follow the hand that holds them and glide home when released. */
export class Props {
  readonly items = {} as Record<PropName, Prop>
  childName = ''
  private steam: THREE.Mesh
  /** moving parts and their stand-ins in the shadow pass */
  private pairs: [THREE.Object3D, THREE.Object3D][] = []
  private ribbon: THREE.Group
  private bow: THREE.Group
  private strips: THREE.BufferGeometry[]
  private tailGeo: THREE.BufferGeometry[]
  private tails: THREE.Mesh[]
  private roller!: THREE.Group
  private sheet!: THREE.Mesh
  private pages: THREE.Mesh[] = []
  private bookHalves: THREE.Group[] = []
  private listTex: THREE.CanvasTexture
  /** the two spreads of the story, both drawn before the call, so nothing has to be sent to the screen while a page turns */
  private spreads: THREE.CanvasTexture[] = []; private pageMats: THREE.ShaderMaterial[] = []
  private cookieBite: THREE.Mesh[] = []
  private teddyArm: THREE.Group
  private check = 0
  /** 0 open box corner .. 1 fully wrapped with a bow */
  wrapped = 1
  steamUniform = { value: 0 }

  constructor(private santa: Santa) {
    const { stage, tex } = santa, u = stage.u, paint = (color: string, rough = 0.5, tint?: THREE.Texture, normal?: THREE.Texture, scale = 1, stuff?: Stuff) => cloth('PAINT', u, { tint, normal }, { color, rough, scale, stuff }), of = (stuff: Stuff, color: string, rough: number) => paint(color, rough, undefined, undefined, 1, stuff)
    const flat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, p = [0, 0, 0], r = [0, 0, 0], s: number | number[] = 1) => {
      const o = new THREE.Mesh(g, m); o.position.set(p[0], p[1], p[2]); o.rotation.set(r[0], r[1], r[2]); if (typeof s === 'number') o.scale.setScalar(s); else o.scale.set(s[0], s[1], s[2]); o.frustumCulled = false; parent.add(o); return o
    }
    // ---- desk
    const desk = new THREE.Group(); stage.scene.add(desk)
    const top = new THREE.BoxGeometry(190, 5, 62, 1, 1, 1), uv = top.getAttribute('uv'), pos = top.getAttribute('position')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 62, (pos.getZ(i) + pos.getY(i)) / 62)
    mesh(top, paint('#c98f5c', 0.42, tex.woodD, tex.woodN), desk, [0, DESK_Y - 2.5, 37 + 31])

    const add = (name: PropName, home: THREE.Matrix4, stowed = false, scale = 1) => {
      const inner = new THREE.Group(); inner.scale.setScalar(scale)
      const obj = new THREE.Group(); obj.add(inner); obj.matrixAutoUpdate = false; obj.matrix.copy(home); stage.scene.add(obj)
      this.items[name] = { obj, home, held: null, offset: new THREE.Matrix4(), from: home.clone(), back: 1, stowed }; obj.visible = !stowed
      return inner
    }
    const gold = cloth('GOLD', u), red = of('GLAZE', '#a30f1a', 0.26), white = of('GLAZE', '#efe9de', 0.32)

    // ---- cocoa
    const mug = add('mug', M(-22, DESK_Y, 44, 0.15))
    mesh(lathe([[0, 0.1], [3.4, 0.1], [3.9, 0.5], [4.1, 2], [4.15, 8.6], [4.3, 9.2], [4.05, 9.4], [3.8, 9.1], [3.7, 7.9]]), red, mug)
    mesh(new THREE.TorusGeometry(2.4, 0.62, 14, 32, Math.PI * 1.25), red, mug, [4.4, 4.9, 0], [0, 0, -Math.PI * 0.62])
    mesh(new THREE.CircleGeometry(3.76, 40), paint('#4a2413', 0.3), mug, [0, 8.0, 0], [-Math.PI / 2, 0, 0])
    const cream = of('BAKED', '#fff6ea', 0.8)
    for (const [x, z, s] of [[-1.3, 0.5, 1], [1.2, -0.9, 0.9], [0.8, 1.5, 0.85], [-0.6, -1.7, 0.95], [2.2, 0.8, 0.7]]) mesh(new THREE.CapsuleGeometry(0.72, 0.5, 6, 14), cream, mug, [x, 8.45, z], [0.9 * x, z, 0.8], s)
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; mesh(new THREE.OctahedronGeometry(0.62), white, mug, [Math.cos(a) * 4.12, 4.6 + (i % 2) * 1.2, Math.sin(a) * 4.12], [0, -a, 0], [0.3, 1, 1]) }
    this.steam = mesh(new THREE.PlaneGeometry(9, 17, 1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: u.uTime, uK: this.steamUniform },
      vertexShader: 'varying vec2 q; void main(){ q = uv; vec4 c = modelViewMatrix * vec4(0., position.y, 0., 1.); c.x += position.x; gl_Position = projectionMatrix * c; }',
      fragmentShader: `varying vec2 q; uniform float uTime, uK; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
        void main(){ float w = n(vec2(q.y * 2.5 - uTime * .7, 3.)) - .5; float x = q.x - .5 + w * q.y * .7; float d = n(vec2(x * 7., q.y * 4. - uTime * 1.1)) * n(vec2(x * 13. + 4., q.y * 7. - uTime * 1.7)); float a = d * smoothstep(.34, .0, abs(x)) * smoothstep(0., .15, q.y) * smoothstep(1., .35, q.y); gl_FragColor = vec4(vec3(1., .93, .85) * .5, a * .8); }`,
    }), mug, [0, 16.5, 0])
    this.steam.renderOrder = 5

    // ---- cookies
    const plate = new THREE.Group(); plate.position.set(25, DESK_Y, 46); stage.scene.add(plate)
    mesh(lathe([[0, 0.3], [5.4, 0.3], [7.6, 1.1], [7.9, 1.25], [7.6, 0.9], [5.2, 0], [0, 0]]), white, plate)
    const dough = of('BAKED', '#b87636', 0.85), chip = paint('#2a130a', 0.35)
    const cookieGeo = (bite: boolean) => { const s = new THREE.Shape(); for (let i = 0; i <= 60; i++) { const a = (i / 60) * Math.PI * 2; let r = 3.1 + 0.12 * Math.sin(a * 7) + 0.08 * Math.sin(a * 13); if (bite) { const d = Math.abs(Math.atan2(Math.sin(a + 1.57), Math.cos(a + 1.57))); if (d < 0.62) r -= 1.5 * Math.cos((d / 0.62) * 1.57) + 0.18 * Math.sin(a * 22) } i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r) } return new THREE.ExtrudeGeometry(s, { depth: 0.55, bevelEnabled: true, bevelSize: 0.22, bevelThickness: 0.22, bevelSegments: 3, curveSegments: 40 }) }
    const cookie = (parent: THREE.Object3D, bite = false) => { const g = new THREE.Group(); parent.add(g); mesh(cookieGeo(bite), dough, g, [0, 0, -0.3]); for (const [x, y] of [[-1.6, 0.3], [0.4, -1.5], [1.7, 0.1], [-0.3, 0.5], [-1.1, -1.4], [1.2, -1.2], [0.7, 1.0]]) mesh(new THREE.SphereGeometry(0.42, 12, 10), chip, g, [x, y, 0.48], [0, 0, 0], [1, 1, 0.6]); return g }
    for (const [x, y, z, r] of [[-2.2, 1.0, 1.2, 0.3], [2.4, 1.0, -0.8, 2], [-0.2, 1.75, -2.3, 1.1]]) { const c = cookie(plate); c.position.set(x, y, z); c.rotation.set(-Math.PI / 2 + 0.12, 0, r) }
    const ck = add('cookie', M(25, DESK_Y + 5.2, 46.2, -0.1, -0.32), false, 1.18); const whole = cookie(ck), bitten = cookie(ck, true); bitten.visible = false; this.cookieBite = [whole as unknown as THREE.Mesh, bitten as unknown as THREE.Mesh]

    // ---- the present he is wrapping
    const gift = add('gift', M(0, DESK_Y, 44.5, 0)); const paper = canvas(256, 256, (c) => { c.fillStyle = '#0f6a37'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#f7f1df'; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) star(c, 32 + x * 64 + (y % 2) * 32, 32 + y * 64, 13) }); paper.wrapS = paper.wrapT = THREE.RepeatWrapping
    mesh(round(14, 9.5, 10), paint('#ffffff', 0.38, paper, undefined, 1.4, 'PAPER'), gift, [0, 4.75, 0])
    this.ribbon = new THREE.Group(); gift.add(this.ribbon); const satin = of('SATIN', '#b30f1c', 0.34)
    mesh(round(1.7, 9.75, 10.25), satin, this.ribbon, [0, 4.75, 0])
    this.strips = [-1, 1].map(() => { const g = new THREE.BufferGeometry(), n = 24; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * 6), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((n + 1) * 6), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((n + 1) * 4), 2)); const I: number[] = []; for (let i = 0; i < n; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(I); return g })
    this.strips.forEach((g) => mesh(g, satin, gift)); this.tailGeo = this.strips.map((g) => g.clone()); this.tails = this.tailGeo.map((g) => { const m = mesh(g, satin, stage.scene); m.visible = false; return m })
    this.bow = new THREE.Group(); this.bow.position.set(0, 9.7, 0); gift.add(this.bow)
    for (let i = 0; i < 8; i++) { const low = i < 5, a = (i / (low ? 5 : 3)) * 6.283 + (low ? 0.3 : 0.9), k = low ? 1 : 0.72, c = new THREE.CatmullRomCurve3([[0, 0.15, 0], [1.6, 1.55, 0], [3.3, 2.0, 0], [4.1, 1.15, 0], [3.2, 0.3, 0], [1.4, 0.35, 0], [0, 0.1, 0]].map(([x, y]) => new THREE.Vector3(x * k, y * k + (low ? 0 : 0.8), 0))); mesh(loop(c, 0.95 * k), satin, this.bow, [0, 0, 0], [0, a, 0]) }
    mesh(new THREE.SphereGeometry(0.8, 16, 12), satin, this.bow, [0, 1.3, 0], [0, 0, 0], [1.1, 0.7, 1.1])

    // ---- sleigh bells on a red strap, held at the top
    const bells = add('bells', M(26, -61, 28, 0, 0, Math.PI / 2), true); mesh(round(2.6, 21, 0.5), red, bells, [0, -7, 0])
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const y = -5.2 - i * 3.6 - (s > 0 ? 1.4 : 0); mesh(new THREE.SphereGeometry(1.75, 26, 20), gold, bells, [s * 1.7, y, 0.9]); mesh(new THREE.BoxGeometry(0.3, 2.0, 3.3), chip, bells, [s * 1.7, y - 0.45, 1.15]) }

    // ---- teddy
    const teddy = add('teddy', M(32, DESK_Y, 36.5, -0.3), false, 1.35), plush = of('PLUSH', '#9a6233', 0.95), pale = of('PLUSH', '#d2ab78', 0.95), S = new THREE.SphereGeometry(1, 28, 22)
    mesh(S, plush, teddy, [0, 4.4, 0], [0, 0, 0], [4, 4.5, 3.6]); mesh(S, pale, teddy, [0, 4.2, 1.35], [0, 0, 0], [2.7, 3.2, 2.6]); mesh(S, plush, teddy, [0, 10.8, 0.2], [0, 0, 0], [3.5, 3.2, 3.1]); mesh(S, pale, teddy, [0, 10.1, 2.7], [0, 0, 0], [1.5, 1.2, 1.2])
    for (const s of [-1, 1]) { mesh(S, plush, teddy, [s * 2.7, 13.3, 0], [0, 0, 0], [1.3, 1.3, 0.8]); mesh(S, pale, teddy, [s * 2.7, 13.2, 0.5], [0, 0, 0], [0.8, 0.8, 0.5]); mesh(S, chip, teddy, [s * 1.2, 11.5, 2.85], [0, 0, 0], 0.38); mesh(S, plush, teddy, [s * 2.7, 1.4, 3.4], [0.2, s * 0.3, 0], [1.6, 1.5, 3]); mesh(S, pale, teddy, [s * 3.1, 1.5, 6.0], [0, 0, 0], [1.1, 1.1, 0.5]) }
    mesh(S, chip, teddy, [0, 10.6, 3.75], [0, 0, 0], [0.6, 0.42, 0.4]); mesh(S, plush, teddy, [-3.8, 5.6, 1.2], [0.5, 0, -0.7], [1.3, 3, 1.3])
    this.teddyArm = new THREE.Group(); this.teddyArm.position.set(3.2, 7.2, 0.6); teddy.add(this.teddyArm); mesh(S, plush, this.teddyArm, [1.4, -1.6, 0.6], [0.4, 0, 0.75], [1.3, 3, 1.3])
    mesh(new THREE.TorusGeometry(2.5, 0.5, 10, 30), satin, teddy, [0, 8.1, 0.3], [Math.PI / 2, 0, 0]); for (const s of [-1, 1]) mesh(S, satin, teddy, [s * 1.3, 8.0, 2.9], [0, 0, s * 0.3], [1.3, 0.8, 0.4])

    // ---- the Nice List
    const list = add('list', M(25, -61, 30, 0, Math.PI / 2), true, 0.86); this.listTex = canvas(768, 1152, () => {})
    const sheet = new THREE.PlaneGeometry(23, 32, 20, 32); sheet.translate(0, -16.2, 0.95); const sp = sheet.getAttribute('position'); for (let i = 0; i < sp.count; i++) sp.setZ(i, sp.getZ(i) + 0.45 * Math.cos(sp.getX(i) * 0.13) - 0.45)
    sheet.computeVertexNormals(); this.sheet = mesh(sheet, paint('#ffffff', 0.85, this.listTex), list); { const o = this.sheet.material as THREE.Material; o.polygonOffset = true; o.polygonOffsetFactor = 0; o.polygonOffsetUnits = -30000 }          // the fur of his cuff, behind the paper, must not poke through it
    const wood = paint('#6e3c1c', 0.35), parch = paint('#ead9b0', 0.85)
    const rod = (g: THREE.Object3D) => { mesh(new THREE.CylinderGeometry(1.05, 1.05, 24, 20), parch, g, [0, 0, 0], [0, 0, Math.PI / 2]); for (const s of [-1, 1]) { mesh(new THREE.CylinderGeometry(0.7, 0.7, 3, 16), wood, g, [s * 13, 0, 0], [0, 0, Math.PI / 2]); mesh(S, gold, g, [s * 15, 0, 0], [0, 0, 0], 1.05) } }
    rod(list); this.roller = new THREE.Group(); list.add(this.roller); rod(this.roller); this.unroll(0)
    // ---- quill in its inkwell; the origin is the nib
    const well = new THREE.Group(); well.position.set(-32, DESK_Y, 43); stage.scene.add(well); mesh(lathe([[0, 0.05], [2.3, 0.05], [2.5, 0.5], [2.4, 2.2], [1.5, 3.0], [1.45, 3.6], [1.1, 3.6], [1.1, 1]]), paint('#1c2a55', 0.12), well)
    const quill = add('quill', M(-32, DESK_Y + 0.8, 43, -0.7, -0.05, 0.06)); mesh(new THREE.CylinderGeometry(0.17, 0.07, 12, 8), paint('#e9d9b4', 0.5), quill, [0, 6, 0]); mesh(new THREE.ConeGeometry(0.16, 1.4, 8), gold, quill, [0, 0.5, 0], [Math.PI, 0, 0])
    // the feather: soft barbs either side of the shaft, split here and there, curling back at the tip
    const vane = canvas(256, 768, (c) => {
      const y0 = 760, H = 750, side = (k: number, s: number) => (s > 0 ? 104 : 74) * Math.sin(Math.min(1, k * 1.25 + 0.12) * Math.PI * 0.5) * Math.sqrt(Math.max(0, 1 - k ** 5)) * (1 - 0.12 * Math.sin(k * 9 + s))
      c.lineCap = 'round'; for (const s of [-1, 1]) for (let i = 0; i < 430; i++) { const k = i / 430, notch = Math.sin(i * 0.19 + s * 2) > 0.93 || (k > 0.55 && Math.sin(i * 0.083 + s) > 0.97) ? 0.45 : 1, w = side(k, s) * notch * (0.96 + 0.04 * Math.sin(i * 7.1)), x = 118, y = y0 - k * H * 0.97, g = 232 + 18 * Math.sin(i * 1.7) - 22 * (i % 7 === 0 ? 1 : 0); c.strokeStyle = `rgb(${g},${g - 4},${g - 12})`; c.lineWidth = 3.4; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + s * w * 0.6, y - 16, x + s * w, y - 46 - 20 * k); c.stroke() }
      c.strokeStyle = '#d9c391'; c.lineWidth = 7; c.beginPath(); c.moveTo(118, 768); c.lineTo(118, 60); c.stroke()
    }); vane.generateMipmaps = false; vane.minFilter = THREE.LinearFilter
    const fg = new THREE.PlaneGeometry(5, 15, 6, 16), fp = fg.getAttribute('position'); for (let i = 0; i < fp.count; i++) { const x = fp.getX(i) + 0.2, y = fp.getY(i) + 7.5; fp.setXYZ(i, x + 0.012 * y * y * 0.6, y, -0.05 * x * x - 0.012 * y * y) } fg.computeVertexNormals(); mesh(fg, paint('#ffffff', 0.85, vane), quill, [0, 10.5, 0])

    // ---- the big storybook
    const book = add('book', M(-22, -67, 29, 0.2, -0.3), true); this.spreads = [0, 1].map(() => canvas(1024, 640, () => {})); const cover = cloth('PAINT', u, { normal: tex.leather }, { color: '#7a1420', rough: 0.45 }), page = (i: number) => paint('#ffffff', 0.9, this.spreads[i]); this.pageMats = [page(0), page(0)]
    for (const s of [-1, 1]) {
      const h = new THREE.Group(); book.add(h); this.bookHalves.push(h); mesh(round(15.5, 21, 0.7), cover, h, [s * 7.9, 0, -0.75]); mesh(round(14.2, 19.6, 1.2), paint('#f3e6c6', 0.9), h, [s * 7.3, 0, 0.15])
      const pg = new THREE.PlaneGeometry(14, 19.4, 14, 1), p = pg.getAttribute('position'), t = pg.getAttribute('uv'); for (let i = 0; i < p.count; i++) { const k = (p.getX(i) + 7) / 14; t.setX(i, s < 0 ? k * 0.5 : 0.5 + k * 0.5); p.setZ(i, 0.5 * Math.sin(k * Math.PI)) } pg.computeVertexNormals(); mesh(pg, this.pageMats[s < 0 ? 0 : 1], h, [s * 7.15, 0, 0.82])
      for (const y of [9.8, -9.8]) mesh(round(2.4, 2.4, 0.95), gold, h, [s * 14.6, y, -0.75])
    }
    // the page that turns: the old right-hand page on its front, the new left-hand page on its back
    this.pages = [0, 1].map((i) => { const g = new THREE.PlaneGeometry(14, 19.4, 20, 1), t = g.getAttribute('uv'), m = page(i); m.side = THREE.FrontSide; if (i) (g.index!.array as Uint16Array).reverse(); for (let j = 0; j < t.count; j++) t.setX(j, 0.5 + (i ? -0.5 : 0.5) * t.getX(j)); const o = mesh(g, m, book); o.visible = false; return o })
    mesh(new THREE.CylinderGeometry(0.9, 0.9, 21, 14), cover, book, [0, 0, -0.9]); this.setBook(0)
const cov = canvas(512, 704, (c) => { c.fillStyle = '#7a1420'; c.fillRect(0, 0, 512, 704); c.strokeStyle = '#e8bd5a'; c.lineWidth = 10; c.strokeRect(34, 34, 444, 636); c.lineWidth = 3; c.strokeRect(52, 52, 408, 600); c.fillStyle = '#f0cb6e'; c.textAlign = 'center'; c.font = 'italic bold 78px Georgia, serif'; c.fillText('Christmas', 256, 180); c.fillText('Stories', 256, 268); star(c, 256, 440, 104); c.fillStyle = '#7a1420'; star(c, 256, 440, 70); c.fillStyle = '#f0cb6e'; star(c, 256, 440, 44); for (const x of [120, 392]) star(c, x, 590, 22) })
    mesh(new THREE.PlaneGeometry(14.6, 20), paint('#ffffff', 0.4, cov), this.bookHalves[0], [-7.9, 0, -1.13], [0, Math.PI, 0])

    // ---- candy cane
    const stripes = canvas(64, 64, (c) => { c.fillStyle = '#fff8f2'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#c80f1e'; for (const x of [-64, 0]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 32, 0); c.lineTo(x + 96, 64); c.lineTo(x + 64, 64); c.fill() } }); stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping
    const cane = add('cane', M(-26, -61, 28, 0, 0, -Math.PI / 2), true, 1.3); mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -6, 0], [0, 0, 0], [0, 4, 0], [0.7, 6.1, 0], [2.4, 6.9, 0], [4.1, 6.1, 0], [4.6, 4.2, 0]].map((p) => new THREE.Vector3(...(p as [number, number, number])))), 80, 0.72, 14), paint('#ffffff', 0.2, stripes, undefined, 1), cane); const cu = (cane.children[0] as THREE.Mesh).geometry.getAttribute('uv'); for (let i = 0; i < cu.count; i++) cu.setX(i, cu.getX(i) * 9)

    for (const root of [...Object.values(this.items).map((i) => i.obj), desk, plate, well]) { const c = root.clone(true); const A: THREE.Object3D[] = [], B: THREE.Object3D[] = []; root.traverse((o) => { A.push(o) }); c.traverse((o) => { B.push(o) }); if (root !== desk && root !== plate && root !== well) A.forEach((o, i) => { if (i && o !== this.steam) this.pairs.push([o, B[i]]) }); c.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { if (m.geometry.type === 'PlaneGeometry' && root === this.items.mug.obj) m.visible = false; m.material = flat } }); if (root === desk) continue; c.matrixAutoUpdate = root.matrixAutoUpdate; if (!root.matrixAutoUpdate) c.matrix = root.matrix; stage.shadowScene.add(c); const it = Object.values(this.items).find((i) => i.obj === root); if (it) (it as Prop & { shadow?: THREE.Object3D }).shadow = c }
    this.drawList(); this.spreads.forEach((t, i) => { this.drawBook(t, i); stage.renderer.initTexture(t) }); this.setWrap(1)
  }

  /** The thing on the desk under this point of the picture (-1..1 both ways, up is up), a little generously for small fingers. */
  at(x: number, y: number): PropName | null {
    const c = this.santa.stage.camera, box = new THREE.Box3(), v = new THREE.Vector3(); let best: PropName | null = null, near = 9
    for (const n in this.items) {
      const o = this.items[n as PropName]; if (!o.obj.visible || o.held || o.stowed) continue
      box.setFromObject(o.obj); if (box.isEmpty()) continue; let x0 = 9, x1 = -9, y0 = 9, y1 = -9
      for (let i = 0; i < 8; i++) { v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(c); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y) }
      const px = 0.05 / Math.min(1, c.aspect), dx = (x - (x0 + x1) / 2) / ((x1 - x0) / 2 + px), dy = (y - (y0 + y1) / 2) / ((y1 - y0) / 2 + 0.04), d = Math.max(Math.abs(dx), Math.abs(dy)); if (d < 1 && d < near) { near = d; best = n as PropName }
    }
    return best
  }

  /** Unroll the list: 0 is a tight scroll, 1 hangs open. */
  unroll(k: number) { const l = Math.max(0.02, k); this.sheet.scale.y = l; this.sheet.visible = k > 0.01; this.roller.position.set(0, -32.4 * l - 0.6 * (1 - l), 0.2 + 1.9 * (1 - l) * (k < 0.02 ? 1 : 0)) }
  /** The point on the list where the check mark is being drawn, in the list's own space. */
  checkPoint(k: number, out = new THREE.Vector3()) { const a = Math.min(1, k / 0.4), b = Math.max(0, (k - 0.4) / 0.6), px = 100 + 20 * a + 52 * b, py = 334 + 24 * a - 74 * b; return out.set((px / 768 - 0.5) * 23, -0.2 - (py / 1152) * 32, 1.1).multiplyScalar(0.86) }

  /** Where the ribbon end is on its way up the side of the box and over to the knot, in the gift's space. */
  ribbonPoint(side: number, k: number, out = new THREE.Vector3(), off = 0) { const L = 9.6 + 7.1, l = k * L; return l < 9.6 ? out.set(side * (7.16 + off), l, 0) : out.set(side * (7.1 - (l - 9.6)), 9.72 + off, 0) }
  private strip(g: THREE.BufferGeometry, at: (k: number, p: THREE.Vector3) => void, wide: THREE.Vector3) {
    const P = g.getAttribute('position') as THREE.BufferAttribute, n = P.count / 2 - 1, p = new THREE.Vector3(); for (let i = 0; i <= n; i++) { at(i / n, p); P.setXYZ(i * 2, p.x - wide.x, p.y - wide.y, p.z - wide.z); P.setXYZ(i * 2 + 1, p.x + wide.x, p.y + wide.y, p.z + wide.z) } P.needsUpdate = true; g.computeVertexNormals()
  }
  /** Loose ribbon ends running from the knot to his fingertips (world space), or none. */
  setTails(ends: THREE.Vector3[] | null) {
    this.tails.forEach((m, i) => { m.visible = !!ends; if (!ends) return; const a = new THREE.Vector3(0, 9.9, 0).applyMatrix4(this.items.gift.obj.matrix), b = ends[i], d = a.distanceTo(b); this.strip(this.tailGeo[i], (k, p) => { p.lerpVectors(a, b, k * 1.12); p.y -= Math.sin(Math.min(1, k * 1.12) * Math.PI) * Math.max(0.3, 5 - d * 0.25) + Math.max(0, k * 1.12 - 1) * 26 }, new THREE.Vector3(0, 0.25, 0.75)) })
  }

  /** Attach to a hand (or both), keeping whatever offset it has right now, or an explicit one from the wrist. */
  hold(name: PropName, side: Side | 'both') { const p = this.items[name]; p.stowed = false; p.obj.visible = true; p.held = side; if (side !== 'both') p.offset.copy(this.hand(side)).invert().multiply(p.obj.matrix) }
  release(name: PropName) { const p = this.items[name]; if (!p.held) return; p.held = null; p.from.copy(p.obj.matrix); p.back = 0 }
  /** Explicit placement, for things carried between two hands. */
  place(name: PropName, m: THREE.Matrix4) { const p = this.items[name]; p.stowed = false; p.obj.visible = true; p.held = 'both'; p.obj.matrix.copy(m) }
  bite(b: boolean) { this.cookieBite[0].visible = !b; this.cookieBite[1].visible = b }
  /** 0 the arm hangs by his side, 1 it is up beside his head, well clear of it and a little toward you; `wag` swings the paw. */
  teddyWave(k: number, wag = 0) { this.teddyArm.rotation.set(-0.35 * k, -0.3 * k, 1.72 * k + wag); this.teddyArm.position.set(3.2 + 0.5 * k, 7.2 - 0.3 * k, 0.6 + 0.9 * k) }
  private hand(side: Side) { return this.santa.body.pin(side + 'Hand', new THREE.Matrix4()) }

  setBook(open: number) { this.bookHalves[0].rotation.y = (1 - open) * Math.PI * 0.985; this.bookHalves[1].rotation.y = 0; this.bookHalves[0].position.z = (1 - open) * 1.9 }
  /** A point on the turning page, `s` of the way from the spine to its edge. The paper bends as it is drawn over, and its edge stays nearer the book than a stiff board's would. */
  leaf(k: number, s: number, out = new THREE.Vector3()) {
    const a = k * Math.PI, f = 0.95 * Math.sin(a), t0 = a - f, L = 14, x = f < 0.01 ? s * L * Math.cos(a) : (L / (2 * f)) * (Math.sin(t0 + 2 * f * s) - Math.sin(t0)), z = f < 0.01 ? s * L * Math.sin(a) : (L / (2 * f)) * (Math.cos(t0) - Math.cos(t0 + 2 * f * s))
    return out.set(x + 0.1 * Math.cos(a), 0, 0.88 + z + 0.5 * Math.sin(s * Math.PI) * Math.cos(a) ** 2)
  }
  /** 0 the first spread lies open, 1 the second. */
  turnPage(k: number) {
    const on = k > 0 && k < 1, p = new THREE.Vector3(); this.pageMats[0].uniforms.uTint.value = this.spreads[k >= 1 ? 1 : 0]; this.pageMats[1].uniforms.uTint.value = this.spreads[k > 0 ? 1 : 0]
    for (const m of this.pages) { m.visible = on; if (!on) continue; const a = m.geometry.getAttribute('position') as THREE.BufferAttribute, n = a.count / 2; for (let i = 0; i < n; i++) { this.leaf(k, i / (n - 1), p); a.setXYZ(i, p.x, 9.7, p.z); a.setXYZ(n + i, p.x, -9.7, p.z) } a.needsUpdate = true; m.geometry.computeVertexNormals() }
  }

  setChild(name: string) { this.childName = name; this.drawList() }
  setCheck(n: number) { if (n !== this.check) { this.check = n; this.drawList() } }

  private drawList() {
    const c = this.listTex.image.getContext('2d') as CanvasRenderingContext2D, W = 768, H = 1152; const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#f6e8c3'); g.addColorStop(1, '#e8d19c'); c.fillStyle = g; c.fillRect(0, 0, W, H)
    c.strokeStyle = '#a4161f'; c.lineWidth = 8; c.strokeRect(34, 34, W - 68, H - 68); c.lineWidth = 2; c.strokeRect(50, 50, W - 100, H - 100); c.textAlign = 'center'; c.fillStyle = '#a4161f'; c.font = 'bold 92px Georgia, serif'; c.fillText('Nice List', W / 2, 206); c.font = 'italic 34px Georgia, serif'; c.fillStyle = '#5c3a1c'; c.fillText('checked twice', W / 2, 256)
    const rows = [this.childName || 'You!', '', '', '', '', '', '']; c.textAlign = 'left'
    rows.forEach((r, i) => { const y = 356 + i * 112; c.strokeStyle = '#8a6a3a'; c.lineWidth = 5; c.strokeRect(96, y - 46, 54, 54); if (r) { let s = 92; do c.font = `bold ${(s -= 6)}px "Snell Roundhand", "Savoye LET", "Brush Script MT", Georgia, cursive`; while (c.measureText(r).width > 500 && s > 30); c.fillStyle = '#17408a'; c.fillText(r, 184, y + 6) } else { c.strokeStyle = 'rgba(40,40,90,.55)'; c.lineWidth = 5; c.beginPath(); for (let x = 0; x < 260 + ((i * 97) % 170); x += 6) c.lineTo(188 + x, y - 14 + Math.sin(x * 0.11 + i) * 11 * Math.sin(x * 0.031 + i * 2)); c.stroke() }
      if (i > 0 || this.check > 0) { c.strokeStyle = i ? '#1b7a3a' : '#c4111f'; c.lineWidth = i ? 10 : 15; c.lineCap = 'round'; const k = i ? 1 : this.check; c.beginPath(); c.moveTo(100, y - 22); c.lineTo(100 + 20 * Math.min(1, k * 2.5), y - 22 + 24 * Math.min(1, k * 2.5)); if (k > 0.4) c.lineTo(120 + 52 * ((k - 0.4) / 0.6), y + 2 - 72 * ((k - 0.4) / 0.6)); c.stroke() } })
    this.listTex.needsUpdate = true
  }

  /** Two hand-drawn story spreads. */
  private drawBook(on: THREE.CanvasTexture, page: number) {
    const c = on.image.getContext('2d') as CanvasRenderingContext2D; c.fillStyle = '#f8eed6'; c.fillRect(0, 0, 1024, 640); const sky = c.createLinearGradient(0, 40, 0, 600); sky.addColorStop(0, '#12285c'); sky.addColorStop(1, '#4a6fae'); c.fillStyle = sky; c.fillRect(36, 40, 440, 560); c.fillStyle = '#fff'; for (let i = 0; i < 70; i++) { c.beginPath(); c.arc(40 + ((i * 137) % 430), 44 + ((i * 89) % 540), 1.5 + (i % 3) * 1.4, 0, 7); c.fill() }
    c.beginPath(); c.arc(380, 130, 44, 0, 7); c.fillStyle = '#ffeeb0'; c.fill(); c.fillStyle = '#eef4ff'; c.beginPath(); c.moveTo(36, 600); c.quadraticCurveTo(200, 440, 476, 520); c.lineTo(476, 600); c.fill()
    if (page % 2 === 0) { c.fillStyle = '#6b3d1f'; c.fillRect(150, 400, 130, 100); c.fillStyle = '#a4161f'; c.beginPath(); c.moveTo(130, 405); c.lineTo(215, 330); c.lineTo(300, 405); c.fill(); c.fillStyle = '#ffd76a'; c.fillRect(172, 430, 30, 34); c.fillRect(228, 430, 30, 34) }
    else { c.strokeStyle = '#7a4a22'; c.fillStyle = '#8b5a2b'; c.lineWidth = 9; c.beginPath(); c.ellipse(230, 410, 72, 42, 0, 0, 7); c.fill(); c.beginPath(); c.arc(318, 350, 34, 0, 7); c.fill(); for (const x of [185, 210, 255, 280]) { c.beginPath(); c.moveTo(x, 440); c.lineTo(x - 6, 510); c.stroke() } c.beginPath(); c.moveTo(310, 322); c.lineTo(292, 270); c.moveTo(300, 295); c.lineTo(276, 288); c.moveTo(328, 320); c.lineTo(346, 270); c.moveTo(338, 294); c.lineTo(362, 286); c.stroke(); c.fillStyle = '#e0202c'; c.beginPath(); c.arc(352, 356, 14, 0, 7); c.fill() }
    c.fillStyle = '#a4161f'; c.font = 'bold 120px Georgia, serif'; c.fillText(page % 2 ? 'R' : 'O', 556, 170); c.fillStyle = '#4a3520'; c.font = '34px Georgia, serif'; (page % 2 ? ['udolph had a', 'shiny red nose,', 'and it glowed', 'so very bright!'] : ['nce upon a time,', 'at the snowy', 'North Pole,', 'there was a', 'cozy little house.']).forEach((t, i) => c.fillText(t, i < 2 ? 650 : 556, 120 + i * 62 + (i > 1 ? 16 : 0)))
    on.needsUpdate = true
  }

  /** 0 plain paper .. 1 ribbon meets at the top; bow 0..1 */
  setWrap(k: number, bow = k >= 1 ? 1 : 0) { this.wrapped = k; this.strips.forEach((g, i) => this.strip(g, (t, p) => this.ribbonPoint(i ? 1 : -1, t * Math.max(0.001, k), p, 0.5 * THREE.MathUtils.smoothstep(t, 0.8, 1) * Math.min(1, (1 - k) * 6)), new THREE.Vector3(0, 0, 0.85))); this.ribbon.visible = bow > 0.02; this.ribbon.scale.set(1, 1, THREE.MathUtils.smoothstep(bow, 0, 0.5) * 0.999 + 0.001); this.bow.scale.setScalar(Math.max(0.001, THREE.MathUtils.smoothstep(bow, 0.15, 1))) }

  update(dt: number) {
    for (const [a, b] of this.pairs) { b.visible = a.visible; b.position.copy(a.position); b.quaternion.copy(a.quaternion); b.scale.copy(a.scale) }
    for (const p of Object.values(this.items)) {
      if (p.held && p.held !== 'both') p.obj.matrix.copy(this.hand(p.held)).multiply(p.offset)
      else if (!p.held && p.back < 1) {
        p.back = Math.min(1, p.back + dt * 2.4); const k = p.back * p.back * (3 - 2 * p.back), a = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()] as const, b = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()] as const
        p.from.decompose(...a); p.home.decompose(...b); a[0].lerp(b[0], k); a[0].y += Math.sin(k * Math.PI) * 1.2; a[1].slerp(b[1], k); p.obj.matrix.compose(a[0], a[1], new THREE.Vector3(1, 1, 1)); if (p.back >= 1 && p.home.elements[13] < -58) { p.stowed = true; p.obj.visible = false }
      }
      p.obj.matrixWorldNeedsUpdate = true; const s = (p as Prop & { shadow?: THREE.Object3D }).shadow; if (s) { s.matrixWorldNeedsUpdate = true; s.visible = p.obj.visible }
    }
  }
}

function round(w: number, h: number, d: number) { const r = Math.min(w, h, d) * 0.16, s = new THREE.Shape(), x = w / 2 - r, y = h / 2 - r; s.moveTo(-x, -h / 2); s.lineTo(x, -h / 2); s.absarc(x, -y, r, -Math.PI / 2, 0, false); s.lineTo(w / 2, y); s.absarc(x, y, r, 0, Math.PI / 2, false); s.lineTo(-x, h / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI, false); s.lineTo(-w / 2, -y); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5, false); const b = Math.min(r, d * 0.3), g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: 0, bevelThickness: b, bevelSegments: 1, curveSegments: 6 }); g.translate(0, 0, -d / 2 + b); const p = g.getAttribute('position'), u = g.getAttribute('uv'), n = g.getAttribute('normal'); for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)); if (ax > 0.6) u.setXY(i, p.getZ(i) / 11, p.getY(i) / 11); else if (ay > 0.6) u.setXY(i, p.getX(i) / 11, p.getZ(i) / 11); else u.setXY(i, p.getX(i) / 11, p.getY(i) / 11) } return g }
function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) { const e = document.createElement('canvas'); e.width = w; e.height = h; draw(e.getContext('2d')!); const t = new THREE.CanvasTexture(e); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t }
function star(c: CanvasRenderingContext2D, x: number, y: number, r: number) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, q = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q) } c.fill() }
