import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { direct, JOLLY, jollyTakes, speak, spokenOnly, voiceId } from '../server/voice.ts'
import { useWorld, world, type World } from './fakes.ts'

let w: World
before(async () => { w = await world(); useWorld(w) }); after(() => w.close())
beforeEach(() => { w.voiceLimit = 3; w.voicePeak = 0; w.delay = 2; w.voiceStatus = () => 200; w.seen.tts.length = 0 })
const all = async (g: AsyncIterable<{ audio: string; timing?: { chars: string[] } }>) => { let audio = 0, chars = ''; for await (const c of g) { audio += c.audio.length; chars += c.timing?.chars.join('') ?? '' } return { audio, chars } }

test('eight sentences at once are all spoken, three at a time', async () => {
  const out = await Promise.all(Array.from({ length: 8 }, (_, i) => all(speak(`Sentence number ${i}, sweetheart!`))))
  assert.ok(out.every((x) => x.audio > 0)); assert.equal(w.voicePeak, 3)
})
test('every ready-made laugh arrives, and one lane stays free for the call', async () => {
  const t = await jollyTakes(); assert.equal(t.length, JOLLY.length); assert.ok(t.every((x) => x.audio.length > 0)); assert.ok(w.voicePeak <= 2, `peak ${w.voicePeak}`)
})
test('live speech goes ahead of lines that can wait', async () => {
  const order: string[] = [], say = (n: string, spare: boolean) => all(speak(`${n} hello there my jolly friend`, { spare }))
  await Promise.all([say('s1', true), say('s2', true), say('s3', true), say('s4', true), say('live1', false), say('live2', false)])
  for (const t of w.seen.tts) order.push(/\b(s\d|live\d)\b/.exec(t.text)![1])
  assert.ok(order.indexOf('live2') < order.indexOf('s3'), order.join(' '))
})
test('an interrupted sentence leaves the queue and blocks nobody', async () => {
  const stop = new AbortController(), cut = Array.from({ length: 6 }, () => all(speak('A long long story about reindeer in the snow', { signal: stop.signal })).then(() => 'spoke', () => 'cut'))
  setTimeout(() => stop.abort(), 6); assert.ok((await Promise.all(cut)).every((x) => x === 'cut'))
  const n = w.seen.tts.length; assert.ok(n <= 3, `${n} were sent`); assert.ok((await Promise.all([1, 2, 3].map(() => all(speak('Hello again!'))))).every((x) => x.audio > 0))
})
test('another server using the lanes only delays a sentence', async () => { let n = 0; w.voiceStatus = () => (n++ < 2 ? 429 : 200); assert.ok((await all(speak('Merry Christmas!'))).audio > 0); assert.equal(n, 3) })
test('stage directions never reach his lips, even when split', async () => {
  assert.equal((await all(speak('Ho ho ho! I love cookies!'))).chars, 'Ho, ho, ho! I love cookies!')
  const f = spokenOnly(), one = (s: string) => f({ chars: [...s], start: [...s].map((_, i) => i), end: [...s].map((_, i) => i + 1) }); assert.equal(['[deep vo', 'ice] [slo', 'wly] Hi', ' [laughs', '] you!'].map((x) => one(x).chars.join('')).join(''), 'Hi you!')
  assert.deepEqual(one(' a').start, [0, 1])
})
test('any number of hos becomes one belly laugh', () => { for (const s of ['Ho ho ho!', 'Ho ho ho ho!', 'ho, ho, ho, ho, ho']) assert.equal(direct(s, 'eleven_v4_turbo'), '[deep voice] [cheerfully] [laughs] Ho, ho, ho!'); assert.equal(direct('Hoho!', 'eleven_flash_v2_5'), 'Hoho!') })
test('the deep Santa is chosen when the account has him', async () => { assert.equal(await voiceId(), 'v_santa') })
