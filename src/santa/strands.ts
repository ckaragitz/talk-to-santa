import * as THREE from 'three'
import type { Asset, StrandMeta } from './asset.ts'
import { LIGHTS, NOISE } from './glsl.ts'
import type { Uniforms } from './stage.ts'

export const MAX_BONES = 14
const CENTRE: Record<string, [number, number, number]> = { beard: [0, -7, 2], moustache: [0, -4, 7], hair: [0, 0, -1], brows: [0, 3, 4], lashes: [0, 3, 6], band: [0, 7, 0], pom: [0, 0, 0] }

/** One group of GPU-expanded hair ribbons. Strand order is random, so drawing fewer is a clean level-of-detail. */
export class Strands {
  readonly mesh: THREE.Mesh
  readonly depth: THREE.Mesh
  private geo: THREE.InstancedBufferGeometry
  private dgeo: THREE.InstancedBufferGeometry
  private u: Record<string, THREE.IUniform>

  constructor(asset: Asset, readonly meta: StrandMeta, shared: Uniforms, face: { root: THREE.Texture }) {
    const { n, m } = meta, W = 2048 - (2048 % m), H = Math.ceil((n * m) / W)
    const src = asset.get<Uint16Array>(`s.${meta.name}.p`), data = new Uint16Array(W * H * 4)
    data.set(src)
    const tex = new THREE.DataTexture(data, W, H, THREE.RGBAIntegerFormat, THREE.UnsignedShortType)
    tex.internalFormat = 'RGBA16UI'; tex.needsUpdate = true
    const root = asset.get<Uint16Array>(`s.${meta.name}.root`), info = new Float32Array(n * 4)
    const bones = asset.has(`s.${meta.name}.bone`) ? asset.get<Uint8Array>(`s.${meta.name}.bone`) : null
    let seed = 1234
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
    for (let i = 0; i < n; i++) { info[i * 4] = root[i] === 65535 ? -1 : root[i]; info[i * 4 + 1] = rnd(); info[i * 4 + 2] = rnd(); info[i * 4 + 3] = bones ? bones[i] : meta.bone }
    const make = (step: number) => {
      const g = new THREE.InstancedBufferGeometry(), v: number[] = [], ix: number[] = []
      const ks: number[] = []
      for (let k = 0; k < m; k += step) ks.push(k)
      if (ks.at(-1) !== m - 1) ks.push(m - 1)
      ks.forEach((k, i) => { v.push(k, -1, 0, k, 1, 0); if (i) { const b = i * 2; ix.push(b - 2, b - 1, b, b, b - 1, b + 1) } })
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix)
      g.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4)); g.instanceCount = n
      return g
    }
    this.geo = make(1); this.dgeo = make(2)
    const centre = CENTRE[meta.name] ?? [0, -20, 0]
    this.u = {
      uPts: { value: tex }, uLo: { value: new THREE.Vector3(...(meta.lo as [number, number, number])) }, uSpan: { value: new THREE.Vector3(...meta.hi.map((h, i) => h - meta.lo[i]) as [number, number, number]) },
      uM: { value: m }, uTW: { value: W }, uWidth: { value: meta.width }, uChest: { value: meta.chest }, uRoot: { value: face.root }, uCentre: { value: new THREE.Vector3(...centre) },
    }
    const fur = !CENTRE[meta.name] || meta.name === 'band' || meta.name === 'pom'
    const defines: Record<string, number> = { MAX_BONES }
    if (fur) defines.FUR = 1
    if (meta.name === 'beard') defines.BEARD = 1
    if (meta.name === 'lashes') defines.LASH = 1
    const mk = (extra: Record<string, number>, frag: string) => new THREE.ShaderMaterial({
      name: 'strand-' + meta.name, defines: { ...defines, ...extra }, uniforms: { ...shared, ...this.u }, vertexShader: STRAND_VERT, fragmentShader: frag, side: THREE.DoubleSide,
    })
    const mat = mk({}, LIGHTS + STRAND_FRAG)
    mat.alphaToCoverage = true
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false
    const dm = mk({ DEPTH: 1 }, 'void main(){ gl_FragColor = vec4(1.); }')
    this.depth = new THREE.Mesh(this.dgeo, dm); this.depth.frustumCulled = false
    this.setDetail(1)
  }

  /** 0..1: fraction of strands drawn; survivors get wider so the volume stays the same. */
  setDetail(f: number) {
    this.geo.instanceCount = Math.max(1, Math.round(this.meta.n * f)); this.dgeo.instanceCount = Math.max(1, Math.round(this.meta.n * 0.10))
    ;(this.mesh.material as THREE.ShaderMaterial).uniforms.uWidth = { value: this.meta.width / Math.pow(f, 0.72) }
    ;(this.depth.material as THREE.ShaderMaterial).uniforms.uWidth = { value: this.meta.width * 5 }
  }
}

