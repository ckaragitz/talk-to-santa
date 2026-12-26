import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
/** Whole conversations against the real turn-taking code, with a clock the test controls and stand-ins for sound, body and server. */
;(globalThis as any).window = globalThis
let clock = 0; performance.now = () => clock
const timers: { at: number; f: () => void; id: number }[] = []; let ids = 0
globalThis.setTimeout = ((f: () => void, ms = 0) => { timers.push({ at: clock + ms, f, id: ++ids }); return ids }) as any; globalThis.clearTimeout = ((id: number) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1) }) as any
const breathe = () => new Promise<void>((f) => setImmediate(f))
const { Talk, repeats, without } = await import('../src/call/talk.ts')
const { dangling } = await import('../src/call/ears.ts')

const RATE = 24000, sound = (secs: number) => { const b = Buffer.alloc(Math.round(secs * RATE) * 2); for (let i = 0; i < b.length / 2; i++) b.writeInt16LE(9000, i * 2); return b.toString('base64') }
type Plan = (body: any, n: number) => { lines?: any[]; after?: number; status?: number; hang?: boolean }
let stills: string[] = [], asked: any[] = [], hushes = 0, plan: Plan, playing: { from: number; to: number; who: number }[] = [], ended: string[] = [], heardOk: boolean[] = [], channels = 0
const line = (text: string, secs = 1): any[] => [{ t: 'seg', i: 0, text, cues: [] }, { t: 'pcm', i: 0, a: sound(secs) }, { t: 'end', i: 0 }, { t: 'done', ms: {} }]
globalThis.fetch = (async (url: string, init: any) => {
  if (url.endsWith('/hush')) { hushes++; return new Response('{}') }
  const body = JSON.parse(init.body); asked.push({ ...body, at: clock }); const p = plan(body, asked.length - 1)
  const pause = (ms: number) => new Promise<void>((f, no) => { const quit = () => no(new DOMException('gone', 'AbortError')); if (init.signal.aborted) return quit(); init.signal.addEventListener('abort', quit); setTimeout(f, ms) })
  await pause(p.after ?? 300); if (p.status) return new Response('{"error":"north_pole_busy"}', { status: p.status })
  return new Response(new ReadableStream({ async start(c) { init.signal.addEventListener('abort', () => { try { c.error(new DOMException('gone', 'AbortError')) } catch { /* closed */ } }); for (const l of p.lines ?? []) c.enqueue(new TextEncoder().encode(JSON.stringify(l) + '\n')); if (!p.hang) c.close() } }))
}) as any
const take = (id: string, text: string, secs: number) => ({ id, text, audio: sound(secs) })
function call(o: { takes?: boolean } = {}) {
  const ctx = { get currentTime() { return clock / 1000 } }
  const snd: any = { ctx, get now() { return clock / 1000 }, level: 0, loud: 0, foley() {}, till: 0, songs: 0, get singing() { return clock < snd.till }, learn: async () => null, show: async (file: string, ok: () => boolean) => { if (!ok()) return false; snd.songs++; snd.file = file; snd.till = clock + (file === 'elves' ? 9500 : file === 'polka' ? 24000 : 2000); return true }, stopShow() { snd.till = 0 }, channel: () => { const who = ++channels, g = { who, off: false, gain: { setValueAtTime() {}, linearRampToValueAtTime() { g.off = true; for (const p of playing) if (p.who === who) p.to = Math.min(p.to, clock / 1000) } }, disconnect() {} }; return g }, piece: (f: Float32Array, at: number, to: any) => { playing.push({ from: at, to: at + f.length / RATE, who: to.who }); return { stop() {}, onended: null } } }
  const actor: any = { mode: '', mood: '', stop() {}, play() {}, speak() {}, hush() {}, chuckle() {}, endShow() {}, elves: { summon() {} } }
  const t: any = new Talk(actor, snd, { see: () => stills.shift(), words() {}, name() {}, ended: (w) => ended.push(w), hearing: (ok) => heardOk.push(ok), timing() {} })
  if (o.takes !== false) t.load([take('ho1', 'Ho ho ho!', 1), take('hm1', 'Hmmm!', 0.8), take('snow', 'Oh my jingle bells! The snow is so loud!', 1.5), take('bye', 'Merry Christmas! Bye bye!', 1.5)])
  t.prepare({ token: 'tok', minutes: 20, ears: null, hello: 'hello-token' }); return t
}
const run = async (t: any, secs: number, each?: () => void) => { for (let i = 0; i < secs * 20; i++) { clock += 50; for (const x of timers.filter((x) => x.at <= clock)) { timers.splice(timers.indexOf(x), 1); x.f() } for (let k = 0; k < 6; k++) await breathe(); each?.(); t.update(true) } }
const started = async (o = {}) => { const t = call(o); await run(t, 1); await t.answer(null, []); await run(t, 5); assert.equal(t.listening, true); asked = []; playing = []; return t }
beforeEach(() => { asked = []; hushes = 0; playing = []; ended = []; heardOk = []; timers.length = 0; plan = () => ({ lines: line('Merry Christmas, everybody! Do you love your teddy?') }) })
const said = () => asked.filter((a) => a.heard).map((a) => a.heard.text ?? a.heard.kind)

