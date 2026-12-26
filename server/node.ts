/** Small production server for a container host such as Cloud Run. */
import { createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { pipeline } from 'node:stream'
import { extname, join, normalize, sep } from 'node:path'
import { api, SECURITY } from './adapter.ts'

const ROOT = join(import.meta.dirname, '..', 'dist'), PORT = Number(process.env.PORT || 8080)
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.bin': 'application/octet-stream', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' }

export const server = createServer((req, res) => {
  const path = decode((req.url ?? '/').split('?')[0])
  if (path === '/api' || path.startsWith('/api/')) { void api(req, res); return }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return }
  let file = normalize(join(ROOT, path)), size = -1
  if (file !== ROOT && !file.startsWith(ROOT + sep)) { res.writeHead(404).end(); return }
  if (path.endsWith('/')) file = join(file, 'index.html')
  try { const s = statSync(file); if (s.isFile()) size = s.size } catch { /* not found */ }
  if (size < 0) { res.writeHead(404, SECURITY).end('Not found'); return }
  res.writeHead(200, { ...SECURITY, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': size, 'cache-control': path.startsWith('/built/') ? 'public, max-age=31536000, immutable' : path.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache' })
  if (req.method === 'HEAD') res.end(); else pipeline(createReadStream(file), res, () => {})
})
function decode(s: string) { try { return decodeURIComponent(s).replace(/\0/g, '') } catch { return '/404' } }
server.listen(PORT, () => console.log(`Santa is listening on port ${PORT}`))
for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref() })