/** The solid layer beneath the beard: same motion and lighting as the strands, drawn as an ordinary mesh. */
export function undercoat(asset: Asset, shared: Uniforms, root: THREE.Texture) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(asset.get('u.pos'), 3)); g.setAttribute('aN', new THREE.BufferAttribute(asset.get<Int8Array>('u.nrm'), 3, true)); g.setAttribute('aT', new THREE.BufferAttribute(asset.get<Int8Array>('u.tan'), 3, true))
  g.setAttribute('aInfo', new THREE.BufferAttribute(asset.get('u.info'), 4)); g.setAttribute('aFlow', new THREE.BufferAttribute(asset.get('u.flow'), 2)); g.setIndex(new THREE.BufferAttribute(asset.get<Uint32Array>('u.index'), 1))
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    name: 'undercoat', defines: { MAX_BONES, UNDER: 1 }, uniforms: { ...shared, uRoot: { value: root }, uChest: { value: 1 } }, side: THREE.DoubleSide,
    vertexShader: UNDER_VERT, fragmentShader: LIGHTS + NOISE + STRAND_FRAG,
  }))
  m.frustumCulled = false
  return m
}

const UNDER_VERT = /* glsl */ `
attribute vec3 aN, aT; attribute vec4 aInfo; attribute vec2 aFlow; varying vec2 vF; varying vec3 vH; uniform sampler2D uRoot; uniform mat4 uB[MAX_BONES]; uniform mat4 uChestM; uniform vec3 uSway; uniform float uChest;
varying vec3 vP, vT, vN; varying vec4 vA; varying float vCov, vSide, vFine;
void main() {
  vec3 p = position; float t = aInfo.y; if (aInfo.x >= 0.) { int r = int(aInfo.x + .5); p += texelFetch(uRoot, ivec2(r % 128, r / 128), 0).xyz; }
  p += uSway * t * t * 1.35; vec3 w = (uB[0] * vec4(p, 1.)).xyz; float k = uChest * .55 * smoothstep(-9., -24., p.y) * t; w = mix(w, (uChestM * vec4(p, 1.)).xyz, k);
  vP = w; vT = normalize(mat3(uB[0]) * aT + 1e-4); vN = normalize(mat3(uB[0]) * aN); vA = vec4(aInfo.z, aInfo.w, t, .4); vCov = 1.; vSide = 0.; vF = aFlow; vH = position; vFine = 1.;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`

const STRAND_VERT = /* glsl */ `
precision highp usampler2D;
attribute vec4 aInfo;
uniform usampler2D uPts; uniform sampler2D uRoot;
uniform vec3 uLo, uSpan, uCentre, uSway, uJig; uniform int uM, uTW; uniform float uWidth, uChest, uPix, uTime;
uniform mat4 uB[MAX_BONES]; uniform mat4 uChestM;
varying vec3 vP, vT, vN; varying vec4 vA; varying float vCov, vSide, vFine;

vec3 fetch(int k, out vec2 b) {
  int i = gl_InstanceID * uM + k; uvec4 q = texelFetch(uPts, ivec2(i % uTW, i / uTW), 0);
  b = vec2(float(q.w >> 8u), float(q.w & 255u)) / 255.; return uLo + vec3(q.xyz) / 65535. * uSpan;
}
vec3 pose(vec3 p, float t, vec3 d) {
  p += d;
  #ifndef FUR
    p += uSway * t * t * (.35 + uChest);
  #endif
  #ifdef FUR
    if (aInfo.w > 3.5 && aInfo.w < 5.5) { vec2 g = vec2(p.x / 19., (p.y + 56.) / 15.); p += uJig * exp(-dot(g, g)) * smoothstep(0., 16., p.z); }
  #endif
  vec3 w = (uB[int(aInfo.w)] * vec4(p, 1.)).xyz;
  if (uChest > 0.) { float k = uChest * .55 * smoothstep(-9., -24., p.y) * t; w = mix(w, (uChestM * vec4(p, 1.)).xyz, k); }
  return w;
}
void main() {
  int k = int(position.x + .5); float t = position.x / float(uM - 1); vec2 b, x;
  vec3 d = vec3(0.);
  if (aInfo.x >= 0.) { int r = int(aInfo.x + .5); d = texelFetch(uRoot, ivec2(r % 128, r / 128), 0).xyz; }
  vec3 raw = fetch(k, b), p = pose(raw, t, d);
  vec3 a = pose(fetch(max(k - 1, 0), x), max(t - 1. / float(uM - 1), 0.), d), c = pose(fetch(min(k + 1, uM - 1), x), min(t + 1. / float(uM - 1), 1.), d);
  vec3 T = normalize(c - a + vec3(1e-5, 2e-5, 1e-5)), V = normalize(cameraPosition - p), S = cross(T, V); S = dot(S, S) < 1e-5 ? normalize(vec3(V.z, 0., -V.x) + 1e-5) : normalize(S);
  #ifdef FUR
    float taper = mix(1., .25, t);
  #else
    float taper = mix(.9, .35, smoothstep(.55, 1., t)) * mix(.7, 1., smoothstep(0., .12, t));
  #endif
  float w = uWidth * taper * (.75 + .5 * aInfo.y);
  vFine = 1.;
  #ifndef DEPTH
    float px = distance(cameraPosition, p) * uPix;             // world size of one pixel here
    vFine = clamp(w / px, 0., 1.); vCov = clamp(.34 + vFine * 1.1, .50, 1.); w = max(w, px);
  #endif
  p += S * position.y * w * .5; vSide = position.y;
  vec3 o = mat3(uB[int(aInfo.w)]) * (raw - uCentre) + vec3(0., 0., 1e-4);
  #ifdef FUR
    o = mix(normalize(o), normalize(mat3(uB[int(aInfo.w)]) * (fetch(uM - 1, x) - fetch(0, x)) + 1e-4), .72);   // fur faces the way it stands
  #endif
  vP = p; vT = T; vN = normalize(o); vA = vec4(b, t, aInfo.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`

