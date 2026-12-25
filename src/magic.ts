/** Things that sparkle in front of the picture: gold dust where a finger lands, and snow falling right through Santa's room. It rests whenever nothing is in the air. */
interface Bit { x: number; y: number; vx: number; vy: number; r: number; age: number; life: number; spin: number; a: number; kind: 0 | 1 | 2 }
const TAU = Math.PI * 2

export class Magic {
  private bits: Bit[] = []; private raf = 0; private t = 0; private snowing = 0; private due = 0; private still = matchMedia('(prefers-reduced-motion: reduce)'); private art: HTMLCanvasElement[]
  constructor(private c: HTMLCanvasElement) {
    const paint = (go: (g: CanvasRenderingContext2D) => void) => { const s = document.createElement('canvas'); s.width = s.height = 96; const g = s.getContext('2d')!; g.translate(48, 48); go(g); return s }
    const glow = (g: CanvasRenderingContext2D, r: number, stops: [number, string][]) => { const l = g.createRadialGradient(0, 0, 0, 0, 0, r); for (const [k, v] of stops) l.addColorStop(k, v); g.fillStyle = l; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill() }
    const star = (g: CanvasRenderingContext2D) => { glow(g, 46, [[0, 'rgb(255 214 120 / .55)'], [0.4, 'rgb(255 180 70 / .16)'], [1, 'rgb(255 170 60 / 0)']]); g.fillStyle = '#fffaf0'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, r = i % 2 ? 5.5 : i % 4 ? 26 : 38; g.lineTo(Math.sin(a) * r, -Math.cos(a) * r) } g.fill() }
    const flake = (g: CanvasRenderingContext2D) => { glow(g, 44, [[0, 'rgb(255 255 255 / 1)'], [0.45, 'rgb(255 255 255 / .8)'], [1, 'rgb(255 255 255 / 0)']]) }
    // close to the lens a flake is only a pale round blur
    const blur = (g: CanvasRenderingContext2D) => { glow(g, 46, [[0, 'rgb(255 255 255 / .42)'], [0.8, 'rgb(255 255 255 / .50)'], [0.93, 'rgb(255 255 255 / .30)'], [1, 'rgb(255 255 255 / 0)']]) }
    this.art = [star, flake, blur].map(paint)
  }
  get busy() { return this.raf !== 0 }

  /** Gold dust from under her finger, in the picture's own pixels. */
  touch(x: number, y: number) {
    const n = this.still.matches ? 5 : 15; if (this.bits.length > 260) return
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = 50 + Math.random() * 190; this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, r: 5 + Math.random() * 13, age: 0, life: 0.6 + Math.random() * 0.7, spin: Math.random() * TAU, a: 1, kind: 0 }) }
    this.start()
  }
  /** Snow for a while, near and far flakes together. */
  snow(seconds = 9) { this.snowing = Math.max(this.snowing, seconds); this.start() }
  clear() { this.bits = []; this.snowing = 0 }

  private start() { if (!this.raf) { this.t = performance.now(); this.raf = requestAnimationFrame(this.go) } }
  private fall(w: number, h: number) {
    const z = Math.random() ** 2.4, near = z > 0.62, k = Math.min(1.5, Math.max(0.8, w / 480))
    this.bits.push({ x: Math.random() * (w + 80) - 40, y: -30, vx: 0, vy: (46 + z * 120) * k, r: (near ? 9 + (z - 0.62) * 34 : 1.8 + z * 6) * k, age: 0, life: (h + 80) / ((46 + z * 120) * k), spin: Math.random() * TAU, a: near ? 0.55 : 0.92, kind: near ? 2 : 1 })
  }
  private go = (now: number) => {
    const c = this.c, dt = Math.min(0.05, Math.max(0, (now - this.t) / 1000)), d = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight, g = c.getContext('2d')!; this.t = now
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d) }
    if (this.snowing > 0) { this.snowing -= dt; this.due += dt * (this.still.matches ? 8 : Math.min(46, w / 11)); while (this.due > 1) { this.due--; this.fall(w, h) } }
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h)
    for (const b of this.bits) {
      b.age += dt; const k = b.age / b.life
      if (b.kind) b.x += (Math.sin(b.spin + b.age * 1.4) * 16 + 7) * dt; else { b.vx *= Math.exp(-dt * 2.4); b.vy = b.vy * Math.exp(-dt * 2.4) + 170 * dt; b.x += b.vx * dt; b.spin += dt * 2 }
      b.y += b.vy * dt; const r = b.kind ? b.r : b.r * Math.sin(Math.min(1, k * 1.15 + 0.12) * Math.PI) * (0.75 + 0.25 * Math.sin(b.age * 31 + b.spin)); if (r <= 0) continue
      g.globalAlpha = b.a * (b.kind ? Math.min(1, b.age * 3) * Math.min(1, (1 - k) * 7) : 1 - k * k); if (g.globalAlpha <= 0) continue
      if (b.kind) g.drawImage(this.art[b.kind], b.x - r, b.y - r, r * 2, r * 2); else { g.save(); g.translate(b.x, b.y); g.rotate(b.spin * 0.3); g.drawImage(this.art[0], -r, -r, r * 2, r * 2); g.restore() }
    }
    this.bits = this.bits.filter((b) => b.age < b.life); if (this.bits.length || this.snowing > 0) this.raf = requestAnimationFrame(this.go); else { g.clearRect(0, 0, w, h); this.raf = 0 }
  }
}
