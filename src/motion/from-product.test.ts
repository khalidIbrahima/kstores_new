import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canvasUrl, fileName, photosOf, sourceOf, videoPrice } from './from-product.ts'

const base = { name: 'Microphone USB MAONO AU-A04', price: 54000 }
const now = new Date('2026-12-17T12:00:00Z')

test('videoPrice : même règle que la boutique', () => {
  assert.deepEqual(videoPrice(base, now), { now: 54000 })
  assert.deepEqual(videoPrice({ ...base, old_price: 60000, promotion_active: true, promotion_percentage: 10 }, now), { now: 54000, was: 60000, pct: 10, until: null })
  // promotion inactive, sans pourcentage, ou ancien prix pas plus haut : pas de prix barré
  assert.deepEqual(videoPrice({ ...base, old_price: 60000, promotion_active: false, promotion_percentage: 10 }, now), { now: 54000 })
  // promo activée mais incomplète (impossible en base, contrainte check_promotion_*) : prix normal, comme effective_price
  assert.deepEqual(videoPrice({ ...base, old_price: 60000, promotion_active: true, promotion_percentage: null }, now), { now: 60000 })
  assert.deepEqual(videoPrice({ ...base, old_price: 54000, promotion_active: true, promotion_percentage: 10 }, now), { now: 54000 })
  assert.equal(videoPrice({ ...base, price: 0 }, now), null)
})

test('videoPrice : « Jusqu’au » seulement si la fin est à venir', () => {
  const p = { ...base, old_price: 60000, promotion_active: true, promotion_percentage: 10 }
  assert.equal(videoPrice({ ...p, promotion_end_date: '2027-01-05T23:59' }, now)?.until, '2027-01-05')
  // promo terminée : prix normal, sans prix barré (la boutique facture le prix normal)
  assert.deepEqual(videoPrice({ ...p, promotion_start_date: '2026-11-01T00:00', promotion_end_date: '2026-12-01T00:00' }, now), { now: 60000 })
  // programmée : prix normal
  assert.deepEqual(videoPrice({ ...p, promotion_start_date: '2026-12-20T00:00', promotion_end_date: '2027-01-05T00:00' }, now), { now: 60000 })
  assert.equal(videoPrice({ ...p, promotion_end_date: 'n’importe quoi' }, now)?.until, null)
})

test('photos, adresse lisible par le canevas, source', () => {
  const p = { ...base, image_url: 'https://s.alicdn.com/a.jpg', image_url1: '', image_url2: 'https://s.alicdn.com/a.jpg', image_url3: 'https://x.supabase.co/b.png', image_url4: null }
  assert.deepEqual(photosOf(p), ['https://s.alicdn.com/a.jpg', 'https://x.supabase.co/b.png'])
  assert.equal(canvasUrl('https://s.alicdn.com/a b.jpg?x=1'), '/_next/image?url=https%3A%2F%2Fs.alicdn.com%2Fa%20b.jpg%3Fx%3D1&w=1080&q=90')
  assert.equal(canvasUrl('/assets/x.jpg'), '/assets/x.jpg')
  const s = sourceOf(p, { name: '  ', specs: [' Son 192 kHz ', '', 'a', 'b', 'c', 'd'], withPrice: false })
  assert.equal(s.name, base.name)
  assert.equal(s.price, null)
  assert.deepEqual(s.specs, ['Son 192 kHz', 'a', 'b', 'c'])
})

test('fileName', () => {
  assert.equal(fileName('microphone-usb-maono-au-a04', 'T2'), 'kapitalstores-microphone-usb-maono-au-a04-T2.mp4')
  assert.equal(fileName('Écran Gaming 27"', 'T1'), 'kapitalstores-ecran-gaming-27-T1.mp4')
  assert.equal(fileName('', 'T3'), 'kapitalstores-produit-T3.mp4')
})
