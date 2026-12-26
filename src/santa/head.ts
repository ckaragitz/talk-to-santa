import * as THREE from 'three'
import type { Asset } from './asset.ts'
import { LIGHTS, NOISE, TANGENT } from './glsl.ts'
import type { Uniforms } from './stage.ts'

/**
 * Santa's head. Expressions are evaluated on the CPU: it is a sparse sum over ~20 active shapes, gives us exact
 * normals for every smile line, and hands the beard the true position of the skin it grows from.
 */
export class Head {
  readonly group = new THREE.Group()
  readonly weights: Record<string, number> = {}
  readonly rootTex: THREE.DataTexture
  readonly mesh: THREE.Mesh
  /** Skin-only copy used for the shadow pass. */
  readonly eyeRot = [new THREE.Euler(), new THREE.Euler()]
  readonly local: Record<string, THREE.IUniform>
  private rest: Float32Array
  private cur: Float32Array
  private nrm: Float32Array
  private src: Uint16Array
  private tri: Uint16Array
  private idx: Uint16Array
  private delta: Int16Array
  private pos: THREE.BufferAttribute
  private nor: THREE.BufferAttribute
  private root: Float32Array
  private faceVerts = 9409

  constructor(private asset: Asset, tex: Record<string, THREE.Texture>, u: Uniforms) {
    const m = asset.meta
    this.rest = asset.get('head.pos'); this.cur = this.rest.slice(); this.nrm = new Float32Array(this.rest.length)
    this.src = asset.get<Uint16Array>('head.src'); this.tri = asset.get<Uint16Array>('head.tri')
    this.idx = asset.get<Uint16Array>('morph.idx'); this.delta = asset.get<Int16Array>('morph.delta')
    for (const n of m.morphs.names) this.weights[n] = 0
    const g = new THREE.BufferGeometry(), n = this.src.length
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
    const r = new THREE.BufferAttribute(new Float32Array(n * 3), 3)
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) r.array[i * 3 + k] = this.rest[this.src[i] * 3 + k]
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor); g.setAttribute('aRest', r)
    g.setAttribute('uv', new THREE.BufferAttribute(asset.get('head.uv'), 2))
    g.setIndex(new THREE.BufferAttribute(asset.get<Uint16Array>('head.index'), 1))
    m.groups.forEach(([, a, c], i) => g.addGroup(a, c, i))
    this.root = new Float32Array(128 * 90 * 4)
    this.rootTex = new THREE.DataTexture(this.root, 128, 90, THREE.RGBAFormat, THREE.FloatType)
    this.rootTex.needsUpdate = true

    this.local = {
      uAlbedo: { value: tex.albedo }, uNormal: { value: tex.normal }, uWrinkle: { value: tex.wrinkle }, uOrm: { value: tex.orm }, uDetail: { value: tex.detail },
      uSmile: { value: 0 }, uBrow: { value: 0 }, uFlush: { value: 0 }, uMouth: { value: 0 }, uPupil: { value: 0.54 },
      uEyeC: { value: m.eyes.map((e) => new THREE.Vector3(...(e.c as [number, number, number]))) },
      uEyeAx: { value: m.eyes.map((e) => new THREE.Vector3(...(e.axis as [number, number, number]))) },
      uEyeM: { value: [new THREE.Matrix3(), new THREE.Matrix3()] },
    }
    this.mesh = new THREE.Mesh(g, m.groups.map(([name]) => this.material(name, u)))
    this.mesh.frustumCulled = false
    this.group.add(this.mesh)
    this.group.matrixAutoUpdate = false
    this.evaluate()
  }

  private material(name: string, u: Uniforms) { return headMaterial(name, { ...u, ...this.local }) }

  /** Apply blendshape weights -> positions, normals and beard-root displacements. */
  evaluate() {
    const { rest, cur, nrm, idx, delta, src, tri } = this, mo = this.asset.meta.morphs
    cur.set(rest)
    for (let s = 0; s < mo.names.length; s++) {
      const w = this.weights[mo.names[s]]
      if (Math.abs(w) < 0.004) continue
      const k = w * mo.scale[s]
      for (let i = mo.offset[s], e = mo.offset[s + 1]; i < e; i++) {
        const v = idx[i] * 3, d = i * 3
        cur[v] += delta[d] * k; cur[v + 1] += delta[d + 1] * k; cur[v + 2] += delta[d + 2] * k
      }
    }
    nrm.fill(0)
    for (let i = 0; i < tri.length; i += 3) {
      const a = tri[i] * 3, b = tri[i + 1] * 3, c = tri[i + 2] * 3
      const ux = cur[b] - cur[a], uy = cur[b + 1] - cur[a + 1], uz = cur[b + 2] - cur[a + 2]
      const vx = cur[c] - cur[a], vy = cur[c + 1] - cur[a + 1], vz = cur[c + 2] - cur[a + 2]
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
      nrm[a] += x; nrm[a + 1] += y; nrm[a + 2] += z; nrm[b] += x; nrm[b + 1] += y; nrm[b + 2] += z; nrm[c] += x; nrm[c + 1] += y; nrm[c + 2] += z
    }
    const P = this.pos.array as Float32Array, N = this.nor.array as Float32Array
    for (let i = 0; i < src.length; i++) {
      const v = src[i] * 3, d = i * 3
      P[d] = cur[v]; P[d + 1] = cur[v + 1]; P[d + 2] = cur[v + 2]
      N[d] = nrm[v]; N[d + 1] = nrm[v + 1]; N[d + 2] = nrm[v + 2]
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true
    const R = this.root, n = Math.min(11248, 128 * 90)
    for (let i = 0; i < n; i++) { const v = i * 3, d = i * 4; R[d] = cur[v] - rest[v]; R[d + 1] = cur[v + 1] - rest[v + 1]; R[d + 2] = cur[v + 2] - rest[v + 2] }
    this.rootTex.needsUpdate = true
    const w = this.weights, L = this.local
    L.uSmile.value = Math.min(1, (w.mouthSmile_L + w.mouthSmile_R) * 0.42 + (w.cheekSquint_L + w.cheekSquint_R) * 0.3)
    L.uBrow.value = Math.min(1, (w.browInnerUp_L + w.browInnerUp_R) * 0.35 + (w.browOuterUp_L + w.browOuterUp_R) * 0.3)
    L.uMouth.value = Math.min(1, w.jawOpen * 1.6 + 0.12 + 1.6 * Math.max(w.mouthUpperUp_L ?? 0, w.mouthLowerDown_L ?? 0))
    const m4 = new THREE.Matrix4()
    this.eyeRot.forEach((e, i) => L.uEyeM.value[i].setFromMatrix4(m4.makeRotationFromEuler(e)))
  }

  /** Current position of a face vertex, in head space. */
  vertex(i: number, out: THREE.Vector3) { return out.set(this.cur[i * 3], this.cur[i * 3 + 1], this.cur[i * 3 + 2]) }
  get skinVertexCount() { return this.faceVerts }
}

