/** Remembered on this device only. Sent to Santa when a call starts, and never kept on the server. */
export interface Family { name: string; say: string; brought: string[]; wished: string[]; about: string; view: View; captions: boolean; sees: boolean }
export type View = 'full' | 'phone' | 'ipad' | 'computer'
const KEY = 'santa.family', EMPTY: Family = { name: '', say: '', brought: [], wished: [], about: '', view: 'full', captions: false, sees: true }
let cur: Family = load()
function load(): Family { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'), a = (x: unknown) => (Array.isArray(x) ? x.filter((y) => typeof y === 'string') : []); return { ...EMPTY, ...v, brought: a(v.brought), wished: a(v.wished) } } catch { return { ...EMPTY } } }
export const family = () => cur
export function remember(p: Partial<Family>) { cur = { ...cur, ...p }; try { localStorage.setItem(KEY, JSON.stringify(cur)) } catch { /* private browsing: remembered until the page closes */ } return cur }
export function forget() { try { localStorage.removeItem(KEY) } catch { /* nothing stored */ } cur = { ...EMPTY, view: cur.view, sees: cur.sees }; return cur }
