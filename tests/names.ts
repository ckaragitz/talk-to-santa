import { readFileSync } from 'node:fs'
/** Clip and mood names, read from the source so the test needs no graphics. */
const src = readFileSync(new URL('../src/santa/performance.ts', import.meta.url), 'utf8'), cut = (from: string) => { const a = src.indexOf(from); return src.slice(a, src.indexOf('\n}', a)) }
export const CLIPS_AND_MOODS = new Set([...(cut('const CLIPS') + cut('const MOODS')).matchAll(/^  ([a-z_]+): /gm)].map((m) => m[1]).concat([...cut('const MOODS').matchAll(/(?:^|[ ,{])([a-z]+): \{/gm)].map((m) => m[1])))
