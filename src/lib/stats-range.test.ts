// Période des statistiques (src/lib/stats-range.ts). npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseRange, preset } from './stats-range.ts'

test('parseRange : bornes de la base', () => {
  const T = '2026-12-17'
  assert.deepEqual(parseRange('2026-12-11', T, T), { from: '2026-12-11', to: T })
  assert.equal(parseRange('2026-09-16', T, T), null, '93 jours')
  assert.deepEqual(parseRange('2026-09-17', T, T), { from: '2026-09-17', to: T }, '92 jours')
  assert.equal(parseRange(T, '2026-12-18', T), null, 'futur')
  assert.equal(parseRange('2026-12-10', '2026-12-09', T), null, 'début après fin')
  assert.equal(parseRange('2025-06-30', '2025-07-02', T), null, 'avant l\'historique')
  assert.equal(parseRange('2026-02-30', '2026-03-01', T), null, 'date impossible')
  assert.equal(parseRange(null, T, T), null)
  assert.equal(parseRange('17/12/2026', T, T), null)
})

test('preset : jours UTC', () => {
  const now = new Date('2026-12-17T23:30:00Z')
  assert.deepEqual(preset('today', now), { from: '2026-12-17', to: '2026-12-17' })
  assert.deepEqual(preset('yesterday', now), { from: '2026-12-16', to: '2026-12-16' })
  assert.deepEqual(preset('7d', now), { from: '2026-12-11', to: '2026-12-17' })
  assert.deepEqual(preset('30d', now), { from: '2026-11-18', to: '2026-12-17' })
  assert.deepEqual(preset('90d', now), { from: '2026-09-19', to: '2026-12-17' })
})
