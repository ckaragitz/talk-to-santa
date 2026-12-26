import * as THREE from 'three'
import type { HandPose } from './body.ts'
import { Elves } from './elves.ts'
import { aim, GRIPS, press, rot, type Grip, type Side } from './grips.ts'
import { DESK_Y, Props, type PropName } from './props.ts'
import type { Santa } from './santa.ts'
import { sample, type Mouth, type Shape } from './visemes.ts'

type V3 = [number, number, number]
/** A hand target authored for Santa's own left (+x); mirrored for the right. */
interface P { p: V3; d: V3; n: V3; c?: Curl; sp?: number; k?: number }
type Curl = 'open' | 'soft' | 'fist' | 'point' | 'thumb' | 'cup' | 'pinch' | 'flat' | 'relax'
const CURLS: Record<Curl, number[]> = { open: [0.05, 0.04, 0.03, 0.04, 0.06], flat: [0.1, 0.1, 0.1, 0.1, 0.12], soft: [0.2, 0.28, 0.32, 0.36, 0.4], relax: [0.25, 0.42, 0.5, 0.55, 0.58], fist: [0.8, 1.05, 1.1, 1.1, 1.1], point: [0.75, 0.05, 1.05, 1.1, 1.1], thumb: [-0.15, 1.05, 1.1, 1.1, 1.1], cup: [0.35, 0.62, 0.66, 0.7, 0.74], pinch: [0.62, 0.72, 0.8, 0.9, 0.95] }

const DESK: P = { p: [18.5, -45.2, 28], d: [-0.8, -0.1, 0.6], n: [-0.12, -0.97, -0.2], c: 'relax' }
const POSE = {
  desk: DESK, belly: { p: [15, -38.5, 31], d: [-0.93, 0.0, 0.3], n: [0.1, -0.25, -0.96], c: 'soft' }, wave: { p: [30, -20.5, 15.5], d: [0.1, 0.98, 0.12], n: [-0.14, -0.1, 0.98], c: 'open', sp: 1 }, open: { p: [33, -28, 27], d: [0.45, 0.32, 0.82], n: [-0.72, 0.5, 0.2], c: 'open', sp: 0.8 },
  jig: { p: [25, -23, 22], d: [0.12, 0.98, 0.12], n: [-0.14, -0.1, 0.98], c: 'open', sp: 1 }, up: { p: [18, -16, 27], d: [-0.08, 0.98, 0.12], n: [-0.55, 0, 0.83], c: 'point' }, boop: { p: [10, -15, 38], d: [-0.22, 0.12, 0.96], n: [-0.35, -0.93, 0.05], c: 'point' }, heart: { p: [10, -29, 24], d: [-0.95, 0.25, 0.05], n: [0.02, 0.05, -1], c: 'flat' }, heartOver: { p: [11, -33, 27], d: [-0.95, 0.25, 0.05], n: [0.02, 0.05, -1], c: 'flat' },
  cheek: { p: [14.2, -12.5, 13], d: [-0.12, 0.98, -0.1], n: [-0.86, -0.1, -0.48], c: 'flat' }, lips: { p: [6.4, -17.5, 21.5], d: [-0.42, 0.88, -0.2], n: [-0.72, -0.2, -0.65], c: 'point' }, kiss: { p: [8.5, -15, 21.5], d: [-0.8, 0.52, -0.3], n: [-0.25, 0.2, -0.95], c: 'flat' }, kissOut: { p: [15, -19, 38], d: [-0.12, 0.55, 0.83], n: [-0.1, 0.83, -0.55], c: 'open' },
  eyes: { p: [8.4, -9, 18.5], d: [-0.42, 0.9, -0.08], n: [-0.12, 0, -1], c: 'flat' }, beard: { p: [9.5, -19.5, 23.5], d: [-0.72, 0.62, -0.15], n: [-0.3, 0.1, -0.95], c: 'soft' }, clapA: { p: [13.5, -29, 30], d: [-0.05, 0.72, 0.68], n: [-1, -0.05, 0.02], c: 'flat' }, clapB: { p: [3.4, -28, 32], d: [-0.18, 0.55, 0.8], n: [-0.98, -0.1, -0.12], c: 'flat' },
  thumb: { p: [17, -22, 33], d: [-0.62, 0.05, 0.78], n: [-0.78, 0, -0.62], c: 'thumb' }, chat1: { p: [21, -34, 31], d: [-0.22, 0.28, 0.93], n: [-0.55, 0.82, 0.1], c: 'open', sp: 0.4 }, chat2: { p: [17, -30, 34], d: [-0.38, 0.38, 0.84], n: [-0.78, 0.4, -0.4], c: 'soft', sp: 0.3 }, chat3: { p: [25, -31, 29], d: [0.1, 0.35, 0.92], n: [-0.35, 0.93, -0.1], c: 'open', sp: 0.5 },
  hush: { p: [4.6, -16.6, 21.6], d: [-0.24, 0.95, -0.16], n: [-0.95, -0.28, 0.05], c: 'point' }, spec: { p: [13.8, -4.8, 18.8], d: [-0.62, 0.74, -0.22], n: [-0.55, -0.35, -0.75], c: 'pinch' }, hatTip: { p: [16.5, 4.2, 15], d: [-0.5, 0.82, -0.25], n: [-0.78, -0.5, -0.3], c: 'pinch' }, ear: { p: [18.5, -7, 6], d: [-0.2, 0.96, 0.12], n: [-0.2, 0, 0.98], c: 'flat' }, nose: { p: [8.3, -12.3, 24.4], d: [-0.36, 0.9, -0.24], n: [-0.9, -0.36, -0.1], c: 'point' }, high: { p: [25, -3.5, 19], d: [0.1, 0.98, 0.16], n: [-0.2, -0.12, 0.97], c: 'open', sp: 1 }, wing: { p: [30, -22, 18], d: [0.92, 0.16, 0.34], n: [0.1, -0.98, 0.12], c: 'open', sp: 0.5 }, pound: { p: [17, -33, 31], d: [-0.35, 0.05, 0.93], n: [-0.1, -0.99, 0], c: 'fist' }, stretch: { p: [29, -8, 17], d: [0.3, 0.95, 0], n: [-0.6, 0.1, 0.8], c: 'fist' },
} satisfies Record<string, P>
type PoseName = keyof typeof POSE

type Hands = { L?: PoseName | P; R?: PoseName | P }
/** Where a held thing should be: chest space, or with a given point of it touching his lips, or back where it lives. */
export interface Goal { p?: V3; q?: THREE.Quaternion; lips?: V3; home?: boolean; follow?: (P: THREE.Vector3, Q: THREE.Quaternion, c: Performance) => void; w?: number }
type Reach = [Side, string, number?]
interface Key extends Hands {
  t: number; face?: Shape; head?: V3; lean?: number; do?: (c: Performance) => void
  /** hands that go to a grip, things picked up, moved, set down, and hands that let go */
  reach?: Reach[]; take?: PropName[]; to?: Partial<Record<PropName, Goal>>; drop?: PropName[]; free?: Side[]
}
interface Clip { dur: number; keys: Key[]; live?: (t: number, c: Performance) => void; props?: PropName[]; end?: (c: Performance) => void; /** 0 wide shot .. 1 close on his face */ close?: number }

export type Mood = 'warm' | 'happy' | 'excited' | 'gentle' | 'curious' | 'proud' | 'sleepy' | 'surprised' | 'thinking' | 'laughing'
const MOODS: Record<Mood, Shape> = {
  warm: { mouthSmile: 0.78, cheekSquint: 0.5, cheekRaiser: 0.25, browInnerUp: 0.5, browOuterUp: 0.22, eyeSquint: 0.1, mouthDimple: 0.25, mouthPress: 0.1 }, happy: { mouthSmile: 1.0, cheekSquint: 0.48, cheekRaiser: 0.3, browInnerUp: 0.3, browOuterUp: 0.42, eyeSquint: 0.05, eyeWide: 0.08, mouthDimple: 0.35, mouthUpperUp: 0.14 },
  excited: { mouthSmile: 1.0, cheekSquint: 0.7, browInnerUp: 0.6, browOuterUp: 0.62, eyeWide: 0.16, mouthUpperUp: 0.25, jawOpen: 0.1, mouthLowerDown: 0.15 }, gentle: { mouthSmile: 0.64, cheekSquint: 0.36, browInnerUp: 0.55, eyeSquint: 0.26, mouthDimple: 0.2 }, curious: { mouthSmile: 0.62, browInnerUp: 0.5, browOuterUp_L: 0.75, browOuterUp_R: 0.3, eyeWide: 0.2, cheekSquint: 0.15 },
  proud: { mouthSmile: 0.8, cheekSquint: 0.55, browOuterUp: 0.3, eyeSquint: 0.3, mouthPress: 0.15, mouthDimple: 0.4 }, sleepy: { mouthSmile: 0.75, eyeBlink: 0.14, browInnerUp: 0.4, cheekSquint: 0.2 }, surprised: { jawOpen: 0.34, mouthFunnel: 0.35, eyeWide: 0.72, browInnerUp: 0.85, browOuterUp: 0.8, mouthSmile: 0.2 }, thinking: { mouthSmile: 0.28, mouthLeft: 0.22, mouthPress: 0.2, browInnerUp: 0.3, browDown_L: 0.18, browOuterUp_R: 0.5, eyeSquint: 0.2 },
  laughing: { mouthSmile: 1.0, jawOpen: 0.3, mouthUpperUp: 0.4, mouthLowerDown: 0.4, cheekSquint: 1.0, cheekRaiser: 0.7, eyeSquint: 0.75, browInnerUp: 0.35, noseSneer: 0.12, mouthStretch: 0.1 },
}
const SMILE = MOODS.happy, sin = Math.sin, clamp = THREE.MathUtils.clamp, sm = THREE.MathUtils.smoothstep
const laughAt = (a: number, b: number) => (t: number, c: Performance) => { if (t > a && t < b) c.laugh = Math.max(c.laugh, sm(t, a, a + 0.18) * (1 - sm(t, b - 0.45, b))) }

