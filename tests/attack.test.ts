import assert from 'node:assert/strict'
import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, test } from 'node:test'
import { api } from '../server/adapter.ts'
import { reply, startCall, wait } from '../server/brain.ts'
import { config, resetLimits, sign } from '../server/config.ts'
import { patience, voiceId } from '../server/voice.ts'
import { useWorld, world, type World } from './fakes.ts'

let w: World, site: Server, port = 0, cookie = ''
before(async () => { w = await world(); useWorld(w); site = createServer((q, r) => void api(q, r)); await new Promise<void>((f) => site.listen(0, '127.0.0.1', f)); port = (site.address() as AddressInfo).port; cookie = 'santa_family=' + sign('family', {}, 600) })
after(() => { site.closeAllConnections(); site.close(); w.close() })
const hello = () => '[wave] Ho ho ho! Merry Christmas! [curious] Who is calling me today?'
beforeEach(() => { resetLimits(); Object.assign(wait, { settle: 150, answer: 900, poll: 30 }); Object.assign(patience, { lookup: 4000, speech: 9000 }); Object.assign(w, { script: hello, lag: 0, echoes: true, callsToday: 0, delay: 3, voiceStatus: () => 200 }); w.seen.created.length = w.seen.sent.length = w.seen.tts.length = 0 })
const post = (p: string, b: unknown, h: Record<string, string> = {}, signal?: AbortSignal) => fetch(`http://127.0.0.1:${port}/api/${p}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie, ...h }, body: JSON.stringify(b), signal })
const all = async (r: Response) => (await r.text()).trim().split('\n').map((l) => JSON.parse(l)), said = (ls: any[]) => ls.filter((l) => l.t === 'seg').map((l) => l.text).join(' ')
const ask = async (sid: string, text: string, afterInterrupt = false) => { const out: any[] = []; for await (const l of reply(sid, text, { signal: new AbortController().signal, afterInterrupt })) out.push(l); return { out, text: out.map((l) => l.segment?.text ?? '').join(' ').trim() } }

test('oversized bodies sent in pieces never crash the server', async () => {
  for (let n = 0; n < 5; n++) await new Promise<void>((f) => { const r = request({ port, method: 'POST', path: '/api/enter', headers: { 'content-type': 'application/json', 'transfer-encoding': 'chunked' } }, (s) => { assert.equal(s.statusCode, 413); s.resume(); s.on('close', f) }); r.on('error', () => f()); for (let i = 0; i < 8; i++) r.write('x'.repeat(900)); setTimeout(() => r.end('x'), 20) })
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/status`)).status, 200)
})
test('the longest present list the form allows still reaches Santa', async () => {
  const many = (s: string) => Array.from({ length: 40 }, (_, i) => `${s} number ${i} with a very long and happy name to remember`)
  const r = await post('call', { child: { name: 'Holly', brought: many('present'), wished: many('wish'), about: 'x'.repeat(500) }, tz: 'UTC' }); assert.equal(r.status, 200); const c = await r.json()
  const out = await post('say', { token: c.token, hello: c.hello }); assert.equal(out.status, 200); await out.text(); assert.match(w.seen.sent[0].events[0].content[0].text, /Holly/)
})
test('talking over Santa always gets a full answer, whatever order things arrive in', async () => {
  w.script = (t) => (/second/.test(t) ? 'I heard the second thing you said, sweetheart!' : 'One. Two. Three. Four. Five. Six. Seven. Eight. Nine. Ten little reindeer in the snow.')
  for (const [lag, echoes] of [[0, true], [40, true], [0, false]] as const) {
    w.lag = lag; w.echoes = echoes
    await Promise.all(Array.from({ length: 12 }, async (_, i) => {
      const token = sign('call', { sid: `race_${lag}_${echoes}_${i}` }, 600), a = new AbortController(), first = post('say', { token, heard: { kind: 'said', text: 'first' } }, {}, a.signal).then((r) => r.text()).catch(() => ''); await new Promise((f) => setTimeout(f, 20 + i * 4)); a.abort()
      const t0 = Date.now(), ls = await all(await post('say', { token, heard: { kind: 'said', text: 'second' }, interrupted: true })); await first
      assert.match(said(ls), /I heard the second thing you said, sweetheart!/, `lag ${lag} echoes ${echoes} #${i}: ${JSON.stringify(ls.filter((l) => l.t !== 'pcm')).slice(0, 300)}`); assert.ok(Date.now() - t0 < 2500)
    }))
  }
})
test('"stop" and the new words travel together', async () => { await ask('together', 'hi', true); assert.deepEqual(w.seen.sent[0].events.map((e) => e.type), ['user.interrupt', 'user.message']) })
test('a reply with only gestures ends at once', async () => { w.script = () => '[nod] [heart]'; for (const cut of [false, true]) { const t0 = Date.now(), r = await ask('nod' + cut, 'hi', cut); assert.ok(Date.now() - t0 < 600); assert.ok(r.out.some((l) => l.segment?.cues.length)) } })
test('a turn that ends without a word is asked once more, then given up', async () => {
  let n = 0; w.script = () => (n++ ? 'Here I am!' : ''); assert.equal((await ask('quiet1', 'hi')).text, 'Here I am!')
  w.script = () => ''; const r = await ask('quiet2', 'hi'); assert.deepEqual(r.out, [{ over: 'error' }]); assert.equal(w.seen.sent.filter((s) => s.sid === 'quiet2').length, 2)
})
test('a dropped line is picked up again without repeating or losing words', async () => { w.script = () => ({ text: 'Hello Holly! I love your red train! Choo choo!', hang: 3 }); assert.equal((await ask('drop', 'hi')).text, 'Hello Holly! I love your red train! Choo choo!') })
test('an old answer is never repeated as a new one', async () => { await ask('old', 'hi'); w.script = () => ({ text: '', stop: 'end_turn' }); assert.doesNotMatch((await ask('old', 'again')).text, /Merry/) })
test('one stuck voice request does not hold up the call', async () => {
  patience.speech = 250; let n = 0; const real = w.voiceStatus; w.voiceStatus = () => (n++ === 1 ? -1 : 200); w.script = () => 'Hello there my dear little friend! I love all of this soft white snow so very much! Do you like warm chocolate cookies with sprinkles on top?'
  const ls = await all(await post('say', { token: sign('call', { sid: 'stuck' }, 600), heard: { kind: 'said', text: 'hi' } })); w.voiceStatus = real
  assert.equal(ls.at(-1).t, 'done'); assert.equal(ls.filter((l) => l.t === 'end' && l.mute).length, 1); assert.ok(ls.some((l) => l.t === 'pcm' && l.i === 2))
})
test('ringing on many devices at once cannot pass the daily limit', async () => {
  const day = config.callsPerDay; w.callsToday = day - 2; w.countCreated = true
  const got = await Promise.all(Array.from({ length: 10 }, () => startCall())); w.countCreated = false; assert.equal(got.filter(Boolean).length, 2)
})
test('one failed voice lookup is not remembered', async () => { const was = process.env.ELEVENLABS_BASE_URL; process.env.ELEVENLABS_API_KEY = 'other'; process.env.ELEVENLABS_BASE_URL = was + '/nowhere'; assert.notEqual(await voiceId(), 'v_santa'); process.env.ELEVENLABS_BASE_URL = was; assert.equal(await voiceId(), 'v_santa'); process.env.ELEVENLABS_API_KEY = 'test' })
test('made-up addresses do not buy more guesses, and guessing does not lock the family out', async () => {
  let blocked = 0; for (let i = 0; i < 20; i++) if ((await post('enter', { code: 'wrong wrong ' + i }, { 'x-real-ip': `9.9.9.${i}`, 'x-forwarded-for': `8.8.8.${i}, 7.7.7.7` })).status === 429) blocked++
  assert.equal(blocked, 12); assert.equal((await post('enter', { code: 'jingle bells 2026' }, { 'x-forwarded-for': '6.6.6.6' })).status, 200)
})
test('a hang-up is noticed at once', async () => { w.script = () => 'A. '.repeat(400); const a = new AbortController(), r = await post('say', { token: sign('call', { sid: 'hang' }, 600), heard: { kind: 'said', text: 'hi' } }, {}, a.signal), before = w.seen.interrupts; await r.body!.getReader().read(); a.abort(); for (let i = 0; i < 60 && w.seen.interrupts === before; i++) await new Promise((f) => setTimeout(f, 10)); assert.ok(w.seen.interrupts > before) })
