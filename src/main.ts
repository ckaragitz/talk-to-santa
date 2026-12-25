import { frame } from './santa/framing.ts'
import { Performance } from './santa/performance.ts'
import { Santa } from './santa/santa.ts'
import { Sound } from './call/audio.ts'
import { call, NetError, type Take } from './call/net.ts'
import { family, forget, remember, type View } from './call/store.ts'
import { Talk, type Ticket } from './call/talk.ts'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T, body = document.body
type Screen = 'loading' | 'gate' | 'ready' | 'ringing' | 'live' | 'ended'
const screen = (s: Screen) => { body.dataset.screen = s; sizeUp() }
const SAY: Record<string, string> = {
  wrong_code: 'That is not the family code. Try again.', slow_down: 'Too many tries. Wait a few minutes, then try again.', offline: 'No internet connection. Check it, then try again.',
  not_ready: 'Santa\'s line is not connected yet. Its keys still need to be added to the server.', enough_calls_today: 'Santa has answered all his calls for today. He can talk again tomorrow.', north_pole_busy: 'The North Pole is not picking up. Try again in a moment.', could_not_read: 'That photo was hard to read. Try a brighter, closer one, or type the list.', too_big: 'That photo is too large. Try another one.',
}
const explain = (e: unknown) => SAY[e instanceof NetError ? e.code : ''] ?? SAY.north_pole_busy

let santa: Santa | null = null, actor: Performance | null = null, sound: Sound | null = null, talk: Talk | null = null, stream: MediaStream | null = null, takes: Promise<Take[]> | null = null, ticket: Promise<Ticket> | null = null, liveAt = 0, wake: any = null

// ---------------------------------------------------------------- the picture
const canvas = $<HTMLCanvasElement>('santa'), glass = $('glass'), device = $('device')
const LEVELS = [[1, 1], [0.85, 0.8], [0.7, 0.6], [0.55, 0.45], [0.42, 0.32]] as const; let level = Math.min(LEVELS.length - 1, Number(localStorage.getItem('santa.quality') ?? 0) || 0), slow = 0, fast = 0, W = 0, H = 0
function sizeUp() {
  const v = body.dataset.view as View, vw = innerWidth, vh = innerHeight, top = v === 'full' ? 0 : 66, shape = { full: [vw, vh], phone: [402, 874], ipad: [1180, 820], computer: [1280, 838] }[v], room = v === 'full' ? 1 : Math.min(1, (vw - 72) / shape[0], (vh - top - 44) / shape[1])
  device.style.cssText = v === 'full' ? '' : `--w:${shape[0]}px;--h:${shape[1]}px;transform:translateY(${top / 2 - 6}px) scale(${room});`
  body.toggleAttribute('data-roomy', vw > 700 && vh > 560)
  const w = glass.clientWidth, h = glass.clientHeight; if (!santa || !w || !h) return
  const dpr = Math.min(devicePixelRatio || 1, 2) * room; if (w === W && h === H && canvas.dataset.k === `${dpr}|${level}`) return
  W = w; H = h; canvas.dataset.k = `${dpr}|${level}`; santa.stage.resize(w, h, dpr * LEVELS[level][0]); santa.setDetail(LEVELS[level][1])
}
function view(v: View) { remember({ view: v }); body.dataset.view = v; document.querySelectorAll<HTMLElement>('[data-view]').forEach((b) => { if (b !== body) b.setAttribute('aria-pressed', String(b.dataset.view === v)) }); sizeUp() }
let before = 0, lift = 1
function draw(now: number) {
  requestAnimationFrame(draw); if (!santa || !actor || document.hidden) { before = now; return }
  const gap = now - before; before = now
  talk?.update(!document.hidden); actor.update(Math.min(0.05, gap / 1000)); lift += ((body.dataset.screen === 'live' ? 0 : 1) - lift) * Math.min(1, gap / 350); actor.reachable = frame(santa, W / H, actor.close, lift); santa.stage.render(now / 1000)
  // keep the picture smooth on any device: trade fine hair and pixels for frame rate
  if (gap < 250) { slow = gap > 25 ? slow + gap : Math.max(0, slow - gap * 0.6); fast = gap < 18 ? fast + gap : 0; if (slow > 1200 && level < LEVELS.length - 1) { level++; slow = 0; localStorage.setItem('santa.quality', String(level)); sizeUp() } }
  if (liveAt) { const s = Math.floor((now - liveAt) / 1000), c = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if ($('clock').textContent !== c) $('clock').textContent = c }
}

