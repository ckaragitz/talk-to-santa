/** What a stranger, a leaked code or a bad network connection can and cannot do. */
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { handle, smallJpeg } from '../server/app.ts'
import { reply, startCall } from '../server/brain.ts'
import { resetLimits, sign } from '../server/config.ts'
import { useWorld, world, type World } from './fakes.ts'
let w: World, cookie = ''
before(async () => { w = await world(); useWorld(w); cookie = `santa_visit=${sign('visit', {}, 999)}` }); after(() => w.close())
beforeEach(() => { resetLimits(); w.seen.tts.length = w.seen.sent.length = w.seen.calls.length = w.seen.created.length = 0; w.oldCalls = []; w.delay = 3; w.callsToday = 0; w.openDelay = w.startDelay = w.retrying = 0; w.finishAnyway = w.countCreated = false; w.delStatus = () => 200; w.ttsFail = () => false; w.script = () => '[wave] Hello there my friend! Do you like snow?' })
const post = (p: string, b: unknown, h: Record<string, string> = {}) => handle(new Request('http://santa.test/api/' + p, { method: 'POST', headers: { 'content-type': 'application/json', cookie, ...h }, body: JSON.stringify(b) }))
const get = (p: string, h: Record<string, string> = {}) => handle(new Request('http://santa.test/api/' + p, { headers: h }))
const ask = async (sid: string, text: string, afterInterrupt = false) => { const t0 = Date.now(), out: any[] = []; for await (const l of reply(sid, text, { signal: new AbortController().signal, afterInterrupt })) out.push(l); return { ms: Date.now() - t0, text: out.map((l) => l.segment?.text ?? JSON.stringify(l)).join(' ') } }
const chars = () => w.seen.tts.reduce((a, t) => a + t.text.length, 0)

