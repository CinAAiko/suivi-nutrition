import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

function getSupabaseConfigError(): string | null {
  if (!supabaseUrl && !supabaseAnonKey) return null;
  if (!supabaseUrl || !supabaseAnonKey) {
    return 'Configuration Supabase incomplète : renseignez à la fois NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_ANON_KEY.';
  }
  if (!/^https?:\/\//i.test(supabaseUrl)) {
    return 'NEXT_PUBLIC_SUPABASE_URL invalide : l’URL doit commencer par https:// (ex. https://xxxx.supabase.co).';
  }
  if (supabaseAnonKey.startsWith('sb_secret_')) {
    return 'Clé Supabase incorrecte : NEXT_PUBLIC_SUPABASE_ANON_KEY contient une clé secrète (sb_secret_...). Utilisez la clé publique Publishable (sb_publishable_...) ou la clé anon legacy (eyJ...) depuis Supabase → Project Settings → API Keys.';
  }
  return null;
}

export const supabaseConfigError = getSupabaseConfigError();
export const isSupabaseConfigured = Boolean(
  supabaseUrl && supabaseAnonKey && !supabaseConfigError,
);

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!client) {
    client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
      },
    });
  }
  return client;
}
