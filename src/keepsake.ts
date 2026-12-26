/** The keepsake: a Christmas card with Santa and the family side by side, offered when the call ends. The pictures are taken, kept and put together on this device only. They are never sent anywhere, and they are gone when the next call begins or the page is closed. */
export interface Rect { x: number; y: number; w: number; h: number }
/** The biggest piece of a `w` by `h` picture with the shape of the photo (3 to 4). `cx`, `cy`: what should be in the middle, across, and a little above it, down. */
export function crop(w: number, h: number, cx = 0.5, cy = 0.5, ratio = 3 / 4): Rect {
  const cw = Math.min(w, h * ratio), ch = cw / ratio; return { x: Math.min(Math.max(0, cx * w - cw / 2), w - cw), y: Math.min(Math.max(0, cy * h - ch * 0.42), h - ch), w: cw, h: ch }
}
/** How much detail there is in a small grey picture: low when it is dark, blurred or somebody's hand is over the camera. */
export function sharpness(d: Uint8ClampedArray, n: number) {
  let s = 0, m = 0; const g = (i: number) => d[i * 4] * 0.3 + d[i * 4 + 1] * 0.6 + d[i * 4 + 2] * 0.1
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; m += g(i); s += Math.abs(4 * g(i) - g(i - 1) - g(i + 1) - g(i - n) - g(i + n)) }
  const k = (n - 2) ** 2; return (s / k) * Math.min(1, m / k / 40)
}
export interface Moment { santa: HTMLCanvasElement; family: HTMLCanvasElement | null; score: number; at: number; asked: boolean }
/** Keep the best few, spread over the call: a new picture takes the place of a neighbour that is worse, or else of the worst of all. Those a grown-up took are kept first. */
export function keep<T extends { score: number; at: number; asked: boolean }>(all: T[], m: T, most = 6, apart = 12_000) {
  const near = all.find((x) => !x.asked && !m.asked && Math.abs(x.at - m.at) < apart); if (near) { if (near.score < m.score) all[all.indexOf(near)] = m; return }
  all.push(m); if (all.length > most) { const worst = all.reduce((a, b) => (b.asked !== a.asked ? (b.asked ? a : b) : b.score < a.score ? b : a)); all.splice(all.indexOf(worst), 1) }
}

