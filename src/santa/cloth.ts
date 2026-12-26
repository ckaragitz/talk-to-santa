import * as THREE from 'three'
import { LIGHTS, NOISE, TANGENT } from './glsl.ts'
import type { Uniforms } from './stage.ts'

export type ClothKind = 'VELVET' | 'WOOL' | 'LEATHER' | 'GOLD' | 'FELT' | 'PAINT'
/** What a painted thing is really made of. */
export type Stuff = 'BAKED' | 'PAPER' | 'PLUSH' | 'SATIN' | 'GLAZE' | 'KNIT' | 'FELTED' | 'FLEECE' | 'COAT'

/** Fabric shading shared by the hat, coat, gloves, belt and buckle. Skinned when used on a SkinnedMesh. */
export function cloth(kind: ClothKind, u: Uniforms, tex: { normal?: THREE.Texture; tint?: THREE.Texture } = {}, opts: { ao?: boolean; hat?: THREE.IUniform; scale?: number; color?: THREE.ColorRepresentation; rough?: number; stuff?: Stuff; jiggle?: boolean; /** how far each arm has left its resting place: left, right */ lift?: THREE.IUniform<THREE.Vector2> } = {}) {
  const defines: Record<string, number> = { [kind]: 1 }
  if (tex.normal) defines.NMAP = 1
  if (opts.ao) defines.AO = 1
  if (opts.hat) defines.HAT = 1
  if (tex.tint) defines.TINT = 1
  if (opts.jiggle) defines.JIG = 1
  if (opts.stuff) defines[opts.stuff] = 1
  if (opts.lift) defines.LIFT = 1
  return new THREE.ShaderMaterial({
    name: 'cloth-' + kind, defines, side: THREE.DoubleSide,
    uniforms: { ...u, uN: { value: tex.normal ?? null }, uTint: { value: tex.tint ?? null }, uScale: { value: opts.scale ?? 1 }, uHat: opts.hat ?? { value: null }, uLift: opts.lift ?? { value: null }, uCol: { value: new THREE.Color(opts.color ?? '#ffffff') }, uRough: { value: opts.rough ?? 0.5 }, uShell: { value: 0 }, uFluff: { value: 0 } },
    vertexShader: CLOTH_VERT, fragmentShader: LIGHTS + NOISE + TANGENT + CLOTH_FRAG,
  })
}

/** Give a mesh a real woolly surface: thin layers of it, each a little further out and with more holes. */
export function fluff(m: THREE.Mesh, length: number, layers = 7) {
  for (let i = 1; i <= layers; i++) {
    const mat = (m.material as THREE.ShaderMaterial).clone(); mat.uniforms = { ...(m.material as THREE.ShaderMaterial).uniforms, uShell: { value: i / layers }, uFluff: { value: length } }
    const o = new THREE.Mesh(m.geometry, mat); o.frustumCulled = false; m.add(o)
  }
  return m
}

const CLOTH_VERT = /* glsl */ `
#include <skinning_pars_vertex>
varying vec3 vP, vN, vR; varying vec2 vUv; varying float vAo; uniform float uShell, uFluff;
#ifdef AO
attribute float aAo;
#endif
#ifdef COAT
attribute vec3 aCol; varying vec3 vC;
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
    vec4 w = modelMatrix * vec4(transformed, 1.); w.xyz += normalize(mat3(modelMatrix) * objectNormal) * uShell * uFluff - vec3(0., uShell * uShell * uFluff * .35, 0.); vN = normalize(mat3(modelMatrix) * objectNormal);
  #endif
  #ifdef COAT
    // short hair lies back along his nose and down his neck
    vC = aCol; vec3 lay = vec3(0., -.35 - .5 * smoothstep(-4., -14., position.y), -1.); lay -= normal * dot(lay, normal); w.xyz += mat3(modelMatrix) * lay * uShell * uShell * uFluff * 1.1;
  #endif
  vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`

