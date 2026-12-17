/** Appareils de l'équipe : leurs visites de la boutique ne sont pas comptées (repris de maison-kodda src/equipe.ts).
    L'admin pose le cookie ks_equipe=1 quand une session admin est ouverte (renouvelé à chaque ouverture, 400 jours,
    rien de personnel). src/lib/track.ts n'envoie rien avec ce cookie, et /api/track l'ignore aussi.
    « Compter mes visites de la boutique » (Statistiques) le retire et s'en souvient sur cet appareil. */
export const TEAM_COOKIE = 'ks_equipe'
const OPT = 'ks-compter-visites' // '1' : cet appareil veut être compté (cookie retiré et plus reposé)

export const hasTeam = (cookie: string) => /(?:^|;\s*)ks_equipe=1(?:;|$)/.test(cookie || '')
/** Domaine du cookie : .kapitalstores.com en production (boutique et www), sinon le site courant seulement. */
export const teamDomain = (host: string) =>
  host === 'kapitalstores.com' || host.endsWith('.kapitalstores.com') ? '.kapitalstores.com' : null
/** Texte à écrire dans document.cookie pour poser (on) ou retirer le cookie. */
export function teamCookie(host: string, on: boolean): string {
  const d = teamDomain(host)
  const secure = host === 'localhost' || host === '127.0.0.1' ? '' : '; Secure'
  return `${TEAM_COOKIE}=${on ? '1' : ''}${d ? `; Domain=${d}` : ''}; Path=/; Max-Age=${on ? 400 * 86400 : 0}${secure}; SameSite=Lax`
}

const opt = () => { try { return localStorage.getItem(OPT) === '1' } catch { return false } }
const write = (on: boolean) => { document.cookie = teamCookie(location.hostname, on) }

/** Session admin ouverte : pose (renouvelle) le cookie, sauf si cet appareil a choisi d'être compté. */
export function markTeam() { if (!opt()) write(true) }
/** État de l'interrupteur « Compter mes visites de la boutique ». */
export const countsMe = () => !hasTeam(document.cookie)
export function setCountMe(count: boolean) {
  try { if (count) localStorage.setItem(OPT, '1'); else localStorage.removeItem(OPT) } catch { /* stockage indisponible */ }
  write(!count)
}
