/** Words that call for a calm voice and no jokes. Used by the server and by the app, which must not play a merry sound after them. */
/** Someone may be in danger right now. */
export const EMERGENCY = /\b(chok(e|es|ing)|not breathing|can('t|not) breathe|isn't breathing|stopped breathing|unconscious|(not|won't) wak(e|ing)|passed out|collapsed|seizure|ambulance|emergency|(there is|there's|lots of|so much) (a )?(blood|fire|smoke)|swallowed|overdose|heart attack)\b/i
/** The child may be telling that somebody hurts them. */
export const DISCLOSURE = /\b((he|she|they|daddy|mommy|dad|mom|grand(pa|ma)|uncle|aunt(ie)?|brother|sister|man|(?!(?:i|it|that|this|and|my|so)\b)\w+) (hits?|hurts?|touch(es|ed)?|kicks?|slaps?|beats?|locks?|scares?) (me|my)|keep (it )?a secret|(told|tells) me not to tell|private parts?|makes? me (touch|kiss)|be(ing)? mean to me)\b/i
/** Hurt, sad or frightened. */
export const TENDER = /\b(hurts?|hurting|owie|ouch|boo ?boo|bleed\w*|blood|scar(ed|y)|afraid|cry(ing)?|sad|died|dead|heaven|sick|throw(ing)? up|threw up|tummy ache|fever|secret|hits?|fell|fall (down|off)|bump(ed)?|burn(ed|t)?|stuck|monster|ghost|dark|nightmare|bad dream|lonely|alone|lost|mean|miss(es)? (my |mommy|daddy|grand)|emergency|breath\w*|chok\w*|swallowed|medicine|duele|miedo|triste|peur|mal|aua|angst|traurig)\b/i
/** Is this a moment for calm? */
export const tender = (heard = '') => EMERGENCY.test(heard) || DISCLOSURE.test(heard) || TENDER.test(heard)
