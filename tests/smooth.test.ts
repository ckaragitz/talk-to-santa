import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Smooth } from '../src/call/smooth.ts'
const run = (s: Smooth, secs: number, gap: (l: number) => number) => { for (let t = 0; t < secs * 1000; ) { const g = gap(s.level); s.frame(g); t += g } }
test('a slow device settles where it is smooth', () => { const s = new Smooth(0, 4, () => {}); run(s, 40, (l) => [60, 45, 30, 19, 16.7][l]); assert.ok(s.level >= 3) })
test('a screen capped at 30 keeps its best picture', () => { const s = new Smooth(0, 4, () => {}); run(s, 60, () => 33.3); assert.equal(s.level, 0) })
test('a fast device keeps everything, and an old bad day is forgotten', () => { const a = new Smooth(0, 4, () => {}); run(a, 60, () => 16.7); assert.equal(a.level, 0); const b = new Smooth(3, 4, () => {}); run(b, 60, () => 8.3); assert.ok(b.level < 3) })
test('a pause is not a slow frame', () => { const s = new Smooth(0, 4, () => {}); for (let i = 0; i < 50; i++) s.frame(900); assert.equal(s.level, 0) })
