import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/api/admin-route'
import { isUuid, publicOrder } from '@/lib/order-rules'

export const dynamic = 'force-dynamic'

/**
 * One order, for its tracking, confirmation and invoice pages. The full id (a random uuid, sent
 * only to the customer by e-mail and WhatsApp) is the key; only customer-facing fields come back.
 */
export async function GET(_req: NextRequest, context: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await context.params
  if (!isUuid(orderId)) return NextResponse.json({ error: 'Commande introuvable.' }, { status: 404 })

  let supabase
  try {
    supabase = getSupabaseAdmin()
  } catch {
    return NextResponse.json({ error: 'Service indisponible.' }, { status: 503 })
  }

  const [orderRes, itemsRes] = await Promise.all([
    supabase.from('orders').select('*').eq('id', orderId).maybeSingle(),
    supabase.from('order_items').select('id, product_id, quantity, price, products(name, image_url)').eq('order_id', orderId),
  ])
  if (orderRes.error || itemsRes.error) {
    return NextResponse.json({ error: 'Lecture impossible pour le moment.' }, { status: 500 })
  }
  if (!orderRes.data) return NextResponse.json({ error: 'Commande introuvable.' }, { status: 404 })

  return NextResponse.json(
    { order: publicOrder(orderRes.data, (itemsRes.data || []) as Record<string, unknown>[]) },
    { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } }
  )
}