const PW = 480, PH = 640, W = 1080, H = 1350, sheet = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
const picture = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src })
export class Keepsake {
  private all: Moment[] = []; private art: Promise<[HTMLImageElement, HTMLImageElement]> | null = null; private tiny = sheet(48, 48); private last = 0; private n = 0; private url = ''; file: File | null = null
  get any() { return this.all.length > 0 }
  get more() { return this.all.length > 1 }
  clear() { for (const m of this.all) for (const c of [m.santa, m.family]) if (c) c.width = c.height = 0; this.all = []; this.last = this.n = 0; this.file = null; if (this.url) URL.revokeObjectURL(this.url); this.url = '' }
  /** Now and then, right after he has been drawn. `good`: how nice he looks at this very moment, 0 to 1; `head`: where his face is on the screen. */
  look(now: number, santa: HTMLCanvasElement, magic: HTMLCanvasElement, cam: HTMLVideoElement | null, good: number, head: [number, number], asked = false) {
    if (!asked && (good <= 0 || now - this.last < 2500)) return; this.last = now
    let sharp = 0; const on = cam && cam.videoWidth > 0 && cam.readyState >= 2, v = on ? crop(cam.videoWidth, cam.videoHeight) : null
    if (on && v) { const g = this.tiny.getContext('2d', { willReadFrequently: true })!; g.drawImage(cam, v.x, v.y, v.w, v.h, 0, 0, 48, 48); sharp = sharpness(g.getImageData(0, 0, 48, 48).data, 48) }
    const score = good + Math.min(1, sharp / 14), near = this.all.find((x) => !x.asked && Math.abs(x.at - now) < 12_000); if (!asked && near && near.score >= score) return
    const s = sheet(PW, PH), a = crop(santa.width, santa.height, head[0], head[1]); s.getContext('2d')!.drawImage(santa, a.x, a.y, a.w, a.h, 0, 0, PW, PH)
    if (magic.width) { const k = magic.width / santa.width; s.getContext('2d')!.drawImage(magic, a.x * k, a.y * k, a.w * k, a.h * k, 0, 0, PW, PH) }
    let f: HTMLCanvasElement | null = null; if (on && v) { f = sheet(PW, PH); f.getContext('2d')!.drawImage(cam, v.x, v.y, v.w, v.h, 0, 0, PW, PH) }
    keep(this.all, { santa: s, family: f, score, at: now, asked }); this.art ??= Promise.all([picture('/assets/card/back.webp'), picture('/assets/card/front.webp')]).catch((e) => { this.art = null; throw e })
    void this.art.catch(() => {})
  }
  /** The next card: the best moment first, then the others. An address for an <img>, and the file to save. */
  async card(name: string, year = new Date().getFullYear()): Promise<string> {
    const order = [...this.all].sort((a, b) => +b.asked - +a.asked || +!!b.family - +!!a.family || b.score - a.score), m = order[this.n++ % order.length]; if (!m) return ''
    const load = () => (this.art ??= Promise.all([picture('/assets/card/back.webp'), picture('/assets/card/front.webp')])), [back, front] = await load().catch(() => { this.art = null; return load() }).catch(() => { this.art = null; return [null, null] }); await document.fonts.load('60px "Berkshire Swash"', 'Merry').catch(() => {}); const c = sheet(W, H), g = c.getContext('2d')!
    if (back) g.drawImage(back, 0, 0, W, H); else { const r = g.createRadialGradient(W / 2, H * 0.4, 80, W / 2, H * 0.5, H * 0.75); r.addColorStop(0, '#8c1622'); r.addColorStop(1, '#3d060d'); g.fillStyle = r; g.fillRect(0, 0, W, H); g.strokeStyle = '#e8b765'; g.lineWidth = 5; g.strokeRect(26, 26, W - 52, H - 52) } // the connection went away: a plain red card is still a card
    const gold = (y: number, h: number) => { const q = g.createLinearGradient(0, y - h, 0, y + h * 0.2); q.addColorStop(0, '#fff3cf'); q.addColorStop(0.5, '#ffd485'); q.addColorStop(0.62, '#e8a23a'); q.addColorStop(1, '#ffe2a0'); return q }
    const title = (text: string, y: number, size: number) => { g.font = `${size}px "Berkshire Swash", Georgia, serif`; g.textAlign = 'center'; const w = g.measureText(text).width, k = Math.min(1, (W - 130) / w); g.font = `${size * k}px "Berkshire Swash", Georgia, serif`; g.shadowColor = 'rgb(20 0 0 / .6)'; g.shadowBlur = 14; g.shadowOffsetY = 5; g.fillStyle = gold(y, size * k * 0.8); g.fillText(text, W / 2, y); g.shadowColor = 'transparent'; return k }
    g.font = '92px "Berkshire Swash", Georgia, serif'; const one = name ? `Merry Christmas, ${name}!` : 'Merry Christmas!', long = g.measureText(one).width > (W - 130) * 1.12
    if (long) { title('Merry Christmas,', 298, 78); title(`${name}!`, 384, 78) } else title(one, 350, 92)
    const photo = (p: HTMLCanvasElement, x: number, y: number, w: number, tilt: number, label: string) => {
      const b = w * 0.045, h = (w - 2 * b) * (PH / PW) + b + w * 0.17; g.save(); g.translate(x, y + h / 2); g.rotate((tilt * Math.PI) / 180); g.translate(-w / 2, -h / 2)
      g.shadowColor = 'rgb(15 0 0 / .55)'; g.shadowBlur = 34; g.shadowOffsetY = 16; g.fillStyle = '#fdf9f1'; g.fillRect(0, 0, w, h); g.shadowColor = 'transparent'; g.drawImage(p, b, b, w - 2 * b, (w - 2 * b) * (PH / PW)); g.strokeStyle = 'rgb(60 20 10 / .18)'; g.lineWidth = 2; g.strokeRect(b, b, w - 2 * b, (w - 2 * b) * (PH / PW))
      g.fillStyle = '#7c1420'; g.textAlign = 'center'; let s = w * 0.098; g.font = `${s}px "Berkshire Swash", Georgia, serif`; s *= Math.min(1, (w * 0.62) / g.measureText(label).width); g.font = `${s}px "Berkshire Swash", Georgia, serif`; g.fillText(label, w / 2, h - w * 0.06); g.restore()
    }
    const top = long ? 420 : 402
    if (m.family) { photo(m.family, 286, top, 484, -2.2, name || 'Us'); photo(m.santa, 794, top + 12, 484, 2, 'Santa') } else photo(m.santa, W / 2, top - 10, 590, -1.5, 'Santa')
    if (front) g.drawImage(front, 0, 0, W, H); g.font = '44px "Berkshire Swash", Georgia, serif'; g.textAlign = 'center'; g.fillStyle = front ? '#7c1420' : '#ffe2a0'; g.fillText(`The North Pole, ${year}`, W / 2, H - (front ? 34 : 62))
    const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/jpeg', 0.92)); c.width = c.height = 0
    this.file = new File([blob], `christmas-with-santa-${year}.jpg`, { type: 'image/jpeg' }); if (this.url) URL.revokeObjectURL(this.url); return (this.url = URL.createObjectURL(blob))
  }
  /** On phones and tablets the share sheet, where the picture can go to Photos or to Grandma; elsewhere a download. */
  async save() {
    const f = this.file; if (!f) return; const touch = matchMedia('(pointer: coarse)').matches
    if (touch && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }) } catch (e) { if ((e as Error).name !== 'AbortError') this.download() } } else this.download()
  }
  private download() { const a = document.createElement('a'); a.href = this.url; a.download = this.file!.name; a.click() }
}
