// Runs on the audio thread: the microphone, resampled to 16 kHz, in 50 ms pieces.
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.pos = 0; this.last = 0; this.sum = 0; this.cnt = 0; this.out = new Int16Array(800); this.n = 0; this.e = 0 }
  process(inputs) {
    const x = inputs[0][0]; if (!x) return true
    const step = sampleRate / 16000
    for (let i = 0; i < x.length; i++) {
      this.sum += x[i]; this.cnt++; this.pos++
      if (this.pos >= step) {
        this.pos -= step; const v = Math.max(-1, Math.min(1, this.sum / this.cnt)); this.sum = 0; this.cnt = 0; this.e += v * v; this.out[this.n++] = v * 32767
        if (this.n === 800) { const o = this.out; this.port.postMessage({ pcm: o.buffer, level: Math.sqrt(this.e / 800) }, [o.buffer]); this.out = new Int16Array(800); this.n = 0; this.e = 0 }
      }
    }
    return true
  }
}
registerProcessor('mic', Mic)
