import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join, things } from '../src/setup.ts'

test('a typed or pasted list becomes separate gifts', () => {
  assert.deepEqual(things('a drum, a sled'), ['a drum', 'a sled']); assert.deepEqual(things('1. blocks\n2) a kite\r\n- a ball\n• a  big   truck\n\n'), ['blocks', 'a kite', 'a ball', 'a big truck'])
  assert.deepEqual(things('  \n , '), []); assert.deepEqual(things('3 toy cars'), ['3 toy cars'], 'a number of toys is not a list number'); assert.equal(things('x'.repeat(300))[0].length, 90)
})
test('no doubles, and never more than Santa can remember', () => {
  assert.deepEqual(join(['a drum'], ['A Drum', 'a kite']), { out: ['a drum', 'a kite'], full: false })
  const many = Array.from({ length: 50 }, (_, i) => `toy ${i}`), r = join([], many); assert.equal(r.out.length, 40); assert.equal(r.full, true); assert.equal(join(r.out, ['toy 3']).full, false)
})
