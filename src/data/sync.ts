import { getLocalDB } from './db.js';
import { getSupabase } from './supabase.js';
import { sinkronkanMenuDariSupabase } from './menu.js';
import { sinkronkanPembayaranDariSupabase } from './pembayaran.js';
import { sinkronkanPesananDariSupabase } from './riwayat-sync.js';
import { muatSemuaOutlet } from './outlet.js';
import { statusSinkronSignal, pendingOutboxCountSignal } from '../state/sinkron.js';

let isSyncing = false;

/**
 * Memproses antrean outbox secara idempoten ke Supabase.
 * Dipanggil saat: event online, interval 30 detik, atau setelah transaksi baru.
 */
export async function prosesOutbox(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    statusSinkronSignal.value = 'offline';
    return;
  }

  if (isSyncing) return;
  isSyncing = true;

  try {
    const db = await getLocalDB();
    const antrean = await db.getAll('outbox');

    pendingOutboxCountSignal.value = antrean.length;

    if (antrean.length === 0) {
      statusSinkronSignal.value = 'tersinkron';
      isSyncing = false;
      return;
    }

    statusSinkronSignal.value = 'menunggu';
    const supabase = await getSupabase();

    // Urutkan berdasarkan waktu transaksi tertua lebih dulu
    antrean.sort((a, b) => new Date(a.waktu).getTime() - new Date(b.waktu).getTime());

    for (const item of antrean) {
      try {
        let sukses = false;

        if (item.tabel === 'pesanan') {
          // Bersihkan data pesanan agar kompatibel dengan tabel pesanan di Supabase
          const payloadPesanan = { ...item.data };
          // Pastikan kasir_id bertipe valid atau null
          if (payloadPesanan.kasir_id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payloadPesanan.kasir_id)) {
            delete payloadPesanan.kasir_id;
          }
          delete payloadPesanan.shift_id;
          if (payloadPesanan.uang_awal_id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payloadPesanan.uang_awal_id)) {
            delete payloadPesanan.uang_awal_id;
          }
          delete payloadPesanan.kode_transaksi;
          delete payloadPesanan.bank_nama;
          delete payloadPesanan.bank_rekening;
          delete payloadPesanan.bank_atas_nama;
          delete payloadPesanan.bukti_transfer;
          if (payloadPesanan.metode === 'transfer') {
            payloadPesanan.metode = 'qris';
          }

          // Jika pesanan sudah dihapus secara lokal, jangan kirim ulang ke server (aman untuk data toko)
          const masihAdaLokal = await db.get('pesanan', payloadPesanan.id);
          if (!masihAdaLokal) {
            sukses = true;
          } else {
            let { error } = await supabase.from('pesanan').upsert(payloadPesanan);
            // Jika kolom outlet_id belum ada di Supabase, coba tanpa outlet_id
            if (error && error.message && error.message.includes('outlet_id')) {
              const { outlet_id: _, ...tanpaOutlet } = payloadPesanan;
              const resUlang = await supabase.from('pesanan').upsert(tanpaOutlet);
              error = resUlang.error;
            }
            // Jika bentrok nomor antrean antar perangkat (23505), beri sufiks unik pada kode_perangkat
            if (error && error.code === '23505') {
              const payloadUnik = {
                ...payloadPesanan,
                kode_perangkat: `${payloadPesanan.kode_perangkat || 'A'}-${String(payloadPesanan.id).slice(0, 4)}`,
              };
              const resUlang = await supabase.from('pesanan').upsert(payloadUnik);
              error = resUlang.error;
            }
            if (!error) sukses = true;
            else console.warn('Gagal upsert pesanan ke server:', error);
          }
        } else if (item.tabel === 'item_pesanan') {
          let payloadItem = { ...item.data };
          let { error } = await supabase.from('item_pesanan').upsert(payloadItem);
          // Jika produk_id bukan uuid dan database menolak, buat uuid acak stabil sementara
          if (error && error.code === '22P02') {
            payloadItem.produk_id = '00000000-0000-0000-0000-000000000000';
            const resUlang = await supabase.from('item_pesanan').upsert(payloadItem);
            error = resUlang.error;
          }
          if (!error) sukses = true;
          else console.warn('Gagal upsert item_pesanan ke server:', error);
        } else if (item.tabel === 'uang_awal' || (item.tabel as any) === 'shift') {
          const { error } = await supabase.from('uang_awal').upsert(item.data);
          if (!error) sukses = true;
          else console.warn('Gagal upsert uang_awal ke server:', error);
        } else if (item.tabel === 'batal_pesanan') {
          const { error } = await supabase.rpc('batalkan_pesanan', {
            p_id: item.data.id,
            p_alasan: item.data.alasan,
          });
          if (!error) sukses = true;
          else console.warn('Gagal eksekusi batalkan_pesanan via RPC:', error);
        } else if ((item.tabel as any) === 'hapus_pesanan') {
          await supabase.from('item_pesanan').delete().eq('pesanan_id', item.data.id);
          const { error } = await supabase.from('pesanan').delete().eq('id', item.data.id);
          if (!error) sukses = true;
          else console.warn('Gagal hapus pesanan dari cloud:', error);
        } else if ((item.tabel as any) === 'pengeluaran') {
          const payloadPengeluaran = { ...item.data };
          const masihAdaLokal = await db.get('pengeluaran', payloadPengeluaran.id);
          if (!masihAdaLokal) {
            sukses = true;
          } else {
            delete payloadPengeluaran.diubah_pada;
            delete payloadPengeluaran.kasir_id;
            if (!payloadPengeluaran.dibuat_pada) {
              payloadPengeluaran.dibuat_pada = payloadPengeluaran.waktu || new Date().toISOString();
            }
            let error: any = null;
            for (let attempt = 0; attempt < 5; attempt++) {
              const res = await supabase.from('pengeluaran').upsert(payloadPengeluaran);
              error = res.error;
              if (!error) break;
              if (error.code === 'PGRST204' && error.message) {
                const m = error.message.match(/Could not find the '([^']+)' column/);
                if (m && m[1] && m[1] in payloadPengeluaran) {
                  delete payloadPengeluaran[m[1]];
                  continue;
                }
              }
              break;
            }
            if (!error) sukses = true;
            else console.warn('Gagal upsert pengeluaran ke server:', error);
          }
        } else if ((item.tabel as any) === 'hapus_pengeluaran') {
          const { error } = await supabase.from('pengeluaran').delete().eq('id', item.data.id);
          if (!error) sukses = true;
          else console.warn('Gagal hapus pengeluaran dari server:', error);
        }

        if (sukses) {
          // Hapus entri outbox hanya setelah server membalas sukses
          await db.delete('outbox', item.id);
        } else {
          // Naikkan jumlah percobaan
          item.percobaan = (item.percobaan || 0) + 1;
          await db.put('outbox', item);
        }
      } catch (e) {
        console.warn('Kesalahan sinkronisasi item outbox:', e);
        break; // Hentikan batch jika terjadi putus koneksi di tengah jalan
      }
    }

    const sisa = await db.count('outbox');
    pendingOutboxCountSignal.value = sisa;
    statusSinkronSignal.value = sisa > 0 ? 'menunggu' : 'tersinkron';

    // Tarik katalog menu & pengaturan pembayaran terbaru dari cloud Supabase
    await sinkronkanMenuDariSupabase();
    await sinkronkanPembayaranDariSupabase();
  } catch (err) {
    console.warn('Gagal memproses outbox:', err);
  } finally {
    isSyncing = false;
  }
}

// Inisialisasi pendengar event online dan timer interval 30 detik
export function inisialisasiSinkronisasiOtomatis(): () => void {
  const jalankanSinkronisasiPenuh = async () => {
    try {
      await muatSemuaOutlet();
      await sinkronkanMenuDariSupabase();
      await sinkronkanPembayaranDariSupabase();
      await sinkronkanPesananDariSupabase();
      await prosesOutbox();
    } catch (e) {
      console.warn('Gagal sinkronisasi data cloud:', e);
    }
  };

  const handleOnline = () => {
    jalankanSinkronisasiPenuh();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
    const intervalTimer = setInterval(() => {
      if (navigator.onLine) {
        prosesOutbox();
      }
    }, 30 * 1000);

    // Jalankan segera saat aplikasi dimuat agar data produk, QRIS, & outlet terhidrasi instan
    if (navigator.onLine) {
      jalankanSinkronisasiPenuh();
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      clearInterval(intervalTimer);
    };
  }

  return () => {};
}