/** Skin, eyes, teeth and gums, for Santa and (with `elf`) for his helpers. */
export function headMaterial(name: string, uniforms: Uniforms, elf = false): THREE.ShaderMaterial {
  const eye = name === 'M_ScleraLeft' ? 0 : name === 'M_ScleraRight' ? 1 : -1
  const kind = eye >= 0 ? 'EYE' : name === 'M_Face' ? 'FACE' : name === 'M_BackHead' ? 'BACK' : name === 'M_Teeth' ? 'TEETH' : name === 'M_GumsTongue' ? 'GUMS'
    : name === 'M_LacrimalFluid' ? 'WET' : name === 'M_EyeOcclusion' ? 'OCC' : 'LASH'
  const see = kind === 'WET' || kind === 'OCC'
  return new THREE.ShaderMaterial({
    name, defines: { [kind]: 1, EYEI: Math.max(eye, 0), ...(elf ? { ELF: 1 } : {}) }, uniforms,
    transparent: see, depthWrite: !see, blending: kind === 'WET' ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: kind === 'LASH' || kind === 'GUMS' ? THREE.DoubleSide : THREE.FrontSide,
    polygonOffset: see, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: HEAD_VERT, fragmentShader: LIGHTS + NOISE + TANGENT + HEAD_FRAG,
  })
}