// ---------------------------------------------------------------- before the call
async function start() {
  view(family().view); body.toggleAttribute('data-captions', family().captions)
  const open = call<{ open: boolean; ready: Record<string, boolean> }>('status').catch(() => null)
  open.then((s) => { if (s && !s.open) screen('gate') })
  try {
    santa = await Santa.load(canvas, '/assets/santa/', (f) => { $('track').style.width = `${Math.round(f * 100)}%` }); actor = new Performance(santa); sizeUp(); actor.props.setChild(family().name || 'You'); body.dataset.lit = ''; requestAnimationFrame(draw)
  } catch (e) { console.error(e); $('progress').textContent = 'This device could not show Santa. Try a newer browser.'; return }
  const s = await open; if (!s) { screen('ready'); $('ready-error').textContent = SAY.offline; return }
  if (s.open) ready()
}
function ready() { screen('ready'); actor && (actor.mood = 'happy'); $('ready-error').textContent = ''; const n = family().name; $('ready-line').textContent = n ? `Ready to call ${n}` : 'Ready to call'; takes ??= call<{ takes: Take[] }>('jolly').then((j) => j.takes); takes.catch(() => { takes = null }) }

$<HTMLFormElement>('gate-form').addEventListener('submit', async (e) => { e.preventDefault(); const b = $('gate-form').querySelector('button')!; b.disabled = true; $('gate-error').textContent = ''; try { await call('enter', { code: $<HTMLInputElement>('code').value }); $<HTMLInputElement>('code').value = ''; if (santa) ready(); else screen('loading') } catch (x) { $('gate-error').textContent = explain(x) } b.disabled = false })

async function ring() {
  const b = $<HTMLButtonElement>('ring'); if (b.disabled) return; b.disabled = true; $('ready-error').textContent = ''
  sound ??= new Sound(); void sound.resume(); if ('audioSession' in navigator) try { (navigator as any).audioSession.type = 'play-and-record' } catch { /* not supported */ }
  // the grown-up answers the browser's questions now, so the child never sees them
  const f = family(), tz = Intl.DateTimeFormat().resolvedOptions().timeZone; ticket = call<Ticket>('call', { child: { name: f.name, say: f.say, brought: f.brought, wished: f.wished, about: f.about }, tz, laughed: true })
  const media = async () => { const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true }; try { return await navigator.mediaDevices.getUserMedia({ audio, video: { facingMode: 'user', width: { ideal: 960 } } }) } catch { try { return await navigator.mediaDevices.getUserMedia({ audio }) } catch { return null } } }
  try {
    const [t, m] = await Promise.all([ticket, media()]); stream = m; await sound.resume()
    talk = new Talk(actor!, sound, { words: (w, x) => { if (w === 'santa') caption(x) }, name: (n) => { remember({ name: n }); actor!.props.setChild(n) }, ended: (why) => over(why), hearing: (ok) => note(ok ? '' : stream ? 'Santa cannot hear right now. Hold the dots to whisper to him.' : 'The microphone is off. Hold the dots to whisper to Santa.'), timing: (ms) => { (window as any).santaTimings = [...((window as any).santaTimings ?? []), ms] } })
    talk.load(await Promise.race([takes ?? [], new Promise<Take[]>((q) => setTimeout(q, 2500, []))]).catch(() => [])); takes?.then((x) => talk?.load(x)).catch(() => {}); talk.prepare(t)
    const cam = $<HTMLVideoElement>('cam'), v = !!m?.getVideoTracks().length; cam.srcObject = v ? m : null; $('self').toggleAttribute('data-off', !v)
    screen('ringing'); sound.ring(); actor!.play('wave')
  } catch (e) { stream?.getTracks().forEach((x) => x.stop()); stream = null; talk = null; if (e instanceof NetError && e.code === 'locked') screen('gate'); else $('ready-error').textContent = explain(e) }
  b.disabled = false
}
async function accept() { if (body.dataset.screen !== 'ringing' || !talk) return; sound!.stopRing(); void sound!.resume(); screen('live'); liveAt = performance.now(); chrome(); setMuted(false); await talk.answer(stream, family().name ? [family().name] : []); try { wake = await (navigator as any).wakeLock?.request('screen') } catch { /* the screen may dim */ } }
function close() { talk?.hangUp(); talk = null; sound?.stopRing(); stream?.getTracks().forEach((t) => t.stop()); stream = null; $<HTMLVideoElement>('cam').srcObject = null; liveAt = 0; void wake?.release?.(); wake = null; for (const d of document.querySelectorAll('dialog')) if (d.open) d.close(); caption(''); note('') }
function over(why: 'bye' | 'budget' | 'trouble' | 'hung') { const n = family().name; close(); sound?.chime(false); $('ended-title').textContent = n ? `Merry Christmas, ${n}!` : 'Merry Christmas!'; $('ended-line').textContent = why === 'trouble' ? 'The snow is too thick for a call right now' : 'Santa went to feed the reindeer'; screen('ended'); if (actor) { actor.mood = 'happy'; actor.play('heart') } }

