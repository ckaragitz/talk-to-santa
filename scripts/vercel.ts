/** Turns the finished build into Vercel's Build Output format: static files plus one streaming function. */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { build } from 'vite'
import { SECURITY } from '../server/adapter.ts'

const out = '.vercel/output', fn = `${out}/functions/api.func`
rmSync(out, { recursive: true, force: true }); mkdirSync(fn, { recursive: true }); cpSync('dist', `${out}/static`, { recursive: true })
const santa = { agent: readFileSync('agents/santa.md', 'utf8'), environment: readFileSync('environments/north-pole.yaml', 'utf8') }
await build({ configFile: false, define: { __SANTA_FILES__: JSON.stringify(santa) }, publicDir: false, logLevel: 'warn', ssr: { noExternal: true, target: 'node' }, build: { ssr: 'server/vercel.ts', outDir: fn, emptyOutDir: true, target: 'node22', minify: false, rollupOptions: { output: { entryFileNames: 'index.mjs', codeSplitting: false } } } })
writeFileSync(`${fn}/.vc-config.json`, JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, supportsResponseStreaming: true, maxDuration: 60 }, null, 2))
writeFileSync(`${out}/config.json`, JSON.stringify({ version: 3, crons: [{ path: '/api/tidy', schedule: '17 9 * * *' }], routes: [
  { src: '/(.*)', headers: SECURITY, continue: true },
  { src: '/built/(.*)', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
  { src: '/assets/(.*)', headers: { 'cache-control': 'public, max-age=86400' }, continue: true },
  { src: '/api(/.*)?', dest: '/api' }, { handle: 'filesystem' }, { src: '/(.*)', status: 404, dest: '/index.html' },
] }, null, 2))
console.log('Vercel output is ready')
