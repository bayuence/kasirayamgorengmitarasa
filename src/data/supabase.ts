import type { SupabaseClient } from '@supabase/supabase-js';

let supabasePromise: Promise<SupabaseClient> | null = null;
let supabasePresensiPromise: Promise<SupabaseClient> | null = null;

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

/**
 * Lazy import Supabase client untuk database Presensi Donattour (User / Karyawan)
 */
export async function getSupabasePresensi(): Promise<SupabaseClient> {
  const g = globalThis as any;
  if (g.__supabasePresensi) return g.__supabasePresensi;
  if (!supabasePresensiPromise) {
    supabasePresensiPromise = (async () => {
      const presensiUrl = import.meta.env.VITE_PRESENSI_SUPABASE_URL || 'https://qkzldaagnbrrxuxzrddj.supabase.co';
      const presensiKey = import.meta.env.VITE_PRESENSI_SUPABASE_ANON_KEY || 'sb_publishable_N5pgoJWXW3BSxE5qdnTyYg_RFGNWvt2';

      const { createClient } = await import('@supabase/supabase-js');
      const client = createClient(presensiUrl, presensiKey);
      g.__supabasePresensi = client;
      return client;
    })();
  }
  return supabasePresensiPromise;
}
