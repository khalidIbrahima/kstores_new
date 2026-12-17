import { NextRequest, NextResponse, after } from 'next/server'
import { getSupabaseAdmin } from '@/lib/api/admin-route'
import { getRequestProfileId } from '@/lib/admin-auth'
import { verifyTurnstile } from '@/lib/turnstile'
import { parseCheckout, createOrderError } from '@/lib/order-rules'
import { sendOrderConfirmationEmails } from '@/lib/order-emails'
import { sendOrderWhatsAppToAdmin, sendOrderWhatsAppToCustomer } from '@/lib/whatsapp'
import { notifyTelegramCriticalError } from '@/lib/telegram'

export const dynamic = 'force-dynamic'

interface CreatedLine { product_id: string; name: string; image_url: string | null; quantity: number; price: number }
interface Created { id: string; total: number; items: CreatedLine[] }

/**
 * Creates an order. The browser sends who orders and which products in which quantities;
 * the database (create_order) sets every price from products.price. Notifications are sent
 * from here, with the saved values, after the response.
 */
export async function POST(req: NextRequest) {
  const parsed = parseCheckout(await req.json().catch(() => null))
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const input = parsed.value

  if (!(await verifyTurnstile(input.turnstileToken))) {
    return NextResponse.json(
      { error: 'La vérification anti-robot a échoué. Rechargez la page puis réessayez.', code: 'turnstile' },
      { status: 403 }
    )
  }

  let supabase
  try {
    supabase = getSupabaseAdmin()
  } catch {
    return NextResponse.json({ error: 'Service indisponible.' }, { status: 503 })
  }

  const userId = await getRequestProfileId(req).catch(() => null)

  const { data, error } = await supabase.rpc('create_order', {
    p: {
      user_id: userId,
      shipping_address: { name: input.name, phone: input.phone, email: input.email, address: input.address },
      geo: input.geo,
      items: input.items,
      source: input.source,
      campaign: input.campaign,
      cart: input.cart,
    },
  })

  if (error || !data) {
    const mapped = createOrderError(error)
    if (mapped.status === 500) {
      console.error('create_order failed:', error)
      notifyTelegramCriticalError('create-order', error).catch(() => {})
    }
    return NextResponse.json(mapped, { status: mapped.status })
  }

  const order = data as Created
  const total = Number(order.total) || 0

  // After the response: the customer is not kept waiting, and Vercel lets this work finish.
  after(async () => {
    const results = await Promise.allSettled([
      sendOrderConfirmationEmails({
        orderId: order.id,
        email: input.email || '',
        firstName: input.name,
        phone: input.phone,
        address: input.address,
        total,
        items: order.items.map(i => ({ name: i.name, quantity: i.quantity, price: Number(i.price) })),
      }),
      sendOrderWhatsAppToAdmin({
        id: order.id, total, firstName: input.name, email: input.email || '—', itemCount: order.items.length,
      }),
      sendOrderWhatsAppToCustomer(input.phone, { id: order.id, total, firstName: input.name }),
    ])
    results.forEach((r, i) => {
      if (r.status === 'rejected') console.error(['Order e-mails', 'Admin WhatsApp', 'Customer WhatsApp'][i], 'failed:', r.reason)
    })
  })

  return NextResponse.json({
    id: order.id,
    total,
    items: order.items.map(i => ({ product_id: i.product_id, quantity: i.quantity, price: Number(i.price) })),
  })
}
