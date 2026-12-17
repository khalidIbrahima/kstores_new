// Provenance et campagne (src/lib/source.ts), repris de maison-kodda. npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignOf, slugCampaign, sourceOf } from './source.ts'

const H = 'kapitalstores.com'
test('utm_campaign nettoyé : minuscules, sans accents, [a-z0-9_-], 40 caractères, sinon null', () => {
  assert.equal(campaignOf('?utm_campaign=noel-2026'), 'noel-2026')
  assert.equal(campaignOf('?utm_campaign=No%C3%ABl%202026'), 'noel-2026')
  assert.equal(campaignOf('?utm_campaign=Tabaski_Promo!!'), 'tabaski_promo')
  assert.equal(campaignOf('?utm_campaign=%20--Robes%20%20d%C3%A9c.--%20'), 'robes-dec')
  assert.equal(campaignOf('?utm_campaign=' + 'a'.repeat(60)), 'a'.repeat(40))
  assert.equal(campaignOf('?utm_campaign=' + 'a'.repeat(39) + '-b'), 'a'.repeat(39), 'pas de tiret final après la coupe')
  assert.equal(campaignOf('?utm_campaign=%F0%9F%8E%84%21'), null)
  assert.equal(campaignOf('?utm_campaign='), null)
  assert.equal(campaignOf('?utm_source=instagram'), null)
  assert.equal(slugCampaign('Soldes Été 2027'), 'soldes-ete-2027')
  for (const s of ['noel-2026', 'tabaski_promo', 'a'.repeat(40)]) assert.match(s, /^[a-z0-9_-]{1,40}$/) // règle de la base
})

test('valeurs dynamiques de Meta ({{site_source_name}}) : fb, ig, msg, an', () => {
  assert.equal(sourceOf('?utm_source=fb&utm_medium=paid&utm_campaign=noel', '', H), 'facebook')
  assert.equal(sourceOf('?utm_source=ig', '', H), 'instagram')
  assert.equal(sourceOf('?utm_source=msg', '', H), 'messenger')
  assert.equal(sourceOf('?utm_source=an', '', H), 'audience_network')
  assert.equal(sourceOf('?utm_source=IG', 'https://l.facebook.com/', H), 'instagram', 'utm prioritaire sur le référent')
  assert.equal(sourceOf('?utm_source=messenger', '', H), 'messenger')
  assert.equal(sourceOf('?utm_source=audience_network', '', H), 'audience_network')
  assert.equal(sourceOf('?utm_source=whatsapp', '', H), 'whatsapp')
  assert.equal(sourceOf('?utm_source=Mon%20Site!!', '', H), 'monsite')
})

test('identifiants de clic sans utm : fbclid, gclid, ttclid', () => {
  assert.equal(sourceOf('?fbclid=IwAR123', '', H), 'facebook')
  assert.equal(sourceOf('?fbclid=IwAR123', 'https://m.facebook.com/', H), 'facebook')
  assert.equal(sourceOf('?gclid=Cj0K', '', H), 'google')
  assert.equal(sourceOf('?ttclid=E.C.P', '', H), 'tiktok')
  assert.equal(sourceOf('?fbclid=x&utm_source=whatsapp', 'https://l.instagram.com/', H), 'whatsapp', 'utm prioritaire')
})

test('référent instagram.com + fbclid → instagram ; sans clic, référents inchangés', () => {
  assert.equal(sourceOf('?fbclid=PAZXh0', 'https://l.instagram.com/', H), 'instagram')
  assert.equal(sourceOf('?fbclid=PAZXh0', 'https://www.instagram.com/', H), 'instagram')
  assert.equal(sourceOf('', 'https://l.instagram.com/', H), 'instagram')
  assert.equal(sourceOf('', '', H), 'direct')
  assert.equal(sourceOf('', 'https://kapitalstores.com/products/x', H), 'direct')
  assert.equal(sourceOf('', 'https://www.google.sn/', H), 'google')
  assert.equal(sourceOf('', 'https://exemple.org/', H), 'other')
})

test('KapitalStores : ancien domaine et lien WhatsApp (l.wl.co)', () => {
  assert.equal(sourceOf('', 'https://kapital-stores.shop/', H), 'direct')
  assert.equal(sourceOf('', 'https://www.kapitalstores.com/', H), 'direct')
  assert.equal(sourceOf('', 'https://l.wl.co/', H), 'whatsapp')
  assert.equal(sourceOf('?utm_source=twitter', '', H), 'x')
})
