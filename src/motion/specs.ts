/* Caractéristiques courtes proposées pour la vidéo, tirées de la fiche (properties, sinon description).
   Ce n'est qu'un préremplissage : l'admin les relit et les corrige dans la feuille « Vidéo ». Fonctions pures (testées). */

/** Longueur visée d'une caractéristique : au-delà, elle ne tient plus en une ligne lisible dans les styles. */
export const SPEC_MAX = 34
const TAIL = /^([\d.,]+|jusqu[’']\S*|pour|de|du|des|d[’']\S*|à|au|aux|en|et|ou|avec|sans|la|le|les|l[’']\S*|un|une|sur|par|dans|for|with|and|the|of|to)$/i
const HEADINGS = /^(caract[ée]ristiques?( principales| techniques)?|points? forts?|sp[ée]cifications?|avantages?|fonctionnalit[ée]s?)\s*:?\s*$/i

/** Raccourcit une ligne : avant le premier « : », « . », « ; », « , » ou tiret long si cela suffit, puis coupe au dernier mot entier. */
export function shortSpec(line: string, max = SPEC_MAX): string {
  let s = line.replace(/^[\s•·\-–—*✓✔►▶➤●○◆\d.)]+/u, '').replace(/\s+/g, ' ').trim()
  if (!s) return ''
  // « Titre : détail » : le titre seul s'il est parlant, sinon tout
  const colon = s.indexOf(' :') >= 0 ? s.indexOf(' :') : s.indexOf(':')
  if (colon >= 4 && colon <= max) s = s.slice(0, colon).trim()
  if (s.length > max) {
    const cut = s.search(/[.;,–—(]/)
    if (cut >= 6 && cut <= max) s = s.slice(0, cut).trim()
  }
  if (s.length > max) {
    const words = s.slice(0, max + 1).split(' ')
    words.pop()
    // pas de mot-outil ni de nombre privé de son unité en fin de ligne (« Accoudoirs ajustables pour », « … de 16 »)
    while (words.length > 2 && TAIL.test(words[words.length - 1])) words.pop()
    s = words.join(' ').replace(/[\s,;:–—-]+$/, '')
  }
  s = s.replace(/[.;:,]+$/, '').trim()
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Jusqu'à 4 caractéristiques : d'abord `properties` (« Clé : valeur »), puis les lignes qui suivent un titre
    « Caractéristiques » ou « Points forts » de la description. Rien d'inventé : liste vide si rien ne s'y prête. */
export function specsFrom(description: string | null | undefined, properties?: Record<string, unknown> | null): string[] {
  const out: string[] = []
  const push = (s: string) => {
    const v = shortSpec(s)
    if (v.length >= 3 && !out.some(o => o.toLowerCase() === v.toLowerCase())) out.push(v)
  }
  if (properties && typeof properties === 'object') {
    for (const [k, v] of Object.entries(properties)) {
      if (out.length >= 4) break
      if (v == null || v === '' || typeof v === 'object') continue
      const val = String(v).trim()
      // « Stockage 128 Go » si la clé et la valeur tiennent ensemble, sinon la valeur seule
      push(k.length + val.length + 1 <= SPEC_MAX ? `${k.trim()} ${val}` : val)
    }
  }
  if (out.length < 4 && description) {
    const lines = description.split(/\r?\n/).map(l => l.trim())
    const bare = (l: string) => l.replace(/^[^\p{L}]+/u, '')
    const start = lines.findIndex(l => HEADINGS.test(bare(l)))
    if (start >= 0) {
      // lignes sous le titre, jusqu'au titre suivant (« Accessoires inclus : »…)
      for (const l of lines.slice(start + 1)) {
        if (out.length >= 4) break
        if (!l) continue
        if (/^[^.]{2,40}:\s*$/.test(l)) break
        push(l)
      }
    } else {
      // sans titre : les lignes courtes qui suivent la première (titre de la fiche) sont souvent une liste
      for (const l of lines.slice(1)) {
        if (out.length >= 4) break
        if (l && l.length <= 70 && !/[.!?]\s+\S/.test(l)) push(l)
      }
    }
  }
  return out.slice(0, 4)
}
