import type { Performance } from './santa/performance.ts'
import type { Santa } from './santa/santa.ts'
import { Sound } from './call/audio.ts'
import { call, NetError, type Take } from './call/net.ts'
import { family, remember, type View } from './call/store.ts'
import { setup } from './setup.ts'
import { Smooth } from './call/smooth.ts'
import { Magic } from './magic.ts'
import { SHOWS } from './call/shows.ts'
import { Keepsake } from './keepsake.ts'
import { Snow } from './snow.ts'
import { Talk, type Ticket } from './call/talk.ts'
import { Eyes } from './call/eyes.ts'
import { codeIn, linkFor } from './call/link.ts'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T, body = document.body
/** a second tap must not land on whatever has just appeared under the finger */ let settled = 0
type Screen = 'gate' | 'ready' | 'ringing' | 'live' | 'ended'
const magic = new Magic($<HTMLCanvasElement>('magic')), keepsake = new Keepsake()
const snow = new Snow($<HTMLCanvasElement>('snow')), screen = (s: Screen) => { if (body.dataset.screen !== s && s !== 'gate') settled = performance.now() + (s === 'ended' ? 2000 : 500); body.dataset.screen = s; delete body.dataset.door; if (s === 'gate') snow.start(); else snow.stop(); sizeUp() }
const SAY: Record<string, string> = {
  wrong_code: 'That is not the secret code. Give it another try!', slow_down: 'That was a lot of tries. Take a break, then try again.', offline: 'No internet connection. Check it, then try again.',
  not_ready: 'Santa\'s line is not connected yet. Its keys still need to be added to the server.', enough_photos_today: 'Santa has read enough photos for today. Please type the list.', enough_calls_today: 'Santa has answered all his calls for today. He can talk again tomorrow.', north_pole_busy: 'The North Pole is not picking up. Try again in a moment.', could_not_read: 'That photo was hard to read. Try a brighter, closer one, or type the list.', too_big: 'That photo is too large. Try another one.', long_list: 'That is a very long list. Shorten it a little, then ring again.',
}
const STALE = 'That link does not work anymore. Ask for the new one, or type the secret code.'
const explain = (e: unknown) => SAY[e instanceof NetError ? e.code : ''] ?? SAY.north_pole_busy

let entered = false, secret = '' // kept for this visit only, to make the family link
let santa: Santa | null = null, actor: Performance | null = null, sound: Sound | null = null, talk: Talk | null = null, stream: MediaStream | null = null, takes: Promise<Take[]> | null = null, ticket: Promise<Ticket> | null = null, liveAt = 0, wake: any = null

