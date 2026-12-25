import type Anthropic from '@anthropic-ai/sdk'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'

export const APP = 'talk-to-santa'
/** Filled in by scripts/vercel.ts, because the deployed function is a single file. */
declare const __SANTA_FILES__: { agent: string; environment: string } | undefined
const files = () => typeof __SANTA_FILES__ !== 'undefined' ? __SANTA_FILES__ : { agent: readFileSync(join(import.meta.dirname, '../agents/santa.md'), 'utf8'), environment: readFileSync(join(import.meta.dirname, '../environments/north-pole.yaml'), 'utf8') }

/** Santa as written in agents/santa.md, stamped with a fingerprint so that a changed file is noticed. */
export function definition(text = files().agent) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text); if (!m) throw new Error('agents/santa.md needs a header between two --- lines')
  const head = parse(m[1]); if (process.env.SANTA_MODEL?.trim()) head.model = { ...head.model, id: process.env.SANTA_MODEL.trim() }
  const def = { ...head, system: m[2].trim(), tools: [] }
  return { ...def, metadata: { ...head.metadata, app: APP, definition: createHash('sha256').update(JSON.stringify(def)).digest('hex').slice(0, 16) } }
}

/** The oldest one that is ours, so that everybody agrees on the same Santa even if two were ever made at once. */
async function mine(list: AsyncIterable<any>) {
  let best: any = null; for await (const x of list) if (x.metadata?.app === APP && !x.archived_at && (!best || String(x.created_at ?? '') < String(best.created_at ?? ''))) best = x
  return best
}

/** Finds Santa in the Claude Console, creates him if he is not there yet, and brings him up to date. Never deletes anything. */
export async function ensureSanta(c: Anthropic) {
  const agents = async () => {
    const def = definition(), old = await mine(c.beta.agents.list())
    if (!old) { const made = await c.beta.agents.create(def); return { id: ((await mine(c.beta.agents.list())) ?? made).id as string, did: 'created' as const } }
    if (old.metadata.definition === def.metadata.definition) return { id: old.id as string, did: 'up to date' as const }
    // somebody else may be updating him right now; the Santa who is already there can still take the call
    try { await c.beta.agents.update(old.id, { ...def, version: old.version }); return { id: old.id as string, did: 'updated' as const } } catch (e) { console.error('Santa could not be updated:', (e as Error).message); return { id: old.id as string, did: 'not updated' as const } }
  }
  const environments = async () => { const old = await mine(c.beta.environments.list()); if (old) return old.id as string; const made = await c.beta.environments.create(parse(files().environment)); return ((await mine(c.beta.environments.list())) ?? made).id as string }
  const [agent, environment] = await Promise.all([agents(), environments()]); return { agent: agent.id, environment, did: agent.did }
}
