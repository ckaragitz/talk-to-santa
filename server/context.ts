import { ALONE } from './tender.ts'
import { cleanName } from './stage.ts'

export interface Child { name?: string; say?: string; age?: string; wished?: string[]; brought?: string[]; about?: string }

/** Make outside text inert: no tags, no brackets, no control characters, bounded length. */
export const plain = (s: unknown, max = 300) => String(s ?? '').normalize('NFKC').replace(/[<>[\]{}]/g, ' ').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
const items = (v: unknown) => (Array.isArray(v) ? v : []).slice(0, 40).map((x) => plain(x, 90).replace(/["“”;]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean)
const quoted = (a: string[]) => a.map((x) => `"${x}"`).join(', ')

export function readChild(v: any): Child {
  return { name: cleanName(v?.name), say: plain(v?.say, 40), age: plain(v?.age, 12), wished: items(v?.wished), brought: items(v?.brought), about: plain(v?.about, 500) }
}

/** Where Santa is and what he is doing, from the child's own clock. */
export function now(tz: unknown, date = new Date()) {
  let zone = 'UTC'; try { zone = new Intl.DateTimeFormat('en-US', { timeZone: String(tz).slice(0, 60) }).resolvedOptions().timeZone } catch { /* keep UTC */ }
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', hourCycle: 'h23' }).formatToParts(date).map((x) => [x.type, x.value]))
  const h = Number(p.hour), d = Number(p.day), part = h < 5 ? 'the middle of the night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 20 ? 'evening' : 'bedtime'
  const dec = p.month === 'December', after = dec ? d - 25 : p.month === 'January' ? d + 6 : 99, where = dec && d === 25 ? 'It is Christmas Day. Santa flew all night, delivered everything, and is now home at the North Pole by the fire.'
    : dec && d === 24 ? 'It is Christmas Eve. Santa is at the North Pole getting the sleigh ready to fly tonight, once children are asleep.'
    : dec && d < 24 ? `Christmas is in ${25 - d} sleep${25 - d === 1 ? '' : 's'}. Santa is at the North Pole, busy in the workshop.`
    : after <= 12 ? `Christmas Day was ${after === 1 ? 'yesterday' : `${after} days ago`}, and it is still Christmas time. Santa delivered everything on the night before Christmas Day. Now he is home at the North Pole, resting by the fire with his feet up and still full of Christmas, and he would love to hear about the new toys.`
    : 'Christmas is a long way off. Santa is home at the North Pole with the reindeer, dreaming up toys for next Christmas, and as jolly as ever.'
  return `${p.weekday}, ${p.month} ${p.day}, ${part} where the child is. ${where}`
}

export function opening(c: Child, tz: unknown, laughed = false, date?: Date) {
  const s = [
    c.name ? `Child's first name: ${c.name}${c.say ? ` (say it like: ${c.say})` : ''}` : 'Child\'s name: not known yet. Ask who is calling.',
    c.age && `Age: ${c.age}`,
    c.brought?.length ? `Santa already delivered: ${quoted(c.brought)}` : 'Santa already delivered: not told. Do not invent anything.',
    c.wished?.length && `Wished for (do not promise): ${quoted(c.wished)}`,
    c.about && `From the grown-up: ${c.about}`,
  ].filter(Boolean)
  return `<now>${now(tz, date)}</now>\n<setup>\n${s.join('\n')}\n</setup>\n<note>The video call has just connected. Say hello first. Be cheerful and quick, because they cannot wait to talk to you: one short hello to everybody, then one short question, and nothing else.${laughed ? ' You are already laughing "Ho ho ho!" as the picture comes on, so do not begin with it.' : ''}</note>`
}

const ALONE_NOTE = `\n<note>A grown-up may have left the room. Do not ask about it, do not play on, and do not ask to see anything. Say only this, in your own cheerful way: "Okay! Let's get your grown-up! [wave] Call them nice and loud!"</note>`

export type Heard = { kind: 'said' | 'babble' | 'quiet' | 'note' | 'ending'; text?: string }
export function turn(h: Heard): string {
  switch (h.kind) {
    case 'said': { const t = plain(h.text, 600); return t ? `<child_says>${t}</child_says>${ALONE.test(t.replace(/[’‘]/g, "'")) ? ALONE_NOTE : ''}` : turn({ kind: 'babble' }) }
    case 'babble': return '<child_says>(sounds without clear words: maybe babble, maybe laughing, maybe crying)</child_says>'
    case 'quiet': return '<quiet/>'
    case 'note': return `<note>${plain(h.text, 400)}</note>`
    case 'ending': return '<note>The call is ending now. Say a short, cheerful goodbye to the whole family.</note>'
  }
}
