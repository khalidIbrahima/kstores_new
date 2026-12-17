/* Produits réels utilisés pour les prototypes (lus en base le 17 déc. 2026, en promotion tous les deux).
   Les photos sont servies en local par render.mjs (/assets/, téléchargées depuis la fiche produit, non versionnées).
   Les caractéristiques sont tirées de la description (la colonne properties est vide pour ces produits). */
import type { Source } from '../../src/motion/piece'

export const PROTOS: Record<'dock' | 'mic', Source> = {
  dock: {
    name: 'Docking Station Blueendless',
    price: { now: 36000, was: 40000, pct: 10 },
    specs: ['2 écrans 4K à 60 Hz', 'USB‑C, Thunderbolt 3 et 4', 'Plug & Play, sans pilote', 'Boîtier compact'],
    photos: [0, 1, 2, 3, 4].map(i => `/assets/dock-${i}.jpg`),
  },
  mic: {
    name: 'Microphone USB MAONO AU-A04',
    price: { now: 54000, was: 60000, pct: 10 },
    specs: ['Son 192 kHz / 24 bits', 'Capsule de 16 mm', 'Cardioïde : moins de bruit', 'USB Plug & Play'],
    photos: [0, 1, 2, 3].map(i => `/assets/mic-${i}.jpg`),
  },
}
