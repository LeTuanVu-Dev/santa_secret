// Supabase Edge Function: public reveal endpoint.
// Deployed with verify_jwt = false (it is public); authorization is enforced by the
// service-role-only SQL function public.reveal_match and its database-backed rate limits.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createRevealHandler, type RevealRpcResult } from './handler.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL');
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
if (!supabaseUrl || !serviceRoleKey) {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be available to the function');
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') ??
  'https://letuanvu-dev.github.io,http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const ipSalt = Deno.env.get('REVEAL_IP_SALT');
if (!ipSalt) {
  console.warn('REVEAL_IP_SALT is not set; set it with `supabase secrets set REVEAL_IP_SALT=...`');
}

const handler = createRevealHandler({
  allowedOrigins,
  ipSalt: ipSalt ?? 'santa-secret-default-salt',
  revealMatch: async (eventId, email, clientKey) => {
    const { data, error } = await admin.rpc('reveal_match', {
      p_event_id: eventId,
      p_email: email,
      p_client_key: clientKey,
    });
    if (error) throw new Error(error.message);
    return data as RevealRpcResult;
  },
});

Deno.serve(handler);
