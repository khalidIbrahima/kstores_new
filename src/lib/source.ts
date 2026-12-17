/** Provenance et campagne d'une visite (copie de maison-kodda src/source.ts, V13 → V32). Module sans dépendance,
    testé par src/lib/source.test.ts. Ordre : utm_source (avec les alias de Meta {{site_source_name}} : fb, ig, msg, an),
    sinon un identifiant de clic (fbclid, gclid, ttclid), sinon le domaine du référent, sinon « direct ». */
const NAMED = ['instagram', 'whatsapp', 'facebook', 'tiktok', 'google', 'pinterest', 'telegram', 'messenger']
const ALIAS: Record<string, string> = { ig: 'instagram', fb: 'facebook', wa: 'whatsapp', tg: 'telegram', twitter: 'x', msg: 'messenger', an: 'audience_network' }
/** Nos propres domaines (dont l'ancien) : un référent venant d'eux n'est pas une provenance. */
const OWN = /(^|\.)(kapitalstores\.com|kapital-stores\.shop)$/
const hostOf = (referrer: string) => { try { return new URL(referrer).hostname.toLowerCase() } catch { return '' } }
const isInstagram = (h: string) => /(^|\.)instagram\.com$/.test(h)

export function sourceOf(search: string, referrer: string, host: string): string {
  const q = new URLSearchParams(search)
  const utm = q.get('utm_source')?.toLowerCase().trim()
  if (utm) {
    const named = ALIAS[utm] ?? (utm === 'x' || utm === 'audience_network' ? utm : NAMED.find(n => utm === n || utm.startsWith(n)))
    return named ?? (utm.replace(/[^a-z0-9_-]/g, '').slice(0, 30) || 'other')
  }
  const h = hostOf(referrer)
  // Clic venu d'un réseau sans balise utm (fbclid n'indique pas forcément une pub).
  if (q.get('fbclid')) return isInstagram(h) ? 'instagram' : 'facebook'
  if (q.get('gclid')) return 'google'
  if (q.get('ttclid')) return 'tiktok'
  if (!h || h === host || OWN.test(h)) return 'direct'
  if (isInstagram(h)) return 'instagram'
  // l.wl.co : lien ouvert depuis WhatsApp (redirection de WhatsApp).
  if (h === 'wa.me' || h === 'l.wl.co' || /(^|\.)whatsapp\.(com|net)$/.test(h)) return 'whatsapp'
  if (/(^|\.)(facebook\.com|fb\.com|fb\.me)$/.test(h)) return 'facebook'
  if (/(^|\.)tiktok\.com$/.test(h)) return 'tiktok'
  if (/(^|\.)google\.[a-z.]+$/.test(h)) return 'google'
  if (/(^|\.)pinterest\.[a-z.]+$/.test(h) || h === 'pin.it') return 'pinterest'
  if (h === 't.me' || /(^|\.)telegram\.(org|me)$/.test(h)) return 'telegram'
  if (h === 't.co' || /(^|\.)(x|twitter)\.com$/.test(h)) return 'x'
  return 'other'
}

/** Nom de campagne (utm_campaign) : minuscules, sans accents, espaces en tirets, seulement [a-z0-9_-], 40 caractères ;
    null s'il n'en reste rien. Même règle que le générateur de liens de l'admin et que la base. */
export function campaignOf(search: string): string | null {
  const v = new URLSearchParams(search).get('utm_campaign')
  return v ? slugCampaign(v) : null
}
export function slugCampaign(v: string): string | null {
  const s = v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
    .replace(/[\s.]+/g, '-').replace(/[^a-z0-9_-]/g, '').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')
  return s || null
}
