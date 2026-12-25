/** Words that call for a calm voice and no jokes. Used by the server and by the app, which must not play a merry sound after them. */
/** Someone may be in danger right now. */
export const EMERGENCY = /\b(chok(e|es|ing)|not breathing|can('t|not) breathe|isn't breathing|stopped breathing|unconscious|(not|won't) wak(e|ing)|passed out|collapsed|seizure|ambulance|emergency|(there is|there's|lots of|so much) (a )?(blood|fire|smoke)|swallowed|overdose|heart attack)\b/i
/** The child may be telling that somebody hurts them. */
export const DISCLOSURE = /\b((he|she|they|daddy|mommy|dad|mom|grand(pa|ma)|uncle|aunt(ie)?|brother|sister|man|(?!(?:i|it|that|this|and|my|so)\b)\w+) (hits?|hurts?|touch(es|ed)?|kicks?|slaps?|beats?|locks?|scares?) (me|my)|keep (it )?a secret|(told|tells) me not to tell|private parts?|makes? me (touch|kiss)|be(ing)? mean to me)\b/i
/** Hurt, sad or frightened. */
export const TENDER = /\b(hurts?|hurting|owie|ouch|boo ?boo|bleed\w*|blood|scar(ed|y)|afraid|cry(ing)?|sad|died|dead|heaven|sick|throw(ing)? up|threw up|tummy ache|fever|secret|hits?|fell|fall (down|off)|bump(ed)?|burn(ed|t)?|stuck|monster|ghost|dark|nightmare|bad dream|lonely|alone|lost|mean|miss(es)? (my |mommy|daddy|grand)|emergency|breath\w*|chok\w*|swallowed|medicine|duele|miedo|triste|peur|mal|aua|angst|traurig)\b/i
/** Is this a moment for calm? */
export const tender = (heard = '') => EMERGENCY.test(heard) || DISCLOSURE.test(heard) || TENDER.test(heard)

/** The child may be on their own now. This is never left to the mood of the moment: he always sends them to their grown-up. */
const WHO = "(?:mom(?:my|ma)?|mum(?:my)?|mama|dad(?:dy|a)?|papa|grand(?:ma|pa|mother|father)|gran(?:ny)?|nana|every(?:body|one)|they|she|he|my (?:parents|sister|brother|aunt(?:ie)?|uncle))"
export const ALONE = new RegExp(`\\b${WHO}(?:'s| is| are| has| have|'re)? (?:all )?(?:just )?(?:went|gone|goed|go|going|left|leaving|walked|ran)\\b(?: (?:up|down|out|in|over))?(?:$|[.!?,]| (?:upstairs|downstairs|up ?stairs|outside|away|out|bye ?bye|potty|to (?:the |his |her )?(?:bathroom|kitchen|potty|toilet|garage|store|shop|car|shower|basement|bedroom|room|work|door)|in (?:the |his |her )?(?:shower|bathroom|kitchen|garage|other room)|for a (?:minute|second|moment|bit)))|\\b${WHO}(?:'s| is| are|'re) (?:upstairs|downstairs|outside|away|not here|in (?:the |his |her )?(?:shower|bathroom|kitchen|garage|other room))\\b|\\b(?:i'm|i am|im|we're|we are|me) (?:all )?(?:alone|by (?:myself|my self|ourselves))\\b|\\b(?:nobody|no one|no body)(?:'s| is)? (?:here|home)\\b|\\bwhere(?:'s| is| did)? (?:my )?${WHO}\\b`, 'i')
