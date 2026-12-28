import type { SupabaseClient } from '@supabase/supabase-js';

let supabasePromise: Promise<SupabaseClient> | null = null;

/**
 * Lazy import Supabase client untuk database Kasir Mitarasa (singleton aman dari concurrent call & HMR)
 */
export async function getSupabase(): Promise<SupabaseClient> {
  const g = globalThis as any;
  if (g.__supabaseKasir) return g.__supabaseKasir;
  if (!supabasePromise) {
    supabasePromise = (async () => {
      let supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
      let supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

      if (!supabaseUrl || supabaseUrl.includes('dgnpcutgnmrsyjaspgwj')) {
        supabaseUrl = 'https://dkkgncgioenbrkzqqekn.supabase.co';
      }
      if (!supabaseAnonKey || supabaseAnonKey.length < 20) {
        supabaseAnonKey = 'sb_publishable_dBGwaMxyCffekjt6YDVJww_pQApMkMK';
      }

      const { createClient } = await import('@supabase/supabase-js');
      const client = createClient(supabaseUrl, supabaseAnonKey);
      g.__supabaseKasir = client;
      return client;
    })();
  }
  return supabasePromise;
}