const HEAD_VERT = /* glsl */ `
#ifdef ELF
attribute vec3 aOpen, aBlink; uniform float uOpen, uBlink;
#else
attribute vec3 aRest;
#endif
varying vec3 vP, vN, vO, vR; varying vec2 vUv;
uniform mat3 uEyeM[2]; uniform vec3 uEyeC[2];
void main() {
  vec3 p = position, n = normalize(normal);
  #ifdef EYE
    p = uEyeM[EYEI] * (p - uEyeC[EYEI]) + uEyeC[EYEI]; n = uEyeM[EYEI] * n; vO = position - uEyeC[EYEI];
  #else
    vO = position;
  #endif
  #ifdef OCC
    p += n * .015;
  #endif
  #ifdef LASH
    p = mix(p, p, 1.);
  #endif
  #ifdef ELF
    #ifndef EYE
      p += (aOpen * uOpen + aBlink * uBlink) * 5.46117;
    #endif
    vR = position;
  #else
    vR = aRest;
  #endif
  vUv = uv;
  vec4 w = modelMatrix * vec4(p, 1.);
  vP = w.xyz; vN = normalize(mat3(modelMatrix) * n);
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const HEAD_FRAG = /* glsl */ `
varying vec3 vP, vN, vO, vR; varying vec2 vUv;
uniform sampler2D uAlbedo, uNormal, uWrinkle, uOrm, uDetail;
uniform float uSmile, uBrow, uFlush, uMouth, uPupil;
#ifdef ELF
uniform vec3 uTone, uHair, uIris; uniform float uFreckle;
#endif
uniform vec3 uEyeC[2], uEyeAx[2]; uniform mat3 uEyeM[2];

vec3 skinLight(vec3 L, vec3 C, vec3 nr, vec3 ng, vec3 nb, vec3 V, vec3 alb, float rough, vec3 vis) {
  vec3 w = vec3(.44, .20, .11), ndl = vec3(dot(nr, L), dot(ng, L), dot(nb, L));
  vec3 d = max((ndl + w) / ((1. + w) * (1. + w)), 0.);
  float s = specBRDF(nb, V, L, rough, .028) * .88 + specBRDF(nb, V, L, rough * .6, .028) * .12;
  return C * vis * (alb * d + vec3(s) * PI * step(0., dot(nr, L)));
}

