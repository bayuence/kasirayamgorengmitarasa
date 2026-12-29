import { getLocalDB, type PesananItem, type ItemPesananDetail } from './db.js';
import { getSupabase } from './supabase.js';

/**
 * Sinkronkan pesanan & item_pesanan dari Supabase cloud ke IndexedDB lokal
 * Dipanggil saat buka aplikasi atau saat buka menu Riwayat
 */
export async function sinkronkanPesananDariSupabase(tanggalFilter?: string): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  try {
    const supabase = await getSupabase();
    let query = supabase.from('pesanan').select('*').order('waktu', { ascending: false });
    if (tanggalFilter) {
      query = query.eq('tanggal', tanggalFilter);
    } else {
      query = query.limit(200);
    }

    const { data: pesananList, error: errPesanan } = await query;
    if (errPesanan || !pesananList || pesananList.length === 0) return;

    const pesananIds = pesananList.map((p) => p.id);
    const { data: itemsList, error: errItems } = await supabase
      .from('item_pesanan')
      .select('*')
      .in('pesanan_id', pesananIds);

    const db = await getLocalDB();
    const tx = db.transaction(['pesanan', 'item_pesanan'], 'readwrite');

    for (const p of pesananList) {
      const lokal = await tx.objectStore('pesanan').get(p.id);
      const merged: PesananItem = {
        ...(p as PesananItem),
        ...(lokal?.metode === 'transfer' ? { metode: 'transfer' } : {}),
        ...(lokal?.bank_nama ? { bank_nama: lokal.bank_nama } : {}),
        ...(lokal?.bank_rekening ? { bank_rekening: lokal.bank_rekening } : {}),
        ...(lokal?.bank_atas_nama ? { bank_atas_nama: lokal.bank_atas_nama } : {}),
        ...(lokal?.bukti_transfer ? { bukti_transfer: lokal.bukti_transfer } : {}),
      };
      await tx.objectStore('pesanan').put(merged);
    }

    if (itemsList && itemsList.length > 0) {
      for (const item of itemsList) {
        const parsedTambahan =
          typeof (item as any).tambahan === 'string'
            ? (() => {
                try {
                  return JSON.parse((item as any).tambahan);
                } catch {
                  return [];
                }
              })()
            : Array.isArray((item as any).tambahan)
            ? (item as any).tambahan
            : [];
        await tx.objectStore('item_pesanan').put({
          ...(item as ItemPesananDetail),
          tambahan: parsedTambahan,
        });
      }
    }

    await tx.done;
  } catch (err) {
    console.warn('Gagal tarik pesanan dari Supabase:', err);
  }
}