test('the code is asked for on every visit: nothing lasting lets anyone in', async () => {
  const r = await post('enter', { code: 'jingle bells 2026' }), set = r.headers.getSetCookie(), visit = set.find((c) => c.startsWith('santa_visit='))!, known = set.find((c) => c.startsWith('santa_known='))!
  assert.doesNotMatch(visit, /Max-Age|Expires/i, 'gone when the browser closes'); assert.match(visit, /HttpOnly; SameSite=Strict/)
  assert.equal((await get('jolly', { cookie: known.split(';')[0] })).status, 401, 'being known is not being let in'); assert.equal((await get('jolly', { cookie: `santa_visit=${sign('known', {}, 99)}` })).status, 401)
  assert.equal((await get('jolly', { cookie: `santa_family=${sign('family', {}, 99)}` })).status, 401, 'the old sixty-day pass is worthless')
  assert.match((await post('call', {})).headers.get('set-cookie')!, /^santa_visit=/, 'ringing renews the visit, so it cannot end in the middle of a call')
})
test('strangers guessing cannot lock out a phone that has been here before', async () => {
  for (let i = 0; i < 110; i++) void post('enter', { code: 'wrong' }, { 'x-forwarded-for': '9.9.9.' + i }); await new Promise((f) => setTimeout(f, 900))
  assert.equal((await post('enter', { code: 'jingle bells 2026' }, { 'x-forwarded-for': '1.2.3.4' })).status, 429); const known = `santa_known=${sign('known', {}, 99)}`
  assert.equal((await post('enter', { code: 'jingle bells 2026' }, { 'x-forwarded-for': '1.2.3.5', cookie: known })).status, 200); assert.equal((await post('enter', { code: 'nope' }, { 'x-forwarded-for': '1.2.3.6', cookie: known })).status, 401)
})
test('photos have a daily limit of their own', async () => {
  w.countCreated = true; process.env.PHOTOS_PER_DAY = '3'; const st: number[] = []; for (let i = 0; i < 5; i++) st.push((await post('photo', { type: 'image/jpeg', image: 'aGk=' })).status); delete process.env.PHOTOS_PER_DAY
  assert.deepEqual(st, [200, 200, 200, 429, 429]); assert.ok(await startCall(), 'and do not use up calls')
})
test('ten copies ringing at once cannot pass the daily limit', async () => {
  w.callsToday = 24; w.countCreated = true; const copies = await Promise.all(Array.from({ length: 10 }, (_, i) => import(`../server/brain.ts?copy${i}`))); const got = await Promise.all(copies.map((b) => b.startCall()))
  assert.ok(got.filter(Boolean).length <= 1, `${got.filter(Boolean).length} started`); assert.ok(w.seen.created.filter((x) => !x.gone).length <= 1)
})
test('many turns at once on one call: only the last is voiced', async () => {
  w.delay = 15; w.script = () => 'Snow is falling on the roof and the reindeer are dancing in the yard with all of the little elves!'; const token = sign('call', { sid: 'par' }, 600)
  const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => post('say', { token, heard: { kind: 'said', text: 'hi ' + i } }))); await Promise.all(rs.map((r) => r.text())); assert.ok(w.seen.tts.length <= 3, `${w.seen.tts.length} voiced`)
})
test('an endless answer is cut short, and so is an endless call', async () => {
  w.script = () => 'The reindeer are dancing in the snow with the elves tonight! '.repeat(60); const token = sign('call', { sid: 'long' }, 600), one = async () => (await (await post('say', { token, heard: { kind: 'said', text: 'story' } })).text())
  await one(); assert.ok(chars() < 1000, `${chars()} characters`); let last = ''; w.delay = 1; for (let i = 0; i < 120 && !/"why":"budget"/.test(last); i++) { resetLimits(); last = await one() } assert.match(last, /"why":"budget"/)
}, )
test('listening passes are counted for each call', async () => { const token = sign('call', { sid: 'ears' }, 600), st: number[] = []; for (let i = 0; i < 14; i++) st.push((await post('ears', { token })).status); assert.equal(st.filter((x) => x === 200).length, 12) })
test('ready-made sounds are bought once, even when one of them fails', async () => { process.env.SANTA_VOICE_ID = 'v_other'; w.ttsFail = (t) => /Let me see/.test(t); for (let i = 0; i < 8; i++) await (await get('jolly', { cookie })).text(); delete process.env.SANTA_VOICE_ID; assert.ok(w.seen.tts.length <= 12, `${w.seen.tts.length} requests`) })
test('a small file that unfolds into a huge picture is left out', () => {
  const jpg = (wd: number, h: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, wd >> 8, wd & 255, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0]).toString('base64')
  assert.ok(smallJpeg(jpg(512, 384))); assert.ok(!smallJpeg(jpg(8000, 6000))); assert.ok(!smallJpeg('/9j/AAAA')); assert.ok(!smallJpeg('/9j/'))
})
test('the daily clean-up changes nothing but old calls, whoever asks', async () => {
  const s = w.agents.find((a) => a.id === 'agent_santa'), was = JSON.stringify(s); w.oldCalls = [{ id: 'a', metadata: { app: 'talk-to-santa' } }, { id: 'b', metadata: { app: 'talk-to-santa' } }, { id: 'c', metadata: {} }]; w.delStatus = (id) => (id === 'a' ? 400 : 200)
  assert.deepEqual(await (await get('tidy')).json(), { deleted: 1 }); assert.equal(JSON.stringify(s), was); assert.ok(!w.seen.calls.some((c) => /agents|environments/.test(c)))
})
test('a line that opens late does not lose his answer', { timeout: 20_000 }, async () => { for (const again of [false, true]) { w.openDelay = 400; const a = await ask('late' + again, 'hi', again); assert.match(a.text, /Hello there my friend! Do you like snow\?/); assert.ok(a.ms < 1500, `${a.ms} ms`) } })
test('talked over just as he finished: the old answer is not said again', { timeout: 20_000 }, async () => {
  w.script = (t) => (/second/.test(t) ? 'I heard your second words, my friend!' : 'Old answer about my reindeer in the snow.'); w.finishAnyway = true; w.delay = 12; w.startDelay = 1700
  const first = ask('old1', 'first').catch(() => null); await new Promise((f) => setTimeout(f, 60)); assert.equal((await ask('old1', 'second', true)).text, 'I heard your second words, my friend!'); await first
})
test('when the fast lane is full, the next call takes the ordinary one', { timeout: 20_000 }, async () => { w.retrying = 1; await ask('busy', 'hi'); await startCall(); const m = w.seen.created.at(-1).agent; assert.equal(m.type, 'agent_with_overrides'); assert.equal(m.model.speed, undefined); assert.ok(m.model.id) })