void main() {
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN);
#if defined(FACE) || defined(BACK)
  vec3 alb = vec3(.70, .405, .30), nT = vec3(0, 0, 1); float rough = .52, ao = 1.;
  mat3 F = frame(N, vP, vUv);
  #ifdef ELF
    vec3 mk = vec3(0.); alb = vec3(.79, .50, .37);
    #ifdef FACE
      alb = powr(texture(uAlbedo, vUv).rgb, vec3(2.2)); mk = texture(uOrm, vUv).rgb;
    #endif
    alb *= uTone; alb = mix(alb, uHair * .55, mk.r * .85); alb *= 1. - vec3(.30, .48, .56) * mk.g * uFreckle; rough = .50 - .08 * mk.b;
    vec2 nd = (texture(uDetail, vUv * 9.).xy * 2. - 1.) * .5; nT = normalize(vec3(nd * .28, 1.));
  #elif defined(FACE)
    vec3 a = texture(uAlbedo, vUv).rgb; alb = powr(a, vec3(2.2));
    vec3 orm = texture(uOrm, vUv).rgb; ao = orm.r; rough = orm.g;
    vec3 n1 = texture(uNormal, vUv).xyz * 2. - 1., wr = texture(uWrinkle, vUv).xyz;
    vec3 d1 = texture(uDetail, vUv * 7.).xyz * 2. - 1., d2 = texture(uDetail, vUv * 17. + .37).xyz * 2. - 1.; vec2 nd = d1.xy * .62 + d2.xy * .42; float pore = clamp(length(nd) * 1.1, 0., 1.);
    float dyn = mix(uSmile, uBrow, wr.z); vec2 n2 = (wr.xy * 2. - 1.) * dyn;
    nd *= 1. - orm.b * .7;
    nT = normalize(vec3(n1.xy + n2 * .9 + nd * .60, 1.)); rough = clamp(rough + .06 + .16 * pore, .3, .85); alb *= 1. - vec3(.10, .15, .16) * pore * (1. - orm.b);
    ao = mix(1., ao, .6) * (1. - .22 * smoothstep(.10, .55, length(n2)));
    // under the beard the skin is as pale as the hair, so no gap between two locks shows a bare chin
    float ax = abs(vR.x), ln = ax < 2.4 ? -5.9 : ax < 4.6 ? mix(-5.9, -3.9, (ax - 2.4) / 2.2) : ax < 7. ? mix(-3.9, .6, (ax - 4.6) / 2.4) : 3.; alb = mix(alb, vec3(.55, .555, .55), smoothstep(.1, -.9, vR.y - ln) * step(3., vR.z + ax)); if (ax > 7.3 && vR.z < 3. && vR.y < 6.) discard;          // his ears are tucked away under his hair
    // a jolly flush that deepens when he laughs
    float red = smoothstep(.02, .20, alb.r - alb.g * 1.35 - .08);
    alb *= mix(vec3(1.), vec3(1.02, .88, .88), red * uFlush);
  #else
    if (abs(vR.x) > 7.3 && vR.y < 6.) discard;
    alb = mix(alb, vec3(.55, .555, .55), max(smoothstep(2., 0., vR.y), smoothstep(5.6, 6.6, abs(vR.x))));
    nT = normalize(vec3((texture(uDetail, vUv * 14.).xy * 2. - 1.) * .4, 1.));
  #endif
  vec3 nb = normalize(F * nT), ng = normalize(mix(nb, N, .45)), nr = normalize(mix(nb, N, .72));
  float sh = shadowAt(vP, N, .010);
  // soft occlusion where hat, beard and brows meet the skin
  #ifdef ELF
    ao *= mix(.40, 1., smoothstep(8.8, 6.4, vR.y)) * mix(.45, 1., smoothstep(-9.5, -5.5, vR.y));
  #else
    float hat = smoothstep(9.6, 6.9, vR.y - .12 * abs(vR.x)); ao *= mix(.34, 1., hat);
    float bd = smoothstep(-6.2, -2.0, vR.y - abs(vR.x) * .30 + 1.2); ao *= mix(.55, 1., bd);
  #endif
  vec3 vis = vec3(powr(sh, .55), powr(sh, .85), sh) * mix(.6, 1., ao);
  vec3 c = skinLight(uKeyDir, uKeyCol, nr, ng, nb, V, alb, rough, vis);
  c += skinLight(uFillDir, uFillCol, nr, ng, nb, V, alb, rough, vec3(ao));
  c += skinLight(uFireDir, uFireCol * .6, nr, ng, nb, V, alb, rough, vec3(ao * .7));
  float side = 1. - .8 * smoothstep(4.6, 7.6, abs(vR.x));            // temples sit in the shade of hat and hair
  c += skinLight(uLampDir, uLampCol * side * .55, nr, ng, nb, V, alb, rough, vec3(ao * .7));
  vec3 aoc = vec3(powr(ao, .7), ao, ao * ao * .3 + ao * .7);
  c += alb * aoc * vec3(irradiance(nr).r, irradiance(ng).g, irradiance(nb).b);
  float fr = .028 + .35 * powr(1. - max(dot(nb, V), 0.), 5.);
  c += envMap(reflect(-V, nb), rough) * fr * ao * .45;
  gl_FragColor = vec4(c, 1.);
