/**
 * What Santa can see: one small still from the child's camera, taken the moment a turn is sent, and only when the
 * picture has really changed. Nothing is recorded, and nothing is taken while the camera or the grown-up's switch is off.
 */
const LONG = 512, TW = 16, TH = 12
export class Eyes {
  private pic = document.createElement('canvas'); private tiny = document.createElement('canvas'); private last: Uint8ClampedArray | null = null; private at = 0
  constructor(private video: HTMLVideoElement, private allowed: () => boolean) { this.tiny.width = TW; this.tiny.height = TH }
  still(): string | undefined {
    const v = this.video; if (!this.allowed() || v.readyState < 2 || !v.videoWidth) return
    try {
      const t = this.tiny.getContext('2d', { willReadFrequently: true })!; t.drawImage(v, 0, 0, TW, TH); const now = t.getImageData(0, 0, TW, TH).data
      if (!worthIt(this.last, now, performance.now() - this.at)) return
      const k = Math.min(1, LONG / Math.max(v.videoWidth, v.videoHeight)); this.pic.width = Math.round(v.videoWidth * k); this.pic.height = Math.round(v.videoHeight * k); this.pic.getContext('2d')!.drawImage(v, 0, 0, this.pic.width, this.pic.height)
      const jpeg = this.pic.toDataURL('image/jpeg', 0.6); if (!jpeg.startsWith('data:image/jpeg;base64,')) return
      this.last = now; this.at = performance.now(); return jpeg.slice(23)
    } catch { return } // a picture is a bonus: never let it hold up an answer
  }
}
/** Skip black frames, and frames that look like the last one sent. */
export function worthIt(last: ArrayLike<number> | null, now: ArrayLike<number>, ago: number) {
  let light = 0, change = 0; const n = now.length / 4
  for (let i = 0; i < now.length; i += 4) for (let c = 0; c < 3; c++) { light += now[i + c]; if (last) change += Math.abs(now[i + c] - last[i + c]) }
  return light / (n * 3) > 10 && (!last || change / (n * 3) > (ago > 15_000 ? 3 : 7))
}
