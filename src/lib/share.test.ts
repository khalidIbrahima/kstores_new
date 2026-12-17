import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanDescription, clip, shareDescription, shareImageVersion, shareTitle } from './share.ts'

const now = new Date('2026-12-17T20:00:00Z')
const fury = {
  name: 'FuryCube G11 - Tri mode', price: 22000, old_price: 25000, promotion_active: true, promotion_percentage: 12,
  promotion_start_date: '2026-12-17 18:39:00+00', promotion_end_date: '2027-01-03 18:39:00+00',
  description: 'G11 Souris Gaming Tri‑Mode – 12 000 DPI, RGB, Ultra‑Légère\nConnexion 2,4 GHz, Bluetooth & filaire USB‑C',
}

test('titre : nom et prix payé maintenant', () => {
  assert.equal(shareTitle(fury, now), 'FuryCube G11 - Tri mode · 22 000 F CFA')
  assert.equal(shareTitle({ name: 'Tapis', price: 8000 }, now), 'Tapis · 8 000 F CFA')
  // promo terminée : prix normal
  assert.equal(shareTitle(fury, new Date('2027-01-05T00:00:00Z')), 'FuryCube G11 - Tri mode · 25 000 F CFA')
})

test('description : promo en tête, texte nettoyé, 160 caractères au plus', () => {
  const d = shareDescription(fury, now)
  assert.ok(d.startsWith('−12 % jusqu’au 3 janvier (au lieu de 25 000 F CFA). Livraison rapide à Dakar. G11 Souris'), d)
  assert.ok(d.length <= 160)
  assert.equal(shareDescription({ name: 'X', price: 1000, description: null }, now), 'Livraison rapide à Dakar.')
})

test('nettoyage : texte Alibaba et émojis retirés', () => {
  assert.equal(cleanDescription('Hot Selling Led Strip , Find Complete Details about Hot Selling Led from Shenzhen Co on Alibaba.com'), 'Hot Selling Led Strip')
  assert.equal(cleanDescription('🎙️ Microphone USB – Qualité Studio\n\n🎧 Son'), 'Microphone USB – Qualité Studio Son')
  assert.equal(clip('un deux trois quatre cinq', 14), 'un deux trois…')
})

test('version de l’image : change avec le prix, pas sans raison', () => {
  const a = shareImageVersion(fury, now)
  assert.equal(a, shareImageVersion({ ...fury }, now))
  assert.notEqual(a, shareImageVersion({ ...fury, price: 21000 }, now))
  assert.notEqual(a, shareImageVersion(fury, new Date('2027-01-05T00:00:00Z')))
})
