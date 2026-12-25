import * as THREE from 'three'
import { LIGHTS, NOISE, TANGENT } from './glsl.ts'
import type { Uniforms } from './stage.ts'

export type ClothKind = 'VELVET' | 'WOOL' | 'LEATHER' | 'GOLD' | 'FELT' | 'PAINT'

/** Fabric shading shared by the hat, coat, gloves, belt and buckle. Skinned when used on a SkinnedMesh. */
export function cloth(kind: ClothKind, u: Uniforms, tex: { normal?: THREE.Texture; tint?: THREE.Texture } = {}, opts: { ao?: boolean; hat?: THREE.IUniform; scale?: number; color?: THREE.ColorRepresentation; rough?: number; jiggle?: boolean; /** how far each arm has left its resting place: left, right */ lift?: THREE.IUniform<THREE.Vector2> } = {}) {
  const defines: Record<string, number> = { [kind]: 1 }
  if (tex.normal) defines.NMAP = 1
  if (opts.ao) defines.AO = 1
  if (opts.hat) defines.HAT = 1
  if (tex.tint) defines.TINT = 1
  if (opts.jiggle) defines.JIG = 1
  if (opts.lift) defines.LIFT = 1
  return new THREE.ShaderMaterial({
    name: 'cloth-' + kind, defines, side: THREE.DoubleSide,
    uniforms: { ...u, uN: { value: tex.normal ?? null }, uTint: { value: tex.tint ?? null }, uScale: { value: opts.scale ?? 1 }, uHat: opts.hat ?? { value: null }, uLift: opts.lift ?? { value: null }, uCol: { value: new THREE.Color(opts.color ?? '#ffffff') }, uRough: { value: opts.rough ?? 0.5 } },
    vertexShader: CLOTH_VERT, fragmentShader: LIGHTS + NOISE + TANGENT + CLOTH_FRAG,
  })
}

const CLOTH_VERT = /* glsl */ `
#include <skinning_pars_vertex>
varying vec3 vP, vN, vR; varying vec2 vUv; varying float vAo;
#ifdef AO
attribute float aAo;
#endif
#ifdef HAT
attribute vec4 aHat; uniform mat4 uHat[4];
#endif
#ifdef JIG
uniform vec3 uJig;
#endif
#ifdef LIFT
uniform vec2 uLift;
#endif
void main() {
  vec3 transformed = position, objectNormal = normal;
  #ifdef JIG
    float jg = exp(-dot(vec3(position.x / 19., (position.y + 56.) / 15., 0.), vec3(position.x / 19., (position.y + 56.) / 15., 0.))) * smoothstep(0., 16., position.z); transformed += uJig * jg;
  #endif
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vUv = uv; vR = position; vAo = 1.;
  #ifdef AO
    vAo = aAo;
    #ifdef LIFT
      // the soft shadows were painted with his arms at rest: when an arm lifts, its shadow goes with it
      vAo = mix(vAo, max(vAo, .9), mix(uLift.y, uLift.x, smoothstep(-3., 3., position.x)) * smoothstep(4., 12., abs(position.x)));
    #endif
  #endif
  #ifdef HAT
    mat4 m = uHat[0] * aHat.x + uHat[1] * aHat.y + uHat[2] * aHat.z + uHat[3] * aHat.w;
    vec4 w = m * vec4(transformed, 1.); vN = normalize(mat3(m) * objectNormal);
  #else
    vec4 w = modelMatrix * vec4(transformed, 1.); vN = normalize(mat3(modelMatrix) * objectNormal);
  #endif
  vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`

