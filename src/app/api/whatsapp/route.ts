import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin, adminGuardResponse } from '@/lib/admin-auth'
import { sendWhatsAppMessage } from '@/lib/whatsapp'

/** Sends a free-form WhatsApp message. Admins only: open to anyone, it would relay any message through our Twilio account. */
export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return adminGuardResponse(auth)
  try {
    const body = (await req.json().catch(() => null)) as { to?: unknown; message?: unknown } | null
    const to = body?.to
    const message = body?.message
    if (typeof to !== 'string' || typeof message !== 'string' || !to || !message || message.length > 1600) {
      return NextResponse.json({ error: 'Missing required fields: to, message' }, { status: 400 })
    }
    const result = await sendWhatsAppMessage(to, message)
    if (!result.success) return NextResponse.json({ error: result.error }, { status: 502 })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('WhatsApp API route error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
