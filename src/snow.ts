/** Snow falling softly in front of the door, with a bigger tumble when somebody knocks too hard. It rests whenever the door is not on screen. */
interface Flake { x: number; y: number; r: number; v: number; s: number; p: number; loose?: number }
export class Snow {
  private f: Flake[] = []; private raf = 0; private t = 0; private still = matchMedia('(prefers-reduced-motion: reduce)')
  private soft = document.createElement('canvas')
  constructor(private c: HTMLCanvasElement) { this.soft.width = this.soft.height = 32; const g = this.soft.getContext('2d')!, l = g.createRadialGradient(16, 16, 0, 16, 16, 16); l.addColorStop(0, '#fff'); l.addColorStop(0.35, 'rgb(255 255 255 / .82)'); l.addColorStop(1, 'rgb(255 255 255 / 0)'); g.fillStyle = l; g.fillRect(0, 0, 32, 32)
    for (let i = 0; i < 90; i++) this.f.push({ x: Math.random(), y: Math.random(), ...this.one() }) }
  private one() { const z = Math.random() ** 2; return { r: 1.1 + z * 4.2, v: 0.035 + z * 0.085, s: 0.006 + Math.random() * 0.016, p: Math.random() * 6.3 } }
  start() { if (!this.raf) { this.t = performance.now(); this.raf = requestAnimationFrame(this.go) } }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0 }
  /** Snow slides off the ledge above the door. */
  tumble() { if (this.still.matches) return; for (let i = 0; i < 46; i++) this.f.push({ x: 0.5 + (Math.random() - 0.5) * 0.62, y: 0.36 + Math.random() * 0.04, r: 1.5 + Math.random() * 4, v: 0.3 + Math.random() * 0.5, s: 0.004, p: Math.random() * 6, loose: 1 }) }
  private go = (now: number) => {
    const c = this.c, dt = Math.min(0.05, (now - this.t) / 1000), d = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight, g = c.getContext('2d')!; this.t = now
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d) }
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h)
    for (const f of this.f) {
      if (!this.still.matches) { f.y += f.v * dt; f.p += dt * 0.9; if (f.loose) { f.loose -= dt * 0.7; f.v += dt * 0.5 } else if (f.y > 1.02) { f.y = -0.02; f.x = Math.random() } }
      g.globalAlpha = Math.max(0, Math.min(1, f.loose ?? 1)) * Math.min(0.9, 0.35 + f.r * 0.11); const R = f.r * 1.7; g.drawImage(this.soft, (f.x + Math.sin(f.p) * f.s) * w - R, f.y * h - R, R * 2, R * 2)
    }
    this.f = this.f.filter((f) => f.loose === undefined || f.loose > 0); this.raf = this.still.matches ? 0 : requestAnimationFrame(this.go)
  }
}