/** The quill's nib rides on the paper: down the names, then along her check mark. */
const nib = (P: THREE.Vector3, Q: THREE.Quaternion, c: Performance) => {
  const L = c.carried('list')!, lift = c.checkK > 0 && c.checkK < 1 ? 0 : 1.6, p = c.props.checkPoint(c.checkK); p.y += -1.5 * Math.sin(c.scan * Math.PI) * (c.checkK ? 0 : 1); p.z += lift; P.copy(p.applyQuaternion(L.Q).add(L.P)); Q.copy(aim([0.663, -0.643, -0.383], [0, 0, 1]))
}

/** Trying very hard not to laugh. */
const FROZEN: Shape = { eyeWide: 0.7, browInnerUp: 0.6, browOuterUp: 0.95, cheekPuff: 0.7, mouthPress: 0.45, mouthPucker: 0.35, mouthSmile: 0.3, cheekSquint: 0.15 }
const TURN = Math.PI * 2
/** How lovely each scene is in a photo; everything else is so-so. */
const PHOTO: Record<string, number> = { wave: 1, snow: 1, thumbs_up: 0.9, reach: 0.9, big_laugh: 0.9, laugh: 0.85, teddy: 0.85, bells: 0.8, carol: 0.8, dance: 0.8, clap: 0.75, cocoa: 0.7, candy_cane: 0.7, freeze_dance: 0.7, book: 0.6, peekaboo: 0.05, cookie: 0.1, yawn: 0.05, think: 0.2, nose: 0.3 }

