/** Période des statistiques : deux dates AAAA-MM-JJ (UTC = heure de Dakar), au plus 92 jours, pas dans le futur,
    pas avant le début de l'historique. Même règle que la base (admin_stats / admin_carts). */
export const HISTORY_START = '2025-07-01'
const DAY = 86400000

export const isoDay = (d: Date) => d.toISOString().slice(0, 10)

export function parseRange(from: string | null, to: string | null, today = isoDay(new Date())): { from: string; to: string } | null {
  const re = /^\d{4}-\d{2}-\d{2}$/
  if (!from || !to || !re.test(from) || !re.test(to)) return null
  const f = Date.parse(from + 'T00:00:00Z')
  const t = Date.parse(to + 'T00:00:00Z')
  if (!Number.isFinite(f) || !Number.isFinite(t) || isoDay(new Date(f)) !== from || isoDay(new Date(t)) !== to) return null
  if (f > t || to > today || from < HISTORY_START || (t - f) / DAY > 91) return null
  return { from, to }
}

export type PresetKey = 'today' | 'yesterday' | '7d' | '30d' | '90d'
/** Périodes toutes faites, calculées en UTC. */
export function preset(key: PresetKey, now = new Date()): { from: string; to: string } {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const back = (n: number) => isoDay(new Date(today - n * DAY))
  switch (key) {
    case 'today': return { from: back(0), to: back(0) }
    case 'yesterday': return { from: back(1), to: back(1) }
    case '7d': return { from: back(6), to: back(0) }
    case '30d': return { from: back(29), to: back(0) }
    case '90d': return { from: back(89), to: back(0) }
  }
}
