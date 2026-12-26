/** Sounds that have the stage to themselves: Santa finishes his sentence, then they begin. The microphone may hear them too, so each says what that could sound like. */
export interface Show { file: string; heard: string; clip: string; caption?: string }
const animal = (file: string, heard: string): Show => ({ file, heard, clip: 'hark' })
export const SHOWS: Record<string, Show> = {
  carol: { file: 'elves', heard: 'jingle bells jingle bells jingle all the way oh what fun it is to ride in a one horse open sleigh hey', clip: 'carol', caption: '♪ Jingle bells, jingle bells, jingle all the way! ♪' },
  freeze_dance: { file: 'polka', heard: 'hey hey hey', clip: 'freeze_dance', caption: '♪ Dance! And when the music stops, freeze! ♪' },
  cow: animal('cow', 'moo moo moo'), pig: animal('pig', 'oink oink oink'), horse: animal('horse', 'neigh neigh neigh'), sheep: animal('sheep', 'baa baa baa'), duck: animal('duck', 'quack quack quack quack'), dog: animal('dog', 'woof woof woof'), cat: animal('cat', 'meow meow meow'), owl: animal('owl', 'hoo hoo hoo hoo'),
}
/** What Santa's mind is told when the dance is over. */
export const DANCED = 'The freeze dance has just finished. Cheer for everybody in one short, happy sentence, then ask if they want to do it again.'

/** The polka: 132 beats a minute, four to a bar. The dance goes through these parts of it (from, to, in seconds), and the music stops after each but the last. */
export const BEAT = 60 / 132
const bar = (n: number) => 0.03 + n * 4 * BEAT
export const DANCE = [[0, bar(3)], [bar(3), bar(6)], [bar(8), 22.4]] as const
/** When everybody has to stand still, counted from the start; a little different every time. */
export function halts(random = Math.random) {
  let t = 0; const out: [number, number][] = []
  for (const [a, b] of DANCE.slice(0, -1)) { t += b - a; const d = 2.4 + random() * 0.9; out.push([t, t + d]); t += d }
  return out
}
