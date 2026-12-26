import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crop, keep, sharpness } from '../src/keepsake.ts'

test('the photo is cut out around his face and never leaves the picture', () => {
  for (const [w, h] of [[390, 844], [1180, 760], [844, 390], [640, 480], [480, 640], [1000, 1000]]) for (const cx of [0, 0.3, 0.5, 1]) for (const cy of [0, 0.3, 0.6, 1]) {
    const r = crop(w, h, cx, cy); assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= w + 1e-6 && r.y + r.h <= h + 1e-6, `${w}x${h}`); assert.ok(Math.abs(r.w / r.h - 0.75) < 1e-6); assert.ok(r.w > w - 1e-6 || r.h > h - 1e-6, 'as big as it can be')
  }
  const r = crop(390, 844, 0.5, 0.31); assert.ok(r.y > 0 && r.y < 100, 'his hat is on it')
})
test('a sharp, bright picture beats a dark or a blurred one', () => {
  const n = 48, make = (f: (x: number, y: number) => number) => { const d = new Uint8ClampedArray(n * n * 4); for (let i = 0; i < n * n; i++) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = f(i % n, (i / n) | 0); return d }
  const sharp = sharpness(make((x, y) => ((x >> 2) + (y >> 2)) % 2 ? 200 : 70), n), blurred = sharpness(make((x, y) => 135 + 60 * Math.sin(x / 9) * Math.sin(y / 9)), n), dark = sharpness(make((x, y) => ((x >> 2) + (y >> 2)) % 2 ? 9 : 3), n)
  assert.ok(sharp > 5 * blurred && sharp > 5 * dark, `${sharp} ${blurred} ${dark}`); assert.equal(sharpness(make(() => 0), n), 0)
})
test('the best moments are kept, spread over the call, and a picture somebody asked for always is', () => {
  const m = (at: number, score: number, asked = false) => ({ at, score, asked }), all: ReturnType<typeof m>[] = []
  for (let i = 0; i < 400; i++) keep(all, m(i * 3000, (i * 37) % 100 / 50)); assert.ok(all.length <= 6 && all.length >= 5); const t = all.map((x) => x.at).sort((a, b) => a - b); for (let i = 1; i < t.length; i++) assert.ok(t[i] - t[i - 1] >= 3000)
  assert.ok(Math.min(...all.map((x) => x.score)) > 1.5, 'only the good ones')
  keep(all, m(1_300_000, 0, true)); for (let i = 0; i < 100; i++) keep(all, m(1_400_000 + i * 13_000, 1.9)); assert.ok(all.some((x) => x.asked)); assert.ok(all.length <= 6)
  for (let i = 0; i < 9; i++) keep(all, m(5_000_000 + i, 0, true)); assert.equal(all.length, 6); assert.ok(all.every((x) => x.asked))
})
test('nothing in the keepsake can send a picture anywhere', async () => {
  const s = (await import('node:fs')).readFileSync(new URL('../src/keepsake.ts', import.meta.url), 'utf8'); assert.doesNotMatch(s, /fetch\(|XMLHttp|sendBeacon|WebSocket|\/api\/|localStorage|indexedDB/)
})
