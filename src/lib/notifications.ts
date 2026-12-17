import { adminFetch } from '@/lib/admin-fetch'

/**
 * Asks the server to tell the customer about a new order status (e-mail and WhatsApp).
 * Admin pages only: the server checks the admin session and reads the recipient from the order.
 * Order-created notifications are sent by /api/orders itself.
 */
export async function notifyStatusUpdate(order: { id: string; status: string }): Promise<void> {
  const res = await adminFetch('/api/order-status', {
    method: 'POST',
    body: JSON.stringify({ orderId: order.id, status: order.status }),
  })
  if (!res.ok) throw new Error(`Status notification failed (${res.status})`)
}