const CLOTH_FRAG = /* glsl */ `
varying vec3 vP, vN, vR; varying vec2 vUv; varying float vAo;
uniform sampler2D uN, uTint; uniform float uScale, uRough, uShell; uniform vec3 uCol;
#ifdef COAT
varying vec3 vC; uniform float uGlow;
#endif
vec3 sheen(vec3 N, vec3 V, vec3 L, vec3 C, float p) {
  vec3 H = normalize(V + L); float s = sqrt(max(1. - powr(max(dot(N, H), 0.), 2.), 0.)), ndl = max(dot(N, L), 0.), ndv = max(dot(N, V), .05);
  return C * (2. + p) * powr(s, p) / (2. * PI) * ndl / (4. * (ndl + ndv - ndl * ndv) + .001) * PI;
}
void main() {
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN); if (!gl_FrontFacing) N = -N;
  vec3 nT = vec3(0, 0, 1);
  #ifdef NMAP
    nT = texture(uN, vUv * uScale).xyz * 2. - 1.;
  #endif
  #ifdef VELVET
    nT.xy *= .55; vec3 Nd = normalize(frame(N, vP, vUv) * normalize(nT));
    Nd = bump(bump(Nd, vR * vec3(.34, .15, .34), .42), vR * vec3(.95, .55, .95) + 9., .20);                      // the heavy cloth hangs in soft pulls
    float nap = fbm(vUv * 3.1) * .5 + fbm(vUv * 9. + 4.) * .3 + vn(vUv * 46.) * .2;               // brushed pile
    vec3 alb = mix(vec3(.120, .0022, .0050), vec3(.245, .0062, .0110), smoothstep(.22, .78, nap)); float rough = .86, f0 = .03, shp = 2.6; vec3 shc = mix(vec3(.30, .026, .030), vec3(.62, .060, .062), nap);
  #elif defined(WOOL)
    nT.xy *= 1.15; vec3 Nd = normalize(frame(N, vP, vUv) * normalize(nT)); Nd = bump(bump(Nd, vR * 1.05, .34), vR * 3.1, .20); vec3 alb = vec3(.70, .685, .66) * (.62 + .38 * nT.z) * (.90 + .16 * n3(vR * 1.7)); float rough = .95, f0 = .025, shp = 1.6; vec3 shc = vec3(.16);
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
      vec4 tx = texture(uTint, vUv * uScale); if (tx.a < .5) discard; alb *= powr(tx.rgb, vec3(2.2));
    #endif
    #ifdef BAKED
      Nd = bump(bump(Nd, vR * 2.1, .75), vR * 6.5, .55); float br = n3(vR * 1.3) * .6 + n3(vR * 4.) * .4; alb *= mix(vec3(.52, .40, .30), vec3(1.25, 1.18, 1.05), smoothstep(.25, .8, br)) * mix(vec3(.62, .48, .36), vec3(1.), smoothstep(3.4, 2.2, length(vR.xy)));
    #elif defined(PAPER)
      Nd = bump(bump(Nd, vR * .55, .30), vR * 1.7 + 4., .16); rough += .12 * n3(vR * 3.);
    #elif defined(PLUSH)
      float fz = n3(vR * 5.) * .55 + n3(vR * 11.) * .45; Nd = bump(bump(Nd, vR * 5., 1.1), vR * 11., .8); alb *= .45 + 1.0 * fz; shc = uCol * .75; shp = 1.5;
    #elif defined(FELTED)
      Nd = bump(bump(bump(Nd, vR * .34, .55), vR * 1.3 + 3., .28), vR * 6., .35); alb *= (.70 + .5 * n3(vR * 1.1)) * (.82 + .36 * n3(vR * 9.)); shc = uCol * .45 + .02; shp = 2.;
    #elif defined(FLEECE)
      float cu = n3(vR * uScale) * .6 + n3(vR * uScale * 2.7) * .4; if (uShell > 0. && cu < .30 + uShell * .34) discard;
      Nd = bump(Nd, vR * uScale, .9); alb *= mix(.45, 1.05, uShell) * (.62 + .6 * cu); shc = uCol * .3; shp = 1.6;
    #elif defined(COAT)
      float hr = n3(vR * vec3(6.5, 5., 1.9)) * .6 + n3(vR * vec3(13., 10., 3.6)) * .4; vec3 ey = vec3(abs(vR.x), vR.yz) - vec3(5.5, 1.75, 5.2); if (uShell > 0. && (hr < .22 + uShell * .42 || dot(ey, ey) < 6.8)) discard;
      alb = powr(vC, vec3(2.2)) * mix(.62, 1.15, uShell) * (.62 + .75 * hr) * (.84 + .3 * n3(vR * .5)); Nd = bump(Nd, vR * vec3(4., 4., 1.3), .5); shc = alb * .5; shp = 1.8;
    #elif defined(SATIN)
      Nd = bump(Nd, vR * vec3(1.2, .7, 1.2), .30); shc = uCol * .5; shp = 3.;
    #elif defined(GLAZE)
      Nd = bump(Nd, vR * .8, .10); alb *= .90 + .16 * n3(vR * 1.9); rough += .10 * n3(vR * 2.3);
    #elif defined(KNIT)
      { vec2 k = vec2(atan(vR.x, vR.z) * 9., vR.y * 2.6); float st = abs(fract(k.x + .5 * step(.5, fract(k.y * .5))) - .5) * 2., rw = abs(fract(k.y) - .5) * 2.; float hk = (1. - st * st) * (1. - rw * rw); alb *= .55 + .55 * hk; Nd = bump(Nd, vR * 3., .5); shc = uCol * .35; }
    #endif
  #else
    vec3 Nd = N; vec3 alb = vec3(.74, .72, .69) * (.72 + .5 * fbm(vR.xy * 2.3 + vR.z * 1.7)); float rough = .95, f0 = .02, shp = 2.; vec3 shc = vec3(.1);
    #define FURRY
  #endif
  float sh = shadowAt(vP, N, .012), ao = vAo; vec3 c = vec3(0.);
  #ifdef FURRY
    sh = mix(1., sh, .38);                                                       // as soft as on the hairs that grow from it (strands.ts), or every sleeve that passes leaves a grey patch full of bright tips
  #endif
  #define CL(L, C, v) c += C * (v) * (alb * max((dot(Nd, L) + .22) / 1.49, 0.) + sheen(Nd, V, L, shc, shp) + (f0 > .5 ? vec3(1., .72, .32) : vec3(1.)) * specBRDF(Nd, V, L, rough, f0) * (f0 > .5 ? .8 : 1.) * PI * .35);
  CL(uKeyDir, uKeyCol, sh * mix(.18, 1., ao)) CL(uFillDir, uFillCol, ao) CL(uFireDir, uFireCol, ao) CL(uLampDir, uLampCol, ao)
  c += alb * irradiance(Nd) * ao + shc * irradiance(N) * powr(1. - max(dot(Nd, V), 0.), 3.) * .7 * ao;
  float fr = f0 + (1. - f0) * powr(1. - max(dot(Nd, V), 0.), 5.) * (1. - rough);
  c += envMap(reflect(-V, Nd), rough) * fr * ao * (f0 > .5 ? vec3(1., .70, .30) : vec3(1.)) * (f0 > .5 ? 1.5 : .8);
  #ifdef COAT
    { vec3 d = vec3(0., -3.4, 25.5) - vR; float r2 = dot(d, d); c += alb * vec3(9., .55, .28) * uGlow * (.35 + .65 * max(dot(d, d) > 0. ? dot(normalize(vR - vec3(0., -4., 14.)), normalize(d)) : 0., 0.)) / (1. + r2 * .09); }          // his nose lights up his own face
  #endif
  gl_FragColor = vec4(c, 1.);
}`