const CLIPS: Record<string, Clip> = {
  wave: { dur: 2.5, keys: [{ t: 0, R: 'wave', face: MOODS.excited, head: [0, 0, 0.1] }, { t: 2.0, R: 'desk' }], live: (t, c) => { if (t > 0.25 && t < 2.1) c.wiggle('Right', 0.42 * sin((t - 0.25) * 10.5)) } },
  laugh: { dur: 2.3, keys: [{ t: 0, L: 'belly', R: 'belly', face: MOODS.laughing, head: [-0.1, 0, 0.05] }, { t: 1.9, L: 'desk', R: 'desk' }], live: laughAt(0.05, 2.1) },
  big_laugh: { dur: 3.4, keys: [{ t: 0, L: 'belly', R: 'belly', face: MOODS.laughing, head: [-0.26, 0, 0.08], lean: -0.05 }, { t: 1.6, head: [0.06, 0.1, -0.06], lean: 0.05 }, { t: 2.8, L: 'desk', R: 'desk', head: [0, 0, 0] }], live: laughAt(0.05, 3.1) },
  hug: { dur: 3.6, keys: [{ t: 0, L: 'open', R: 'open', face: MOODS.happy, head: [-0.05, 0, 0] }, { t: 1.2, L: { ...POSE.heart, p: [6, -31, 26] }, R: { ...POSE.heartOver, p: [7, -35, 30] }, face: { ...MOODS.gentle, eyeBlink: 0.95, mouthSmile: 0.9 }, head: [0.12, 0, 0.14], lean: 0.05 }, { t: 2.9, L: 'desk', R: 'desk', face: MOODS.happy }], live: (t, c) => { if (t > 1.4 && t < 2.9) c.twist = 0.06 * sin((t - 1.4) * 4.2) } },
  point_up: { dur: 1.9, keys: [{ t: 0, R: 'up', face: MOODS.excited, head: [-0.04, -0.06, 0] }, { t: 1.5, R: 'desk' }], live: (t, c) => c.nudge('Right', [0, 1.4 * sin(t * 9) * sm(t, 0.2, 0.4), 0]) },
  boop: { dur: 1.9, keys: [{ t: 0, R: { ...POSE.boop, p: [13, -18, 31] }, face: { ...MOODS.happy, mouthPucker: 0.2 }, lean: 0.03 }, { t: 0.55, R: { ...POSE.boop, p: [8, -13, 43], k: 1.6 }, face: MOODS.excited, lean: 0.1 }, { t: 0.95, R: { ...POSE.boop, p: [13, -18, 31] }, lean: 0 }, { t: 1.4, R: 'desk' }] },
  clap: { dur: 2.4, keys: [{ t: 0, L: 'clapA', R: 'clapA', face: MOODS.excited }, { t: 2.0, L: 'desk', R: 'desk' }], live: (t, c) => { if (t > 0.3 && t < 2.0) { const k = (0.5 + 0.5 * sin((t - 0.3) * 15)) * sm(t, 0.3, 0.45) * (1 - sm(t, 1.75, 2.0)); c.nudge('Left', [-9.6 * k, 0, 0]); c.nudge('Right', [9.6 * k, 0, 0]); c.bob = 0.3 * k } } },
  think: { dur: 2.6, keys: [{ t: 0, R: 'beard', face: MOODS.thinking, head: [-0.08, -0.16, -0.1], do: (c) => c.look(-0.3, 0.26, 1.5) }, { t: 1.7, face: MOODS.curious, head: [0, 0, 0] }, { t: 2.1, R: 'desk' }], live: (t, c) => { if (t > 0.5) c.nudge('Right', [0, -2.4 * (0.5 + 0.5 * sin(t * 5)), 0]) } },
  heart: { dur: 2.4, keys: [{ t: 0, R: 'heart', face: MOODS.gentle, head: [0.05, 0, 0.14] }, { t: 2.0, R: 'desk' }], live: (t, c) => c.nudge('Right', [0, 0, 0.7 * sin(t * 8) * sm(t, 0.4, 0.6)]) },
  surprise: { dur: 2.0, keys: [{ t: 0, L: 'cheek', R: 'cheek', face: MOODS.surprised, head: [-0.1, 0, 0], lean: -0.05 }, { t: 1.2, face: MOODS.excited, lean: 0.03 }, { t: 1.6, L: 'desk', R: 'desk' }] },
  wink: { dur: 1.1, keys: [{ t: 0, face: { ...SMILE }, head: [0.03, 0, -0.12] }, { t: 0.12, face: { ...SMILE, eyeBlink_L: 1, cheekSquint_L: 1, mouthSmile_L: 1 } }, { t: 0.55, face: SMILE }] },
  shh: { dur: 2.2, keys: [{ t: 0, R: 'hush', face: { mouthPucker: 0.6, mouthFunnel: 0.3, browInnerUp: 0.5, browOuterUp: 0.5, eyeWide: 0.2, cheekSquint: 0.4 }, head: [0.08, 0, 0.06], lean: 0.08 }, { t: 1.4, face: MOODS.happy }, { t: 1.8, R: 'desk' }] },
  kiss: { dur: 2.2, keys: [{ t: 0, R: 'kiss', face: { mouthPucker: 0.95, eyeBlink: 0.6, cheekSquint: 0.5 }, head: [0.05, 0, 0.05] }, { t: 0.75, R: { ...POSE.kissOut, k: 1.3 }, face: MOODS.happy, head: [-0.05, 0, 0], lean: 0.05 }, { t: 1.7, R: 'desk' }] },
  thumbs_up: { dur: 1.9, keys: [{ t: 0, R: 'thumb', face: MOODS.proud }, { t: 1.5, R: 'desk' }], live: (t, c) => c.nudge('Right', [0, 0, 2.2 * Math.max(0, sin((t - 0.35) * 8)) * (1 - sm(t, 0.35, 1.1))]) },
  peekaboo: { dur: 4.2, keys: [{ t: 0, L: 'eyes', R: 'eyes', face: { ...MOODS.happy, eyeBlink: 0.8 }, head: [0.12, 0, 0] }, { t: 1.5, L: { p: [15, -11, 21], d: [-0.1, 0.98, 0], n: [-1, 0, 0.05], c: 'flat', k: 1.7 }, R: { p: [15, -11, 21], d: [-0.1, 0.98, 0], n: [-1, 0, 0.05], c: 'flat', k: 1.7 } }, { t: 1.7, L: { ...POSE.wave, p: [27, -17, 19], k: 1.7 }, R: { ...POSE.wave, p: [27, -17, 19], k: 1.7 }, face: MOODS.excited, head: [-0.05, 0, 0], lean: 0.09 }, { t: 2.6, face: MOODS.laughing }, { t: 3.5, L: 'desk', R: 'desk' }], live: laughAt(2.3, 3.6) },
  nod: { dur: 1.3, keys: [{ t: 0, face: MOODS.happy }], live: (t, c) => { c.nodX = 0.17 * sin(t * 9.5) * sm(t, 0, 0.12) * (1 - sm(t, 0.8, 1.25)) } },
  shake_head: { dur: 1.4, keys: [{ t: 0, face: { ...MOODS.gentle, mouthPress: 0.2 } }], live: (t, c) => { c.nodY = 0.2 * sin(t * 9) * sm(t, 0, 0.12) * (1 - sm(t, 0.9, 1.35)) } },
  lean_in: { dur: 2.6, keys: [{ t: 0, face: MOODS.curious, head: [0.04, 0, 0.1], lean: 0.13 }, { t: 2.1, lean: 0 }] },
  listen: { dur: 2.4, keys: [{ t: 0, R: 'ear', face: MOODS.curious, head: [0.02, 0.18, 0.12], lean: 0.1 }, { t: 2.0, R: 'desk', lean: 0 }] },
  glasses: { dur: 1.8, keys: [{ t: 0, R: 'spec', face: { ...MOODS.curious, noseSneer: 0.3 }, head: [0.1, 0, 0] }, { t: 0.8, R: { ...POSE.spec, p: [13.5, -3.7, 18.4] }, head: [0, 0, 0], face: MOODS.warm }, { t: 1.3, R: 'desk' }] },
  hat: { dur: 2.0, keys: [{ t: 0, L: 'hatTip', face: MOODS.proud }, { t: 0.7, head: [0.2, 0, 0.06] }, { t: 1.2, head: [0, 0, 0] }, { t: 1.6, L: 'desk' }] },
  yawn: { dur: 3.6, keys: [{ t: 0, L: 'stretch', R: 'stretch', face: { jawOpen: 0.85, mouthFunnel: 0.3, eyeBlink: 0.9, browInnerUp: 0.8, noseSneer: 0.3 }, head: [-0.2, 0, 0.06], lean: -0.06 }, { t: 2.0, face: { ...MOODS.sleepy, mouthSmile: 0.8 }, L: 'desk', R: 'desk', head: [0.05, 0, 0] }] },
  dance: { dur: 4.4, keys: [{ t: 0, L: 'jig', R: 'jig', face: MOODS.excited }, { t: 3.9, L: 'desk', R: 'desk' }], live: (t, c) => { const k = sm(t, 0, 0.3) * (1 - sm(t, 3.8, 4.3)), w = t * 7.2; c.twist = 0.10 * sin(w) * k; c.nodZ = 0.13 * sin(w + 0.4) * k; c.bob = 0.9 * Math.abs(sin(w)) * k; c.wiggle('Left', 0.3 * sin(w * 2) * k); c.wiggle('Right', 0.3 * sin(w * 2) * k); c.nudge('Left', [0, 5 * sin(w) * k, 3 * sin(w * 0.5)]); c.nudge('Right', [0, -5 * sin(w) * k, 3 * sin(w * 0.5)]) } },
  // the elves sing: he sways along, two beats to each side (212 beats a minute, as in tools/assets/elves.py)
  carol: { dur: 9.6, keys: [{ t: 0, do: (c) => c.elves.sing(9.4), L: 'jig', R: 'jig', face: MOODS.excited }, { t: 2.3, head: [0, 0.3, 0.03], do: (c) => c.look(0.4, 0, 1.1) }, { t: 3.6, head: [0, -0.3, -0.03], do: (c) => c.look(-0.4, 0, 1.1) }, { t: 4.9, head: [0, 0, 0], face: MOODS.happy }, { t: 9.0, L: 'desk', R: 'desk', face: MOODS.excited }], live: (t, c) => { const k = sm(t, 0, 0.5) * (1 - sm(t, 8.8, 9.4)), w = (t - 0.12) * 5.55; c.twist = 0.07 * sin(w) * k; c.nodZ = 0.10 * sin(w + 0.3) * k; c.bob = 0.6 * Math.abs(sin(w)) * k; c.nudge('Left', [0, 3.5 * sin(w) * k, 2 * sin(w * 0.5)]); c.nudge('Right', [0, -3.5 * sin(w) * k, 2 * sin(w * 0.5)]) } },
  // freeze dance: he keeps to the beat of the recording, two bars of one move and then the next. When the music stops, all of him does (see "frozen")
  freeze_dance: { dur: 60, close: 0, keys: [{ t: 0, face: MOODS.excited, do: (c) => c.elves.dance() }], live: (t, c) => {
    const b = c.tune, bar = Math.floor(b / 4), k = sm(t, 0, 0.4), hop = Math.abs(sin(b * Math.PI)), s = sin(b * Math.PI / 2), m = [0, 0, 1, 2, 2, 1, 3, 3, 1, 2, 2, 2][Math.min(bar, 11)]
    if (m === 0) { c.arms('jig'); c.nudge('Left', [0, 6 * s, 2 * s]); c.nudge('Right', [0, -6 * s, -2 * s]); c.wiggle('Left', 0.25 * sin(b * TURN)); c.wiggle('Right', 0.25 * sin(b * TURN)) }
    else if (m === 1) { c.arms('clapA'); const q = (0.5 + 0.5 * Math.cos(b * TURN)) ** 1.5; c.nudge('Left', [-9.6 * q, 0, 0]); c.nudge('Right', [9.6 * q, 0, 0]) }
    else if (m === 2) { c.arms('high'); c.nudge('Left', [Math.max(-1, 3 * s), 2.5 * s, 0]); c.nudge('Right', [Math.min(1, 3 * s), -2.5 * s, 0]); c.wiggle('Left', -0.26 * s); c.wiggle('Right', -0.26 * s) }
    else { c.arms('wing'); c.nudge('Left', [0, 7 * s, 0]); c.nudge('Right', [0, -7 * s, 0]) }
    c.twist = (m === 3 ? 0.06 : 0.11) * s * k; c.nodZ = 0.12 * sin(b * Math.PI / 2 + 0.3) * k; c.nodX = 0.05 * Math.cos(b * TURN) * k; c.bob = 1.1 * hop * k; if (b > 37) c.laugh = Math.max(c.laugh, sm(b, 37, 38) * 0.8) } },
  // something under the desk is making a noise: a hand behind his ear, and an elf who wants to know too
  hark: { dur: 3.4, keys: [{ t: 0, R: 'ear', face: MOODS.surprised, head: [0.06, 0.2, 0.12], lean: 0.09, do: (c) => { c.look(0.3, -0.36, 1.1); c.elves.peek() } }, { t: 1.2, face: MOODS.curious, head: [0.03, 0.05, 0.14] }, { t: 2.6, R: 'desk', lean: 0, head: [0, 0, 0.04], face: MOODS.excited }] },
  // Santa says…
  nose: { dur: 3.0, keys: [{ t: 0, R: 'nose', face: { ...MOODS.happy, eyeWide: 0.2, browOuterUp: 0.7 }, head: [0.05, 0, 0.05] }, { t: 2.0, face: MOODS.laughing }, { t: 2.4, R: 'desk' }], live: (t, c) => { c.nudge('Right', [0, 0, 1.1 * (1 - sm(t, 0.35, 0.6)) + 0.7 * Math.max(0, sin((t - 0.7) * 8)) * sm(t, 0.7, 0.8) * (1 - sm(t, 1.9, 2.1))]) } },
  reach: { dur: 3.2, close: 0.1, keys: [{ t: 0, L: 'high', R: 'high', face: MOODS.excited, head: [-0.14, 0, 0], do: (c) => c.look(0, 0.36, 1.6) }, { t: 1.9, head: [0, 0, 0], face: MOODS.happy }, { t: 2.6, L: 'desk', R: 'desk' }], live: (t, c) => { const k = sm(t, 0.3, 0.8) * (1 - sm(t, 2.3, 2.6)), a = 2.6 * sin(t * 6) * k; c.nudge('Left', [0, 3 * k + a, 0]); c.nudge('Right', [0, 3 * k - a, 0]); c.wiggle('Left', 0.12 * sin(t * 9) * k); c.wiggle('Right', 0.12 * sin(t * 9) * k); c.bob = 1.2 * k } },
  stomp: { dur: 3.0, close: 0.2, keys: [{ t: 0, L: 'pound', R: 'pound', face: MOODS.excited }, ...[0.5, 0.95, 1.4, 1.85].map((t) => ({ t, do: (c: Performance) => c.onSound?.('stomp') })), { t: 2.3, L: 'desk', R: 'desk', face: MOODS.laughing }], live: (t, c) => { if (t > 0.28 && t < 2.1) { const q = (t - 0.5) / 0.45, side = Math.round(q) % 2 ? -1 : 1, up = Math.abs(sin(q * Math.PI)); c.twist = 0.05 * side * up; c.nodZ = 0.09 * side * up; c.bob = 1.8 * up; c.nudge('Left', [0, 5 * up, 0]); c.nudge('Right', [0, 5 * up, 0]) } } },
  fly: { dur: 3.8, close: 0, keys: [{ t: 0, L: 'wing', R: 'wing', face: MOODS.excited, lean: 0.08, head: [-0.06, 0, 0] }, { t: 3.2, L: 'desk', R: 'desk', lean: 0, head: [0, 0, 0], face: MOODS.happy }], live: (t, c) => { const k = sm(t, 0.2, 0.6) * (1 - sm(t, 2.9, 3.3)), w = sin((t - 0.3) * 3.6); c.twist = 0.13 * w * k; c.nodZ = -0.13 * w * k; c.nudge('Left', [0, 9 * w * k, 0]); c.nudge('Right', [0, -9 * w * k, 0]); c.bob = 0.9 * sin(t * 7) * k } },
  look_around: { dur: 2.8, keys: [{ t: 0, head: [0, -0.36, 0.05], face: MOODS.curious, do: (c) => c.look(-0.5, 0.02, 1.0) }, { t: 1.3, head: [0, 0, 0], face: MOODS.happy }] },
  elf: { dur: 2.8, keys: [{ t: 0, do: (c) => c.elves.summon(), face: MOODS.surprised }, { t: 0.35, head: [0, 0.36, 0.04], face: MOODS.excited, do: (c) => c.look(0.45, 0, 1.0) }, { t: 1.6, head: [0, 0, 0], face: MOODS.happy }] },

  // Rudolph puts his head in: Santa is delighted, shows him off, and chuckles when he gets a look back
  rudolph: { dur: 7.0, keys: [{ t: 0, do: (c) => { c.elves.reindeer(-1); c.onSound?.('snuffle') }, face: MOODS.surprised }, { t: 0.4, head: [0, -0.34, 0.04], face: MOODS.excited, do: (c) => c.look(-0.45, 0.02, 1.4) }, { t: 1.4, R: 'open' }, { t: 1.9, head: [0, 0, 0.05], face: MOODS.happy, do: (c) => c.look(0, 0, 0.8) }, { t: 3.0, R: 'desk' }, { t: 3.3, head: [0.03, -0.36, -0.04], face: MOODS.laughing, do: (c) => { c.look(-0.45, 0.02, 1.5); c.onSound?.('snuffle') } }, { t: 4.9, head: [0, 0, 0], face: MOODS.excited }, { t: 6.0, head: [0, -0.28, 0.02], face: MOODS.happy, do: (c) => c.look(-0.4, 0, 0.7) }, { t: 6.7, head: [0, 0, 0] }] },
  // he throws his hands up and it snows in the room
  snow: { dur: 6.0, keys: [{ t: 0, L: 'clapA', R: 'clapA', face: MOODS.excited, do: (c) => { c.onSnow?.(); c.onSound?.('shimmer') } }, { t: 0.45, L: 'open', R: 'open', head: [-0.12, 0, 0.03] }, { t: 1.0, head: [-0.20, -0.12, 0.06], face: MOODS.surprised, do: (c) => c.look(-0.12, 0.42, 1.3) }, { t: 2.4, head: [-0.17, 0.16, -0.05], face: MOODS.excited, do: (c) => c.look(0.18, 0.42, 1.2) }, { t: 3.7, head: [0, 0, 0.05], face: MOODS.happy, do: (c) => c.look(0, 0, 0) }, { t: 5.3, L: 'desk', R: 'desk', head: [0, 0, 0] }] },

  cocoa: { dur: 7.2, close: 0.15, props: ['mug'], keys: [
    { t: 0, reach: [['Right', 'mug', 0.75]], head: [0.16, -0.24, 0], face: MOODS.happy, lean: 0.07, do: (c) => c.look(-0.35, -0.42, 0.9) }, { t: 0.85, take: ['mug'], to: { mug: { p: [-13, -36, 34], q: rot(0, 0.35), w: 7 } }, head: [0.05, -0.1, 0], lean: 0.02 },
    { t: 1.45, to: { mug: { lips: [0, 0.6, 3.4], q: rot(-0.05, 0.75), w: 7 } }, face: { mouthPucker: 0.55, mouthFunnel: 0.2, browInnerUp: 0.5, cheekSquint: 0.3 }, head: [0.1, 0, 0] }, { t: 2.5, to: { mug: { lips: [0, 0, 0.2], q: rot(-0.34, 0.8), w: 8 } }, face: { mouthPucker: 0.5, mouthFunnel: 0.25, jawOpen: 0.08, eyeBlink: 0.95, browInnerUp: 0.5 }, head: [-0.1, 0, 0], do: (c) => c.onSound?.('sip') },
    { t: 3.6, to: { mug: { p: [-11, -33, 35], q: rot(0, 0.4), w: 6 } }, head: [-0.08, 0, 0.07], face: { ...MOODS.happy, eyeBlink: 0.85, jawOpen: 0.1 } }, { t: 4.5, face: MOODS.happy, head: [0, 0, 0] }, { t: 5.0, to: { mug: { home: true, w: 7 } }, head: [0.12, -0.18, 0], lean: 0.06, do: (c) => c.look(-0.3, -0.4, 0.7) }, { t: 5.95, drop: ['mug'], free: ['Right'] }, { t: 6.2, head: [0, 0, 0], lean: 0 }] },

  cookie: { dur: 6.8, close: 0.15, props: ['cookie'], keys: [
    { t: 0, reach: [['Left', 'cookie', 0.75]], head: [0.16, 0.26, 0], face: MOODS.excited, lean: 0.08, do: (c) => { c.look(0.35, -0.4, 0.8); c.props.bite(false) } }, { t: 0.85, take: ['cookie'], to: { cookie: { p: [10, -27, 32], q: rot(0, -0.35, -1.7), w: 7 } }, head: [0, 0.05, 0], lean: 0 },
    { t: 1.7, to: { cookie: { lips: [0, -0.6, 1.4], q: rot(0, -0.75, -2.45), w: 8 } }, face: { jawOpen: 0.55, mouthUpperUp: 0.35, mouthLowerDown: 0.25, eyeSquint: 0.2, cheekSquint: 0.4 }, head: [0.04, 0, 0] }, { t: 2.45, face: { jawOpen: 0.05, mouthPress: 0.35, cheekSquint: 0.6, eyeBlink: 0.4 }, head: [0.0, 0, 0.03], do: (c) => { c.props.bite(true); c.onSound?.('munch') } },
    { t: 2.65, to: { cookie: { p: [13, -27, 32], q: rot(0, -0.4, -2.0), w: 6 } }, face: { ...MOODS.happy, cheekPuff: 0.4, mouthPress: 0.3, mouthUpperUp: 0 } }, { t: 4.7, face: MOODS.happy, to: { cookie: { home: true, w: 7 } }, head: [0.12, 0.2, 0], lean: 0.06 }, { t: 5.6, drop: ['cookie'], free: ['Left'] }, { t: 5.9, head: [0, 0, 0], lean: 0 }],
    live: (t, c) => { if (t > 2.6 && t < 4.6) { const k = sm(t, 2.6, 2.8) * (1 - sm(t, 4.3, 4.6)); c.chew = k * (0.07 + 0.07 * sin(t * 15)); c.chewSide = k * 0.14 * sin(t * 7.5) } }, end: () => {} },

  wrap: { dur: 10.2, close: 0, props: ['gift'], keys: [
    { t: 0, reach: [['Left', 'gift', 0.7], ['Right', 'gift', 0.7]], head: [0.14, 0, 0], face: { ...MOODS.happy, browInnerUp: 0.5, browOuterUp: 0.55 }, lean: 0.09, do: (c) => { c.look(0, -0.34, 7); c.props.setWrap(0.001) } },
    { t: 0.8, take: ['gift'], to: { gift: { home: true, w: 9 } } }, { t: 1.4, drop: ['gift'], free: ['Left', 'Right'] },
    { t: 1.65, reach: [['Left', '@ribbon', 0.6], ['Right', '@ribbon', 0.6]], do: (c) => c.onSound?.('ribbon') }, { t: 2.7, head: [-0.02, 0, 0.06], face: { ...MOODS.excited, browOuterUp: 0.7 }, lean: 0.03, do: (c) => c.look(0, 0, 1.0) }, { t: 3.7, head: [0.14, 0, 0], face: { ...MOODS.happy, browInnerUp: 0.5, browOuterUp: 0.55 }, lean: 0.09, do: (c) => c.look(0, -0.34, 1.6) }, { t: 5.3, head: [0.12, 0, 0.08], face: MOODS.happy, do: (c) => c.onSound?.('ribbon') }, { t: 6.4, free: ['Left', 'Right'] },
    { t: 6.6, reach: [['Left', 'gift', 0.55], ['Right', 'gift', 0.55]] }, { t: 7.25, take: ['gift'], to: { gift: { p: [0, -36, 39], q: rot(0.12, 0), w: 6 } }, face: MOODS.excited, head: [-0.03, 0, 0], lean: 0.02, do: (c) => c.look(0, 0, 0) }, { t: 8.7, to: { gift: { home: true, w: 7 } }, face: MOODS.proud, head: [0.2, 0, 0], lean: 0.1 }, { t: 9.6, drop: ['gift'], free: ['Left', 'Right'], lean: 0, head: [0, 0, 0] }],
    live: (t, c) => {
      const up = 0.36 + 0.64 * sm(t, 2.3, 4.2), pull = sm(t, 4.4, 5.3), bow = sm(t, 4.7, 5.9); c.ribbonK = up; c.ribbonPull = pull; if (t > 1.1) c.props.setWrap(up, bow)          // the ribbon is already round the sides when his hands come away
      if (t > 4.3 && t < 6.45) c.props.setTails([c.ribbonAt(-1), c.ribbonAt(1)]); else c.props.setTails(null)
      if (t > 7.6 && t < 8.7) c.sway('gift', 0.16 * sin((t - 7.6) * 5.7))
    }, end: (c) => { c.props.setWrap(1); c.props.setTails(null) } },

  bells: { dur: 4.8, close: 0.2, props: ['bells'], keys: [
    { t: 0, reach: [['Left', 'bells', 0.6]], head: [0.16, 0.24, 0], face: MOODS.happy, do: (c) => c.look(0.35, -0.45, 0.6) }, { t: 0.7, take: ['bells'], to: { bells: { p: [27, -36, 27], q: rot(0, 0, 0.9), w: 10 } } }, { t: 0.95, to: { bells: { p: [22, -17, 30], q: rot(0, -0.25), w: 8 } }, face: MOODS.excited, head: [0, 0.08, 0.08] }, { t: 1.4, do: (c) => c.onSound?.('shake') },
    { t: 3.6, to: { bells: { p: [27, -36, 27], q: rot(0, 0, 0.9), w: 8 } }, face: MOODS.happy, head: [0, 0, 0] }, { t: 3.95, to: { bells: { home: true, w: 9 } } }, { t: 4.4, drop: ['bells'], free: ['Left'] }],
    live: (t, c) => { if (t > 1.4 && t < 3.6) { const k = sm(t, 1.4, 1.6) * (1 - sm(t, 3.3, 3.6)); const w = (t - 1.57) * 17.6 + 1.57; c.sway('bells', 0, 0.42 * sin(w) * k, [1.5 * sin(w + 1.2) * k, 1.4 * sin(w * 2) * k, 0]); c.nodZ = 0.05 * sin(w / 2) * k } } },

  teddy: { dur: 6.6, close: 0.15, props: ['teddy'], keys: [
    { t: 0, reach: [['Left', 'teddy', 0.75]], head: [0.12, 0.34, 0], face: MOODS.happy, lean: 0.07, do: (c) => c.look(0.45, -0.3, 0.8) }, { t: 0.85, take: ['teddy'], to: { teddy: { p: [17, -33, 33], q: rot(0, -0.25), w: 6 } }, lean: 0, head: [0.05, 0.22, 0.12], face: MOODS.excited }, { t: 2.0, head: [0, 0.05, 0.12] }, { t: 4.7, to: { teddy: { home: true, w: 6 } }, head: [0.1, 0.28, 0], face: MOODS.happy, lean: 0.06 }, { t: 5.8, drop: ['teddy'], free: ['Left'], head: [0, 0, 0], lean: 0 }],
    live: (t, c) => { const k = sm(t, 1.7, 2.0) * (1 - sm(t, 4.3, 4.6)); c.props.teddyWave(k, k * 0.3 * sin(t * 12)); c.sway('teddy', 0, 0.07 * sin(t * 6) * k, [0, 0.8 * Math.abs(sin(t * 6)) * k, 0]) }, end: (c) => c.props.teddyWave(0) },

  list: { dur: 10.4, close: 0.1, props: ['list', 'quill'], keys: [
    { t: 0, reach: [['Left', 'list', 0.65]], head: [0.2, 0.22, 0], face: MOODS.proud, do: (c) => { c.look(0.35, -0.5, 0.8); c.props.setCheck(0); c.props.unroll(0) } }, { t: 0.72, take: ['list'], to: { list: { p: [22, -40, 27], q: rot(1.0), w: 10 } } }, { t: 1.0, to: { list: { p: [-2, -18.5, 35], q: rot(-0.10), w: 7 } }, head: [0.06, 0.05, 0], do: (c) => c.onSound?.('paper') },
    { t: 1.3, reach: [['Right', 'quill', 0.7]], lean: 0.08 }, { t: 2.1, take: ['quill'], to: { quill: { follow: nib, w: 9 } }, head: [0.26, -0.04, 0], face: { ...MOODS.curious, mouthPress: 0.2 }, lean: 0.03 }, { t: 4.4, face: { ...MOODS.surprised, mouthSmile: 0.6 }, head: [0.22, -0.1, 0] }, { t: 4.7, do: (c) => c.onSound?.('check'), face: MOODS.excited }, { t: 5.7, head: [-0.02, 0, 0.05], face: MOODS.excited, do: (c) => c.look(0, 0, 0) },
    { t: 6.1, to: { quill: { home: true, w: 7 } } }, { t: 7.1, drop: ['quill'], free: ['Right'], lean: 0 }, { t: 7.4, R: 'thumb', face: MOODS.proud }, { t: 8.7, R: 'desk' }, { t: 8.9, to: { list: { p: [22, -40, 27], q: rot(1.0), w: 8 } } }, { t: 9.35, to: { list: { home: true, w: 9 } } }, { t: 9.85, drop: ['list'], free: ['Left'], head: [0, 0, 0] }],
    live: (t, c) => { const o = sm(t, 1.35, 1.95), b = t > 1.9 && t < 2.8 ? 0.035 * sin((t - 1.9) * 16) * Math.exp(-(t - 1.9) * 4) : 0; c.props.unroll(o * (1 - sm(t, 8.5, 9.0)) + b); c.scan = clamp((t - 2.6) / 1.6, 0, 1); c.checkK = clamp((t - 4.7) / 0.55, 0, 1); c.props.setCheck(c.checkK); if (t > 2.4 && t < 5.5) c.look(-0.08 + 0.06 * sin(t * 5), -0.40, 0.1) }, end: (c) => c.props.unroll(0) },

  // he shows the cover, lowers it into his lap to open it, holds it up by both sides, and turns the page by its top corner
  book: { dur: 12.6, close: 0.1, props: ['book'], keys: [
    { t: 0, reach: [['Right', 'bookSpine', 0.7]], face: MOODS.happy, head: [0.16, -0.24, 0], lean: 0.07, do: (c) => c.look(-0.35, -0.45, 0.8) }, { t: 0.8, take: ['book'], to: { book: { p: [-8, -32, 35], q: rot(-0.1), w: 7 } }, lean: 0, head: [0.08, -0.08, 0], face: MOODS.excited }, { t: 1.35, reach: [['Left', 'bookShut', 0.6]] },
    { t: 2.5, to: { book: { p: [0, -62, 32], q: rot(-1.1), w: 8 } }, head: [0.3, 0, 0], lean: 0.06, face: MOODS.happy, do: (c) => { c.look(0, -0.5, 1.1); c.onSound?.('paper') } }, { t: 3.15, reach: [['Right', 'book', 0.2], ['Left', 'book', 0.2]] }, { t: 3.4, to: { book: { p: [0, -33, 35], q: rot(-0.1), w: 7 } }, lean: 0 },
    { t: 4.0, head: [0.24, -0.07, 0], face: MOODS.gentle, do: (c) => c.look(-0.12, -0.42, 1.3) }, { t: 5.4, head: [0.0, 0, 0.06], face: MOODS.excited }, { t: 6.1, free: ['Left'], lean: 0.08, head: [0.2, 0.08, 0], do: (c) => c.look(0.12, -0.42, 1.8) }, { t: 6.35, reach: [['Left', '@page', 0.55]] }, { t: 7.0, do: (c) => c.onSound?.('paper') }, { t: 7.36, free: ['Left'] }, { t: 8.2, lean: 0, reach: [['Left', 'book', 0.55]], face: MOODS.surprised, head: [0, 0, 0] }, { t: 9.2, face: MOODS.happy },
    { t: 10.6, to: { book: { p: [0, -62, 32], q: rot(-1.1), w: 7 } }, head: [0.22, -0.06, 0], lean: 0.05 }, { t: 11.5, drop: ['book'], free: ['Left', 'Right'], head: [0, 0, 0], lean: 0 }],
    live: (t, c) => { c.props.setBook(t > 3.15 && t < 11.4 ? 1 : 0); const p = 0.07 * sm(t, 6.45, 6.75) + 0.93 * sm(t, 6.95, 7.9); c.pageK = p; c.props.turnPage(p) }, end: (c) => { c.props.setBook(0); c.props.turnPage(0) } },

  candy_cane: { dur: 4.4, close: 0.25, props: ['cane'], keys: [{ t: 0, reach: [['Right', 'cane', 0.6]], head: [0.16, -0.24, 0], face: MOODS.happy, do: (c) => c.look(-0.35, -0.45, 0.6) }, { t: 0.7, take: ['cane'], to: { cane: { p: [-27, -36, 27], q: rot(0, 0, -0.9), w: 10 } } }, { t: 0.95, to: { cane: { p: [-19, -19, 32], q: rot(0, 0.2, 0.1), w: 7 } }, face: MOODS.excited, head: [0, -0.06, -0.08] }, { t: 3.1, to: { cane: { p: [-27, -36, 27], q: rot(0, 0, -0.9), w: 8 } }, head: [0, 0, 0], face: MOODS.happy }, { t: 3.5, to: { cane: { home: true, w: 9 } } }, { t: 3.95, drop: ['cane'], free: ['Right'] }], live: (t, c) => { if (t > 1.4 && t < 3.1) c.sway('cane', 0, 0.2 * sin((t - 1.4) * 7.4)) } },
}
export const GESTURES = Object.keys(CLIPS)
export const MOOD_NAMES = Object.keys(MOODS) as Mood[]
export type Sound = 'stomp' | 'shake' | 'snuffle' | 'shimmer' | 'bells' | 'sip' | 'munch' | 'ribbon' | 'paper' | 'check'