// ---------------------------------------------------------------- the picture
const canvas = $<HTMLCanvasElement>('santa'), glass = $('glass'), device = $('device')
const LEVELS = [[1, 1], [0.85, 0.8], [0.7, 0.6], [0.55, 0.45], [0.42, 0.32]] as const; let W = 0, H = 0
const smooth = new Smooth(Math.min(LEVELS.length - 1, Math.max(0, Number(localStorage.getItem('santa.quality')) || 0)), LEVELS.length - 1, (l) => { localStorage.setItem('santa.quality', String(l)); sizeUp() })
function sizeUp() {
  const v = body.dataset.view as View, vw = innerWidth, vh = innerHeight, top = v === 'full' ? 0 : 66, shape = { full: [vw, vh], phone: [402, 874], ipad: [1180, 820], computer: [1280, 838] }[v], room = v === 'full' ? 1 : Math.min(1, (vw - 72) / shape[0], (vh - top - 44) / shape[1])
  device.style.cssText = v === 'full' ? '' : `--w:${shape[0]}px;--h:${shape[1]}px;transform:translateY(${top / 2 - 6}px) scale(${room});`
  body.toggleAttribute('data-roomy', vw > 700 && vh > 560)
  const w = glass.clientWidth, h = glass.clientHeight; if (!santa || !w || !h || (body.dataset.screen === 'gate' && !entered && w === W && h !== H)) return // only the keyboard at the code box: he can wait
  const dpr = Math.min(devicePixelRatio || 1, 2) * room; if (w === W && h === H && canvas.dataset.k === `${dpr}|${smooth.level}`) { due = null; return }
  // a canvas goes blank when its size changes, so this waits until just before the next picture: in between, the screen would flash black
  due = () => { W = w; H = h; canvas.dataset.k = `${dpr}|${smooth.level}`; santa!.stage.resize(w, h, dpr * LEVELS[smooth.level][0]); santa!.setDetail(LEVELS[smooth.level][1]) }
}
let due: (() => void) | null = null; const fit = () => { const f = due; due = null; f?.() }
function view(v: View) { remember({ view: v }); body.dataset.view = v; document.querySelectorAll<HTMLElement>('[data-view]').forEach((b) => { if (b !== body) b.setAttribute('aria-pressed', String(b.dataset.view === v)) }); sizeUp() }
let frame: typeof import('./santa/framing.ts').frame
let before = 0, lift = 1, unseen = 0 // behind the closed door a few pictures are enough to have him ready
/** Typing comes first. Santa is put together in small steps: one between two pictures of the page, and none while somebody is at the code box. */
let typed = -1e9; for (const n of ['keydown', 'input', 'pointerdown', 'focusin']) addEventListener(n, () => { typed = performance.now() }, { capture: true, passive: true })
const pace = async () => { do await new Promise<void>((f) => { const k = setTimeout(f, 120); requestAnimationFrame(() => setTimeout(() => { clearTimeout(k); f() })) }); while (!entered && performance.now() - typed < 600) }
let icy = false, snapAt = 0
/** Pictures for the keepsake card, straight after he has been drawn: a good moment now and then, and one whenever a grown-up asks. */
function photo(now: number) {
  if (!liveAt || !actor || now - liveAt < 4000) { snapAt = 0; return } const asked = !!snapAt && now >= snapAt, cam = $<HTMLVideoElement>('cam'), on = !!stream?.getVideoTracks().some((t) => t.enabled && t.readyState === 'live')
  try { keepsake.look(now, canvas, $<HTMLCanvasElement>('magic'), on ? cam : null, actor.photogenic, actor.onScreen, asked) } catch (e) { console.warn('no picture', e) }
  if (asked) { snapAt = 0; sound?.touch(); $('flash').animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 500, easing: 'ease-out' }) }
}
/** The card on the last screen. `next`: the same with another picture. */
async function deal() {
  const wanted = body.dataset.screen; try { const url = await keepsake.card(family().name); if (!url || body.dataset.screen !== wanted) return; const i = $<HTMLImageElement>('card-pic'); i.src = url; await i.decode().catch(() => {}); if (body.dataset.screen !== wanted) return; $('card').hidden = $('card-do').hidden = false; $('card-next').hidden = !keepsake.more; $('ended').toggleAttribute('data-card', true) } catch (e) { console.warn('no card', e) }
}
function putAway() { keepsake.clear(); $('card').hidden = $('card-do').hidden = true; $('card-pic').removeAttribute('src'); $('ended').removeAttribute('data-card') }
/** The recordings and the frost for the games, fetched quietly once the call is well under way. */
async function toybox() { await new Promise((f) => setTimeout(f, 9000)); if (!liveAt) return; new Image().src = '/assets/ui/frost.webp'; for (const s of Object.values(SHOWS)) if (liveAt) await sound?.learn(s.file) }
function draw(now: number) {
  requestAnimationFrame(draw); if (!santa || !actor || document.hidden || (body.dataset.screen === 'gate' && body.dataset.door !== 'open' && (++unseen > 3 || (!entered && now - typed < 600)))) { before = now; return }
  const gap = now - before; before = now; fit()
  talk?.update(!document.hidden); if (icy !== !!(talk && sound?.frozen)) { icy = !icy; $('frost').classList.toggle('on', icy) }
  actor.update(Math.min(0.05, gap / 1000)); lift += ((body.dataset.screen === 'live' ? 0 : 1) - lift) * Math.min(1, gap / 350); actor.reachable = frame(santa, W / H, actor.close, lift); santa.stage.render(now / 1000); photo(now)
  // keep the picture smooth on any device: trade fine hair and pixels for frame rate
  smooth.frame(gap)
  if (liveAt) { const s = Math.floor((now - liveAt) / 1000), c = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if ($('clock').textContent !== c) $('clock').textContent = c }
}