#elif defined(EYE)
  vec3 ax = uEyeAx[EYEI]; float ri = .80;
  vec3 U = normalize(cross(vec3(0, 1, 0), ax)), W = cross(ax, U);
  vec2 q = vec2(dot(vO, U), dot(vO, W)); float rr = length(q);
  vec3 vo = transpose(uEyeM[EYEI]) * V;                      // view in the eye's own frame (head rotation is small)
  vec3 no = normalize(vec3(q / 1.18, 0.)); float bulge = smoothstep(ri * 1.05, ri * .75, rr);
  vec3 cn = normalize(U * q.x / 1.05 + W * q.y / 1.05 + ax * sqrt(max(1.1025 - rr * rr, .02)));
  vec3 rf = refract(-vo, cn, 1. / 1.336);
  vec2 qi = q + vec2(dot(rf, U), dot(rf, W)) / max(-dot(rf, ax), .3) * .20 * sqrt(max(1. - rr * rr / (ri * ri), 0.));
  float r = length(qi) / ri, a = atan(qi.y, qi.x);
  // iris: layered radial fibres around a collarette
  float f1 = fbm(vec2(a * 9., r * 2.2 + 3.)), f2 = vn(vec2(a * 34., r * 5.)), f3 = vn(vec2(a * 70., r * 3. + 9.));
  float fib = f1 * .55 + f2 * .3 + f3 * .25;
  vec3 iris = mix(vec3(.028, .055, .085), vec3(.13, .215, .285), smoothstep(.25, .85, fib));
  #ifdef ELF
    iris = uIris * mix(.35, 1.45, smoothstep(.25, .85, fib));
  #endif
  float coll = smoothstep(.13, .0, abs(r - (.52 + .05 * f1))); iris += vec3(.15, .115, .055) * coll * f2;
  iris *= mix(1., .28, smoothstep(.76, 1.0, r)); iris *= .75 + .5 * smoothstep(.3, .7, r) * (1. - smoothstep(.7, 1., r));
  float pu = smoothstep(uPupil + .035, uPupil - .02, r + .015 * (f1 - .5)); iris *= 1. - pu;
  // caustic: light gathered on the far side of the iris
  vec3 ko = transpose(uEyeM[EYEI]) * uKeyDir; iris *= 1. + .9 * max(0., -dot(normalize(qi + 1e-4), vec2(dot(ko, U), dot(ko, W)))) * smoothstep(.35, .9, r);
  float lat = abs(q.x);
  vec3 scl = mix(vec3(.66, .615, .585), vec3(.60, .42, .37), smoothstep(.95, 1.55, lat) * .75);
  vec2 vq = q * 5. + fbm(q * 4.) * 1.4; float vein = powr(1. - abs(vn(vq * vec2(.7, 2.4)) * 2. - 1.), 18.) * smoothstep(.85, 1.5, rr);
  scl = mix(scl, vec3(.62, .19, .16), vein * .42); scl *= .95 + .05 * vn(q * 9.);
  float limb = smoothstep(ri * .90, ri * 1.14, rr);
  vec3 alb = mix(iris, scl, limb);
  float sh = mix(1., shadowAt(vP, N, .008), .75);
  vec3 nn = normalize(mix(N, normalize(mat3(1.) * uEyeM[EYEI] * ax), .25));
  vec3 wv = vec3(.35, .22, .18);
  #define EL(L, C, v) C * v * alb * max((dot(nn, L) + wv) / ((1. + wv) * (1. + wv)), 0.)
  vec3 c = EL(uKeyDir, uKeyCol, sh) + EL(uFillDir, uFillCol, 1.) + EL(uFireDir, uFireCol, .5) + EL(uLampDir, uLampCol, .5) + alb * irradiance(nn);
  // wet, sharp reflections - these make him look alive
  vec3 sn = normalize(mix(N, normalize(uEyeM[EYEI] * cn), bulge)); vec3 R = reflect(-V, sn);
  float fr = .025 + .6 * powr(1. - max(dot(sn, V), 0.), 5.);
  c += envMap(R, .02) * fr * 1.6;
  c += uKeyCol * sh * smoothstep(.962, .985, dot(R, uKeyDir)) * .22;
  vec3 fx = normalize(cross(vec3(0, 1, 0), uFillDir)), fy = cross(uFillDir, fx); vec2 sc = vec2(dot(R, fx), dot(R, fy)) / max(dot(R, uFillDir), .01);
  sc -= vec2(-.34, .40); c += vec3(1., .97, .92) * smoothstep(.20, .11, length(sc * vec2(1., .9))) * step(0., dot(R, uFillDir)) * .75;   // one soft window-like glint, up and to the side: a shape in the middle of the pupil looks like a cat's eye
  gl_FragColor = vec4(c, 1.);