/** Critically damped spring: smooth, no overshoot, safe to retarget at any moment. */
class Spring { x = 0; v = 0; constructor(public w = 9, x = 0) { this.x = x } to(t: number, dt: number, w = this.w) { const e = Math.exp(-w * dt), d = this.x - t, c = (this.v + w * d) * dt; this.v = (this.v - w * c) * e; return (this.x = t + (d + c) * e) } }

interface Lock { get: () => Grip; k: number; dir: 1 | -1; dur: number; name: string }

class HandSprings {
  /** how far out a free hand may go and still be on screen; a phone is narrow */
  static limit = 99
  s = Array.from({ length: 15 }, () => new Spring(9)); goal: P = DESK; off: V3 = [0, 0, 0]; tilt = 0; lock: Lock | null = null; target = new THREE.Vector3(); contact = 0; real: number[] | null = null
  constructor(readonly side: 1 | -1) { this.vals(DESK).forEach((v, i) => (this.s[i].x = v)) }
  vals(p: P) { return [...p.p, ...p.d, ...p.n, ...CURLS[p.c ?? 'soft'], p.sp ?? 0] }
  step(dt: number, out: HandPose) {
    const target = this.vals(this.goal); if (this.goal !== DESK) target[0] = Math.min(target[0], HandSprings.limit); const w = 9.5 * (this.goal.k ?? 1), m = this.side, v = this.s.map((q, i) => q.to(target[i], dt, i < 3 ? w : w * 1.15))
    // travelling hands arc outward and up a little, so they never slide through his tummy
    const sp = Math.min(1, Math.hypot(this.s[0].v, this.s[1].v, this.s[2].v) / 120)
    out.p.set(m * (v[0] + sp * 1.2) + this.off[0], v[1] + this.off[1], v[2] + this.off[2] + sp * 3.2)
    const c = Math.cos(this.tilt), s = Math.sin(this.tilt), dx = m * v[3]; out.dir.set(dx * c - v[4] * s, dx * s + v[4] * c, v[5]).normalize(); out.palm.set(m * v[6], v[7], v[8]).normalize(); for (let i = 0; i < 5; i++) out.curl[i] = v[9 + i]; out.spread = v[14]; out.thumbK = 0
    const L = this.lock; this.contact = 0
    if (L) {
      L.k = clamp(L.k + (L.dir * dt) / L.dur, 0, 1); const g = L.get(), b = sm(L.k, 0, 0.62), near = sm(L.k, 0.5, 0.88), close = sm(L.k, 0.72, 1)
      // arrive beside the object with open fingers, slide on, then close round it
      const p = g.w.clone().addScaledVector(g.n, -4.6 * (1 - near)).addScaledVector(g.d, -2.4 * (1 - near)); p.y += 2.2 * (1 - near)
      out.p.lerp(p, b); out.p.y += 3 * Math.sin(b * Math.PI) * (1 - near); out.dir.lerp(g.d, b).normalize(); out.palm.lerp(g.n, b).normalize(); out.spread *= 1 - b
      for (let i = 0; i < 5; i++) out.curl[i] += (THREE.MathUtils.lerp(g.open[i], g.curl[i], close) - out.curl[i]) * b
      if (g.thumb) { out.thumb.copy(g.thumb); out.thumbK = b }
      this.target.copy(g.w); this.contact = L.k >= 1 ? 1 : 0
      if (L.k <= 0 && L.dir < 0) this.lock = null
      // keep the free springs where the hand really is, so letting go never snaps
      const real = [m * out.p.x, out.p.y, out.p.z, m * out.dir.x, out.dir.y, out.dir.z, m * out.palm.x, out.palm.y, out.palm.z]; this.real = real; if (L.dir > 0 && L.k >= 1) real.forEach((x, i) => { this.s[i].x = x; this.s[i].v = 0 })
    }
    const hi = sm(out.p.y, -34, -6); out.pole.set(m * (0.75 + 0.1 * hi), -0.72, -0.42 + 0.2 * hi).normalize(); this.off = [0, 0, 0]; this.tilt = 0
  }
}

