import { randomUUID } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getAdminClient, getRequestIdentity, type RequestIdentity } from '@/lib/admin-auth'

export const dynamic = 'force-dynamic'

/**
 * The signed-in user's own profile. Used to be read and written from the browser with the
 * public key, which let anyone change any profile, is_admin included. Here the identity comes
 * from a verified token or session, and is_admin can never be set.
 */
const FIELDS = 'id, full_name, avatar_url, email, google_id, is_admin, created_at'

function noStore(res: NextResponse) {
  res.headers.set('Cache-Control', 'no-store')
  return res
}

async function findProfile(who: RequestIdentity) {
  const supabase = getAdminClient()
  if (who.googleSub) {
    const { data } = await supabase.from('profiles').select(FIELDS).eq('google_id', who.googleSub).maybeSingle()
    if (data) return data
  }
  const { data } = await supabase.from('profiles').select(FIELDS).eq('email', who.email).limit(1).maybeSingle()
  return data
}

export async function GET(req: NextRequest) {
  const who = await getRequestIdentity(req)
  if (!who) return noStore(NextResponse.json({ profile: null }, { status: 401 }))
  return noStore(NextResponse.json({ profile: await findProfile(who) }))
}

/** Creates the profile on first sign-in, or refreshes name, picture and e-mail from Google. */
export async function POST(req: NextRequest) {
  const who = await getRequestIdentity(req)
  if (!who) return noStore(NextResponse.json({ profile: null }, { status: 401 }))
  const supabase = getAdminClient()
  const existing = await findProfile(who)

  if (existing) {
    if (!who.googleSub) return noStore(NextResponse.json({ profile: existing }))
    const { data } = await supabase
      .from('profiles')
      .update({
        full_name: who.name || existing.full_name,
        avatar_url: who.picture,
        email: who.email,
        google_id: who.googleSub,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .select(FIELDS)
      .single()
    return noStore(NextResponse.json({ profile: data || existing }))
  }

  const body = (await req.json().catch(() => null)) as { fullName?: unknown } | null
  const askedName = typeof body?.fullName === 'string' ? body.fullName.trim().slice(0, 120) : ''
  const { data, error } = await supabase
    .from('profiles')
    .insert({
      id: randomUUID(), // the column has no default
      full_name: who.name || askedName || who.email.split('@')[0] || 'Utilisateur',
      avatar_url: who.picture,
      email: who.email,
      google_id: who.googleSub,
    })
    .select(FIELDS)
    .single()
  if (error) {
    console.error('Profile insert failed:', error.message)
    return noStore(NextResponse.json({ profile: null, error: 'Profil indisponible.' }, { status: 500 }))
  }
  return noStore(NextResponse.json({ profile: data }))
}

/** The customer edits their own name. */
export async function PATCH(req: NextRequest) {
  const who = await getRequestIdentity(req)
  if (!who) return noStore(NextResponse.json({ error: 'Not signed in' }, { status: 401 }))
  const body = (await req.json().catch(() => null)) as { full_name?: unknown } | null
  const name = typeof body?.full_name === 'string' ? body.full_name.trim() : ''
  if (!name || name.length > 120) return noStore(NextResponse.json({ error: 'Nom invalide.' }, { status: 400 }))
  const existing = await findProfile(who)
  if (!existing) return noStore(NextResponse.json({ error: 'Profil introuvable.' }, { status: 404 }))
  const { data, error } = await getAdminClient()
    .from('profiles')
    .update({ full_name: name, updated_at: new Date().toISOString() })
    .eq('id', existing.id)
    .select(FIELDS)
    .single()
  if (error) return noStore(NextResponse.json({ error: 'Mise à jour impossible.' }, { status: 500 }))
  return noStore(NextResponse.json({ profile: data }))
}
