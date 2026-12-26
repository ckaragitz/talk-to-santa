/**
 * The family link opens straight to "Ring now". It carries the secret code after the "#", a part of an address that
 * browsers keep to themselves, so the code never appears in a server's log. A new code makes every old link useless.
 */
export const linkFor = (site: string, code: string) => `${site}/#${encodeURIComponent(code.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, ''))}`
export function codeIn(hash: string) { try { return decodeURIComponent(hash.replace(/^#/, '')).trim().slice(0, 190) } catch { return '' } }