/** Something in his hands. Its own path is smooth; the hands follow it exactly. */
class Carried {
  P = new THREE.Vector3(); Q = new THREE.Quaternion(); private p1 = new THREE.Vector3(); private q1 = new THREE.Quaternion(); w = 7; swP: V3 = [0, 0, 0]; swQ: V3 = [0, 0, 0]
  constructor(readonly name: PropName, m: THREE.Matrix4, public goal: Goal) { m.decompose(this.P, this.Q, new THREE.Vector3()); this.p1.copy(this.P); this.q1.copy(this.Q) }
  step(p: THREE.Vector3, q: THREE.Quaternion, dt: number) { const k = 1 - Math.exp(-this.w * dt); this.p1.lerp(p, k); this.q1.slerp(q, k); this.P.lerp(this.p1, k); this.Q.slerp(this.q1, k) }
}

/** Santa, the actor: layers breathing, gaze, blinks, mood, speech and gestures into one continuous performance. */
export class Performance {
  readonly props: Props
  readonly elves: Elves
  mode: 'idle' | 'listening' | 'thinking' | 'speaking' = 'idle'
  mood: Mood = 'warm'
  onSound?: (s: Sound) => void
  /** snow falls in front of the picture, so the page draws it */
  onSnow?: () => void
  /** live inputs, 0..1 */
  voice = 0
  childVoice = 0
  laugh = 0; bob = 0; twist = 0; nodX = 0; nodY = 0; nodZ = 0; chew = 0; chewSide = 0
  /** scene parameters shared between clips, props and hands */
  /** the dance music has stopped: he holds whatever pose he is in */
  frozen = false
  /** beats danced so far, from the recording itself */
  tune = 0
  ribbonK = 0; ribbonPull = 0; pageK = 0; scan = 0; checkK = 0
  /** 0 wide .. 1 close; the phone reframes him smoothly, like Center Stage */
  close = 0.6
  private things = new Map<PropName, Carried>(); private chest = new THREE.Matrix4(); private chestInv = new THREE.Matrix4(); private zoom = new Spring(2.6, 0.6)
  private clip: { c: Clip; name: string; t: number; i: number } | null = null
  private queue: string[] = []
  private L = new HandSprings(1); private R = new HandSprings(-1)
  private face: Record<string, Spring> = {}
  private clipFace: Shape | null = null
  private head = [new Spring(7), new Spring(6), new Spring(6)]; private headGoal: V3 = [0, 0, 0]; private lean = new Spring(5); private leanGoal = 0
  private eye = [new Spring(38), new Spring(38)]; private gaze: V3 = [0, 0, 0]; private gazeUntil = 0; private sacc = [0, 0, 0]
  private blink = 1.2; private glance = 3; private blinkT = -1; private t = 0; private track: Mouth[] = []; private cursor = { i: 0 }; private clock: (() => number) | null = null; private mouth: Shape = {}
  private hatS = [0, 1, 2].map((i) => [new Under(26 - i * 5, 2.6 - i * 0.5), new Under(26 - i * 5, 2.6 - i * 0.5)]); private jig = [new Under(120, 5.5), new Under(150, 6)]; private beardS = [new Under(60, 7), new Under(60, 7)]; private last: V3 = [0, 0, 0]
  private beat = 0; private nextChat = 0; private nextIdle = 6; private lastIdle = ''; private quiet = 0; private held = 0; private headTurn = [0, 0]; private nodAt = 1; private laughPhase = 0

