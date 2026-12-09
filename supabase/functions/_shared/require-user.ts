// The signed-in user behind a request, or null. The anon key is a valid JWT
// but not a user, so the gateway's verify_jwt is not enough.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

export async function requireUser(req: Request): Promise<{ id: string; email?: string } | null> {
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return null
  const client = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } }
  )
  const { data: { user }, error } = await client.auth.getUser()
  return error ? null : user
}