const CLOTH_FRAG = /* glsl */ `
varying vec3 vP, vN, vR; varying vec2 vUv; varying float vAo;
uniform sampler2D uN, uTint; uniform float uScale, uRough; uniform vec3 uCol;
vec3 sheen(vec3 N, vec3 V, vec3 L, vec3 C, float p) {
  vec3 H = normalize(V + L); float s = sqrt(max(1. - pow(max(dot(N, H), 0.), 2.), 0.)), ndl = max(dot(N, L), 0.), ndv = max(dot(N, V), .05);
  return C * (2. + p) * pow(s, p) / (2. * PI) * ndl / (4. * (ndl + ndv - ndl * ndv) + .001) * PI;
}
void main() {
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN); if (!gl_FrontFacing) N = -N;
  vec3 nT = vec3(0, 0, 1);
  #ifdef NMAP
    nT = texture(uN, vUv * uScale).xyz * 2. - 1.;
  #endif
  #ifdef VELVET
    nT.xy *= .55; vec3 Nd = normalize(frame(N, vP, vUv) * normalize(nT));
    float nap = fbm(vUv * 3.1) * .6 + fbm(vUv * 9. + 4.) * .4;               // brushed pile
    vec3 alb = mix(vec3(.170, .0026, .0060), vec3(.255, .0050, .0095), smoothstep(.25, .75, nap)); float rough = .82, f0 = .035, shp = 2.2; vec3 shc = vec3(.40, .030, .034);
  #elif defined(WOOL)
    nT.xy *= 1.15; vec3 Nd = normalize(frame(N, vP, vUv) * normalize(nT)); vec3 alb = vec3(.72, .70, .66) * (.80 + .2 * nT.z); float rough = .9, f0 = .03, shp = 1.6; vec3 shc = vec3(.22);
  #elif defined(LEATHER)
    nT.xy *= .7; vec3 Nd = normalize(frame(N, vP, vUv) * normalize(nT)); vec3 alb = vec3(.020, .016, .014); float rough = .36, f0 = .05, shp = 6.; vec3 shc = vec3(.01);
  #elif defined(GOLD)
    vec3 Nd = N; vec3 alb = vec3(0.); float rough = .24 + .12 * vn(vR.xy * 5.), f0 = 1., shp = 6.; vec3 shc = vec3(0.);
  #elif defined(PAINT)
    #ifdef NMAP
      vec3 Nd = normalize(frame(N, vP, vUv) * normalize(vec3(nT.xy * .8, nT.z)));
    #else
      vec3 Nd = N;
    #endif
    vec3 alb = uCol; float rough = uRough, f0 = .04, shp = 4.; vec3 shc = vec3(.02);
    #ifdef TINT
      vec4 tx = texture(uTint, vUv * uScale); if (tx.a < .5) discard; alb *= pow(tx.rgb, vec3(2.2));
    #endif
  #else
    vec3 Nd = N; vec3 alb = vec3(.74, .72, .69) * (.72 + .5 * fbm(vR.xy * 2.3 + vR.z * 1.7)); float rough = .95, f0 = .02, shp = 2.; vec3 shc = vec3(.1);
  #endif
  float sh = shadowAt(vP, N, .012), ao = vAo; vec3 c = vec3(0.);
  #define CL(L, C, v) c += C * (v) * (alb * max((dot(Nd, L) + .22) / 1.49, 0.) + sheen(Nd, V, L, shc, shp) + (f0 > .5 ? vec3(1., .72, .32) : vec3(1.)) * specBRDF(Nd, V, L, rough, f0) * (f0 > .5 ? .8 : 1.) * PI * .35);
  CL(uKeyDir, uKeyCol, sh * mix(.18, 1., ao)) CL(uFillDir, uFillCol, ao) CL(uFireDir, uFireCol, ao) CL(uLampDir, uLampCol, ao)
  c += alb * irradiance(Nd) * ao + shc * irradiance(N) * pow(1. - max(dot(Nd, V), 0.), 3.) * .7 * ao;
  float fr = f0 + (1. - f0) * pow(1. - max(dot(Nd, V), 0.), 5.) * (1. - rough);
  c += envMap(reflect(-V, Nd), rough) * fr * ao * (f0 > .5 ? vec3(1., .70, .30) : vec3(1.)) * (f0 > .5 ? 1.5 : .8);
  gl_FragColor = vec4(c, 1.);
}`
