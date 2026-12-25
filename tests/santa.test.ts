import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { claude } from '../server/brain.ts'
import { definition, ensureSanta } from '../server/santa.ts'
import { useWorld, world, type World } from './fakes.ts'

let w: World
before(async () => { w = await world(); useWorld(w) }); after(() => w.close())
const ours = (a: any[]) => a.filter((x) => x.metadata?.app === 'talk-to-santa')

test('the first call creates Santa and his locked-down environment, and only once', async () => {
  w.agents = [{ id: 'agent_other', metadata: {} }]; w.environments = []
  const a = await ensureSanta(claude()), b = await ensureSanta(claude())
  assert.equal(a.did, 'created'); assert.equal(b.did, 'up to date'); assert.equal(a.agent, b.agent); assert.equal(a.environment, b.environment)
  assert.equal(ours(w.agents).length, 1); assert.equal(w.environments.length, 1); assert.deepEqual(w.environments[0].config.networking, { type: 'limited', allow_package_managers: false, allow_mcp_servers: false })
  const s = ours(w.agents)[0]; assert.deepEqual(s.tools, []); assert.match(s.system, /^You are Santa Claus/); assert.equal(s.name, 'Santa Claus')
})
test('two devices ringing at once agree on one Santa', async () => {
  w.agents = []; w.environments = []
  await Promise.all([ensureSanta(claude()), ensureSanta(claude()), ensureSanta(claude())])
  const [a, b] = await Promise.all([ensureSanta(claude()), ensureSanta(claude())]); assert.equal(a.agent, b.agent); assert.equal(a.environment, b.environment)
})
test('a changed character file updates him in place', async () => {
  w.agents = [{ id: 'agent_santa', version: 4, metadata: { app: 'talk-to-santa', definition: 'older' }, system: 'old' }]
  const a = await ensureSanta(claude()); assert.equal(a.did, 'updated'); assert.equal(a.agent, 'agent_santa'); assert.equal(w.agents.length, 1); assert.equal(w.agents[0].version, 5); assert.equal(w.agents[0].system, definition().system)
  assert.equal((await ensureSanta(claude())).did, 'up to date')
})
test('an archived Santa is left alone', async () => {
  w.agents = [{ id: 'agent_old', version: 1, archived_at: '2026-01-01T00:00:00Z', metadata: { app: 'talk-to-santa' } }]
  const a = await ensureSanta(claude()); assert.equal(a.did, 'created'); assert.notEqual(a.agent, 'agent_old')
})
