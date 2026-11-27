import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from './env';

let client: SupabaseClient | null = null;

/** Admin-only Supabase client (publishable key + the admin's own session). */
export function getSupabase(): SupabaseClient {
  if (!config.configured) {
    throw new Error(`Supabase is not configured. Missing: ${config.missing.join(', ')}`);
  }
  if (!client) {
    client = createClient(config.supabaseUrl, config.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'santa-secret-admin' },
    });
  }
  return client;
}
