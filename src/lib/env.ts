export interface AppConfig {
  supabaseUrl: string;
  supabaseKey: string;
  configured: boolean;
  missing: string[];
}

function read(): AppConfig {
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const supabaseKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  const missing: string[] = [];
  if (!supabaseUrl) missing.push('VITE_SUPABASE_URL');
  if (!supabaseKey) missing.push('VITE_SUPABASE_PUBLISHABLE_KEY');
  return { supabaseUrl, supabaseKey, configured: missing.length === 0, missing };
}

export const config: AppConfig = read();