test('he laughs, then greets, without talking over himself', async () => { const t = call(); await run(t, 1); await t.answer(null, []); await run(t, 5); assert.equal(playing.length, 2); assert.ok(playing[1].from >= playing[0].to - 0.01); assert.equal(asked.length, 1); t.hangUp() })
test('a child who repeats his words is answered', async () => { const t = await started(); await run(t, 1.5); t.ears.voiced = 0.8; t.final('merry christmas'); await run(t, 1); assert.deepEqual(said(), ['merry christmas']); t.hangUp() })
test('his own voice coming back is not', async () => { const t = await started(); t.stoppedAt = clock - 1300; t.ears.voiced = 0; t.final('do you love your teddy'); await run(t, 1); assert.deepEqual(said(), []); t.hangUp() })
test('"hello Santa" is heard even right after his own hello', async () => {
  const his = 'ho ho ho hello holly merry christmas from the north pole santa is so happy did you find the red train'.split(' '), like = (s: string) => repeats(his, s.split(' '))
  for (const s of ['hello santa', 'the santa', 'hi santa merry', 'i find you happy', 'train red']) assert.equal(like(s), false, s); for (const s of ['merry christmas from the north pole', 'christmas from north pole', 'did you find a red train', 'happy']) assert.equal(like(s), true, s)
  const t = await started(); t.recent = 'Hello Holly! Merry Christmas from the North Pole! Santa is here!'; t.stoppedAt = clock - 900; t.ears.voiced = 0; t.final('hello santa'); await run(t, 1); assert.deepEqual(said(), ['hello santa']); t.hangUp()
})
test('a reply cut off mid-sentence does not freeze the call', async () => { const t = await started(); plan = () => ({ lines: line('Hello again my friend!').slice(0, 2) }); t.final('hi santa'); await run(t, 4); assert.equal(t.listening, true); t.hangUp() })
test('a reply that hangs is covered for, and the call goes on', async () => {
  const t = await started(); plan = () => ({ lines: [], hang: true }); t.final('hi santa'); await run(t, 14); assert.ok(playing.length >= 2, 'a hmm and the snow line'); plan = () => ({ lines: line('There you are!') }); t.final('are you there'); await run(t, 3); assert.equal(asked.at(-1).interrupted, true); assert.equal(t.listening, true)
  plan = () => ({ lines: line('Hello again my friend!').slice(0, 2), hang: true }); t.final('one more'); await run(t, 13); assert.equal(t.listening, true); t.hangUp()
})
test('the greeting is asked for again when it fails while ringing', async () => { plan = (_b, n) => (n < 2 ? { status: 502 } : { lines: line('Hello Holly! I see a red train!') }); const t = call(); await run(t, 3); await t.answer(null, []); await run(t, 4); assert.equal(asked.filter((a) => a.hello).length, 3); assert.equal(playing.length, 2); t.hangUp() })
test('a reply without a voice is covered for', async () => { const t = await started(); plan = () => ({ lines: [{ t: 'seg', i: 0, text: 'Hello!', cues: [] }, { t: 'end', i: 0, mute: true }, { t: 'done', ms: {} }] }); t.final('hi'); await run(t, 4); assert.ok(playing.length >= 1); t.hangUp() })
test('three failures in a row end the call kindly', async () => { const t = await started(); plan = () => ({ status: 502 }); for (let i = 0; i < 3; i++) { t.final('hello number ' + i); await run(t, 5) } await run(t, 3); assert.deepEqual(ended, ['trouble']); t.hangUp() })
test('one word at a time still gets an answer soon', async () => { const t = await started(); plan = () => ({ after: 1300, lines: line('What a lovely story, my dear!') }); let first = 0; const t0 = clock; for (const w of 'truck doggy ball teddy cookie snow bells train elf mommy daddy star'.split(' ')) { t.final(w); await run(t, 1); if (!first && playing.length) first = clock } const answers = playing.filter((p) => p.to - p.from > 0.9).length; assert.ok(answers >= 3 && asked.length <= 3 * (answers + 1), `${asked.length} requests, ${answers} answers`); assert.ok(first && first - t0 < 5000, `first sound after ${first - t0}`); t.hangUp() })
test('half sentences, one word at a time, are waited for but not forever', async () => { const t = await started(); plan = () => ({ after: 1300, lines: line('What a lovely story, my dear!') }); let first = 0; const t0 = clock; for (const w of 'I got a and a my and a I got a and a'.split(' ')) { t.final(w); await run(t, 1); if (!first && playing.length) first = clock } assert.ok(first && first - t0 < 8500, `first sound after ${first - t0}`); t.hangUp() })
test('goodbye cannot be talked out of, and always ends the call', async () => {
  let t = await started(); plan = () => ({ after: 800, lines: line('Bye bye, I love you!') }); t.hurry(); await run(t, 0.3); t.partial('no'); t.final('no no'); t.eager('wait'); await run(t, 6); assert.deepEqual(said(), ['ending']); assert.deepEqual(ended, ['bye']); t.hangUp()
  ended = []; t = await started(); plan = () => ({ status: 502 }); t.hurry(); await run(t, 7); assert.deepEqual(ended, ['bye']); t.hangUp()
})
test('"Hmmm" never plays over his answer', async () => { const t = await started(); plan = () => ({ after: 1400, lines: line('I love cookies too!') }); for (let i = 0; i < 3; i++) { t.final('do you like cookies ' + i); await run(t, 5) } const p = [...playing].sort((a, b) => a.from - b.from); assert.ok(p.length >= 3); for (let i = 1; i < p.length; i++) assert.ok(p[i].from >= p[i - 1].to - 0.01, `${p[i].from} < ${p[i - 1].to}`); t.hangUp() })
test('crying or a noisy room gets a response', async () => { const t = await started(); await run(t, 12, () => { t.ears.voiced += 0.05; t.ears.silent = 0.2; t.ears.level = 0.4 }); assert.ok(said().includes('babble')); assert.ok(said().length <= 2); t.hangUp() })
test('an early guess is confirmed, corrected, or not answered twice', async () => {
  const t = await started(); t.eager('i got a train'); await run(t, 0.4); assert.equal(playing.length, 0, 'silent until sure'); t.final('I got a train!'); await run(t, 3); assert.equal(asked.length, 1); assert.equal(playing.length, 1)
  asked = []; t.eager('i got a doggy'); await run(t, 1.4); t.final('I got a doggy.'); await run(t, 4); assert.equal(asked.length, 1)
  asked = []; t.eager('i got'); await run(t, 0.2); t.final('I got a teddy bear'); await run(t, 3); assert.deepEqual(said(), ['i got', 'I got a teddy bear']); assert.equal(asked[1].interrupted, true); t.hangUp()
})
for (const busy of [true, false]) test(`talking over him stops him (his answer ${busy ? 'still being written' : 'already complete'}), and old words are not answered later`, async () => {
  const t = await started(), story = line('Once upon a time there was a reindeer with a shiny nose.', 6); plan = () => (busy ? { lines: story.slice(0, 2), hang: true } : { lines: story })
  t.final('tell a story'); await run(t, 1.5); assert.equal(t.speaking, true, 'he is telling it'); t.final('ball'); t.ears.over = clock; t.partial('look at my truck'); assert.equal(t.listening, true)
  assert.equal(hushes, busy ? 1 : 0, 'a stray "stop" could silence the next answer'); plan = () => ({ lines: line('What a big truck!') }); t.final('look at my truck'); await run(t, 9)
  assert.deepEqual(said().slice(0, 2), ['tell a story', 'look at my truck']); assert.ok(!said().includes('ball')); assert.equal(asked[1].interrupted, busy); t.hangUp()
})
test('hanging up right after goodbye does not end the next call', async () => { const t = await started(); plan = () => ({ lines: [...line('Bye bye!').slice(0, 3), { t: 'bye' }, { t: 'done', ms: {} }] }); t.final('bye santa'); await run(t, 2); t.hangUp(); await run(t, 3); assert.deepEqual(ended, []) })
test('a filler sound is for long waits only, and never twice in a row', async () => {
  const t = await started(), ask = async (after: number, words: string) => { playing = []; plan = () => ({ after, lines: line('I love trains!') }); t.final(words); await run(t, 7); return playing.length }
  assert.equal(await ask(1500, 'i got a train'), 1, 'his answer is on its way: he says nothing else first'); assert.equal(await ask(3500, 'a big one'), 2); for (let i = 0; i < 4; i++) assert.equal(await ask(3500, 'choo ' + i), 1); assert.equal(await ask(3500, 'my tummy hurts'), 1); t.hangUp()
})
test('his own words coming back through the microphone are never taken for hers', async () => {
  const his = 'ho ho ho hello holly merry christmas from the north pole let me see did you find a red train'.split(' ')
  assert.deepEqual(without(his, 'Let me see. Did you find a red train? Yes I did!'), { rest: 'Yes I did!', own: 10 - 1 }); assert.equal(without(his, 'Ho ho ho! Hi Santa, what are the reindeer doing?').rest, 'Hi Santa, what are the reindeer doing?'); assert.equal(without(his, 'I got a red truck').rest, 'I got a red truck')
  const t = await started(); plan = () => ({ after: 900, lines: line('Did you find a red train under the tree?', 3) }); t.final('hi santa'); await run(t, 2); t.ears.voiced = 1
  t.partial('did you find a red'); assert.equal(t.speaking, true, 'he does not interrupt himself'); await run(t, 0.1); assert.equal(t.ears.guard, true, 'from now on only a voice louder than his echo gets through while he talks')
  await run(t, 4); assert.equal(t.ears.guard, false, 'and listens again when he is done'); t.ears.voiced = 0; t.eager('did you find a red train under the tree'); t.final('Did you find a red train under the tree?'); await run(t, 2); assert.deepEqual(said(), ['hi santa'])
  t.ears.voiced = 0.9; t.final('Did you find a red train under the tree? Yes! And a teddy!'); await run(t, 1); assert.deepEqual(said(), ['hi santa', 'Yes! And a teddy!']); t.hangUp()
})
test('a room that never goes quiet still gets answers', async () => {
  const t = await started(); plan = () => ({ after: 1200, lines: line('I love trains!', 2) }); const talk = 'where did you put the scissors no not that one the big one by the tree can you show me your bells please santa look at him he has a ribbon on his ear'.split(' '); let n = 0
  await run(t, 24, () => { if (++n % 14 === 0) { const w = talk.slice(Math.max(0, (n / 14) % 30 - 9), (n / 14) % 30 + 1).join(' '); t.partial(w); if (n % 28 === 0) t.eager(w); else t.resumed() } }); assert.ok(playing.length >= 3, `${playing.length} answers in 24 s`); t.hangUp()
})
test('nobody has to pause to be heard', async () => { const t = await started(); plan = () => ({ after: 900, lines: line('Wow, a train!') }); let n = 0, w = ''; await run(t, 13, () => { if (++n % 6 === 0) t.partial((w += ' word' + n)) }); assert.ok(playing.length >= 1); assert.ok(said()[0].split(' ').length <= 30); t.hangUp() })
test('a toy she holds up is not lost when she keeps talking', async () => {
  const t = await started(); plan = () => ({ after: 900, lines: line('A teddy!') }); stills = ['bear']; t.eager('look'); await run(t, 0.25); t.resumed(); await run(t, 0.3); t.final('look my bear'); await run(t, 3)
  assert.deepEqual(asked.map((a) => [a.heard.text, a.see]), [['look', 'bear'], ['look my bear', 'bear']]); t.final('and a train'); await run(t, 3); assert.equal(asked.at(-1).see, undefined, 'it is sent for one answer only'); t.hangUp()
})
test('an unfinished phrase is not taken for the end', () => {
  for (const t of ['I got-', 'I got...', 'I got a big——', 'Santa, um', 'I got a.', 'my doggy and', "It's", 'Can I']) assert.ok(dangling(t), t)
  for (const t of ['Yes.', 'Yes I can!', 'It is.', 'What is that?', "What's this?", 'I got a big red truck.', 'My doggy ate my cookie.', 'Vroom, vroom.', 'Can I see the elf?', 'Hi Santa', '¿Qué?', '']) assert.ok(!dangling(t), t)
})
test('two halves of a sentence with a long pause between them get one answer', async () => {
  const t = await started(); asked = []; t.final('Santa, I got a-'); await run(t, 0.9); assert.equal(asked.length, 0, 'waits for the rest'); t.partial('choo choo'); await run(t, 0.8); t.eager('choo choo train'); await run(t, 0.3); t.final('Choo choo train!'); await run(t, 3)
  assert.deepEqual(said(), ['Santa, I got a choo choo train']); assert.ok(playing.length)
})
test('a sentence that is never finished is still answered', async () => {
  const t = await started(); asked = []; t.final('I want'); await run(t, 1); assert.equal(asked.length, 0); await run(t, 2); assert.deepEqual(said(), ['I want']); asked = []; await run(t, 4); t.final('A cookie!'); await run(t, 2); assert.deepEqual(said(), ['A cookie!'], 'and does not cling to the next one')
})
const elves = (): any => ({ lines: [{ t: 'seg', i: 0, text: 'Shh, listen!', cues: [{ name: 'carol', at: 12 }] }, ...line('', 1.5).slice(1)] })
test('the elves sing once he has finished his sentence, and he does not answer their song', async () => {
  const t = await started(), s = t.snd; plan = elves; t.final('what are the elves doing'); await run(t, 1); assert.equal(s.songs, 0, 'not under his voice'); await run(t, 1.5); assert.equal(s.songs, 1); assert.ok(s.singing)
  asked = []; t.ears.level = 0.4; t.ears.voiced = 3; for (const w of ['Jingle bells, jingle bells', 'jingle all the way', 'what fun it is to ride in a one-horse open sleigh']) { t.partial(w); t.eager(w); t.final(w); await run(t, 0.5) }
  t.ears.level = 0; await run(t, 9); assert.deepEqual(said(), []); assert.equal(t.leaky, false); t.hangUp()
})
test('small talk during the song is answered after it, but whoever calls for Santa gets him at once', async () => {
  let t = await started(); plan = elves; t.final('sing a song'); await run(t, 2.5); assert.ok(t.snd.singing); asked = []; plan = () => ({ lines: line('You are welcome!') }); t.final('so cute'); await run(t, 3); assert.deepEqual(said(), []); await run(t, 8); assert.deepEqual(said(), ['so cute']); t.hangUp()
  for (const w of ['santa stop', 'I bumped my head']) { t = await started(); plan = elves; t.final('sing a song'); await run(t, 2.5); assert.ok(t.snd.singing); asked = []; plan = () => ({ lines: line('Okay!') }); t.final(w); await run(t, 0.5); assert.deepEqual(said(), [w]); assert.equal(t.snd.singing, false); t.hangUp() }
})
test('no song when he was interrupted before it, or after hanging up', async () => {
  const t = await started(); plan = elves; t.final('sing a song'); await run(t, 0.8); plan = () => ({ lines: line('Okay!') }); t.send({ kind: 'note', text: 'bedtime' }); await run(t, 6); assert.equal(t.snd.songs, 0); plan = elves; t.final('sing a song'); await run(t, 1); t.hangUp(); await run(t, 3); assert.equal(t.snd.songs, 0)
})
/** Sound at the microphone, 50 ms at a time: his echo, and a person on top of it. */
const mic = (t: any, secs: number, his: number, person = 0, echo = 0.3) => { let out = ''; const send = t.ears.pass; t.ears.pass = (p: Int16Array) => { out += p[0] ? 'x' : '.' }; for (let i = 0; i < secs * 20; i++) { t.ears.his = his; t.ears.heard(new Int16Array(800).fill(9), Math.hypot(his * echo * (0.5 + 0.5 * Math.abs(Math.sin(i))), person, 0.002)); clock += 50 } t.ears.pass = send; return out }
test('the first thing anybody says is answered, even while he is still saying hello', async () => {
  for (const [words, over] of [['Hi Santa, it is Holly', true], ['Merry Christmas, Santa! We are all here!', true], ['Santa, what are the reindeer doing?', true], ['Hi Santa, it is Holly', false]] as const) {
    asked = []; playing = []; plan = (b) => ({ lines: b.hello ? [...line('Merry Christmas, everybody!', 2).slice(0, 3), { t: 'seg', i: 1, text: 'Who is calling Santa today?', cues: [] }, { t: 'pcm', i: 1, a: sound(2) }, { t: 'end', i: 1 }, { t: 'done', ms: {} }] : line('Hello, Holly!') })
    const t = call(); await run(t, 1); await t.answer(null, []); await run(t, 1.6); assert.equal(t.speaking, true); t.leaky = true; if (over) { mic(t, 1, 0.1); mic(t, 1, 0.1, 0.09) } t.ears.voiced = 1; t.partial(words); t.final(words); await run(t, 6)
    assert.deepEqual(said(), [words]); t.hangUp()
  }
})
test('a plain "hi Santa" over his hello lets him finish, and the next words are answered', async () => {
  plan = (b) => ({ lines: b.hello ? [...line('Merry Christmas, everybody!', 2).slice(0, 3), { t: 'seg', i: 1, text: 'Who is calling Santa today?', cues: [] }, { t: 'pcm', i: 1, a: sound(2) }, { t: 'end', i: 1 }, { t: 'done', ms: {} }] : line('Hello, Holly!') })
  const t = call(); await run(t, 1); await t.answer(null, []); await run(t, 1.6); t.ears.voiced = 1; t.ears.over = clock; t.partial('Hi, Santa. Hello!'); t.final('Hi, Santa. Hello!'); await run(t, 6); assert.deepEqual(said(), []); assert.equal(t.listening, true); t.ears.voiced = 0.5; t.final('Holly.'); await run(t, 1); assert.deepEqual(said(), ['Holly.']); t.hangUp()
})
test('while he talks, only a voice louder than his own echo is passed on, from its first sound', async () => {
  const t = await started(); mic(t, 2, 0.1); t.ears.guard = true; assert.doesNotMatch(mic(t, 4, 0.1), /x/, 'his own voice alone'); assert.ok(clock - t.ears.over > 3000)
  const both = mic(t, 1, 0.1, 0.12); assert.match(both, /x{12}$/); assert.ok(clock - t.ears.over < 200); t.ears.guard = false; assert.match(mic(t, 0.5, 0, 0.05), /^x+$/, 'and nothing is lost when he stops'); t.hangUp()
})
test('his own muffled words, too short to recognise, do not count as somebody talking', async () => {
  const t = await started(); plan = () => ({ lines: line('Once upon a time there was a reindeer.', 4) }); t.final('tell a story'); await run(t, 1.5); assert.equal(t.speaking, true); t.final('Oh.'); await run(t, 6); assert.deepEqual(said(), ['tell a story']); t.hangUp()
})
test('at a party, somebody at the phone may interrupt him, and the chatter behind them may not', async () => {
  const story = line('Once upon a time there was a reindeer with a shiny nose.', 8), party = (secs: number, his: number, person = 0) => { for (let i = 0; i < secs * 20; i++) { t.ears.his = his; t.ears.heard(new Int16Array(800).fill(9), Math.hypot(0.05 * (0.6 + 0.4 * Math.abs(Math.sin(i * 1.7))), his * 0.2, person)); clock += 50 } }
  const t = await started(); party(15, 0); t.since = clock; assert.ok(t.ears.room > 0.02); assert.equal(t.ears.near, false)
  t.partial('did anybody take the turkey out'); t.eager('did anybody take the turkey out'); t.final('Did anybody take the turkey out?'); await run(t, 1); assert.deepEqual(said(), [], 'not for him')
  t.final('Look, Santa is on the phone!'); await run(t, 1); assert.deepEqual(said(), ['Look, Santa is on the phone!'], 'his name counts from anywhere'); await run(t, 4)
  plan = () => ({ lines: story }); party(1, 0, 0.2); assert.equal(t.ears.near, true); t.final('tell me a story'); await run(t, 1.5); assert.equal(t.speaking, true)
  party(5, 0.1); t.partial('pass me that big plate'); t.final('Pass me that big plate.'); await run(t, 0.2); assert.equal(t.speaking, true, 'he goes on'); assert.equal(t.pending, '')
  party(1, 0.1, 0.2); plan = () => ({ lines: line('A truck!') }); t.partial('i got a truck'); assert.equal(t.speaking, false, 'he stops for her'); t.final('I got a truck!'); await run(t, 3); assert.equal(said().at(-1), 'I got a truck!'); t.hangUp()
})
test('a stray word does not interrupt him, "stop" does', async () => {
  const t = await started(); plan = () => ({ lines: line('Once upon a time there was a reindeer.', 6) }); t.final('tell a story'); await run(t, 1.5); t.ears.over = clock; t.partial('ball'); assert.equal(t.speaking, true); t.partial('stop'); assert.equal(t.speaking, false); t.hangUp()
})
test('two words about him, half drowned by his own voice, are answered when he has finished', async () => {
  const t = await started(); plan = () => ({ lines: line('Ho ho, I heard you and that sounds wonderful to me!', 4) }); t.final('tell a story'); await run(t, 1.5); assert.equal(t.speaking, true); plan = () => ({ lines: line('They are munching carrots!') })
  t.final('Wonderful'); assert.equal(t.pending, '', 'his own word'); t.final('Reindeer doing'); assert.equal(t.speaking, true); await run(t, 6); assert.equal(said().at(-1), 'Reindeer doing'); t.hangUp()
})
const ask = (text: string, cue: string): any => ({ lines: [{ t: 'seg', i: 0, text, cues: [{ name: cue, at: text.length }] }, ...line('', 1.5).slice(1)] })
test('the noisy box quacks once he has finished, and the duck is not taken for her', async () => {
  const t = await started(), s = t.snd; plan = () => ask('Shh, listen! Who is in my noisy box?', 'duck'); t.final('play a game'); await run(t, 1); assert.equal(s.songs, 0); await run(t, 1); assert.deepEqual([s.songs, s.file], [1, 'duck'])
  asked = []; t.final('quack quack quack'); await run(t, 2.2); assert.equal(s.singing, false); t.final('Quack.'); await run(t, 0.6); assert.deepEqual(said(), [], 'that was the duck')
  plan = () => ({ lines: line('It was a duck!') }); t.ears.voiced = 0.8; t.final('quack quack'); await run(t, 1); assert.deepEqual(said(), ['quack quack'], 'and that is her'); t.hangUp()
})
test('when the dance is over he cheers, whatever was shouted during it', async () => {
  const t = await started(), s = t.snd; plan = () => ask('When the music stops, freeze!', 'freeze_dance'); t.final('dance'); await run(t, 3); assert.equal(s.file, 'polka'); assert.ok(s.singing)
  asked = []; plan = () => ({ lines: line('Hooray for everybody!') }); t.final('wheee look at me'); await run(t, 5); assert.deepEqual(asked, []); await run(t, 20); assert.equal(asked.length, 1); assert.deepEqual(said().length, 1); assert.match(said()[0], /dance has just finished/); t.hangUp()
})
test('Santa stops the dance for whoever needs him', async () => {
  const t = await started(); plan = () => ask('When the music stops, freeze!', 'freeze_dance'); t.final('dance'); await run(t, 4); assert.ok(t.snd.singing); asked = []; plan = () => ({ lines: line('Uh oh!') }); t.final('I bumped my head'); await run(t, 0.5); assert.deepEqual(said(), ['I bumped my head']); assert.equal(t.snd.singing, false); await run(t, 3); assert.equal(asked.length, 1); t.hangUp()
})
test('"Santa says" goes on by itself, but not for ever', async () => {
  const t = await started(); plan = () => ask('Santa says clap your hands!', 'clap'); t.final('santa says'); await run(t, 2.5); asked = []; await run(t, 4); assert.deepEqual(said(), []); await run(t, 3); assert.deepEqual(said(), ['quiet'])
  await run(t, 110); const n = said().length; assert.ok(n >= 8 && n <= 14, `${n} turns in two minutes of nobody answering`)
  plan = () => ({ lines: line('Hooray for everybody!') }); t.final('all done'); await run(t, 2); asked = []; await run(t, 6); assert.deepEqual(said(), [], 'and it ends when he ends it'); t.hangUp()
})