#elif defined(TEETH) || defined(GUMS)
  #ifdef GUMS
  float deep = mix(.30, 1.25, smoothstep(3.5, 9.6, vR.z)) * uMouth;
  #else
  float deep = smoothstep(4.5, 11.4, vR.z) * uMouth;
  #endif
  #ifdef TEETH
    float up = smoothstep(-2.6, -4.6, vR.y); vec3 alb = mix(vec3(.95, .89, .78), vec3(.80, .70, .56), .25 * vn(vR.xy * 1.6)); float rough = .22;
  #else
    float tg = smoothstep(6., 9., vR.z) * smoothstep(-2.5, -4.2, vR.y);
    vec3 alb = mix(vec3(.42, .115, .10), vec3(.50, .17, .155), tg) * (.85 + .3 * vn(vR.xz * 9.)); float rough = .34;
  #endif
  vec3 c = alb * (irradiance(N) + uKeyCol * max(dot(N, uKeyDir) * .7 + .3, 0.) * .4 + uFillCol * max(dot(N, uFillDir) * .7 + .3, 0.)) * deep * .85;
  c += (envMap(reflect(-V, N), rough) * .05 + uFillCol * specBRDF(N, V, uFillDir, rough, .04) * PI) * deep;
  #if defined(ELF) && defined(GUMS)
    c = alb * (irradiance(N) + uKeyCol * .25 + uFillCol * .5) * deep * .7;
  #endif
  gl_FragColor = vec4(c, 1.);
#elif defined(OCC)
  // lid shadow: dark against the lids, clear over the iris
  float e = min(vUv.y, 1. - vUv.y), s = min(vUv.x, 1. - vUv.x);
  float top = 1. - smoothstep(0., .34, 1. - vUv.y), bot = 1. - smoothstep(0., .16, vUv.y);
  float k = max(max(top * .72, bot * .5), 1. - smoothstep(0., .14, s) * 1.); 
  gl_FragColor = vec4(vec3(.045, .020, .014), clamp(k * .92, 0., .92) + e * 0.);
#elif defined(WET)
  vec3 R = reflect(-V, N); float fr = .03 + .5 * powr(1. - max(dot(N, V), 0.), 4.);
  gl_FragColor = vec4(envMap(R, .1) * fr * .8 + uKeyCol * specBRDF(N, V, uKeyDir, .18, .03) * 1.2 + uFillCol * specBRDF(N, V, uFillDir, .2, .03) * 1.2, 1.);
#else
  float l = clamp(dot(N, uKeyDir) * .5 + .5, 0., 1.);
  gl_FragColor = vec4(vec3(.36, .29, .23) * (irradiance(N) + uKeyCol * l * .5 + uFillCol * .4), 1.);
#endif
}`
