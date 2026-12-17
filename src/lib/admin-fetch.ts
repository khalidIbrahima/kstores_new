import { supabase } from '@/lib/supabase'

async function getAdminToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  if (data.session?.access_token) return data.session.access_token

  if (typeof window !== 'undefined') {
    const googleCred = localStorage.getItem('ks-google-credential')
    if (!googleCred) return null
    try {
      const payload = JSON.parse(atob(googleCred.split('.')[1])) as { exp?: number }
      if (typeof payload.exp === 'number' && payload.exp * 1000 > Date.now()) return googleCred
    } catch { /* malformed */ }
    // Expired Google token: don't send it. The 30-day session cookie
    // (same-origin, sent automatically) authenticates the request.
  }
  return null
}

export async function adminFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = await getAdminToken()
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  // Don't override Content-Type for FormData — the browser sets it with the boundary
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData
  if (init.body && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  return fetch(input, { ...init, headers })
}

/**
 * Same as adminFetch, for customer pages: sends the sign-in token when there is one
 * (the session cookie goes along by itself). The server decides what the user may see.
 */
export const authFetch = adminFetch
