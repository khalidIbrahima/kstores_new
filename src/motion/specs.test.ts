import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shortSpec, specsFrom, SPEC_MAX } from './specs.ts'

test('shortSpec : puce retirée, titre avant les deux-points, coupe au mot', () => {
  assert.equal(shortSpec('• Construction Gasket Mount'), 'Construction Gasket Mount')
  assert.equal(shortSpec('Alimentation USB-C (5V/2A), puissance environ 10–11W'), 'Alimentation USB-C')
  assert.equal(shortSpec('Format Compact 60 % : seules les touches essentielles'), 'Format Compact 60 %')
  const long = shortSpec('Revêtement en cuir synthétique PU durable, facile à nettoyer.')
  assert.ok(long.length <= SPEC_MAX, long)
  assert.equal(long, 'Revêtement en cuir synthétique PU')
  assert.equal(shortSpec('   '), '')
  assert.equal(shortSpec('ventilateur rapide.'), 'Ventilateur rapide')
})

test('specsFrom : lignes après « Caractéristiques principales : », 4 au plus, sans doublon', () => {
  const d = `Chaise Gaming – Cuir PU\nOffrez-vous un siège confortable.\n\nCaractéristiques principales :\n\nRevêtement en cuir synthétique PU durable, facile à nettoyer.\n\nDossier haut en style « racing » avec coussin lombaire.\n\nAccoudoirs ajustables pour s’adapter\nAccoudoirs ajustables pour s’adapter\nInclinaison jusqu'à 155°\nRoulettes silencieuses`
  const s = specsFrom(d)
  assert.equal(s.length, 4)
  assert.equal(s[0], 'Revêtement en cuir synthétique PU')
  assert.equal(s[2], 'Accoudoirs ajustables')
  assert.equal(s[3], "Inclinaison jusqu'à 155°")
  for (const x of s) assert.ok(x.length <= SPEC_MAX, x)
})

test('specsFrom : rien d’inventé sans titre ni properties', () => {
  assert.deepEqual(specsFrom('Tapis de souris de jeu confortable et personnalisé de haute qualité'), [])
  assert.deepEqual(specsFrom(null), [])
})

test('specsFrom : properties d’abord', () => {
  assert.deepEqual(specsFrom('', { Stockage: '128 Go', Écran: '6,5 pouces', vide: '', obj: { a: 1 } }), ['Stockage 128 Go', 'Écran 6,5 pouces'])
})

test('specsFrom : titre précédé d’un emoji, arrêt au titre suivant ; liste sans titre', () => {
  const mic = `🎙️ Microphone USB – Qualité Studio\nLe micro est conçu pour les créateurs. Il est simple.\n\n🎧 Caractéristiques principales :\nQualité audio haute résolution : Convertisseur 192kHz/24bit.\n\nDirectivité cardioïde : Idéal pour la voix.\n\nAccessoires inclus :\n\nBras articulé réglable`
  assert.deepEqual(specsFrom(mic), ['Qualité audio haute résolution', 'Directivité cardioïde'])
  const dock = `USB‑C MST Hub – Double DisplayPort 4K\n\nDeux sorties DisplayPort jusqu’à 4K @ 60 Hz chacune\n\nPlug & Play, sans pilote ni alimentation externe\n\nBoîtier compact et certifié CE/FCC/RoHS`
  const s = specsFrom(dock)
  assert.equal(s.length, 3)
  for (const x of s) assert.ok(x.length <= SPEC_MAX, x)
  assert.equal(s[1], 'Plug & Play')
})
