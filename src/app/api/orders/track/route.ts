import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/api/admin-route'
import { orderRef, orderSummary } from '@/lib/order-rules'

export const dynamic = 'force-dynamic'

/**
 * Order search for the tracking page: the order number (8 characters or full) AND the phone
 * or e-mail given at checkout. Returns a short summary only; the details page needs the full id.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { ref?: unknown; contact?: unknown } | null
  const ref = orderRef(body?.ref)
  const contact = typeof body?.contact === 'string' ? body.contact.trim() : ''
  if (!ref || contact.length < 5 || contact.length > 200) {
    return NextResponse.json({ error: 'Indiquez le numéro de commande et le téléphone ou l’e-mail utilisé.' }, { status: 400 })
  }

  let supabase
  try {
    supabase = getSupabaseAdmin()
  } catch {
    return NextResponse.json({ error: 'Service indisponible.' }, { status: 503 })
  }

  const { data, error } = await supabase.rpc('find_orders', { p_ref: ref, p_contact: contact })
  if (error) {
    console.error('find_orders failed:', error)
    return NextResponse.json({ error: 'Recherche impossible pour le moment.' }, { status: 500 })
  }
  const orders = ((data || []) as Record<string, unknown>[]).map(orderSummary)
  return NextResponse.json({ orders }, { headers: { 'Cache-Control': 'no-store' } })
}
