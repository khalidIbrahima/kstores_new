import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/api/admin-route'
import { getRequestProfileId } from '@/lib/admin-auth'
import { publicOrder } from '@/lib/order-rules'

export const dynamic = 'force-dynamic'

/** Orders of the signed-in customer (Google session cookie, or Supabase / Google token). */
export async function GET(req: NextRequest) {
  const profileId = await getRequestProfileId(req).catch(() => null)
  if (!profileId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const supabase = getSupabaseAdmin()
  const { data: orders, error } = await supabase
    .from('orders').select('*').eq('user_id', profileId).order('created_at', { ascending: false }).limit(100)
  if (error) return NextResponse.json({ error: 'Lecture impossible pour le moment.' }, { status: 500 })

  const ids = (orders || []).map(o => o.id as string)
  const { data: items } = ids.length
    ? await supabase.from('order_items').select('id, order_id, product_id, quantity, price, products(name, image_url)').in('order_id', ids)
    : { data: [] as Record<string, unknown>[] }

  const byOrder = new Map<string, Record<string, unknown>[]>()
  for (const i of (items || []) as Record<string, unknown>[]) {
    const k = i.order_id as string
    byOrder.set(k, [...(byOrder.get(k) || []), i])
  }
  return NextResponse.json(
    { orders: (orders || []).map(o => publicOrder(o, byOrder.get(o.id as string) || [])) },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