  constructor(readonly santa: Santa, props = new Props(santa), elves = new Elves(santa)) { this.props = props; this.elves = elves; for (const n in santa.head.weights) this.face[n] = new Spring(11) }

  // ---- used by clips
  wiggle(s: 'Left' | 'Right', a: number) { (s === 'Left' ? this.L : this.R).tilt = a }
  nudge(s: 'Left' | 'Right', o: V3) { (s === 'Left' ? this.L : this.R).off = o }
  sway(n: PropName, y: number, z = 0, p: V3 = [0, 0, 0]) { const c = this.things.get(n); if (c) { c.swQ = [0, y, z]; c.swP = p } }
  arms(l: PoseName, r = l) { this.L.goal = POSE[l]; this.R.goal = POSE[r] }
  carried(n: PropName) { return this.things.get(n) }
  private hand(s: Side) { return s === 'Left' ? this.L : this.R }
  /** World position of the loose ribbon end each hand is pulling. */
  ribbonAt(side: number) { const g = this.props.items.gift.obj.matrix, p = this.props.ribbonPoint(side, Math.min(this.ribbonK, 0.88), undefined, 0.5).applyMatrix4(g), k = this.ribbonPull; return p.add(new THREE.Vector3(side * (2 + 9 * k * (1 + 0.25 * Math.sin(this.t * 9) * k)) * k, 4.6 * k, -1.5 * k)) }
  private toChest(g: Grip, m: THREE.Matrix4): Grip { const M = this.chestInv.clone().multiply(m), r = new THREE.Matrix3().setFromMatrix4(M); return { ...g, w: g.w.clone().applyMatrix4(M), d: g.d.clone().applyMatrix3(r).normalize(), n: g.n.clone().applyMatrix3(r).normalize() } }
  private reach(side: Side, what: string, dur = 0.6) {
    const m = side === 'Left' ? 1 : -1, I = new THREE.Matrix4(); let get: () => Grip
    if (what === '@ribbon') get = () => { const k = this.ribbonPull, u = this.ribbonK; const top = sm(u, 0.46, 0.66); return this.toChest(press(side, this.ribbonAt(m), [-m * (1 - top + 0.45 * k), -top, 0], [-m * 0.3 * top, -0.45 * (1 - top), 0.9], 0.45, 0.86), I) }          // his fingers stay square to whichever face of the box they are on
    else if (what === '@page') get = () => { const k = Math.min(this.pageK, 0.5), p = this.props.leaf(k, 0.84), y = 0.5 - 2.2 * k; p.y = 8.9; return this.toChest(press('Left', p, [0, -1, 0], [Math.sin(y), 0, Math.cos(y)], 0.4, 0.9), this.props.items.book.obj.matrix) }          // by the top corner, as anyone turns a page
    else { const n = (what.startsWith('book') ? 'book' : what) as PropName, G = GRIPS[what]![side]!; get = () => this.toChest(G, this.props.items[n].obj.matrix) }
    const h = this.hand(side), k = 0; if (h.lock && h.real) h.real.forEach((x, i) => { h.s[i].x = x; h.s[i].v = 0 }); h.lock = { get, k, dir: 1, dur, name: what }
  }
  private free(side: Side, dur = 0.42) { const l = this.hand(side).lock; if (l) { l.dir = -1; l.dur = dur } }
  /** Largest distance (cm) between a closed hand and the thing it is holding. Used by the tests. */
  contactError() { let e = 0; for (const [h, s] of [[this.L, 'Left'], [this.R, 'Right']] as const) if (h.contact) { const w = new THREE.Vector3().setFromMatrixPosition(this.santa.body.bone(s + 'Hand').matrixWorld).applyMatrix4(this.chestInv); e = Math.max(e, w.distanceTo(h.target)) } return e }
  /** Tell him how much of the world his camera can see. */
  set reachable(x: number) { HandSprings.limit = Math.max(15, x - 7.5) }
  look(x: number, y: number, dur: number) { this.gaze = [x, y, 0]; this.gazeUntil = this.t + dur }

