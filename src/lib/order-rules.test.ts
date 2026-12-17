// Run: node --experimental-strip-types --test src/lib/order-rules.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCheckout, samePhone, sameEmail, orderRef, publicOrder, orderSummary, createOrderError } from './order-rules.ts'

const P1 = '11111111-1111-1111-1111-111111111111'
const P2 = '22222222-2222-2222-2222-222222222222'
const base = { name: 'Khalidou', phone: '+221 77 123 45 67', address: 'Dakar, Mermoz', items: [{ product_id: P1, quantity: 1 }] }

test('parseCheckout: prices sent by the browser are dropped', () => {
  const r = parseCheckout({ ...base, total: 1, items: [{ product_id: P1, quantity: 2, price: 1 }] })
  assert.equal(r.ok, true)
  if (r.ok) {
    assert.deepEqual(r.value.items, [{ product_id: P1, quantity: 2 }])
    assert.equal('total' in r.value, false)
  }
})

test('parseCheckout: duplicate lines are merged, the merged quantity is capped', () => {
  const r = parseCheckout({ ...base, items: [{ product_id: P1, quantity: 2 }, { product_id: P2, quantity: 1 }, { product_id: P1.toUpperCase(), quantity: 3 }] })
  assert.equal(r.ok, true)
  if (r.ok) assert.deepEqual(r.value.items, [{ product_id: P1, quantity: 5 }, { product_id: P2, quantity: 1 }])
  assert.equal(parseCheckout({ ...base, items: [{ product_id: P1, quantity: 30 }, { product_id: P1, quantity: 30 }] }).ok, false)
})

test('parseCheckout: bad quantities and ids are refused', () => {
  for (const quantity of [0, -1, 51, 1.5, '2', null]) {
    assert.equal(parseCheckout({ ...base, items: [{ product_id: P1, quantity }] }).ok, false, `quantity ${quantity}`)
  }
  assert.equal(parseCheckout({ ...base, items: [{ product_id: 'abc', quantity: 1 }] }).ok, false)
  assert.equal(parseCheckout({ ...base, items: [] }).ok, false)
  assert.equal(parseCheckout({ ...base, items: Array.from({ length: 31 }, () => ({ product_id: P1, quantity: 1 })) }).ok, false)
})

test('parseCheckout: customer fields', () => {
  assert.equal(parseCheckout({ ...base, name: '   ' }).ok, false)
  assert.equal(parseCheckout({ ...base, phone: '12' }).ok, false)
  assert.equal(parseCheckout({ ...base, address: '' }).ok, false)
  assert.equal(parseCheckout({ ...base, email: 'pas-un-email' }).ok, false)
  const r = parseCheckout({ ...base, email: '  Moi@Example.com ', name: '  Khalidou   Ba ' })
  assert.equal(r.ok, true)
  if (r.ok) {
    assert.equal(r.value.email, 'moi@example.com')
    assert.equal(r.value.name, 'Khalidou Ba')
  }
  const g = parseCheckout({ ...base, geo: { latitude: 14.7, longitude: -17.4 } })
  assert.equal(g.ok && g.value.geo?.latitude, 14.7)
  const bad = parseCheckout({ ...base, geo: { latitude: 'x', longitude: 500 } })
  assert.equal(bad.ok && bad.value.geo, null)
})

test('parseCheckout: statistics fields are cleaned, never required', () => {
  const r = parseCheckout({ ...base, source: 'Mon Site!!', campaign: 'Noël', cart: 'x' })
  assert.equal(r.ok, true)
  if (r.ok) assert.deepEqual([r.value.source, r.value.campaign, r.value.cart], ['monsite', null, null])
  const r2 = parseCheckout({ ...base, source: 'instagram', campaign: 'noel-2026', cart: P1 })
  if (r2.ok) assert.deepEqual([r2.value.source, r2.value.campaign, r2.value.cart], ['instagram', 'noel-2026', P1])
})

test('samePhone: Senegalese formats match, other numbers do not', () => {
  assert.equal(samePhone('+221 77 123 45 67', '771234567'), true)
  assert.equal(samePhone('00221771234567', '77-123-45-67'), true)
  assert.equal(samePhone('771234567', '771234568'), false)
  assert.equal(samePhone('', ''), false)
  assert.equal(samePhone('123', '123'), false)
  assert.equal(samePhone(undefined, '771234567'), false)
})

test('sameEmail', () => {
  assert.equal(sameEmail(' Moi@Example.com', 'moi@example.com'), true)
  assert.equal(sameEmail('', ''), false)
  assert.equal(sameEmail('a@b.c', 'x@b.c'), false)
})

test('orderRef: short number or full uuid only', () => {
  assert.equal(orderRef('#72E417E2'), '72e417e2')
  assert.equal(orderRef(' 72e417e2 '), '72e417e2')
  assert.equal(orderRef(P1), P1)
  assert.equal(orderRef('72e4'), null)
  assert.equal(orderRef('%'), null)
  assert.equal(orderRef('72e417e2-'), null)
})

test('publicOrder keeps only tracking and invoice fields', () => {
  const o = publicOrder({
    id: 'x', created_at: 'd', status: 'pending', total: '1000', user_id: 'secret', wave_checkout_id: 'cos-1',
    userGeolocation: { latitude: 1 },
    shipping_address: { name: 'A', phone: '77', note_interne: 'x', _meta: { shipping_fee: 500, autre: 'x' } },
  }, [{ id: 'i', product_id: 'p', quantity: 2, price: 500, order_id: 'x', products: { name: 'N', image_url: 'u', cost: 1 } }])
  assert.deepEqual(Object.keys(o).sort(), ['created_at', 'id', 'items', 'payment_method', 'payment_status', 'shipping_address', 'status', 'total'])
  assert.deepEqual(o.shipping_address, { name: 'A', phone: '77', _meta: { shipping_fee: 500 } })
  assert.deepEqual(o.items, [{ id: 'i', product_id: 'p', quantity: 2, price: 500, products: { name: 'N', image_url: 'u' } }])
  assert.equal(o.total, 1000)
})

test('orderSummary shows no contact details', () => {
  const s = orderSummary({ id: 'x', created_at: 'd', status: 'pending', total: 1, shipping_address: { firstName: 'A', lastName: 'B', phone: '77', email: 'e' } })
  assert.deepEqual(s.shipping_address, { name: 'A B' })
})

test('createOrderError', () => {
  const e = createOrderError({ message: 'PRODUCT_UNAVAILABLE', details: `${P1},${P2}` })
  assert.equal(e.status, 409)
  assert.deepEqual(e.unavailable, [P1, P2])
  assert.equal(createOrderError({ message: 'boom' }).status, 500)
})
