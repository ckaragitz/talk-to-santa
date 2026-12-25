/**
 * Creates Santa (or updates him) in your Claude Console from agents/santa.md, and finds or designs his voice.
 * Safe to run again: nothing is duplicated and nothing is deleted.
 *   npm run setup            both
 *   npm run setup -- agent   only the agent
 *   npm run setup -- voice   only the voice
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parse } from 'yaml'
import { APP, claude } from '../server/brain.ts'
import { config } from '../server/config.ts'
import { VOICE_BRIEF, VOICE_NAME, VOICE_SAMPLE } from '../server/voice.ts'

try { process.loadEnvFile() } catch { /* no .env file */ }
const only = process.argv[2]
const find = async (list: AsyncIterable<any>) => { for await (const x of list) if (x.metadata?.app === APP && !x.archived_at) return x; return null }

export function readAgent(text = readFileSync(new URL('../agents/santa.md', import.meta.url), 'utf8')) {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text); if (!m) throw new Error('agents/santa.md needs a header between two --- lines')
  const head = parse(m[1]); if (process.env.SANTA_MODEL) head.model = { ...head.model, id: process.env.SANTA_MODEL }
  return { ...head, system: m[2].trim(), tools: [] }
}

async function agent() {
  if (!config.anthropicKey) throw new Error('Set ANTHROPIC_API_KEY first')
  const c = claude(), def = readAgent(), envDef = parse(readFileSync(new URL('../environments/north-pole.yaml', import.meta.url), 'utf8'))
  const env = (await find(c.beta.environments.list())) ?? (await c.beta.environments.create(envDef))
  const old = await find(c.beta.agents.list())
  const a = old ? await c.beta.agents.update(old.id, { ...def, version: old.version }) : await c.beta.agents.create(def)
  console.log(`Santa is ${old ? (a.version === old.version ? 'up to date' : 'updated') : 'created'}.\n  SANTA_AGENT_ID=${a.id}\n  SANTA_ENVIRONMENT_ID=${env.id}`)
}

async function voice() {
  if (!config.elevenKey) throw new Error('Set ELEVENLABS_API_KEY first')
  const api = async (path: string, body?: unknown) => { const r = await fetch(config.elevenBase + path, { method: body ? 'POST' : 'GET', headers: { 'xi-api-key': config.elevenKey, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); if (!r.ok) throw new Error(`ElevenLabs said ${r.status}: ${(await r.text()).slice(0, 300)}`); return r.json() as Promise<any> }
  const mine = ((await api('/v1/voices')).voices as any[]).find((v) => v.name === VOICE_NAME)
  if (mine) { console.log(`Santa's voice is ready.\n  SANTA_VOICE_ID=${mine.voice_id}`); return }
  const d = await api('/v1/text-to-voice/design?output_format=mp3_44100_128', { voice_description: VOICE_BRIEF, model_id: 'eleven_ttv_v4', text: VOICE_SAMPLE, guidance_scale: 5 })
  mkdirSync('voice-previews', { recursive: true }); d.previews.forEach((p: any, i: number) => writeFileSync(`voice-previews/santa-${i + 1}.mp3`, Buffer.from(p.audio_base_64, 'base64')))
  const pick = Math.min(d.previews.length, Math.max(1, Number(process.env.SANTA_VOICE_PICK) || 1)), v = await api('/v1/text-to-voice', { voice_name: VOICE_NAME, voice_description: VOICE_BRIEF, generated_voice_id: d.previews[pick - 1].generated_voice_id })
  console.log(`Santa has a voice (preview ${pick} of ${d.previews.length}; listen in voice-previews/).\n  SANTA_VOICE_ID=${v.voice_id}`)
}

if (process.argv[1]?.endsWith('setup.ts')) { try { if (only !== 'voice') await agent(); if (only !== 'agent') await voice() } catch (e) { console.error((e as Error).message); process.exitCode = 1 } }