  private wobble = 0
  private ho0 = -9; private ho1 = -9
  /** A belly laugh on top of whatever else he is doing. */
  chuckle(dur: number) { this.ho0 = this.t; this.ho1 = this.t + dur }

  // ---- public
  get current() { return this.clip?.name ?? null }
  /** something from the desk is in his hands */
  /** How good a photo of him would be right now, 0 to 1: nothing with his eyes shut or turned away, best when he waves or something lovely is going on. */
  get photogenic() {
    if (this.blinkT >= 0 || Math.hypot(this.eye[0].x, this.eye[1].x) > 0.2) return 0
    const c = this.clip, k = c ? (c.t > 0.7 && c.t < c.c.dur - 0.7 ? PHOTO[c.name] ?? 0.4 : 0.3) : 0.5; return this.frozen ? 0.8 : Math.max(k, this.elves.rudolph.here ? 0.9 : 0) * (this.mode === 'speaking' && !c ? 0.7 : 1)
  }
  /** Where his face is on the screen, across and down, 0 to 1. */
  get onScreen(): [number, number] { const v = new THREE.Vector3().setFromMatrixPosition(this.santa.headM).project(this.santa.stage.camera); return [(v.x + 1) / 2, (1 - v.y) / 2] }
  get holding() { return !!this.clip?.c.props }
  get clipTime() { return this.clip?.t ?? 0 }
  play(name: string) {
    if (name in MOODS) { this.mood = name as Mood; return }
    if (!(name in CLIPS)) return
    // prop scenes finish gracefully; small gestures give way to whatever is next
    if (this.clip && this.clip.c.props && this.clip.t < this.clip.c.dur - 0.4) { if (this.queue.length < 2 && !['nod', 'wink'].includes(name)) this.queue.push(name); return }
    this.stop(); this.clip = { c: CLIPS[name], name, t: 0, i: 0 }; if (!CLIPS[name].keys[0].L) this.L.goal = DESK; if (!CLIPS[name].keys[0].R) this.R.goal = DESK
  }
  stop() { if (this.clip) { this.clip.c.end?.(this); this.clip = null } for (const n of this.things.keys()) this.props.release(n); this.things.clear(); this.free('Left', 0.3); this.free('Right', 0.3); this.clipFace = null; this.headGoal = [0, 0, 0]; this.leanGoal = 0 }
  /** The song or the dance was cut short, or is over. */
  endShow() { this.frozen = false; if (this.clip && ['carol', 'freeze_dance', 'hark'].includes(this.clip.name)) { this.stop(); this.L.goal = this.R.goal = DESK; this.elves.rest() } }
  speak(track: Mouth[], clock: () => number) { this.track = track; this.cursor.i = 0; this.clock = clock }
  extend(track: Mouth[]) { this.track.push(...track) }
  hush() { this.track = []; this.clock = null; this.queue = [] }

  update(dt: number) {
    dt = Math.min(dt, 0.05); const live = dt; this.wobble = this.frozen ? this.wobble + dt : 0; if (this.frozen) dt = 1e-4 // everything stands still but his eyes, his face, and a little wobble
    const t = (this.t += dt), s = this.santa, speaking = this.mode === 'speaking'
    this.laugh = this.bob = this.twist = this.nodX = this.nodY = this.nodZ = this.chew = this.chewSide = 0
    if (t < this.ho1) this.laugh = Math.min(1, (t - this.ho0) * 6, (this.ho1 - t) * 3)
    this.life(dt, speaking)
    // ---- clip
    const c = this.clip
    if (c) {
      // never drink or bite while his voice is playing: hold the mug or cookie ready until he has finished the sentence
      const at = ({ cocoa: 1.4, cookie: 1.6 } as Record<string, number>)[c.name]; if (speaking && this.track.length && at && c.t >= at && c.t < at + 0.05 && (this.held += dt) < 6) c.t -= dt; else if (!at || c.t < at) this.held = 0
      c.t += dt
      while (c.i < c.c.keys.length && c.c.keys[c.i].t <= c.t) { const k = c.c.keys[c.i++]; const g = (q?: PoseName | P) => (typeof q === 'string' ? POSE[q] : q) as P | undefined; if (k.L) this.L.goal = g(k.L)!; if (k.R) this.R.goal = g(k.R)!; if (k.face) this.clipFace = k.face; if (k.head) this.headGoal = k.head; if (k.lean !== undefined) this.leanGoal = k.lean; k.drop?.forEach((n) => { this.props.release(n); this.things.delete(n) }); k.free?.forEach((q) => this.free(q)); k.reach?.forEach(([q, w, d]) => this.reach(q, w, d)); k.take?.forEach((n) => { this.chest.copy(this.santa.chestM); this.things.set(n, new Carried(n, this.chestInv.copy(this.chest).invert().multiply(this.props.items[n].obj.matrix), { home: true })) }); for (const n in k.to) { const c = this.things.get(n as PropName); if (c) { c.goal = k.to[n as PropName]!; c.w = c.goal.w ?? 7 } } k.do?.(this) }
      c.c.live?.(c.t, this)
      if (c.t >= c.c.dur) { this.stop(); this.L.goal = this.R.goal = DESK; const n = this.queue.shift(); if (n) this.play(n) }
    }
    if (this.frozen) { const w = this.wobble; this.nodZ += 0.012 * sin(w * 17) * sm(w, 0.6, 2.2) }
    // ---- body: breath, laughter that travels from belly to shoulders to beard
    const br = sin(t * 1.55), breath = br * (this.laugh ? 0.4 : 1); this.laughPhase += dt * 27; const ho = Math.max(0, sin(this.laughPhase)) * this.laugh
    const lean = this.lean.to(this.leanGoal + 0, dt), B = s.body
    B.bone('Spine').rotation.set(lean + 0.004 * breath - 0.012 * ho, this.twist * 0.6 + 0.012 * sin(t * 0.37), this.twist * 0.25 + 0.007 * sin(t * 0.29 + 1)); B.bone('Spine').position.y = s.asset.meta.bones![0].head[1] + 0.16 * breath + this.bob + 0.75 * ho
    B.bone('Spine2').rotation.set(-0.010 * breath + 0.018 * ho, this.twist * 0.6, 0)
    for (const [n, m] of [['LeftShoulder', 1], ['RightShoulder', -1]] as const) { const h = m > 0 ? this.L.s[1].x : this.R.s[1].x; B.bone(n).rotation.z = m * (0.018 * breath + 0.05 * ho + 0.16 * sm(h, -26, -4)) }
    B.root.updateMatrixWorld(true); B.pin('Spine2', this.chest); this.chestInv.copy(this.chest).invert(); this.carry(dt)
    this.L.step(dt, B.arms[0].pose); this.R.step(dt, B.arms[1].pose)
    s.stage.u.uJig.value.set(0.5 * this.jig[1].to(this.twist * 14, dt), this.jig[0].to(ho * 3.4 + this.bob * 0.8, dt) * 0.7, 0.55 * breath + this.jig[0].x * 0.55)
    // ---- head: slow drift, speech emphasis, clip motion
    this.beat += ((speaking ? this.voice : 0) - this.beat) * Math.min(1, dt * 9); const e = this.beat, lis = this.mode === 'listening' ? 1 : 0
    const hx = this.head[0].to(this.headGoal[0] + this.headTurn[0] + 0.016 * sin(t * 0.61) + 0.012 * sin(t * 1.27 + 2) + e * (0.055 * sin(t * 4.3) - 0.02) + lis * 0.02, dt) + this.nodX, hy = this.head[1].to(this.headGoal[1] + this.headTurn[1] + 0.034 * sin(t * 0.43) + 0.02 * sin(t * 0.97 + 1) + e * 0.07 * sin(t * 1.9), dt) + this.nodY, hz = this.head[2].to(this.headGoal[2] + 0.022 * sin(t * 0.37 + 0.6) + e * 0.045 * sin(t * 2.3 + 1) + lis * 0.055, dt) + this.nodZ
    s.headRot.set(hx - 0.045 * ho - lean * 0.65, hy, hz)
    const vx = (hx - this.last[0]) / live, vy = (hy - this.last[1]) / live, vz = (hz - this.last[2]) / live; this.last = [hx, hy, hz]
    s.hatRot.forEach((r, i) => { r.x = clamp(this.hatS[i][0].to(-vx * 0.055 + ho * 0.05, live), -0.4, 0.4); r.z = clamp(this.hatS[i][1].to((-vz - vy * 0.8) * 0.06 + 0.012 * sin(t * 1.1 - i) + ho * 0.04, live), -0.4, 0.4) })
    s.stage.u.uSway.value.set(clamp(this.beardS[0].to(-(vy * 1.0 + vz * 0.7), live), -2.2, 2.2), 0, clamp(this.beardS[1].to(vx * 0.9 + ho * 0.7, live), -2, 2))
    this.eyes(live); this.expression(live, speaking, ho); this.elves.update(dt); s.update(); this.props.steamUniform.value += dt; this.props.update(dt)
    const want = c ? c.c.close ?? 0.42 : this.elves.busy ? 0.3 : 0.62; this.close = this.zoom.to(want, dt)
  }

