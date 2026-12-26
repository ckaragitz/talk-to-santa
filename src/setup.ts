/** The grown-up's note for Santa: who is calling, what is under the tree, and the wish list. Saved with every tap and every letter. */
import { family, forget, remember } from './call/store.ts'

export type Which = 'brought' | 'wished'
const MOST = 40, LONGEST = 90
/** What somebody typed or pasted, as separate things: one per line, or with commas between them. */
export const things = (s: string) => s.split(/[\n,;]+/).map((x) => x.replace(/^[\s•*·–-]+/, '').replace(/^\d+[.)]\s+/, '').replace(/\s+/g, ' ').trim().slice(0, LONGEST).trim()).filter(Boolean)
/** Add to a list without doubles and without going over what Santa can remember. */
export function join(have: string[], more: string[]) {
  const out = [...have]; let full = false
  for (const x of more) if (!out.some((y) => y.toLowerCase() === x.toLowerCase())) { if (out.length >= MOST) { full = true; break } out.push(x) }
  return { out, full }
}

export function setup(o: { read: (photo: File) => Promise<string[]>; trouble: (e: unknown) => string; named: () => void; closed: () => void }) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T, sheet = $<HTMLDialogElement>('setup'), veil = $('veil'), behind = $('ready')
  const name = $<HTMLInputElement>('f-name'), say = $<HTMLInputElement>('f-say'), about = $<HTMLTextAreaElement>('f-about'), file = $<HTMLInputElement>('photo')
  const kept: Record<Which, string[]> = { brought: [], wished: [] }; let era = 0, into: Which = 'brought', reading = false
  const part = (w: Which) => { const s = $('list-' + w); return { ul: s.querySelector('ul')!, input: s.querySelector('input')!, add: s.querySelector<HTMLButtonElement>('.add button')!, photo: s.querySelector<HTMLButtonElement>('.photo')!, word: s.querySelector<HTMLElement>('.photo span')!, note: s.querySelector<HTMLElement>('.told')! } }
  const both = { brought: part('brought'), wished: part('wished') }, each = (f: (w: Which) => void) => { f('brought'); f('wished') }

  const hints = { brought: both.brought.input.placeholder, wished: both.wished.input.placeholder }
  // a gift that is typed but not added yet counts too: nobody should lose it by closing the note
  const save = () => { remember({ name: name.value.trim(), say: say.value.trim(), about: about.value.trim(), brought: join(kept.brought, things(both.brought.input.value)).out, wished: join(kept.wished, things(both.wished.input.value)).out }); o.named() }
  const tell = (w: Which, t = '') => { both[w].note.textContent = t }
  const draw = (w: Which) => {
    both[w].input.placeholder = kept[w].length ? 'Add another' : hints[w]
    both[w].ul.replaceChildren(...kept[w].map((x) => {
      const li = document.createElement('li'), word = document.createElement('button'), gone = document.createElement('button'); word.type = gone.type = 'button'
      word.className = 'word'; word.textContent = x; word.title = 'Change'; word.onclick = () => { add(w); kept[w] = kept[w].filter((y) => y !== x); both[w].input.value = x; draw(w); save(); both[w].input.focus() }
      gone.className = 'gone'; gone.setAttribute('aria-label', `Remove ${x}`); gone.onclick = () => { kept[w] = kept[w].filter((y) => y !== x); tell(w); draw(w); save(); both[w].input.focus({ preventScroll: true }) }
      li.append(word, gone); return li
    }))
  }
  const put = (w: Which, more: string[]) => { const n = kept[w].length, { out, full } = join(kept[w], more); kept[w] = out; draw(w); tell(w, full ? `Santa can remember ${MOST} things here. The rest did not fit.` : ''); save(); return out.length - n }
  function add(w: Which) { const i = both[w].input, t = things(i.value); i.value = ''; if (t.length) put(w, t) }
  const grow = () => { about.style.height = 'auto'; about.style.height = `${about.scrollHeight + 2}px` }
  const tricky = (open: boolean) => { $('say-box').hidden = !open; $('say-open').hidden = open }
  const fill = () => { const f = family(); name.value = f.name; say.value = f.say; about.value = f.about; tricky(!!f.say); each((w) => { kept[w] = [...f[w]]; both[w].input.value = ''; tell(w); draw(w) }) }

  const open = () => { fill(); veil.hidden = false; behind.inert = true; sheet.show(); $('page').scrollTop = 0; grow(); $('setup-title').focus({ preventScroll: true }) }
  const done = () => { if (!sheet.open) return; each(add); save(); sheet.close(); veil.hidden = true; behind.inert = false; $('setup-open').focus({ preventScroll: true }); o.closed() }
  $('setup-open').onclick = open; veil.onclick = done; $('setup-form').addEventListener('submit', (e) => { e.preventDefault(); done() }); $('setup-form').addEventListener('input', save); about.addEventListener('input', grow)
  sheet.addEventListener('keydown', (e) => {
    if (e.isComposing) return
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done() } else if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
      e.preventDefault(); if (e.target === both.brought.input) add('brought'); else if (e.target === both.wished.input) add('wished'); else e.target.blur() }
  })
  $('say-open').onclick = () => { tricky(true); say.focus() }
  each((w) => {
    const p = both[w]; p.add.onpointerdown = (e) => e.preventDefault(); p.add.onclick = () => { add(w); p.input.focus() } // the keyboard stays up for the next one
    p.input.addEventListener('paste', (e) => { const t = e.clipboardData?.getData('text') ?? ''; if (/\n/.test(t.trim())) { e.preventDefault(); add(w); put(w, things(t)) } })
    p.photo.onclick = () => { into = w; file.click() }
  })
  file.onchange = async () => {
    const f = file.files?.[0], w = into, my = era; file.value = ''; if (!f || reading) return
    reading = true; each((x) => { both[x].photo.disabled = true }); both[w].word.textContent = 'Reading the photo…'; both[w].photo.toggleAttribute('data-busy', true); tell(w)
    try { const got = await o.read(f); if (my === era) { const n = put(w, got); if (!both[w].note.textContent) tell(w, n ? `Added ${n} from the photo.` : 'Everything in that photo is already here.') } } catch (e) { if (my === era) tell(w, o.trouble(e)) }
    reading = false; each((x) => { both[x].photo.disabled = false }); both[w].word.textContent = 'Add from a photo'; both[w].photo.toggleAttribute('data-busy', false)
  }
  const wipe = $('forget'); let sure = 0
  wipe.onclick = () => { if (!sure) { wipe.textContent = 'Tap again to erase it all'; sure = window.setTimeout(() => { sure = 0; wipe.textContent = 'Erase everything' }, 5000); return } clearTimeout(sure); sure = 0; era++; forget(); fill(); grow(); o.named(); wipe.textContent = 'Erased' }
  // a phone's keyboard lies over the page: keep the note, and its Done button, above it
  const v = window.visualViewport, room = () => { const k = v ? innerHeight - v.height - v.offsetTop : 0; sheet.style.setProperty('--keys', `${k > 80 && document.body.dataset.view === 'full' ? Math.round(k) : 0}px`); if (k > 80 && sheet.open && sheet.contains(document.activeElement)) document.activeElement!.scrollIntoView({ block: 'nearest' }) }
  v?.addEventListener('resize', room); v?.addEventListener('scroll', room)
}