const STRAND_FRAG = /* glsl */ `
varying vec3 vP, vT, vN; varying vec4 vA; varying float vCov, vSide, vFine;
#ifdef UNDER
varying vec2 vF; varying vec3 vH;
#endif
vec3 lit(vec3 L, vec3 C, vec3 T, vec3 N, vec3 V, vec3 alb, float vis, float thin) {
  float tl = dot(T, L), sl = mix(.80, sqrt(max(1. - tl * tl, 0.)), .35 + .65 * vFine), wrap = clamp((dot(N, L) + .55) / 1.55, 0., 1.);
  vec3 H = normalize(L + V);
  float s1 = dot(normalize(T + N * .10), H), s2 = dot(normalize(T - N * .14), H);
  float sp = .16 * powr(max(1. - s1 * s1, 0.), 60.) + .10 * powr(max(1. - s2 * s2, 0.), 14.);
  float back = powr(clamp(dot(-V, L) * .5 + .5, 0., 1.), 3.) * thin;            // light glowing through the edges
  sp *= .25 + .75 * vFine;                                                       // a hair thinner than a pixel cannot glint on its own
  return C * vis * (alb * (sl * .55 + .30) * wrap * wrap * 1.05 + sp * wrap + alb * back * .55);
}
void main() {
  vec3 T = normalize(vT), V = normalize(cameraPosition - vP), N = normalize(vN + V * .25);
  float ao = vA.x, key = vA.y, t = vA.z, sd = vA.w;
  #ifdef FUR
    vec3 alb = mix(vec3(.93, .915, .885), vec3(.97, .96, .94), sd); ao = mix(ao, 1., .55) * mix(.52, 1., t);
  #else
    vec3 alb = mix(vec3(.935, .925, .905), vec3(.70, .685, .665), smoothstep(.78, 1., sd)); alb *= .84 + .20 * fract(sd * 7.);
    ao = mix(.10, 1., powr(ao, .72));
    #ifdef BEARD
      alb *= mix(vec3(.95, .91, .85), vec3(1.), smoothstep(0., .30, t));
    #endif
  #endif
  #ifdef LASH
    alb = vec3(.34, .26, .20);
  #endif
  #ifdef UNDER
    if (abs(vH.x) > 5.4 && vH.y > -4.5 + 1.6 * vn(vF * 3.)) discard;          // beside his face the hair itself is thick enough
    float st = vn(vF * 1.7) * .34 + vn(vF * 4.3 + 7.) * .30 + vn(vF * 11. + 3.) * .22 + vn(vF * 25.) * .14; st = smoothstep(.18, .82, st); float side = smoothstep(-7., -2., vP.y); st = mix(st, .62 + .38 * st, side); alb *= .52 + .36 * st + .05 * side; ao = mix(ao, max(ao, .5), side) * (.30 + .70 * st); key = mix(key, max(key, .28), side) * (.28 + .70 * st);
  #endif
  float sh = shadowAt(vP, N, .012); key = min(key * 1.75, 1.) * mix(1., sh, .35);
  float thin = smoothstep(.12, .75, ao);
  vec3 c = lit(uKeyDir, uKeyCol, T, N, V, alb, key, thin) + lit(uFillDir, uFillCol, T, N, V, alb, sqrt(max(ao, 0.)), thin)
         + lit(uFireDir, uFireCol, T, N, V, alb, ao, thin) + lit(uLampDir, uLampCol, T, N, V, alb, ao, thin);
  vec3 bounce = mix(vec3(1.), vec3(1.06, .97, .88), 1. - ao);                    // light scatters between white hairs
  #ifdef FUR
    float ms = 1.75;                                                             // light bounces around inside white fur
  #else
    float ms = 1.55;
  #endif
  c += alb * bounce * (irradiance(N) * ao * ms + uKeyCol * .13 * ms * sqrt(max(ao, 0.)));
  float e = 1. - .35 * vSide * vSide;
  c = max(c * e, 0.); if (!(c.r < 60.)) c = alb;
  gl_FragColor = vec4(c, vCov >= 1. ? 1. : clamp(vCov + .30 * (fract(vA.w * 41. + ign(gl_FragCoord.xy)) - .5), .13, 1.));   // each hair leaves out different samples, so they never line up into a mesh
}`
