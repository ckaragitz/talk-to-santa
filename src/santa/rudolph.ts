import * as THREE from 'three'
import type { Santa } from './santa.ts'
import { cloth, fluff } from './cloth.ts'
import { LIGHTS, NOISE } from './glsl.ts'

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = (x: number) => x * x * (3 - 2 * x)
/** 0 until a, 1 from b on */
const ramp = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a)))
export const VISIT = 7.4

/** Rudolph puts his head in beside Santa: furry, curious, with a nose that really lights up. */
export class Rudolph {
  readonly root = new THREE.Group()
  private neck = new THREE.Group(); private lids: THREE.Mesh[] = []; private glow = { value: 0 }; private nose: THREE.Mesh
  private t = VISIT; private side = -1; private poke = 9
  constructor(private santa: Santa) {
    const A = santa.folk, u = santa.stage.u, meta = (A.meta as unknown as { rudolph: { strap: number[][]; collar: number[][] } }).rudolph, S = new THREE.SphereGeometry(1, 28, 22)
    const body = (n: string) => { const g = new THREE.BufferGeometry(), p = A.get<Int16Array>(n + '.pos'); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(p, (v) => v / 500), 3)); g.setAttribute('normal', new THREE.BufferAttribute(A.get<Int8Array>(n + '.nrm'), 3, true)); g.setIndex(new THREE.BufferAttribute(A.get<Uint16Array>(n + '.index'), 1)); return g }
    const put = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.frustumCulled = false; this.neck.add(o); return o }
    const fur = cloth('PAINT', u, {}, { rough: 0.9, stuff: 'COAT' }); fur.uniforms.uGlow = this.glow; const g = body('r'); g.setAttribute('aCol', new THREE.BufferAttribute(A.get<Uint8Array>('r.col'), 3, true)); fluff(put(g, fur), 0.85, 7)
    put(body('a'), cloth('PAINT', u, {}, { color: '#6d5139', rough: 0.72, stuff: 'FELTED' }))
    const eye = cloth('PAINT', u, {}, { color: '#0d0603', rough: 0.06 }), lid = cloth('PAINT', u, {}, { color: '#3a271a', rough: 0.8 }), cap = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)
    for (const s of [-1, 1]) { put(S, eye, s * 5.35, 1.75, 5.1, 2.15); const l = put(cap, lid, s * 5.35, 1.75, 5.1, 2.3); l.rotation.order = 'YXZ'; l.rotation.y = s * 0.75; this.lids.push(l) }
    this.nose = put(S, new THREE.ShaderMaterial({ name: 'nose', uniforms: { ...u, uGlow: this.glow }, vertexShader: 'varying vec3 vP, vN; void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: LIGHTS + NOISE + NOSE }), 0, -3.3, 24.2, 3.0, 2.6, 2.3)
    // a red halter and a collar of golden bells, lying on his fur
    const red = cloth('PAINT', u, { normal: santa.tex.leather }, { color: '#8e101b', rough: 0.4 }), gold = cloth('GOLD', u), ring = (pts: number[][], out: number) => { const c = pts.reduce((a, p) => a.add(new THREE.Vector3(p[0], p[1], p[2])), new THREE.Vector3()).divideScalar(pts.length); return new THREE.CatmullRomCurve3(pts.map((p) => { const v = new THREE.Vector3(p[0], p[1], p[2]); return v.addScaledVector(v.clone().sub(c).normalize(), out) }), true) }
    put(new THREE.TubeGeometry(ring(meta.strap, 0.05), 80, 0.62, 8, true), red); const col = ring(meta.collar, 0.4); put(new THREE.TubeGeometry(col, 110, 1.25, 10, true), red)
    for (let i = 0; i < 18; i++) { const p = col.getPointAt(i / 18); if (p.z < -16) continue; const o = p.clone().sub(new THREE.Vector3(0, -14.5, -13.5)).normalize(); put(S, gold, p.x + o.x * 1.6, p.y + o.y * 1.6 - 0.3, p.z + o.z * 1.6, 1.35) }
    this.root.add(this.neck); this.root.visible = false; santa.stage.farScene.add(this.root)
  }
  get here() { return this.t < VISIT }
  /** Is he far enough in to be touched, and where is his nose on the screen (-1..1)? */
  spot() { return this.t > 0.7 && this.t < VISIT - 0.8 ? this.nose.getWorldPosition(new THREE.Vector3()).project(this.santa.stage.camera) : null }
  visit(side = -1) { if (this.here) return; this.side = side; this.t = 0; this.poke = 9 }
  leave() { if (this.t < VISIT - 0.7) this.t = VISIT - 0.7 }
  /** Someone touched his nose: it flares up and he tosses his head. */
  boop() { this.poke = 0 }

  update(dt: number) {
    if (!this.here) { this.root.visible = false; return }
    const t = (this.t += dt), s = this.side, c = this.santa.stage.camera, z = -27, half = Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * (c.position.z - z) * c.aspect, narrow = c.aspect < 0.8, p = (this.poke += dt)
    const inn = ramp(t, 0, 1.0) * (1 - ramp(t, VISIT - 0.85, VISIT)), rest = s * (narrow ? half - 8.5 : Math.min(half - 22, 48)), toSanta = ramp(t, 3.3, 3.8) * (1 - ramp(t, 4.7, 5.2)), sniff = (ramp(t, 1.3, 1.5) * (1 - ramp(t, 2.3, 2.6)) + 0.7 * toSanta) * Math.sin(t * 17), toss = Math.exp(-p * 2.6) * Math.sin(p * 13)
    this.root.visible = true; this.root.scale.setScalar(narrow ? 0.86 : 1.12); this.root.position.set(rest + s * (1 - inn) * (narrow ? 44 : 62), (narrow ? 2 : -4) + 1.4 * Math.abs(Math.sin(t * 5.2)) * (1 - ramp(t, 0.8, 1.1)) + 0.4 * Math.sin(t * 1.7), z)
    // he comes in nose first, turns to the family, sniffs, gives Santa a look, and trots off again
    const yaw = -s * (1.15 * (1 - ramp(t, 0.55, 1.25)) + (narrow ? 0.02 : 0.34) + (narrow ? 0.42 : 0.55) * toSanta) + s * 1.5 * ramp(t, VISIT - 1.0, VISIT - 0.4)
    this.neck.rotation.set(0.14 + 0.05 * sniff - 0.10 * ramp(t, 2.6, 2.9) * (1 - ramp(t, 3.2, 3.4)) + 0.13 * toss, yaw, s * (0.05 + 0.10 * Math.sin(t * 1.3)) + 0.05 * toss, 'YXZ')
    const beat = 0.5 + 0.5 * Math.sin((t - 1.6) * 4.6); this.glow.value = 0.22 + ramp(t, 1.5, 1.9) * (0.40 + 0.45 * beat) + 1.5 * Math.exp(-p * 1.9); this.nose.scale.set(3.0, 2.6, 2.3).multiplyScalar(1 + 0.04 * sniff + 0.12 * Math.exp(-p * 5))
    const k = (t * 0.42) % 1, shut = Math.max(k < 0.07 ? Math.sin((k / 0.07) * Math.PI) : 0, clamp(1 - Math.abs(p - 0.12) / 0.16)); for (const l of this.lids) l.rotation.x = -0.95 + 1.55 * shut
  }
}

const NOSE = /* glsl */ `
varying vec3 vP, vN; uniform float uGlow;
void main() {
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN); float f = max(dot(N, V), 0.); vec3 alb = vec3(.42, .010, .012);
  vec3 c = alb * (irradiance(N) + uKeyCol * max(dot(N, uKeyDir), 0.)) + mix(vec3(1.3, .03, .02), vec3(3.4, .42, .20), powr(f, 2.2)) * uGlow;          // light from inside, brightest where it is thickest
  c += envMap(reflect(-V, N), .12) * (.04 + .5 * powr(1. - f, 5.)); vec3 H = normalize(V + uKeyDir); c += uKeyCol * .5 * powr(max(dot(N, H), 0.), 220.);
  gl_FragColor = vec4(c, 1.);
}`
