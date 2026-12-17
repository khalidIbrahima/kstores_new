import { NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { MAX_BODY, allowedOrigin, buildTrackPayload, isTeam } from '@/lib/track-relay'

export const dynamic = 'force-dynamic'

/* Statistiques de visites : relais boutique → Supabase public.track(p) (repris de maison-kodda api/track.ts).
   Le navigateur poste ici (même origine) ; la route ajoute l'IP et le lieu approximatif posés par Vercel (x-real-ip,
   x-vercel-ip-country, x-vercel-ip-country-region, x-vercel-ip-city : le client ne peut pas les imposer), puis appelle
   track() avec la clé serveur. track() n'est exécutable par personne d'autre : pas de secret partagé à gérer.
   Rien n'est envoyé depuis un appareil de l'équipe (cookie ks_equipe=1) ni depuis une autre origine.
   Répond toujours 204, sans erreur visible ; l'appel à Supabase est attendu au plus 2 s. */

const done = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) return done()
    const h = req.headers
    if (!allowedOrigin(h) || isTeam(h)) return done()
    if (Number(h.get('content-length') || 0) > MAX_BODY) return done()
    const p = buildTrackPayload(await req.text(), h)
    if (!p) return done()
    const supabase = createClient(url, key, { auth: { persistSession: false } })
    await Promise.race([
      supabase.rpc('track', { p }).then(() => undefined, () => undefined),
      new Promise(resolve => setTimeout(resolve, 2000)),
    ])
  } catch { /* jamais d'erreur visible */ }
  return done()
}

/** Toute autre méthode : rien à faire. */
export const GET = done
