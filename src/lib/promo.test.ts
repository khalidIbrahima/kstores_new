import { test } from 'node:test'
import assert from 'node:assert/strict'
import { basePrice, discounted, promoDate, promoOf, shopPrice } from './promo.ts'

const now = new Date('2026-12-17T18:00:00Z')
const chaise = { price: 92000, old_price: 115000, promotion_active: true, promotion_percentage: 20 }

test('promo en cours sans dates', () => {
  assert.deepEqual(promoOf(chaise, now), { state: 'live', price: 92000, was: 115000, pct: 20, start: null, end: null })
  assert.equal(shopPrice(chaise, now), 92000)
  assert.equal(basePrice(chaise), 115000)
})

test('dates : programmée, en cours, terminée (fin exclue)', () => {
  const p = { ...chaise, promotion_start_date: '2026-12-20T08:00', promotion_end_date: '2027-01-03 18:39:00+00' }
  assert.equal(promoOf(p, now).state, 'scheduled')
  assert.equal(shopPrice(p, now), 115000)
  assert.equal(promoOf(p, new Date('2026-12-20T08:00:00Z')).state, 'live')
  assert.equal(shopPrice(p, new Date('2027-01-01T00:00:00Z')), 92000)
  assert.equal(promoOf(p, new Date('2027-01-03T18:39:00Z')).state, 'ended')
  assert.equal(shopPrice(p, new Date('2027-01-04T00:00:00Z')), 115000)
  assert.equal(promoOf(p, new Date('2027-01-04T00:00:00Z')).was, null)
})

test('promo coupée ou incomplète : pas de prix barré', () => {
  assert.deepEqual(promoOf({ price: 7000 }, now), { state: 'none', price: 7000, was: null, pct: null, start: null, end: null })
  assert.equal(promoOf({ ...chaise, promotion_active: false }, now).was, null)
  assert.equal(shopPrice({ ...chaise, promotion_active: false }, now), 92000)
  // activée sans pourcentage : le déclencheur met old_price = price
  assert.equal(promoOf({ price: 8000, old_price: 8000, promotion_active: true, promotion_percentage: null }, now).state, 'none')
  assert.equal(shopPrice({ price: 8000, old_price: 8000, promotion_active: true, promotion_percentage: null }, now), 8000)
  // pourcentage hors bornes
  assert.equal(promoOf({ ...chaise, promotion_percentage: 0 }, now).state, 'none')
  assert.equal(promoOf({ ...chaise, promotion_percentage: 100 }, now).state, 'none')
})

test('prix venus de PostgREST en texte', () => {
  const p = { price: '54000.000' as unknown as number, old_price: '60000' as unknown as number, promotion_active: true, promotion_percentage: 10 }
  assert.deepEqual([promoOf(p, now).price, promoOf(p, now).was], [54000, 60000])
})

test('promoDate et arrondi', () => {
  assert.equal(promoDate('2027-01-03T18:39')?.toISOString(), '2027-01-03T18:39:00.000Z')
  assert.equal(promoDate('2027-01-03 18:39:00+00')?.toISOString(), '2027-01-03T18:39:00.000Z')
  assert.equal(promoDate('n’importe quoi'), null)
  assert.equal(promoDate(null), null)
  assert.equal(discounted(7999, 15), 6799)
  assert.equal(discounted(115000, 20), 92000)
})
