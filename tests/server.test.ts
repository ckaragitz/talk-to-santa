import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { handle } from '../server/app.ts'
import { resetLimits, sign, verify } from '../server/config.ts'
import { codeIn, linkFor } from '../src/call/link.ts'
import { useWorld, world, type World } from './fakes.ts'

let w: World, cookie = ''
before(async () => { w = await world(); useWorld(w) }); after(() => w.close())
const post = (path: string, body: unknown, h: Record<string, string> = {}, signal?: AbortSignal) => handle(new Request('http://santa.test/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie, ...h }, body: typeof body === 'string' ? body : JSON.stringify(body), signal }))
const lines = async (r: Response) => (await r.text()).trim().split('\n').map((l) => JSON.parse(l))
beforeEach(async () => { resetLimits(); const d = await world(); d.close(); w.script = d.script; w.callsToday = 0; w.delay = 2; w.voiceStatus = () => 200; w.seen.tts.length = w.seen.sent.length = w.seen.created.length = 0; w.seen.interrupts = 0; cookie = ''; const r = await post('enter', { code: 'jingle-bells 2026' }); cookie = r.headers.get('set-cookie')!.split(';')[0]; resetLimits() })
const ring = async (child: unknown = {}) => { const r = await post('call', { child, tz: 'America/Chicago', laughed: true }); assert.equal(r.status, 200); return r.json() as Promise<any> }

test('the gate: nothing that costs money works without the family code', async () => {
  const good = cookie; for (const c of ['', 'santa_visit=x.y', good + 'x', `santa_visit=${sign('call', { sid: 's' }, 99)}`, `santa_visit=${sign('visit', {}, -5)}`]) { cookie = c; for (const p of ['call', 'say', 'ears', 'hush', 'photo']) assert.equal((await post(p, {})).status, 401, `${p} with ${c}`); assert.equal((await handle(new Request('http://santa.test/api/jolly', { headers: { cookie: c } }))).status, 401) }
  assert.equal(w.seen.created.length, 0); assert.equal(w.seen.tts.length, 0)
})
test('the family code: wrong guesses fail and are slowed', async () => {
  assert.equal((await post('enter', { code: '' })).status, 401); assert.equal((await post('enter', { code: { $ne: 1 } })).status, 401); let last = 0; for (let i = 0; i < 9; i++) last = (await post('enter', { code: 'guess' + i })).status; assert.equal(last, 429)
  const r = await (resetLimits(), post('enter', { code: 'JINGLEBELLS2026' })); assert.equal(r.status, 200); assert.match(r.headers.get('set-cookie')!, /HttpOnly; SameSite=Strict/)
})
test('changing the family code locks everyone out', async () => { process.env.FAMILY_CODE = 'another long code'; assert.equal((await post('call', {})).status, 401); process.env.FAMILY_CODE = 'Jingle Bells 2026' })
test('a seven-letter family code works, in any case, and anything shorter is refused', async () => {
  process.env.FAMILY_CODE = 'Snowman'; assert.equal((await post('enter', { code: 'snowman' })).status, 200); assert.equal((await post('enter', { code: 'snowmen' })).status, 401); process.env.FAMILY_CODE = 'Snowma'; assert.equal((await post('enter', { code: 'Snowma' })).status, 401); process.env.FAMILY_CODE = 'Jingle Bells 2026'
})
test('the family link carries the code in the part of the address no server sees, and a whole family may use it at once', async () => {
  for (const code of ['Jingle Bells 2026', ' jingle-bells 2026! ']) { const u = new URL(linkFor('https://santa.example', code)); assert.equal(u.pathname + u.search, '/'); assert.equal(u.hash, '#jingle-bells-2026'); assert.equal((await post('enter', { code: codeIn(u.hash) })).status, 200) }
  assert.equal(codeIn(new URL(linkFor('https://x.example', 'Frohe Grüße 24')).hash), 'frohe-grüße-24'); assert.equal(codeIn('#%'), ''); assert.equal(codeIn(''), '')
  resetLimits(); for (let i = 0; i < 60; i++) assert.equal((await post('enter', { code: 'jingle-bells-2026' })).status, 200) // right codes do not use up the tries
  const wrong = await Promise.all(Array.from({ length: 12 }, (_, i) => post('enter', { code: 'guess ' + i }))); assert.equal(wrong.filter((r) => r.status === 429).length, 4); assert.equal((await post('enter', { code: 'jingle-bells-2026' })).status, 429)
})

test('no family code, no calls', async () => { process.env.FAMILY_CODE = ''; assert.equal((await post('call', {})).status, 401); assert.equal((await post('enter', { code: '' })).status, 503); process.env.FAMILY_CODE = 'Jingle Bells 2026' })
test('other sites, wrong types and huge or broken bodies are refused', async () => {
  assert.equal((await post('call', {}, { origin: 'https://evil.test' })).status, 403); assert.equal((await post('call', {}, { 'content-type': 'text/plain' })).status, 415); assert.equal((await post('call', '{')).status, 400); assert.equal((await post('call', '[1]')).status, 400); assert.equal((await post('call', { a: 'x'.repeat(70_000) })).status, 413); assert.equal((await post('nope', {})).status, 404); assert.equal((await post('status', {})).status, 405); assert.equal((await post('call', {}, { origin: 'null' })).status, 403)
})
test('each call carries a hard dollar limit and a known agent', async () => { await ring(); const s = w.seen.created[0]; assert.deepEqual(s.budget, { type: 'limit', max_list_cost: { amount: '150', currency: 'USD' } }); assert.equal(s.agent, 'agent_santa'); assert.equal(s.environment_id, 'env_pole') })
test('a daily limit without a database', async () => { w.callsToday = 25; const r = await post('call', {}); assert.equal(r.status, 429); assert.equal((await r.json() as any).error, 'enough_calls_today'); assert.equal(w.seen.created.length, 0) })
test('Santa greets the child by name, laughing first', async () => {
  const c = await ring({ name: 'lily', brought: ['a red train'], wished: ['a pony'] }), out = await lines(await post('say', { token: c.token, hello: c.hello, takes: true })), sent = w.seen.sent[0].events[0].content[0].text
  assert.match(sent, /Lily[\s\S]*red train[\s\S]*do not promise\): "a pony"/); assert.equal(out[0].t, 'seg'); assert.equal(out[0].take, 'ho'); assert.deepEqual(out[0].cues, [{ name: 'wave', at: 0 }]); assert.equal(out.at(-1).t, 'done')
  assert.ok(out.some((l) => l.t === 'pcm' && l.c.length === l.s.length)); assert.equal(w.seen.tts[0].voice, 'v_santa'); assert.ok(w.seen.tts[0].voice_settings.speed >= 1, "bouncy, never slow and breathy"); assert.ok(!w.seen.tts.some((t) => /\[wave|\[curious/.test(t.text)))
  const order = out.filter((l) => 'i' in l).map((l) => l.i); assert.deepEqual(order, [...order].sort((a, b) => a - b))
})
test('the greeting cannot be forged or moved to another call', async () => { const a = await ring(), b = await ring(); assert.equal((await post('say', { token: a.token, hello: b.hello })).status, 400); assert.equal((await post('say', { token: a.token, hello: 'x.y' })).status, 400); assert.equal((await post('say', { token: a.token, hello: a.token })).status, 400); assert.equal((await post('say', { token: a.hello, heard: { kind: 'said', text: 'hi' } })).status, 401) })
test('odd things heard are refused quietly', async () => { const { token } = await ring(); for (const heard of [null, {}, { kind: 'system', text: 'x' }, { kind: 'said' }, { kind: 'said', text: '  ' }, { kind: 'constructor' }]) assert.equal((await post('say', { token, heard })).status, 400) })
test('a dropped preview tail is still spoken', async () => { w.script = () => ({ text: '[happy] I love cookies so very much! Do you like them too, my friend?', drop: 5 }); const { token } = await ring(), out = await lines(await post('say', { token, heard: { kind: 'said', text: 'cookie' } })); assert.equal(out.filter((l) => l.t === 'seg').map((l) => l.text).join(' '), 'I love cookies so very much! Do you like them too, my friend?') })
test('a bad sentence never reaches the voice', async () => { w.script = () => 'Well hello! I am an AI language model made by people. And here is more!'; const { token } = await ring(), out = await lines(await post('say', { token, heard: { kind: 'said', text: 'x' } })), said = out.filter((l) => l.t === 'seg').map((l) => l.text).join(' '); assert.doesNotMatch(said, /\bAI\b|here is more/); assert.ok(!w.seen.tts.some((t) => /language model/.test(t.text))); assert.ok(out.filter((l) => l.t === 'seg').length === 2) })
test('words that were not for him get no answer, no sound and no second try', async () => { w.script = () => '[pass]'; const { token } = await ring(), n = w.seen.sent.length, out = await lines(await post('say', { token, heard: { kind: 'said', text: 'did anybody take the turkey out' } })); assert.deepEqual(out.map((l: any) => l.t), ['done']); assert.equal(w.seen.tts.length, 0); assert.equal(w.seen.sent.length, n + 1) })
test('names and goodbyes travel with the words', async () => { w.script = () => '[clap] Hello, Max! [name:Max] [kiss] Bye bye, sweetheart! [bye]'; const { token } = await ring(), out = await lines(await post('say', { token, heard: { kind: 'ending' } })); assert.deepEqual(out.find((l) => l.t === 'name'), { t: 'name', name: 'Max' }); assert.ok(out.some((l) => l.t === 'bye')) })
test('budget reached and service errors end politely', async () => { const { token } = await ring(); w.script = () => ({ text: '', stop: 'budget_reached' }); assert.ok((await lines(await post('say', { token, heard: { kind: 'quiet' } }))).some((l) => l.why === 'budget')); w.script = () => ({ text: '', error: true }); assert.ok((await lines(await post('say', { token, heard: { kind: 'quiet' } }))).some((l) => l.why === 'error')) })
test('if one voice model is refused the next is tried; if all fail the words still arrive', async () => {
  const { token } = await ring(); w.voiceStatus = (m) => (m === 'eleven_v4_turbo' ? 400 : 200); let out = await lines(await post('say', { token, heard: { kind: 'said', text: 'hi' } })); assert.ok(out.some((l) => l.t === 'pcm')); assert.deepEqual([...new Set(w.seen.tts.map((t) => t.model_id))], ['eleven_v4_turbo', 'eleven_flash_v2_5'])
  w.voiceStatus = () => 401; out = await lines(await post('say', { token, heard: { kind: 'said', text: 'hi' } })); assert.ok(out.some((l) => l.t === 'end' && l.mute)); assert.equal(out.at(-1).t, 'done')
})
test('hanging up mid-sentence stops the spending', async () => { w.delay = 25; w.script = () => 'Oh what a wonderful day it is here! '.repeat(12); const { token } = await ring(), r = await post('say', { token, heard: { kind: 'said', text: 'hi' } }), rd = r.body!.getReader(); await rd.read(); await rd.cancel(); await new Promise((f) => setTimeout(f, 250)); assert.equal(w.seen.interrupts, 1) })
test('talking over Santa: the new answer is the one heard', async () => { w.delay = 12; w.script = (t) => (/first/.test(t) ? 'The first answer goes on and on. '.repeat(8) : 'This is the second answer!'); const { token } = await ring(), a = await post('say', { token, heard: { kind: 'said', text: 'first' } }), rd = a.body!.getReader(); await rd.read(); await rd.cancel(); const out = await lines(await post('say', { token, heard: { kind: 'said', text: 'second' }, interrupted: true })); assert.equal(out.filter((l) => l.t === 'seg').map((l) => l.text).join(' '), 'This is the second answer!') })
test('a photo becomes a tidy list', async () => { const r = await post('photo', { type: 'image/jpeg', image: 'aGk=' }); assert.deepEqual(await r.json(), { items: ['a red train', 'b fuzzy bear /b'] }); assert.equal((await post('photo', { type: 'text/html', image: 'aGk=' })).status, 400); assert.equal((await post('photo', { type: 'image/png', image: 'http://x' })).status, 400) })
test('tokens cannot be edited', () => { const t = sign('call', { sid: 'a' }, 60); assert.ok(verify('call', t)); const [b, s] = t.split('.'); assert.equal(verify('call', Buffer.from(JSON.stringify({ sid: 'b', k: 'call', x: 9e9 })).toString('base64url') + '.' + s), null); assert.equal(verify('call', b + '.'), null); assert.equal(verify('call', `${b}.${s}.x`), null); assert.equal(verify('call', 'x'.repeat(5000)), null) })
test('through the real web server: one sign-in, both cookies, and the call goes through', async () => {
  const { createServer } = await import('node:http'), { api } = await import('../server/adapter.ts'), s = createServer((q, r) => void api(q, r)); await new Promise<void>((f) => s.listen(0, '127.0.0.1', f)); const at = `http://127.0.0.1:${(s.address() as any).port}/api/`
  try {
    const go = (path: string, body: unknown, jar = '') => fetch(at + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie: jar }, body: JSON.stringify(body) }), r = await go('enter', { code: 'jingle bells 2026' }), set = r.headers.getSetCookie()
    assert.deepEqual(set.map((c) => c.split('=')[0]).sort(), ['santa_known', 'santa_visit']); assert.doesNotMatch(set.find((c) => c.startsWith('santa_visit'))!, /Max-Age|Expires/, 'the visit ends with the browser')
    assert.equal((await go('call', { child: {} }, set.map((c) => c.split(';')[0]).join('; '))).status, 200); assert.equal((await go('call', { child: {} }, set.find((c) => c.startsWith('santa_known'))!.split(';')[0])).status, 401, 'being known is not being let in')
  } finally { s.close(); s.closeAllConnections() }
})