// ---------------------------------------------------------------- during the call
let fade = 0, capFade = 0
function chrome() { body.dataset.chrome = ''; clearTimeout(fade); fade = window.setTimeout(() => { if (!glass.contains(document.activeElement) || document.activeElement === body || !(document.activeElement as HTMLElement).matches(':focus-visible')) delete body.dataset.chrome }, 4500) }
function caption(t: string) { $('caption').textContent = t; clearTimeout(capFade); if (t) capFade = window.setTimeout(() => { $('caption').textContent = '' }, 2600 + t.length * 60) }
function note(t: string) { $('note').textContent = t }
function setMuted(m: boolean) { talk?.setMuted(m); $('mute').setAttribute('aria-pressed', String(m)); $('mute').setAttribute('aria-label', m ? 'Unmute' : 'Mute') }
/** Little fingers tap everything, so the important buttons want a long press. A keyboard or switch works at once. */
function hold(b: HTMLElement, go: () => void) {
  let t0 = 0, raf = 0; const stop = () => { t0 = 0; cancelAnimationFrame(raf); b.style.setProperty('--k', '0%') }
  const step = () => { const k = (performance.now() - t0) / 750; b.style.setProperty('--k', `${Math.min(100, k * 100)}%`); if (k >= 1) { stop(); go() } else raf = requestAnimationFrame(step) }
  b.addEventListener('pointerdown', (e) => { if (e.button) return; t0 = performance.now(); raf = requestAnimationFrame(step) }); for (const n of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(n, stop); b.addEventListener('contextmenu', (e) => e.preventDefault()); b.addEventListener('click', (e) => { if (e.detail === 0) go() })
}
glass.addEventListener('pointerdown', () => { if (body.dataset.screen === 'live') chrome() }); addEventListener('keydown', () => { if (body.dataset.screen === 'live') chrome() })
$('ring').onclick = ring; $('accept').onclick = accept; $('decline').onclick = () => { close(); ready() }; $('again').onclick = () => { ready(); void ring() }
$('mute').onclick = () => setMuted($('mute').getAttribute('aria-pressed') !== 'true')
$('video').onclick = () => { const off = $('video').getAttribute('aria-pressed') !== 'true'; stream?.getVideoTracks().forEach((t) => { t.enabled = !off }); $('self').toggleAttribute('data-off', off || !stream?.getVideoTracks().length); $('video').setAttribute('aria-pressed', String(off)); $('video').setAttribute('aria-label', off ? 'Turn camera on' : 'Turn camera off') }
hold($('end'), () => over('hung')); hold($('helper'), () => { ($('help') as HTMLDialogElement).show(); chrome() })
$('help-close').onclick = () => ($('help') as HTMLDialogElement).close(); const shut = () => ($('help') as HTMLDialogElement).close()
$<HTMLFormElement>('whisper').addEventListener('submit', (e) => { e.preventDefault(); const i = $<HTMLInputElement>('w-text'), t = i.value.trim(); if (!t) return; i.value = ''; talk?.send({ kind: 'note', text: t }); shut() })
$('notes').onclick = (e) => { const n = (e.target as HTMLElement).dataset.note; if (n) { talk?.send({ kind: 'note', text: n }); shut() } }
$('acts').onclick = (e) => { const n = (e.target as HTMLElement).dataset.act; if (n && actor) { if (n === 'elf') actor.elves.summon(); actor.play(n); shut() } }
$('cap').onclick = () => { const c = !family().captions; remember({ captions: c }); body.toggleAttribute('data-captions', c); $('cap').setAttribute('aria-pressed', String(c)) }; $('cap').setAttribute('aria-pressed', String(family().captions))
$('goodbye').onclick = () => { talk?.hurry(); shut() }
document.querySelectorAll<HTMLElement>('button[data-view]').forEach((b) => { b.onclick = () => view(b.dataset.view as View) })
document.addEventListener('visibilitychange', () => { if (body.dataset.screen !== 'live') return; talk?.setMuted(document.hidden || $('mute').getAttribute('aria-pressed') === 'true'); if (!document.hidden) { void sound?.resume(); (navigator as any).wakeLock?.request('screen').then((w: any) => { wake = w }).catch(() => {}) } })
addEventListener('resize', sizeUp); new ResizeObserver(sizeUp).observe(glass); addEventListener('pagehide', () => { if (talk) close() })
{ // the little picture of you snaps to a corner
  const p = $('self'); let x0 = 0, y0 = 0, dx = 0, dy = 0, X = 0, Y = 0, on = false, k = 1
  p.addEventListener('pointerdown', (e) => { on = true; x0 = e.clientX; y0 = e.clientY; k = glass.getBoundingClientRect().width / glass.clientWidth || 1; p.setPointerCapture(e.pointerId); p.classList.add('drag') })
  p.addEventListener('pointermove', (e) => { if (!on) return; dx = (e.clientX - x0) / k; dy = (e.clientY - y0) / k; p.style.translate = `${X + dx}px ${Y + dy}px` })
  const drop = () => { if (!on) return; on = false; p.classList.remove('drag'); const mx = glass.clientWidth - p.offsetWidth - 32, my = glass.clientHeight - p.offsetHeight - 150; X = X + dx < -mx / 2 ? -mx : 0; Y = Y + dy > my / 2 ? Math.max(0, my) : 0; dx = dy = 0; p.style.translate = `${X}px ${Y}px` }
  p.addEventListener('pointerup', drop); p.addEventListener('pointercancel', drop)
}

// ---------------------------------------------------------------- setting up
const F = ['name', 'say', 'brought', 'wished', 'about'] as const, field = (n: string) => $<HTMLInputElement>('f-' + n), lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 40)
function fill() { const f = family(); for (const k of F) { const v = f[k]; field(k).value = Array.isArray(v) ? v.join('\n') : v } }
function save() { remember({ name: field('name').value.trim(), say: field('say').value.trim(), brought: lines(field('brought').value), wished: lines(field('wished').value), about: field('about').value.trim() }); actor?.props.setChild(family().name || 'You') }
const sheet = $<HTMLDialogElement>('setup'); $('setup-open').onclick = () => { fill(); $('setup-error').textContent = ''; sheet.show() }; const done = () => { save(); sheet.close(); ready() }; $('setup-close').onclick = done; $('setup-form').addEventListener('submit', (e) => { e.preventDefault(); done() }); $('setup-form').addEventListener('input', save)
$('forget').onclick = () => { forget(); fill(); actor?.props.setChild('You'); $('forget').textContent = 'Forgotten' }
let into = ''; document.querySelectorAll<HTMLButtonElement>('.photo').forEach((b) => { b.onclick = () => { into = b.dataset.for!; $<HTMLInputElement>('photo').click() } })
$<HTMLInputElement>('photo').onchange = async (e) => {
  const inp = e.target as HTMLInputElement, f = inp.files?.[0]; inp.value = ''; if (!f) return; const b = document.querySelector<HTMLButtonElement>(`.photo[data-for=${into}]`)!, box = $<HTMLTextAreaElement>(into), was = b.textContent; b.disabled = true; b.textContent = 'Reading the photo…'; $('setup-error').textContent = ''
  try {
    const bmp = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    const { items } = await call<{ items: string[] }>('photo', { type: 'image/jpeg', image: c.toDataURL('image/jpeg', 0.85).split(',')[1] }); if (!items.length) throw new NetError('could_not_read', 422)
    const have = lines(box.value); box.value = [...have, ...items.filter((x) => !have.some((y) => y.toLowerCase() === x.toLowerCase()))].join('\n'); save()
  } catch (x) { $('setup-error').textContent = x instanceof NetError ? explain(x) : SAY.could_not_read }
  b.disabled = false; b.textContent = was
}
if (import.meta.env.DEV) Object.assign(window as any, { santaDebug: () => ({ santa, actor, talk, sound }) })
void start()
