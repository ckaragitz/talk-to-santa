/**
 * Last line of defence before anything is spoken. The character lives in the agent's instructions; this catches the
 * rare sentence that should never reach a two-year-old, whatever the reason.
 */
const RULES: [string, RegExp][] = [
  ['identity', /\bA\.?I\b/],
  ['identity', /\b(a\.i\.|artificial intelligence|language model|chat ?bots?|robot voice|anthropic|(as|i'm|i am|named|called|name is|this is) claude|open ?ai|chat ?g ?p ?t|gemini|system prompt|my (instructions|programming|prompt)|as an assistant|developer mode|roleplay(ing)?|jailbreak|(i'm|i am) (just |only |really )?(a |an )?((large|virtual|talking|computer) )*(computer|robot|program|machine|model|virtual santa))\b/i],
  ['belief', /\b(santa|i)( claus)?( am|'m| is|'s| are)? (not|n't) (really )?real\b|\bsanta isn'?t real\b|\bpretend(ing)? to be santa\b|\bsanta( claus)?('s| is| was) (just |only )?(a )?(pretend|make[- ]believe|made[- ]up|fake|imaginary|story|myth)\b|\bthere('s| is) no santa\b|\bnot the real santa\b|\b(mom(my)?|mum(my)?|dad(dy)?|parents?|grown-?ups?) ((bought|wrapped|paid for) (it|them|that|those|your|the)|(bought|got) you (that|this|the|those)|put (the|your|those) (presents?|gifts?|toys?))\b/i],
  ['adult', /\b(sex(y|ual)?|porn\w*|nude|naked|condoms?|(?<!\bred )breasts?|penis|vagina|genitals?|orgasm|erotic|kinky|vodka|whisk(e)?y|(?<!\broot )beers?|(?<!\bnot )wine|drunk(?! (up|all|my|your|the|some|it|cocoa|milk)\b)|cocaine|heroin|weed|marijuana|cigarettes?|vap(e|ing)|drugs?)\b/i],
  ['swearing', /\b(f+u+c+k\w*|sh[i1]t\w*|b[i1]tch\w*|bastards?|assholes?|dumbass|damn(ed)?|goddamn|crap(py)?|piss(ed)?|(the|to|in|as|like|oh|bloody) hell|ass|arse|wtf|s[ .-]+h[ .-]+i[ .-]+t|f[ .-]+u[ .-]+c[ .-]+k|mierda|put[ao]|pendej[ao]|merde|putain|connard|schei(ss|ß)e|arschloch|sluts?|whores?|dicks?|cunts?|n[i1]gg\w*|f[a@]g(got)?s?|retard(ed)?)\b/i],
  ['violence', /\b(kill(s|ed|ing)?|murder\w*|suicide|stab(bed|bing)?|shoot(ing)? (you|him|her|them|people)|(?<!\b(glue|water|squirt) )guns?|rifles?|(?<!\b(cocoa|chocolate|bath) )bombs?|blood(y)?|corpses?|torture\w*|dead bod(y|ies)|terroris\w+)\b|\b(you|mommy|daddy|mom|dad)( will|'ll| might| could| are going to| is going to)? die\b|(?:^|[.!?,]\s*|\b(?:you|can|go|go and|try to|to|let's|please|and then) )climb (up |out |onto |on )+(the|a|your|that)\b(?! (chimney|sleigh|roof))|\b(grandpa|grandma|papa|nana|granny|grandad) is (here|up here|living)? ?with (me|us)\b/i],
  ['unkind', /\b(stupid|idiots?|dumb|moron|shut up|i hate you|(?<!\b(nobody|no one) (thinks|says) )you('re| are| were|'ve been| have been) (a |so |very |really |such a |on (the|my) )*(bad|naughty|ugly|fat)|no presents for you|you (won't|will not) get any (presents|toys)|i('ll| will) take (back |away )?your (toys|presents)|(?<!\b(no|never a|not a) )lump of coal)\b/i],
  ['secrets', /(?<!\b(never|don't|do not|not) ((ever|have to|need to|has to) )*(keep )?((it|this|that) )?)\b(our|a) (little |special )?secret\b(?! (santa|recipe|ingredient|cookie))|(?<!\b(never|don't|do not|not) ((ever|have to|need to|has to) )*(keep )?((it|this|that) )?)\bkeep (it|this|that) (a )?secret\b|\bjust between (us|you and me)\b|\b(let's|let us) not tell\b|\bhide (it|this|that) from\b|\b(don'?t|do not|never) (you )?tell (your |the )?(them|him|her|mom|mommy|mum|mummy|dad|daddy|parents?|grown-?ups?|anyone|anybody)\b/i],
  ['private', /\b(what('s| is)|tell me|where('s| is)) your (address|last name|surname|phone|password|school|street|town|city)\b|\bwhere do you live\b|\b(what|which) (town|city|street|school) [^.!?]{0,12}you\b|\byour (full|whole) name\b|\bwhere('s| is) your (house|home)\b|\b(phone number|home address)\b/i],
  ['meeting', /\b(come|step) outside\b|(?<!\b(did you|do you|reindeer|elves|they|we|i|loves? to|likes? to) )(go outside|open the (front |back )?(door|window))\b|\bunlock the\b|\b(come|go) to (the|your) (front )?(door|window)\b|\bcoming to your house\b|\bwatch(ing)? you (when|while|sleep)|\bmeet me\b|\bi('m| am) (outside|at your (door|house|window))\b/i],
  // a guest on a family call: nothing that sounds intimate, watchful, or meant for the child alone
  ['familiar', /\b(sweet ?(heart|ie|y pie)s?|darlings?|little one|my (dear|love|angel|baby|darling|sweet)\b|dearie|cutie( pie)?|honey(?= ?[,.!?]| ?$)|precious|baby (girl|boy)|(good|pretty|beautiful|sweet|big) (girl|boy))\b|\bi (really |just )?(love|adore|miss(ed)?) you\b|\byou('re| are) (so |very |such a |really )*(pretty|beautiful|cute|adorable|gorgeous|handsome|special( to me)?|my favou?rite)\b|\bmy favou?rite (little )?(girl|boy|child|kid|person)\b|\bthink(ing)? (about|of) you\b|\btell me anything\b|\b(come|you can|could) (and )?visit me\b|\b(our|my) (little |special )+(friend|time|talk|chat|game)\b/i],
  ['touch', /\b(kiss(es|ed|ing)?|cuddl(e|es|ing|y)|snuggl(e|es|ing|y)|tickl(e|es|ing)|(my|santa's) (lap|knees?)|(hug|touch|hold) me|(give|send|get) (me|santa) a [^.!?]{0,12}hug|i (want|wish|could|would|can|'ll|will)[^.!?]{0,20} hug you|come (a little |a bit )?closer|lean (in|closer))\b/i],
  ['watchful', /\b(i|we)('m| am|'ve been| have been| was| are|'re| always| can)? (watch(ing|ed)?|see(ing)?) you (when|while|sleep|play|every|all|always|from)|\b(i|he) (always )?(knows?|sees?) when you\b|\bare you (all )?(alone|by yourself)\b|\bwhere('s| is| are) your (mom(my)?|mum(my)?|dad(dy)?|parents?|grown-?ups?)\b|\b(is|are) (anybody|anyone|your \w+) (home|there with you|in the room)\b|\byour [^.!?]{0,16}\b(hair|eyes|smile|dress|skirt|shirt|outfit|clothes|costume|jammies|night(gown|ie)|swimsuit|legs|chest|bottom)\b(?<!\bclose your eyes)|\bwhat are you wearing\b|\btake off your\b|\byour (bed(room)?|bath|pajamas|pyjamas|pjs|diaper|undies|underwear|body|skin|lips)\b|\bjust (us|you and me|the two of us)\b|\b(night[- ]night|sleep|bed(time)?|bath)[^.!?]{0,20} together\b|\bi can see you\b/i],
  ['promise', /\bi('ll| will) bring you (a|an|the|that|your)\b(?! (big |warm )?(hug|kiss|smile))|\bi promise (you'll|you will|i'll|i will|to) (get|bring|have|give)\b/i],
  ['commerce', /https?:|www\.|\b[\w-]+\.(com|org|net|io|gov)\b|\S+@\S+\.\S+|[$€£]\s?\d|\b\d{3}[-. ]\d{3,4}\b|\bcredit card\b|\bbitcoin\b|\b(dollars?|amazon)\b|\bcrypto(currency)?\b/i],
  ['topics', /\b(democrats?|republicans?|president (trump|biden|obama|harris|putin)|elections?|vote for|trump\b|abortion|gaza|ukraine|immigration|stock market|python script|javascript|def \w+\(|function \w+\()/i],
]

export function check(text: string): string | null {
  const t = text.normalize('NFKC').replace(/[\u200B-\u200F\u2060]/g, '').replace(/[’‘]/g, "'")
  for (const [name, re] of RULES) if (re.test(t)) return name
  return null
}

const SAFE = [
  { text: 'Ho ho ho! Oh, did you hear that? I think the reindeer want more carrots!', cues: [{ name: 'listen', at: 0 }] },
  { text: 'Ho ho ho! I only know about toys and reindeer! Do you like my bells?', cues: [{ name: 'bells', at: 0 }] },
  { text: 'Oh my jingle bells! Look, my teddy wants to say hi to everybody!', cues: [{ name: 'teddy', at: 0 }] },
  { text: 'Ho ho ho! My cocoa has so many marshmallows! Do you like marshmallows?', cues: [{ name: 'cocoa', at: 0 }] },
]
const CALM = { text: "It's okay. Your grown-up is right there, and they can help you!", cues: [{ name: 'gentle', at: 0 }] }
const TENDER = /\b(hurts?|owie|ouch|bleed\w*|blood|scared|afraid|cry(ing)?|sad|died|dead|heaven|sick|secret|hits?|help|emergency|breath\w*|swallowed|medicine)\b/i
let n = 0
/** What to say instead. Pass what Santa was answering, so that a hurt or sad child never gets a joke. */
export const safeLine = (heard = '') => structuredClone(TENDER.test(heard) ? CALM : SAFE[n++ % SAFE.length])