  /** Move held things along their paths, before the hands are solved onto them. */
  private carry(dt: number) {
    const P = new THREE.Vector3(), Q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), home = new THREE.Matrix4()
    for (const c of this.things.values()) {
      const g = c.goal
      if (g.follow) g.follow(P, Q, this)
      else if (g.home) home.copy(this.chestInv).multiply(this.props.items[c.name].home).decompose(P, Q, new THREE.Vector3())
      else { Q.copy(g.q ?? Q.identity()); if (g.lips) { const lips = new THREE.Vector3(0, -4.9, 11.6).applyMatrix4(this.santa.headM).applyMatrix4(this.chestInv); P.copy(this.touchPoint(c.name, Q)).negate().add(lips).add(new THREE.Vector3(...g.lips)) } else P.set(...g.p!) }
      c.step(P, Q, dt); const q = c.Q.clone().multiply(rot(...c.swQ)), p = c.P.clone().add(new THREE.Vector3(...c.swP)); c.swQ = [0, 0, 0]; c.swP = [0, 0, 0]
      this.props.place(c.name, new THREE.Matrix4().compose(p, q, one).premultiply(this.chest))
    }
  }
  /** The point of a held thing that meets his lips, rotated but not moved. */
  private touchPoint(n: PropName, q: THREE.Quaternion) { if (n === 'mug') { const up = new THREE.Vector3(0, 9.3, 0).applyQuaternion(q), ax = new THREE.Vector3(0, 1, 0).applyQuaternion(q), back = new THREE.Vector3(0, 0, -1); back.addScaledVector(ax, -back.dot(ax)).normalize(); return up.addScaledVector(back, 4.1) } return new THREE.Vector3(0, -3.3, 0).applyQuaternion(q) }

  /** Small involuntary and social behaviours that make him feel present. */
  private life(dt: number, speaking: boolean) {
    const t = this.t
    if (speaking && !this.clip) { if (t > this.nextChat) { this.nextChat = t + 1.1 + Math.random() * 1.5; const r = Math.random(), names: PoseName[] = ['chat1', 'chat2', 'chat3']; if (r < 0.66) { const n = names[(Math.random() * 3) | 0]; if (Math.random() < 0.35) this.L.goal = this.R.goal = POSE[n]; else if (Math.random() < 0.5) { this.L.goal = POSE[n]; this.R.goal = DESK } else { this.R.goal = POSE[n]; this.L.goal = DESK } } else this.L.goal = this.R.goal = DESK } for (const h of [this.L, this.R]) if (h.goal !== DESK) h.off = [0, 1.8 * this.voice * sin(t * 5.1), 0.8 * this.voice * sin(t * 3.7)] }
    else if (!this.clip) this.L.goal = this.R.goal = DESK
    if (this.mode === 'listening' && this.childVoice > 0.08) { this.nodAt -= dt; if (this.nodAt < 0) { this.nodAt = 1.8 + Math.random() * 2.2; if (!this.clip) this.play('nod') } }
    // quiet moments: something gentle happens so the call never looks frozen
    this.quiet = speaking || this.childVoice > 0.08 || this.mode === 'thinking' ? 0 : this.quiet + dt
    if (this.quiet > this.nextIdle && !this.clip) { this.quiet = 0; this.nextIdle = 8 + Math.random() * 7; const o = ['cocoa', 'wrap', 'elf', 'glasses', 'look_around', 'wrap', 'cookie', 'list'].filter((n) => n !== this.lastIdle), n = o[(Math.random() * o.length) | 0]; this.lastIdle = n; if (n === 'elf' || Math.random() < 0.3) this.elves.summon(); if (n !== 'elf') this.play(n) }
  }

  private eyes(dt: number) {
    const t = this.t, s = this.santa, cam = s.stage.camera.position.clone().applyMatrix4(s.headM.clone().invert()), c = new THREE.Vector3(0, 3.88, 7.9); cam.sub(c)
    this.sacc[2] -= dt; if (this.sacc[2] < 0) { const think = this.mode === 'thinking'; this.sacc = [(Math.random() - 0.5) * (think ? 0.2 : 0.035), (Math.random() - 0.4) * (think ? 0.14 : 0.025), 0.35 + Math.random() * 1.5]; if (Math.random() < 0.18) this.blink = 0 }
    if (t > this.glance) { const sp = this.mode === 'speaking'; if (t > this.gazeUntil && !this.clip) { const k = Math.random() < 0.5 ? -1 : 1; this.look(k * (0.16 + 0.14 * Math.random()), -0.1 + 0.22 * Math.random(), 0.45 + 0.6 * Math.random()); this.headTurn = [-this.gaze[1] * 0.3, this.gaze[0] * 0.45] } this.glance = t + (sp ? 2.2 : 3.2) + Math.random() * 2.6 } if (t > this.gazeUntil) this.headTurn = [0, 0]
    let yaw = Math.atan2(cam.x, cam.z), pit = Math.atan2(cam.y, Math.hypot(cam.x, cam.z)); if (t < this.gazeUntil) { yaw = this.gaze[0]; pit = this.gaze[1] }
    const y = this.eye[0].to(clamp(yaw + this.sacc[0], -0.55, 0.55), dt), p = this.eye[1].to(clamp(pit + this.sacc[1], -0.5, 0.4), dt); s.head.eyeRot[0].set(-p, y - 0.018, 0); s.head.eyeRot[1].set(-p, y + 0.018, 0)
    this.blink -= dt; if (this.blink < 0) { this.blink = 2.2 + Math.random() * 3.6; this.blinkT = 0 } if (this.blinkT >= 0) { this.blinkT += dt; if (this.blinkT > 0.3) this.blinkT = -1 }
  }

  private expression(dt: number, speaking: boolean, ho: number) {
    const W = this.santa.head.weights, base = this.frozen ? FROZEN : this.clipFace ?? MOODS[this.mode === 'thinking' && this.mood === 'warm' ? 'curious' : this.mood], get = (o: Shape, n: string) => o[n] ?? o[n.replace(/_[LR]$/, '')] ?? 0, L = this.laugh
    const now = this.clock ? this.clock() : -1; sample(this.track, now, this.cursor, this.mouth); const talk = speaking && this.track.length ? 1 : 0, amp = 0.75 + 0.5 * this.voice
    for (const n in W) {
      let g = get(base, n); if (L) g = Math.max(g, get(MOODS.laughing, n) * L)
      const isMouth = /^(mouth|jaw)/.test(n); if (isMouth && talk) g *= /Smile|Dimple/.test(n) ? 0.62 : 0.15
      if (!this.clip) { const q = this.t; if (/^mouthSmile|^cheek/.test(n)) g = g * (0.86 + 0.14 * sin(q * 0.55)); else if (/^brow(Inner|Outer)Up/.test(n)) g += 0.28 * Math.max(0, sin(q * 0.83)) ** 6 + 0.2 * Math.min(1, this.childVoice * 3) }
      let v = this.face[n].to(g, dt, isMouth ? 13 : 9)
      if (isMouth && talk) v = Math.max(v, 0) + get(this.mouth, n) * amp
      W[n] = clamp(v, 0, 1)
    }
    // lips press closed on m, b, p even mid-smile
    if (talk && (this.mouth.mouthPress ?? 0) > 0.05) { const k = 1 - 0.95 * Math.min(1, (this.mouth.mouthPress ?? 0) / 0.42); W.jawOpen *= k; W.mouthUpperUp_L *= k; W.mouthUpperUp_R *= k; W.mouthLowerDown_L *= k; W.mouthLowerDown_R *= k }
    if (L) W.jawOpen = clamp(W.jawOpen * 0.55 + 0.34 * ho + 0.05 * L, 0, 1)
    if (this.chew) { W.jawOpen = Math.max(0, this.chew); W.jawLeft = Math.max(0, this.chewSide); W.jawRight = Math.max(0, -this.chewSide) }
    if (speaking) { W.browInnerUp_L = clamp(W.browInnerUp_L + 0.3 * this.beat * Math.max(0, sin(this.t * 1.7)), 0, 1); W.browInnerUp_R = clamp(W.browInnerUp_R + 0.3 * this.beat * Math.max(0, sin(this.t * 1.7)), 0, 1) }
    const b = this.blinkT, bl = b < 0 ? 0 : b < 0.09 ? sm(b, 0, 0.09) : 1 - sm(b, 0.12, 0.3), pit = this.eye[1].x, yaw = this.eye[0].x, dn = clamp(-pit / 0.5, 0, 1), up = clamp(pit / 0.4, 0, 1)
    for (const [e, sg] of [['_L', 1], ['_R', -1]] as const) { const sq = Math.min(W['eyeSquint' + e], 0.8); W['eyeBlink' + e] = clamp(Math.max(W['eyeBlink' + e], bl) - 0.0 * sq, 0, 1); W['eyeWide' + e] *= 1 - bl; W['eyeLookDown' + e] = dn * 0.5 * (1 - bl); W['eyeLookUp' + e] = up * 0.8; W['eyeLookOut' + e] = clamp(yaw * sg / 0.5, 0, 1) * 0.6; W['eyeLookIn' + e] = clamp((-yaw * sg) / 0.5, 0, 1) * 0.6 }
    this.santa.head.local.uFlush.value += ((L ? 1 : this.mood === 'excited' || this.mood === 'happy' ? 0.8 : 0.6) - this.santa.head.local.uFlush.value) * Math.min(1, dt * 2)
  }
}

/** Under-damped spring for things that jiggle: hat, beard, belly. */
class Under { x = 0; v = 0; constructor(private k: number, private c: number) {} to(t: number, dt: number) { const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { this.v += (-(this.x - t) * this.k - this.v * this.c) * h; this.x += this.v * h } return this.x } }
export { DESK_Y }
