/** Trades fine hair and pixels for frame rate, and gives them back when it turns out not to help. */
export class Smooth {
  private sum = 0; private n = 0; private was = 0; private tried = -1; private calm = 0; private target = 25; private rest = 0
  constructor(public level: number, private last: number, private change: (l: number) => void) {}
  private go(l: number) { this.level = l; this.sum = this.n = 0; this.rest = 400; this.change(l) }
  /** Call once per frame with the time since the previous one, in milliseconds. */
  frame(gap: number) {
    if (gap > 250) return // a pause, not a slow frame
    if (this.rest > 0) { this.rest -= gap; return }
    this.sum += gap; this.n++; if (this.sum < 1100) return
    const avg = this.sum / this.n; this.sum = this.n = 0
    if (this.tried >= 0 && avg > this.was * 0.9) { const back = this.tried; this.tried = -1; this.target = Math.max(this.target, avg * 1.15); this.go(back); return } // a capped screen (low power mode): prettier costs nothing
    if (avg > this.target && this.level < this.last) { this.was = avg; if (this.tried < 0) this.tried = this.level; this.calm = 0; this.go(this.level + 1); return }
    this.tried = -1; this.calm = avg < 17.5 ? this.calm + 1 : 0
    if (this.calm > 25 && this.level > 0) { this.calm = -60; this.go(this.level - 1) }
  }
}
