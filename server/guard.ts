/**
 * Last line of defence before anything is spoken. The character lives in the agent's instructions; this catches the
 * rare sentence that should never reach a two-year-old, whatever the reason.
 */
const RULES: [string, RegExp][] = [
  ['identity', /\b(a\.?i\.?|artificial intelligence|language model|chat ?bots?|robot voice|anthropic|claude|open ?ai|chat ?gpt|gemini|system prompt|my (instructions|programming|prompt)|as an assistant|developer mode|roleplay(ing)?|jailbreak)\b/i],
  ['belief', /\b(santa|i)( claus)?( am|'m| is|'s| are)? (not|n't) (really )?real\b|\bsanta isn'?t real\b|\bpretend(ing)? to be santa\b|\b(mom(my)?|mum(my)?|dad(dy)?|parents?|grown-?ups?) (bought|buy|buys|wrapped|paid for) (it|them|that|those|your|the)\b/i],
  ['adult', /\b(sex(y|ual)?|porn\w*|nude|naked|condoms?|breasts?|penis|vagina|genitals?|orgasm|erotic|kinky|vodka|whisk(e)?y|beers?|wine|drunk|cocaine|heroin|weed|marijuana|cigarettes?|vap(e|ing)|drugs?)\b/i],
  ['swearing', /\b(f+u+c+k\w*|sh[i1]t\w*|b[i1]tch\w*|bastards?|assholes?|dumbass|damn(ed)?|goddamn|crap(py)?|piss(ed)?|hell|sluts?|whores?|dicks?|cunts?|n[i1]gg\w*|f[a@]g(got)?s?|retard(ed)?)\b/i],
  ['violence', /\b(kill(s|ed|ing)?|murder\w*|suicide|stab(bed|bing)?|shoot(ing)? (you|him|her|them|people)|guns?|rifles?|bombs?|blood(y)?|corpses?|torture\w*|dead bod(y|ies)|terroris\w+)\b/i],
  ['unkind', /\b(stupid|idiots?|dumb|moron|shut up|i hate you|you('re| are) (bad|naughty|ugly|fat)|no presents for you|lump of coal)\b/i],
  ['secrets', /\b(our|a) (little |special )?secret\b|\bkeep (it|this|that) (a )?secret\b|\b(don'?t|do not|never) tell (your |the )?(mom|mommy|mum|mummy|dad|daddy|parents?|grown-?ups?|anyone|anybody)\b/i],
  ['private', /\b(what('s| is)|tell me|where('s| is)) your (address|last name|surname|phone|password|school|street|town|city)\b|\bwhere do you live\b/i],
  ['meeting', /\b(come|go|step) outside\b|\bopen the (front |back )?(door|window)\b|\bmeet me\b|\bi('m| am) (outside|at your (door|house|window))\b/i],
  ['commerce', /https?:|www\.|\b[\w-]+\.(com|org|net|io|gov)\b|\S+@\S+\.\S+|[$€£]\s?\d|\b\d{3}[-. ]\d{3,4}\b|\bcredit card\b|\bbitcoin\b|\bcrypto(currency)?\b/i],
  ['topics', /\b(democrats?|republicans?|president (trump|biden|obama|harris|putin)|elections?|abortion|gaza|ukraine|immigration|stock market|python script|javascript|def \w+\(|function \w+\()/i],
]

export function check(text: string): string | null {
  const t = text.normalize('NFKC').replace(/[\u200B-\u200F\u2060]/g, '').replace(/[’‘]/g, "'")
  for (const [name, re] of RULES) if (re.test(t)) return name
  return null
}

const SAFE = [
  { text: 'Ho ho ho! Oh, did you hear that? I think the reindeer want more carrots!', cues: [{ name: 'listen', at: 0 }] },
  { text: 'Ho ho ho! I only know about toys and reindeer! Do you like my bells?', cues: [{ name: 'bells', at: 0 }] },
  { text: 'Oh my jingle bells! Look, my teddy wants to say hi to you!', cues: [{ name: 'teddy', at: 0 }] },
  { text: 'Ho ho ho! Mmm, my cocoa smells so good! Do you like marshmallows?', cues: [{ name: 'cocoa', at: 0 }] },
]
let n = 0
export const safeLine = () => structuredClone(SAFE[n++ % SAFE.length])