// ---------------------------------------------------------------- before the call
async function start() {
  view(family().view); body.toggleAttribute('data-captions', family().captions)
  const open = call<{ open: boolean; ready: Record<string, boolean> }>('status').catch(() => null)
  screen('gate') // the code is asked for on every visit, unless the family link brought it along
  void byLink()
  for (let n = 1; !santa; n++) try {
    const it = await import('./santa/index.ts'); frame = it.frame; await pace()
    const he = await it.Santa.load(canvas, '/assets/santa/', (f) => { far = Math.round(f * 90); if (entered && body.dataset.screen === 'gate') coming() }, pace)
    const props = new it.Props(he); await pace(); const elves = new it.Elves(he); await pace(); const player = new it.Performance(he, props, elves); player.props.setChild(family().name || 'You'); player.mood = 'happy'; player.onSnow = () => magic.snow(); await pace()
    santa = he; sizeUp(); fit(); await he.stage.warm(pace)
    for (let n = 0; n < 45; n++) { player.update(0.033); if (n % 6 === 5) await pace() } // into his place at the desk
    for (let n = 0; n < 2; n++) { player.reachable = frame(he, W / H, player.close, 1); he.stage.render(performance.now() / 1000); await pace() } // the first pictures are the slow ones: take them while the door is shut
    far = 100; actor = player; body.dataset.lit = ''; requestAnimationFrame(draw)
  } catch (e) { // usually the connection: say so at the door, and keep trying
    console.error(e); santa = null; stuck = n > 3 ? 'Santa cannot get through. Check the connection, or try another browser.' : 'The snow is slowing Santa down. Trying again…'; coming(); await new Promise((q) => setTimeout(q, Math.min(15_000, 1500 * 2 ** n))); stuck = ''; if (entered) coming(); else knock()
  }
  if (entered) void comeIn(); else if (!(await open) && !entered) $('gate-error').textContent = SAY.offline
}
function ready() { screen('ready'); actor && (actor.mood = 'happy'); $('ready-error').textContent = ''; const n = family().name; $('ready-line').textContent = n ? `Ready to call ${n}` : 'Ready to call'; takes ??= call<{ takes: Take[] }>('jolly?v=3').then((j) => j.takes); takes.catch(() => { takes = null }) }

let far = 0, stuck = ''; const coming = () => { $('gate-sub').textContent = stuck || `Santa is coming to the door… ${far}%` }, knock = () => { delete body.dataset.link; $('gate-title').textContent = 'Knock, knock!'; $('gate-sub').textContent = 'Santa is home. Who is at the door?' }
/** The right code: the bell rings, the doors swing open, and there he is. */
async function comeIn() {
  sizeUp(); body.dataset.link = '' // the code box has done its work
  $('gate-title').textContent = 'Ho ho ho! Come in!'; if (santa && 'lit' in body.dataset) $('gate-sub').textContent = ''; else coming()
  if (!santa || !('lit' in body.dataset)) return // start() opens the door as soon as he is there
  if (body.dataset.screen !== 'gate' || matchMedia('(prefers-reduced-motion: reduce)').matches) { ready(); return }
  actor!.mood = 'excited'; actor!.play('wave'); body.dataset.door = 'open'; sound?.chime(true); sound?.foley('bells'); await new Promise((f) => setTimeout(f, 2100)); if (body.dataset.screen === 'gate') ready()
}
$<HTMLFormElement>('gate-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const b = $('gate-form').querySelector('button')!, i = $<HTMLInputElement>('code'); if (b.disabled || entered) return; b.disabled = true; $('gate-error').textContent = ''; delete body.dataset.door; sound ??= new Sound(); void sound.resume(); sound.foley('bells')
  try { await call('enter', { code: i.value }); secret = i.value; i.value = ''; i.blur(); entered = true; void comeIn() } catch (x) { $('gate-error').textContent = explain(x); body.dataset.door = 'no'; snow.tumble(); i.select() }
  b.disabled = false
}); $('gate-form').querySelector('button')!.disabled = false // it waits for this code: before that, a tap would only reload the page

