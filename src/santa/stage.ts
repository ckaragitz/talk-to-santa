import * as THREE from 'three'
import type { Asset, Pace } from './asset.ts'
import { NOISE } from './glsl.ts'
import { MAX_BONES } from './strands.ts'

export type Uniforms = Record<string, THREE.IUniform>
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** Renderer, lights, the room behind Santa, shadow pass and the "phone camera" finish. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly shadowScene = new THREE.Scene()
  /** Drawn small and blurred behind Santa, like anything out of the phone's focus. */
  readonly farScene = new THREE.Scene()
  farActive = false
  private far: THREE.WebGLRenderTarget[] = []
  readonly camera = new THREE.PerspectiveCamera(38, 1, 10, 400)
  readonly u: Uniforms
  private target!: THREE.WebGLRenderTarget
  private blooms: THREE.WebGLRenderTarget[] = []
  private shadowCam = new THREE.OrthographicCamera(-50, 50, 50, -50, 1, 260)
  private shadowRT: THREE.WebGLRenderTarget
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  private quadScene = new THREE.Scene()
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private down: THREE.ShaderMaterial
  private post: THREE.ShaderMaterial
  private bg: THREE.ShaderMaterial
  private size = v3(1, 1, 1)
  resScale = 1

  constructor(canvas: HTMLCanvasElement, asset: Asset, room: THREE.Texture) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false }))
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.autoClear = false; r.info.autoReset = true
    const env = new THREE.DataTexture(asset.get<Uint16Array>('env'), 256, 128, THREE.RGBAFormat, THREE.HalfFloatType)
    env.wrapS = THREE.RepeatWrapping; env.minFilter = THREE.LinearMipmapLinearFilter; env.magFilter = THREE.LinearFilter; env.generateMipmaps = true; env.needsUpdate = true
    this.shadowRT = new THREE.WebGLRenderTarget(1536, 1536, { depthBuffer: true })
    const d = (this.shadowRT.depthTexture = new THREE.DepthTexture(1536, 1536, THREE.UnsignedIntType))
    d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter
    const key = v3(-0.5, 0.6, 0.62).normalize()
    this.u = {
      uKeyDir: { value: key }, uKeyCol: { value: v3(1.62, 1.44, 1.24) },
      uFillDir: { value: v3(0.12, -0.02, 1).normalize() }, uFillCol: { value: v3(0.21, 0.23, 0.26) },
      uFireDir: { value: v3(-0.86, -0.08, -0.38).normalize() }, uFireCol: { value: v3(1.3, 0.46, 0.12) },
      uLampDir: { value: v3(0.84, 0.36, -0.42).normalize() }, uLampCol: { value: v3(0.95, 0.64, 0.34) },
      uSH: { value: asset.meta.sh.map((c) => v3(c[0] * 0.92, c[1], c[2] * 1.12).multiplyScalar(0.60)) }, uEnv: { value: env },
      uShadow: { value: d }, uShadowM: { value: new THREE.Matrix4() },
      uB: { value: Array.from({ length: MAX_BONES }, () => new THREE.Matrix4()) }, uChestM: { value: new THREE.Matrix4() },
      uSway: { value: v3(0, 0, 0) }, uJig: { value: v3(0, 0, 0) }, uPix: { value: 0.01 }, uTime: { value: 0 },
    }
    this.shadowCam.position.copy(key).multiplyScalar(120).add(v3(0, -26, 14)); this.shadowCam.lookAt(0, -26, 14); this.shadowCam.updateMatrixWorld()
    const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    this.u.uShadowM.value.copy(bias).multiply(this.shadowCam.projectionMatrix).multiply(this.shadowCam.matrixWorldInverse)

    this.bg = new THREE.ShaderMaterial({
      uniforms: { uRoom: { value: room }, uTime: this.u.uTime, uInv: { value: new THREE.Matrix4() }, uCamRot: { value: new THREE.Matrix3() }, uShift: { value: new THREE.Vector2() }, uZoom: { value: 1 }, uFar: { value: null }, uFarOn: { value: 0 }, uFarSharp: { value: 0 } },
      depthTest: false, depthWrite: false,
      vertexShader: `varying vec2 vQ; void main(){ vQ = position.xy; gl_Position = vec4(position.xy, 0., 1.); }`,
      fragmentShader: NOISE + /* glsl */ `
        varying vec2 vQ; uniform sampler2D uRoom; uniform mat4 uInv; uniform mat3 uCamRot; uniform float uTime, uZoom, uFarOn, uFarSharp; uniform vec2 uShift; uniform sampler2D uFar;
        void main() {
          vec4 e = uInv * vec4(vQ, 1., 1.); vec3 d = uCamRot * normalize(e.xyz / e.w);
          vec2 p = d.xy / max(-d.z, .05); float f = tan(radians(52.)) * uZoom;
          vec2 uv = vec2(p.x / f, p.y * 1.4504 / f) * .5 + .5 + uShift; uv = clamp(uv, .002, .998);
          vec3 c = pow(texture(uRoom, uv).rgb, vec3(2.2)); c = c / max(1. - c, .015); c = mix(vec3(dot(c, vec3(.3, .55, .15))), c, .70) * vec3(.95, 1., .96);   // the camera balances for the lamplight
          // twinkling fairy lights
          float lum = max(c.r, max(c.g, c.b)); vec2 cell = floor(uv * vec2(150., 104.) / 2.);
          float ph = h12(cell) * 6.28, tw = .5 + .5 * sin(uTime * (1.2 + 2.2 * h12(cell + 7.)) + ph); c *= 1. + smoothstep(1.2, 3., lum) * (tw - .5) * .55;
          // a real fire in the grate
          vec2 q = (uv - vec2(.342, .172)) / vec2(.034, .078);
          if (abs(q.x) < 2.2 && q.y > -.4 && q.y < 3.) {
            float n = fbm(vec2(q.x * 1.6, q.y * .9 - uTime * 1.9)), n2 = fbm(vec2(q.x * 3. + 9., q.y * 1.6 - uTime * 3.1));
            float body = 1. - abs(q.x + (n - .5) * .9 * q.y) / (1.05 - .30 * q.y); float fl = smoothstep(.0, .55, body - q.y * .42 + (n2 - .5) * .7) * smoothstep(-.4, .05, q.y);
            c += (vec3(3.4, 1.05, .16) * fl + vec3(2.6, 1.7, .6) * smoothstep(.45, 1., fl)) * 1.25;
          }
          float fg = exp(-dot((uv - vec2(.342, .20)) * vec2(3.2, 3.6), (uv - vec2(.342, .20)) * vec2(3.2, 3.6)) * 6.);
          c += vec3(.24, .075, .015) * fg * (.75 + .5 * vn(vec2(uTime * 5., 3.)));
          if (uFarOn > .5) { vec4 e2 = vec4(0.); vec2 px = 1. / vec2(textureSize(uFar, 0)); float w = 0.;
            for (int i = 0; i < 14; i++) { float r = sqrt((float(i) + .5) / 14.) * 1.15 * (1. - uFarSharp), a = float(i) * 2.399963; vec4 s = texture(uFar, vQ * .5 + .5 + vec2(cos(a), sin(a)) * r * px); e2 += s; w += 1.; }
            e2 /= w; c = c * (1. - e2.a) + e2.rgb; }
          gl_FragColor = vec4(c, 1.);
        }`,
    })
    const b = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bg); b.frustumCulled = false; b.renderOrder = -1000; this.scene.add(b)

    const fs = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`
    this.down = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } }, depthTest: false, depthWrite: false, vertexShader: fs,
      fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(vec2 o){ vec3 c = texture2D(t, vUv + o * px).rgb; if (any(isnan(c)) || any(isinf(c))) return vec3(0.); c = clamp(c, 0., 12.); return first > .5 ? c * smoothstep(.9, 2.2, max(c.r, max(c.g, c.b))) : c; }
        void main(){ vec3 c = s(vec2(0)) * 4.; c += s(vec2(2,2)) + s(vec2(-2,2)) + s(vec2(2,-2)) + s(vec2(-2,-2)); c += 2. * (s(vec2(2,0)) + s(vec2(-2,0)) + s(vec2(0,2)) + s(vec2(0,-2))); gl_FragColor = vec4(c / 16., 1.); }` })
    this.post = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, b0: { value: null }, b1: { value: null }, b2: { value: null }, uTime: this.u.uTime, uRes: { value: new THREE.Vector2() }, uExp: { value: 1.0 } }, depthTest: false, depthWrite: false, vertexShader: fs,
      fragmentShader: NOISE + /* glsl */ `varying vec2 vUv; uniform sampler2D t, b0, b1, b2; uniform float uTime, uExp; uniform vec2 uRes;
        vec3 s(vec2 p){ vec3 c = texture2D(t, p).rgb; return any(isnan(c)) || any(isinf(c)) ? vec3(.02) : clamp(c, 0., 20.); }
        // AgX-style tone curve (Troy Sobotka / Benjamin Wrensch fit) with a little extra punch
        vec3 agx(vec3 v){
          v = mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104) * v;
          v = clamp((log2(max(v,1e-6)) + 12.47393) / 16.5, 0., 1.); vec3 x2 = v*v, x4 = x2*x2;
          v = 15.5*x4*x2 - 40.14*x4*v + 31.96*x4 - 6.868*x2*v + .4298*x2 + .1191*v - .00232;
          v = mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116) * v; return v; }
        void main(){
          vec2 q = vUv - .5, o = .62 / uRes; vec3 c = s(vUv) * .36;                       // a phone's small lens is never pin sharp
          c += (s(vUv + vec2(o.x, o.y)) + s(vUv + vec2(-o.x, o.y)) + s(vUv + vec2(o.x, -o.y)) + s(vUv - o)) * .16;
          c += texture2D(b0, vUv).rgb * .05 + texture2D(b1, vUv).rgb * .06 + texture2D(b2, vUv).rgb * .07;
          c *= uExp * (1. - .42 * dot(q, q) * 1.6);
          c = agx(c); float l = dot(c, vec3(.2126,.7152,.0722)); c = pow(max(c, 0.), vec3(1.16)); c = mix(vec3(pow(l, 1.16)), c, 1.16);
          vec2 gp = gl_FragCoord.xy + fract(uTime) * 917.; vec3 g = vec3(h12(gp), h12(gp + 31.7), h12(gp + 73.1)) - .5; c += (g * .5 + g.y * .8) * .017 * (1. - l * .55);                // sensor noise, a little coloured, strongest in the shadows
          gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
        }` })
    this.quad.frustumCulled = false; this.quadScene.add(this.quad)
  }

  resize(w: number, h: number, dpr: number) {
    const cap = Math.sqrt(Math.min(1, 2.6e6 / (w * h * dpr * dpr))), k = dpr * cap * this.resScale
    this.renderer.setPixelRatio(1); this.renderer.setSize(Math.round(w * k), Math.round(h * k), false)
    const W = Math.round(w * k), H = Math.round(h * k)
    this.target?.dispose(); this.blooms.forEach((b) => b.dispose())
    this.target = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
    this.blooms = [4, 8, 16].map((s) => new THREE.WebGLRenderTarget(Math.max(2, W / s | 0), Math.max(2, H / s | 0), { type: THREE.HalfFloatType, depthBuffer: false }))
    this.far.forEach((b) => b.dispose()); this.far = [new THREE.WebGLRenderTarget(Math.max(2, W * 0.6 | 0), Math.max(2, H * 0.6 | 0), { type: THREE.HalfFloatType, samples: 4 })]
    this.size.set(W, H, 1); this.camera.aspect = w / h
  }

  get background() { return this.bg.uniforms }

  /** Have every shader ready before the first picture. Browsers do this beside the page if they are asked early, but freeze it if the picture is asked for first. */
  async warm(pace: Pace) {
    const r = this.renderer, was = this.quad.material, on = r.getRenderTarget()
    const get = async (s: THREE.Scene, c: THREE.Camera, t: THREE.WebGLRenderTarget | null) => { r.setRenderTarget(t); const done = r.compileAsync(s, c); r.setRenderTarget(on); await Promise.race([done, new Promise((f) => setTimeout(f, 6000))]); await pace() }
    await get(this.shadowScene, this.shadowCam, this.shadowRT); await get(this.scene, this.camera, this.target); await get(this.farScene, this.camera, this.far[0])
    for (const [m, t] of [[this.down, this.blooms[0]], [this.post, null]] as const) { this.quad.material = m; await get(this.quadScene, this.quadCam, t) }
    this.quad.material = was
  }

  render(time: number) {
    const r = this.renderer, u = this.u
    u.uTime.value = time
    const f = 0.84 + 0.10 * Math.sin(time * 7.3) * Math.sin(time * 3.1 + 1) + 0.08 * Math.sin(time * 13.7 + 2) + 0.06 * Math.sin(time * 1.9)
    u.uFireCol.value.set(1.15 * f, 0.50 * f * f, 0.17 * f * f)
    this.camera.updateProjectionMatrix(); this.camera.updateMatrixWorld()
    u.uPix.value = (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / this.camera.zoom / this.size.y
    const tall = THREE.MathUtils.smoothstep(1.25 - this.camera.aspect, 0, 0.6); this.bg.uniforms.uZoom.value = 1 - 0.28 * tall; this.bg.uniforms.uShift.value.set(0.085 * tall, -0.16 * tall)
    this.bg.uniforms.uInv.value.copy(this.camera.projectionMatrixInverse); this.bg.uniforms.uCamRot.value.setFromMatrix4(this.camera.matrixWorld)
    r.setRenderTarget(this.shadowRT); r.clear(); r.render(this.shadowScene, this.shadowCam)
    this.bg.uniforms.uFarOn.value = this.farActive ? 1 : 0
    if (this.farActive) { r.setClearColor(0, 0); r.setRenderTarget(this.far[0]); r.clear(); r.render(this.farScene, this.camera); this.bg.uniforms.uFar.value = this.far[0].texture }
    r.setRenderTarget(this.target); r.clear(); r.render(this.scene, this.camera)
    let src = this.target.texture, w = this.size.x, h = this.size.y
    this.quad.material = this.down
    this.blooms.forEach((b, i) => {
      this.down.uniforms.t.value = src; this.down.uniforms.px.value.set(1 / w, 1 / h); this.down.uniforms.first.value = i ? 0 : 1
      r.setRenderTarget(b); r.render(this.quadScene, this.quadCam); src = b.texture; w = b.width; h = b.height
    })
    const p = this.post.uniforms
    p.t.value = this.target.texture; p.b0.value = this.blooms[0].texture; p.b1.value = this.blooms[1].texture; p.b2.value = this.blooms[2].texture; p.uRes.value.set(this.size.x, this.size.y)
    this.quad.material = this.post; r.setRenderTarget(null); r.render(this.quadScene, this.quadCam)
  }
}
