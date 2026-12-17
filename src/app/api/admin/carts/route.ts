import { NextResponse } from 'next/server'
import { withAdmin, bad } from '@/lib/api/admin-route'
import { parseRange } from '@/lib/stats-range'

export const dynamic = 'force-dynamic'

/** Paniers anonymes (admins). La base (admin_carts) n'est exécutable que par la clé serveur. */
export const GET = withAdmin(async (req, { supabase }) => {
  const sp = req.nextUrl.searchParams
  const range = parseRange(sp.get('from'), sp.get('to'))
  if (!range) return bad('Période invalide (92 jours au plus, pas dans le futur).')
  const { data, error } = await supabase.rpc('admin_carts', { p_from: range.from, p_to: range.to })
  if (error) {
    if (/admin_carts|function/i.test(error.message)) return bad('Suivi des paniers pas encore installé en base.', 503)
    return bad(error.message, 500)
  }
  return NextResponse.json({ carts: data }, { headers: { 'Cache-Control': 'no-store' } })
})