/** Opened from the family link: nobody has to type anything. */
async function byLink() {
  const code = codeIn(location.hash); if (!code || entered) return
  body.dataset.link = ''; $('gate-error').textContent = ''; coming()
  try { await call('enter', { code }); secret = code; entered = true; void comeIn() }
  catch (x) { const old = x instanceof NetError && x.code === 'wrong_code'; if (old) history.replaceState(null, '', location.pathname); knock(); $('gate-error').textContent = old ? STALE : explain(x) }
}
addEventListener('hashchange', () => { if (body.dataset.screen === 'gate') void byLink() })
let told = 0; $('share').onclick = async () => {
  const url = linkFor(location.origin, secret), b = $('share').querySelector('span')!, say = (t: string) => { b.textContent = t; clearTimeout(told); told = window.setTimeout(() => { b.textContent = 'Send the family link' }, 5000) }
  if (matchMedia('(pointer: coarse)').matches && navigator.share) try { await navigator.share({ title: 'Santa is listening', url }); say('Anyone with the link can call'); return } catch (e) { if ((e as Error).name === 'AbortError') return }
  try { await navigator.clipboard.writeText(url); say('Copied! Anyone with it can call') } catch { $('ready-error').textContent = url }
}

async function ring() {
  putAway()
  const b = $<HTMLButtonElement>('ring'); if (b.disabled) return; b.disabled = true; $('ready-error').textContent = ''; const opener = $<HTMLButtonElement>('setup-open'); opener.disabled = true;
  sound ??= new Sound(); void sound.resume(); void sound.learn(); if ('audioSession' in navigator) try { (navigator as any).audioSession.type = 'play-and-record' } catch { /* not supported */ }
  // the grown-up answers the browser's questions now, so the child never sees them
  const f = family(), tz = Intl.DateTimeFormat().resolvedOptions().timeZone; ticket = call<Ticket>('call', { child: { name: f.name, say: f.say, brought: f.brought, wished: f.wished, about: f.about }, tz, laughed: true })
  const media = async () => { const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true }; try { return await navigator.mediaDevices.getUserMedia({ audio, video: { facingMode: 'user', width: { ideal: 960 } } }) } catch { try { return await navigator.mediaDevices.getUserMedia({ audio }) } catch { try { return await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } }) } catch { return null } } } }
  const asked = media()
  try {
    const [t, m] = await Promise.all([ticket, asked]); stream = m; await sound.resume()
    const eyes = new Eyes($<HTMLVideoElement>('cam'), () => family().sees && !!stream?.getVideoTracks().some((t) => t.enabled && t.readyState === 'live'))
    talk = new Talk(actor!, sound, { see: () => eyes.still(), words: (w, x) => { if (w === 'santa') caption(x) }, name: (n) => { remember({ name: n }); actor!.props.setChild(n) }, ended: (why) => over(why), hearing: (ok) => { deafNote = ok ? '' : stream ? 'Santa cannot hear right now. Hold the dots to whisper to him.' : 'The microphone is off. Hold the dots to whisper to Santa.'; notes() }, timing: (ms) => { (window as any).santaTimings = [...((window as any).santaTimings ?? []), ms] } })
    talk.load(await Promise.race([takes ?? [], new Promise<Take[]>((q) => setTimeout(q, 2500, []))]).catch(() => [])); takes?.then((x) => talk?.load(x)).catch(() => {}); talk.prepare(t)
    const cam = $<HTMLVideoElement>('cam'), v = !!m?.getVideoTracks().length; cam.srcObject = v ? m : null; showCamera(true); $('self').removeAttribute('data-back'); void cameras()
    $('ring-note').textContent = m?.getAudioTracks().length ? '' : 'Santa will not hear anything: the microphone is off. Allow it in the browser, then call again.'; listenFor(m); talk.tune(m)
    screen('ringing'); sound.ring(); actor!.play('wave')
  } catch (e) { void asked.then((m) => m?.getTracks().forEach((x) => x.stop())); stream = null; talk?.hangUp(); talk = null; if (e instanceof NetError && e.code === 'locked') { entered = false; knock(); screen('gate'); void byLink() } else $('ready-error').textContent = e instanceof NetError && e.code === 'too_big' ? SAY.long_list : explain(e) }
  b.disabled = opener.disabled = false
}
/** A phone call or a headset can take the microphone away in the middle of a call. Ask for it back. */
function listenFor(m: MediaStream | null) {
  for (const t of m?.getAudioTracks() ?? []) t.onended = () => { if (stream !== m || !talk) return; deafNote = 'The microphone stopped. Trying to get it back…'; notes()
    const again = async () => { if (stream !== m || !talk) return; try { const a = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); if (stream !== m || !talk) { a.getTracks().forEach((x) => x.stop()); return } m!.removeTrack(t); a.getAudioTracks().forEach((x) => m!.addTrack(x)); talk.relisten(m!); listenFor(m); deafNote = ''; notes() } catch { setTimeout(again, 3000) } }; void again() }
  for (const t of m?.getVideoTracks() ?? []) t.onended = () => { if (stream === m) $('self').toggleAttribute('data-off', true) }
}
async function accept() { if (body.dataset.screen !== 'ringing' || !talk) return; sound!.stopRing(); void sound!.resume(); screen('live'); liveAt = performance.now(); void toybox(); chrome(); setMuted(false); await talk.answer(stream, family().name ? [family().name] : []); try { wake = await (navigator as any).wakeLock?.request('screen') } catch { /* the screen may dim */ } }
function close() { magic.clear(); talk?.hangUp(); talk = null; sound?.stopRing(); stream?.getTracks().forEach((t) => t.stop()); stream = null; $<HTMLVideoElement>('cam').srcObject = null; liveAt = 0; void wake?.release?.(); wake = null; for (const d of document.querySelectorAll('dialog')) if (d.open) d.close(); caption(''); muted = false; deafNote = ''; notes() }
function over(why: 'bye' | 'budget' | 'trouble' | 'hung') { const n = family().name; close(); sound?.chime(false); $('ended-title').textContent = n ? `Merry Christmas, ${n}!` : 'Merry Christmas!'; $('ended-line').textContent = why === 'trouble' ? 'The snow is too thick for a call right now' : 'Santa went to feed the reindeer'; screen('ended'); $('ended').toggleAttribute('data-trouble', why === 'trouble'); if (keepsake.any) void deal(); if (actor) { actor.mood = 'happy'; actor.play('wave') } }

