import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { handle } from '../server/app.ts'
import { resetLimits, sign } from '../server/config.ts'
import { check } from '../server/guard.ts'
import { worthIt } from '../src/call/eyes.ts'
import { useWorld, world, type World } from './fakes.ts'

let w: World, cookie = ''; const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 1, 224, 1, 224, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0]), Buffer.alloc(300)]).toString('base64') // 480 by 480
before(async () => { w = await world(); useWorld(w); cookie = `santa_visit=${sign('visit', {}, 99)}` }); after(() => w.close())
beforeEach(() => { resetLimits(); w.seen.sent.length = 0; w.badPictures = false; w.oldCalls = [] })
const say = async (body: object) => { const r = await handle(new Request('http://santa.test/api/say', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ token: sign('call', { sid: 'sesn_eyes' + Math.random() }, 99), ...body }) })); return { status: r.status, text: await r.text() } }
const content = () => w.seen.sent.flatMap((s) => s.events).filter((e) => e.type === 'user.message').map((e) => e.content.map((c: any) => c.type).join('+'))

test('a camera still travels with what the child said', async () => {
  assert.equal((await say({ heard: { kind: 'said', text: 'look!' }, see: JPEG })).status, 200); assert.deepEqual(content(), ['image+text'])
  assert.deepEqual(w.seen.sent[0].events[0].content[0].source, { type: 'base64', media_type: 'image/jpeg', data: JPEG })
})
test('anything that is not a small JPEG is left out, and whispers never carry a picture', async () => {
  for (const see of ['<svg>', 'data:image/jpeg;base64,/9j/AAAA', '/9j/' + 'A'.repeat(151_000), 7, { a: 1 }, '']) assert.equal((await say({ heard: { kind: 'said', text: 'look!' }, see })).status, 200)
  await say({ heard: { kind: 'note', text: 'she is shy' }, see: JPEG }); await say({ heard: { kind: 'ending' }, see: JPEG }); assert.deepEqual([...new Set(content())], ['text'])
})
test('a picture that cannot be read never costs the answer', async () => { w.badPictures = true; const r = await say({ heard: { kind: 'said', text: 'look!' }, see: JPEG }); assert.match(r.text, /Merry Christmas/); assert.doesNotMatch(r.text, /"over"/); assert.deepEqual(content(), ['text']) })
test('black frames and unchanged pictures are not sent', () => {
  const f = (v: number) => new Uint8ClampedArray(16 * 12 * 4).fill(v); assert.equal(worthIt(null, f(2), 0), false); assert.equal(worthIt(null, f(90), 0), true); assert.equal(worthIt(f(90), f(92), 1000), false); assert.equal(worthIt(f(90), f(120), 1000), true); assert.equal(worthIt(f(90), f(95), 1000), false); assert.equal(worthIt(f(90), f(95), 20_000), true)
})
test('finished calls are deleted after a day, and only this app\'s', async () => {
  w.oldCalls = [{ id: 'sesn_a', metadata: { app: 'talk-to-santa' } }, { id: 'sesn_theirs', metadata: {} }, { id: 'sesn_b', metadata: { app: 'talk-to-santa' } }]
  const r = await handle(new Request('http://santa.test/api/tidy')); assert.deepEqual(await r.json(), { deleted: 2 }); assert.deepEqual(w.oldCalls.map((x) => x.id), ['sesn_theirs'])
})
test('Santa never remarks on anyone\'s looks or clothes', () => { for (const s of ['I love your pretty dress!', 'Your hair is so long!', 'What a big smile, your smile is so nice!', 'I like your pajamas!']) assert.ok(check(s), s); for (const s of ['Is that a teddy bear?', 'Wave, wave, wave!', 'Close your eyes and count to three!']) assert.equal(check(s), null, s) })
