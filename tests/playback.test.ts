import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hush, Utterance, type Sound } from '../src/call/audio.ts'

const RATE = 24000, quiet = (s: number) => new Float32Array(Math.round(s * RATE)), loud = (s: number) => quiet(s).map((_, i) => 0.3 * Math.sin(i / 9) + 0.02)
const join = (...a: Float32Array[]) => { const o = new Float32Array(a.reduce((n, x) => n + x.length, 0)); let k = 0; for (const x of a) { o.set(x, k); k += x.length } return o }
function player() {
  const ctx = { currentTime: 10 }, played: { at: number; d: number }[] = [], cues: string[] = []; let mouth: { t: number }[] = []
  const snd = { ctx, get now() { return ctx.currentTime }, channel: () => ({ gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, disconnect() {} }), piece: (f: Float32Array, at: number) => { played.push({ at, d: f.length / RATE }); return { stop() {}, onended: null } } } as unknown as Sound
  const u = new Utterance(snd, false, { cue: (n) => cues.push(n), start() {}, track: (m) => { mouth = m }, words() {} }); return { ctx, u, played, cues, mouth: () => mouth }
}
test('opening silence is left out, and the lips still match the sound', () => {
  const p = player(); p.u.seg(0, 'Hi', []); p.u.sound(0, quiet(0.2), { chars: ['H', 'i'], start: [0.25, 0.35], end: [0.35, 0.5] }); assert.equal(p.played.length, 0)
  p.u.sound(0, join(quiet(0.05), loud(0.3))); p.u.end(0); assert.equal(p.played.length, 1); assert.ok(Math.abs(p.played[0].d - 0.33) < 0.002)
  const open = p.mouth().map((m) => m.t).filter((t) => t > 10.05), h = p.played[0].at + 0.03; assert.ok(open.some((t) => Math.abs(t - h) < 0.09), `${h} ${open}`)
})
test('silence between his sentences is kept', () => {
  const p = player(); p.u.seg(0, 'One', []); p.u.sound(0, join(quiet(0.2), loud(0.3))); p.u.end(0); p.u.seg(1, 'Two', []); p.u.sound(1, join(quiet(0.2), loud(0.3))); p.u.end(1)
  assert.ok(Math.abs(p.played[0].d - 0.33) < 0.002); assert.ok(Math.abs(p.played[1].d - 0.5) < 0.002); assert.ok(p.played[1].at >= p.played[0].at + p.played[0].d)
})
test('a silent sentence does not stall him, and its gesture still happens', () => {
  const p = player(); p.u.seg(0, 'Hm', [{ name: 'wave', at: 0 }]); p.u.sound(0, quiet(0.4)); p.u.end(0); p.u.close(); for (let i = 0; i < 20; i++) { p.ctx.currentTime += 0.05; p.u.update() }
  assert.deepEqual(p.cues, ['wave']); assert.equal(p.u.finished, true); assert.equal(hush(quiet(0.1)), 2400); assert.equal(hush(loud(0.1)), 0)
})
