// Relais /api/track (src/lib/track-relay.ts). npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allowedOrigin, buildTrackPayload, clientIp, isTeam } from './track-relay.ts'

const H = (o: Record<string, string>) => new Headers(o)

test('origines : la boutique, ses prévisualisations et le poste local seulement', () => {
  assert.equal(allowedOrigin(H({ origin: 'https://kapitalstores.com' })), true)
  assert.equal(allowedOrigin(H({ origin: 'https://www.kapitalstores.com' })), true)
  assert.equal(allowedOrigin(H({ origin: 'https://kstores-new-git-x-khalid.vercel.app' })), true)
  assert.equal(allowedOrigin(H({ origin: 'http://localhost:3000' })), true)
  assert.equal(allowedOrigin(H({ referer: 'https://kapitalstores.com/products/x' })), true)
  assert.equal(allowedOrigin(H({ origin: 'https://evil.com' })), false)
  assert.equal(allowedOrigin(H({ origin: 'https://kapitalstores.com.evil.com' })), false)
  assert.equal(allowedOrigin(H({})), false)
})

test('appareil de l\'équipe', () => {
  assert.equal(isTeam(H({ cookie: 'a=1; ks_equipe=1' })), true)
  assert.equal(isTeam(H({ cookie: 'ks_equipe=' })), false)
  assert.equal(isTeam(H({ cookie: 'xks_equipe=1' })), false)
})

test('IP : x-real-ip d\'abord, sinon la 1re adresse transmise par Vercel', () => {
  assert.equal(clientIp(H({ 'x-real-ip': '41.82.1.1', 'x-forwarded-for': '9.9.9.9' })), '41.82.1.1')
  assert.equal(clientIp(H({ 'x-forwarded-for': '41.82.1.2, 10.0.0.1' })), '41.82.1.2')
})

test('corps : types connus, champs bornés, lieu pris des en-têtes Vercel, aucun prix transmis', () => {
  const h = H({ 'user-agent': 'Mozilla/5.0', 'x-real-ip': '41.82.1.1', 'x-vercel-ip-country': 'SN',
    'x-vercel-ip-country-region': 'DK', 'x-vercel-ip-city': 'Gu%C3%A9diawaye' })
  const p = buildTrackPayload(JSON.stringify({ kind: 'view', path: '/x', source: 'instagram', campaign: 'noel', country: 'US', ip: '1.1.1.1' }), h)!
  assert.equal(p.country, 'SN', 'le pays du corps est ignoré')
  assert.equal(p.ip, '41.82.1.1', 'l\'IP du corps est ignorée')
  assert.equal(p.city, 'Guédiawaye')
  assert.equal(p.region, 'DK')
  const c = buildTrackPayload(JSON.stringify({ kind: 'panier', cart: 'c', items: [{ product_id: 'p', qty: 2, price: 1 }] }), h)!
  assert.deepEqual(c.items, [{ product_id: 'p', qty: 2 }])
  assert.equal(buildTrackPayload(JSON.stringify({ kind: 'hack' }), h), null)
  assert.equal(buildTrackPayload('pas du json', h), null)
  assert.equal(buildTrackPayload('[]', h), null)
  assert.equal(buildTrackPayload('x'.repeat(5000), h), null)
})