// ---------------------------------------------------------------- during the call
let fade = 0, capFade = 0
function chrome() { body.dataset.chrome = ''; clearTimeout(fade); fade = window.setTimeout(() => { if (!glass.contains(document.activeElement) || document.activeElement === body || !(document.activeElement as HTMLElement).matches(':focus-visible')) delete body.dataset.chrome }, 4500) }
function caption(t: string) { $('caption').textContent = t; clearTimeout(capFade); if (t) capFade = window.setTimeout(() => { $('caption').textContent = '' }, 2600 + t.length * 60) }
let muted = false, deafNote = ''
function notes() { $('note').textContent = muted ? 'Santa cannot hear you. Hold the microphone to turn it back on.' : deafNote }
function setMuted(m: boolean) { muted = m; talk?.setMuted(m); $('mute').setAttribute('aria-pressed', String(m)); $('mute').setAttribute('aria-label', m ? 'Hold to unmute' : 'Hold to mute'); notes() }
function showCamera(on: boolean) { const v = stream?.getVideoTracks() ?? []; v.forEach((t) => { t.enabled = on }); $('self').toggleAttribute('data-off', !on || !v.length); $('video').setAttribute('aria-pressed', String(!on)); $('video').setAttribute('aria-label', !v.length ? 'No camera' : on ? 'Hold to turn the camera off' : 'Hold to turn the camera on') }
/** Switching needs a second camera. How many there are is only known once the camera has been allowed. */
const lenses = async () => (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((d) => d.kind === 'videoinput')
async function cameras() { $('flip').hidden = !stream?.getVideoTracks().length || (await lenses()).length < 2 }
let flipping = false
/** Like FaceTime: the other camera, so that she can show Santa her presents. A phone can only run one at a time, so the first is let go before the second is asked for. */
async function flip() {
  const m = stream, was = m?.getVideoTracks()[0], p = $('self'), cam = $<HTMLVideoElement>('cam'); if (!m || !was || flipping) return
  flipping = true; p.classList.add('turning'); const back = !p.hasAttribute('data-back'), id = was.getSettings().deviceId, size = { width: { ideal: 960 } }, get = async (video: MediaTrackConstraints) => (await navigator.mediaDevices.getUserMedia({ video: { ...size, ...video } })).getVideoTracks()[0]
  const all = await lenses(), next = all[(all.findIndex((d) => d.deviceId === id) + 1) % (all.length || 1)]; was.onended = null; was.stop()
  let now: MediaStreamTrack | null = null, turned = true
  // a computer's cameras do not say which way they face: there, take the next one
  try { now = await get({ facingMode: { exact: back ? 'environment' : 'user' } }) } catch { try { if (!next || next.deviceId === id) throw 0; now = await get({ deviceId: { exact: next.deviceId } }) } catch { turned = false; now = await get(id ? { deviceId: { exact: id } } : { facingMode: 'user' }).catch(() => null) } }
  flipping = false; p.classList.remove('turning'); if (stream !== m) { now?.stop(); return } // hung up meanwhile
  m.removeTrack(was); if (now) { m.addTrack(now); const way = now.getSettings().facingMode; if (turned) p.toggleAttribute('data-back', way ? way === 'environment' : back && matchMedia('(pointer: coarse)').matches) }
  cam.srcObject = now ? m : null; void cam.play().catch(() => {}); listenFor(m); showCamera($('video').getAttribute('aria-pressed') !== 'true'); void cameras()
}
$('flip').addEventListener('pointerdown', (e) => { e.stopPropagation(); chrome() }); $('flip').onclick = () => void flip(); navigator.mediaDevices?.addEventListener?.('devicechange', () => void cameras())
/** Little fingers tap everything, so the important buttons want a long press. A keyboard or switch works at once. */
/** The finger is still down when a held button acts. Letting go must not press whatever has appeared underneath, such as "Call again". */
let finger = false; addEventListener('click', (e) => { if ((finger || performance.now() < settled) && e.detail) { e.preventDefault(); e.stopImmediatePropagation() } }, true)
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { if (finger) setTimeout(() => { finger = false }, 350) }, true)
addEventListener('pointerdown', () => { finger = false }, true)
function hold(b: HTMLElement, go: () => void) {
  let t0 = 0, raf = 0; const stop = () => { t0 = 0; cancelAnimationFrame(raf); b.style.setProperty('--k', '0%') }
  const step = () => { const k = (performance.now() - t0) / 1200; b.style.setProperty('--k', `${Math.min(100, k * 100)}%`); if (k >= 1) { stop(); finger = true; go(); (document.activeElement as HTMLElement)?.closest('.hold') && (document.activeElement as HTMLElement).blur() } else raf = requestAnimationFrame(step) }
  b.addEventListener('pointerdown', (e) => { if (e.button || t0 || performance.now() < settled) return; t0 = performance.now(); raf = requestAnimationFrame(step) }); for (const n of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(n, stop); b.addEventListener('contextmenu', (e) => e.preventDefault()); b.addEventListener('click', (e) => { if (e.detail === 0) go() })
}
/** Small fingers tap everything, so everything answers: gold dust and a bell, Rudolph's nose lights up, and Santa picks up whatever was tapped on his desk. */
const TOYS: Record<string, string> = { mug: 'cocoa', cookie: 'cookie', gift: 'wrap', teddy: 'teddy', book: 'book', bells: 'bells', quill: 'list' }
function touch(e: PointerEvent) {
  if (!actor || (e.target as HTMLElement).closest('button, dialog, input, #self')) return
  const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; if (x < 0 || x > 1 || y < 0 || y > 1) return
  magic.touch(x * canvas.clientWidth, y * canvas.clientHeight); sound?.touch()
  const nose = actor.elves.rudolph.spot(); if (nose && Math.hypot((nose.x + 1) / 2 - x, ((1 - nose.y) / 2 - y) * (r.height / r.width)) < Math.min(0.24, 120 / r.width)) { actor.elves.rudolph.boop(); sound?.foley('bells'); return }
  const toy = !actor.holding && !sound?.singing && actor.props.at(x * 2 - 1, 1 - y * 2); if (toy && TOYS[toy]) actor.play(TOYS[toy])
}
glass.addEventListener('pointerdown', (e) => { if (body.dataset.screen === 'live') { chrome(); void sound?.resume(); touch(e) } }); addEventListener('keydown', (e) => { if (e.key === 'Escape') shut(); if (body.dataset.screen === 'live') chrome() })
$('ring').onclick = ring; $('accept').onclick = accept; $('decline').onclick = () => { close(); ready() }; hold($('again'), () => { ready(); void ring() })
hold($('mute'), () => setMuted(!muted))
hold($('video'), () => showCamera($('video').getAttribute('aria-pressed') === 'true'))
hold($('end'), () => over('hung')); hold($('helper'), () => { ($('help') as HTMLDialogElement).show(); chrome() })
$('help-close').onclick = () => ($('help') as HTMLDialogElement).close(); const shut = () => ($('help') as HTMLDialogElement).close()
$<HTMLFormElement>('whisper').addEventListener('submit', (e) => { e.preventDefault(); const i = $<HTMLInputElement>('w-text'), t = i.value.trim(); if (!t) return; i.value = ''; talk?.send({ kind: 'note', text: t }); shut() })
$('snap').onclick = () => { shut(); actor?.play('wave'); snapAt = performance.now() + 1300 }
$('card-next').onclick = () => void deal(); $('card-save').onclick = () => void keepsake.save(); addEventListener('pagehide', (e) => { if (!e.persisted) keepsake.clear() })
for (const id of ['notes', 'games']) $(id).onclick = (e) => { const n = (e.target as HTMLElement).dataset.note; if (n) { talk?.send({ kind: 'note', text: n }); shut() } }
$('acts').onclick = (e) => { const n = (e.target as HTMLElement).dataset.act; if (n && actor) { if (n === 'elf') actor.elves.summon(); actor.play(n); shut() } }
$('cap').onclick = () => { const c = !family().captions; remember({ captions: c }); body.toggleAttribute('data-captions', c); $('cap').setAttribute('aria-pressed', String(c)) }; $('cap').setAttribute('aria-pressed', String(family().captions))
$('goodbye').onclick = () => { talk?.hurry(); shut() }
document.querySelectorAll<HTMLElement>('button[data-view]').forEach((b) => { b.onclick = () => view(b.dataset.view as View) })
document.addEventListener('visibilitychange', () => { if (body.dataset.screen !== 'live') return; talk?.setMuted(document.hidden || muted); if (!document.hidden) { void sound?.resume(); (navigator as any).wakeLock?.request('screen').then((w: any) => { wake = w }).catch(() => {}) } })
addEventListener('resize', sizeUp); new ResizeObserver(sizeUp).observe(glass); addEventListener('pagehide', () => { if (talk) { close(); screen('ready') } })
{ // the little picture of you snaps to a corner
  const p = $('self'); let x0 = 0, y0 = 0, dx = 0, dy = 0, X = 0, Y = 0, on = false, k = 1
  p.addEventListener('pointerdown', (e) => { on = true; x0 = e.clientX; y0 = e.clientY; k = glass.getBoundingClientRect().width / glass.clientWidth || 1; p.setPointerCapture(e.pointerId); p.classList.add('drag') })
  p.addEventListener('pointermove', (e) => { if (!on) return; dx = (e.clientX - x0) / k; dy = (e.clientY - y0) / k; p.style.translate = `${X + dx}px ${Y + dy}px` })
  const drop = () => { if (!on) return; on = false; p.classList.remove('drag'); const mx = glass.clientWidth - p.offsetWidth - 32, my = glass.clientHeight - p.offsetHeight - 150; X = X + dx < -mx / 2 ? -mx : 0; Y = Y + dy > my / 2 ? Math.max(0, my) : 0; dx = dy = 0; p.style.translate = `${X}px ${Y}px` }
  p.addEventListener('pointerup', drop); p.addEventListener('pointercancel', drop); addEventListener('resize', () => { X = Y = dx = dy = 0; on = false; p.style.translate = '' }) // turning the phone brings it back
}

// ---------------------------------------------------------------- setting up
setup({
  read: async (f) => {
    const bmp = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    const { items } = await call<{ items: string[] }>('photo', { type: 'image/jpeg', image: c.toDataURL('image/jpeg', 0.85).split(',')[1] }); if (!items.length) throw new NetError('could_not_read', 422); return items
  },
  trouble: (e) => (e instanceof NetError ? explain(e) : SAY.could_not_read), named: () => actor?.props.setChild(family().name || 'You'), closed: () => { if (body.dataset.screen === 'ready') ready() },
})
{ const s = $<HTMLInputElement>('f-sees'); s.checked = family().sees; s.onchange = () => { remember({ sees: s.checked }) } }
addEventListener('gesturestart', (e) => e.preventDefault()) // two fingers must not zoom the page
if (import.meta.env.DEV) Object.assign(window as any, { santaDebug: () => ({ santa, actor, talk, sound }) })
void start()
