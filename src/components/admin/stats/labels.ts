/** Libellés des statistiques (provenances, appareils, pays). */
const SOURCES: Record<string, string> = {
  direct: 'Direct', instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', tiktok: 'TikTok',
  google: 'Google', messenger: 'Messenger', audience_network: 'Audience Network (Meta)', x: 'X', pinterest: 'Pinterest',
  telegram: 'Telegram', other: 'Autres sites',
}
export const sourceLabel = (s: string | null | undefined) => (s ? SOURCES[s] ?? s : 'Direct')
export const deviceLabel = (d: string) => (d === 'desktop' ? 'Ordinateur' : 'Téléphone')

let names: Intl.DisplayNames | null = null
export function countryName(code: string | null): string {
  if (!code) return 'Inconnu'
  try {
    names ??= new Intl.DisplayNames(['fr'], { type: 'region' })
    return names.of(code) || code
  } catch {
    return code
  }
}
/** Drapeau en emoji à partir du code ISO2 ; vide si inconnu. */
export const flag = (code: string | null) =>
  code && /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map(c => 0x1f1a5 + c.charCodeAt(0))) : ''

export const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0)
export const nf = (n: number) => new Intl.NumberFormat('fr-FR').format(n)
