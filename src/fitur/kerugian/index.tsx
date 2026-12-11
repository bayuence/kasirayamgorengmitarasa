import { useState, useEffect } from 'preact/hooks';
import { type ProdukItem, type OutletItem, type PengeluaranItem } from '../../data/db.js';
import { muatMenuLokal } from '../../data/menu.js';
import { muatSemuaOutlet, outletAktifSignal } from '../../data/outlet.js';
import { muatPengeluaran, simpanPengeluaran, hapusPengeluaran } from '../../data/pengeluaran.js';
import { getTanggalLokal } from '../../data/outbox.js';
import { formatRupiah } from '../../util/rupiah.js';
import { formatTanggalPanjang, formatWaktu } from '../../util/tanggal.js';
import { IconCheck, IconPlus, IconMinus, IconCari } from '../../komponen/Icon.js';

const KATEGORI_KERUGIAN = 'Kerugian Produk Sisa';

export function LayarKerugian() {
  const [daftarOutlet, setDaftarOutlet] = useState<OutletItem[]>([]);
  const [outletPilihId, setOutletPilihId] = useState<string>(outletAktifSignal.value?.id || '');
  const [tanggal, setTanggal] = useState<string>(getTanggalLokal());

  const [daftarProduk, setDaftarProduk] = useState<ProdukItem[]>([]);
  const [cariTeks, setCariTeks] = useState('');
  const [qtySisaMap, setQtySisaMap] = useState<Record<string, number>>({});
  const [catatanTambahan, setCatatanTambahan] = useState('');

  const [riwayatKerugian, setRiwayatKerugian] = useState<PengeluaranItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [menyimpan, setMenyimpan] = useState(false);
  const [pesanNotif, setPesanNotif] = useState('');

  const notifikasi = (teks: string) => {
    setPesanNotif(teks);
    setTimeout(() => setPesanNotif(''), 3500);
  };

  useEffect(() => {
    muatSemuaOutlet().then((list) => {
      setDaftarOutlet(list);
      if (!outletPilihId && list.length > 0) {
        setOutletPilihId(outletAktifSignal.value?.id || list[0].id);
      }
    }).catch(() => {});
  }, []);

  const muatData = async () => {
    setLoading(true);
    try {
      const [{ produk }, semuaPengeluaran] = await Promise.all([
        muatMenuLokal(outletPilihId || undefined),
        muatPengeluaran(tanggal, outletPilihId || null),
      ]);
      setDaftarProduk(produk);
      setRiwayatKerugian(semuaPengeluaran.filter((p) => p.kategori === KATEGORI_KERUGIAN));
    } catch (err) {
      console.warn('Gagal memuat data kerugian:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    muatData();
  }, [tanggal, outletPilihId]);

  const ubahQty = (produkId: string, delta: number) => {
    setQtySisaMap((prev) => {
      const nextQty = Math.max(0, (prev[produkId] || 0) + delta);
      const next = { ...prev };
      if (nextQty === 0) {
        delete next[produkId];
      } else {
        next[produkId] = nextQty;
      }
      return next;
    });
  };

  // Hitung item terpilih & total kerugian berdasarkan HPP
  const itemTerpilih = daftarProduk
    .filter((p) => (qtySisaMap[p.id] || 0) > 0)
    .map((p) => {
      const qty = qtySisaMap[p.id] || 0;
      const hppSatuan = p.hpp || 0;
      return {
        produk: p,
        qty,
        hppSatuan,
        subtotalHpp: qty * hppSatuan,
      };
    });

  const totalQtySisa = itemTerpilih.reduce((s, it) => s + it.qty, 0);
  const totalKerugianHpp = itemTerpilih.reduce((s, it) => s + it.subtotalHpp, 0);
  const totalRiwayatHariIni = riwayatKerugian.reduce((s, r) => s + (r.nominal || 0), 0);

  const produkTersaring = daftarProduk.filter((p) => {
    if (!cariTeks.trim()) return true;
    const q = cariTeks.toLowerCase();
    return (
      (p.paket || '').toLowerCase().includes(q) ||
      (p.kategori || p.varian || '').toLowerCase().includes(q)
    );
  });

  const handleSimpanKerugian = async () => {
    if (itemTerpilih.length === 0) {
      alert('Pilih minimal 1 produk yang tersisa / tidak laku.');
      return;
    }
    if (totalKerugianHpp <= 0) {
      alert('Total HPP produk terpilih masih Rp 0. Pastikan harga pokok (HPP) menu sudah diisi di Katalog Menu.');
      return;
    }

    setMenyimpan(true);
    try {
      const targetOutlet = daftarOutlet.find((o) => o.id === outletPilihId) || outletAktifSignal.value;
      const suffixCatatan = catatanTambahan.trim() ? ` — ${catatanTambahan.trim()}` : '';

      // Simpan setiap produk sisa sebagai baris riwayat tersendiri (tidak numpuk)
      for (const it of itemTerpilih) {
        if (it.subtotalHpp <= 0) continue;
        await simpanPengeluaran({
          tanggal,
          kategori: KATEGORI_KERUGIAN,
          keterangan: `${it.qty}x ${it.produk.paket || it.produk.varian} (HPP ${formatRupiah(it.hppSatuan)})${suffixCatatan}`,
          nominal: it.subtotalHpp,
          metode: 'tunai',
          outlet_id: targetOutlet?.id || null,
          outlet_nama: targetOutlet?.nama || 'Cabang Utama',
        });
      }

      setQtySisaMap({});
      setCatatanTambahan('');
      notifikasi(`Kerugian ${formatRupiah(totalKerugianHpp)} berhasil dicatat (${itemTerpilih.length} baris).`);
      await muatData();
    } catch (err: any) {
      alert('Gagal menyimpan catatan kerugian: ' + (err?.message || 'Error'));
    } finally {
      setMenyimpan(false);
    }
  };

  const handleHapus = async (id: string, ket: string) => {
    if (confirm(`Hapus catatan kerugian "${ket}"?`)) {
      await hapusPengeluaran(id);
      notifikasi('Catatan kerugian berhasil dihapus.');
      await muatData();
    }
  };

  return (
    <div class="min-h-screen bg-slate-50 pb-28 text-slate-900">
      {/* Toast Notifikasi */}
      {pesanNotif && (
        <div class="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2 rounded-full text-xs font-bold shadow-lg flex items-center gap-2">
          <IconCheck size={14} color="#22c55e" />
          <span>{pesanNotif}</span>
        </div>
      )}

      {/* Header */}
      <div class="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div class="max-w-4xl mx-auto px-4 py-3.5 space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <span class="text-[10px] font-black uppercase tracking-wider text-rose-600 block">
                Operasional Kerugian
              </span>
              <h1 class="text-base font-black text-slate-900 tracking-tight">
                Kerugian Produk Sisa (Tidak Laku)
              </h1>
              <p class="text-[11px] text-slate-500">
                Pilih produk yang tersisa — otomatis mengurangi pendapatan toko berdasarkan HPP (Harga Pokok)
              </p>
            </div>
            <div class="text-right bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl">
              <span class="text-[10px] font-bold text-rose-600 uppercase block">Total Kerugian Hari Ini</span>
              <strong class="text-sm font-black text-rose-700 tabular-nums">
                -{formatRupiah(totalRiwayatHariIni)}
              </strong>
            </div>
          </div>

          {/* Filter Toko & Tanggal */}
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
            <div>
              <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Cabang / Toko:
              </label>
              <select
                value={outletPilihId}
                onChange={(e) => setOutletPilihId((e.target as HTMLSelectElement).value)}
                class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 cursor-pointer"
              >
                {daftarOutlet.length === 0 ? (
                  <option value="">Belum ada cabang terdaftar</option>
                ) : (
                  daftarOutlet.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.nama} ({o.kode})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Tanggal:
              </label>
              <input
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal((e.target as HTMLInputElement).value)}
                class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Konten */}
      <div class="max-w-4xl mx-auto px-4 py-4 space-y-5">
        {/* Bagian 1: Pilih Produk Tersisa */}
        <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <h2 class="text-xs font-black uppercase tracking-wider text-slate-800">
              Pilih Produk Tersisa ({formatTanggalPanjang(new Date(`${tanggal}T00:00:00`))})
            </h2>
            <div class="relative w-full sm:w-60">
              <div class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                <IconCari size={13} />
              </div>
              <input
                type="search"
                placeholder="Cari nama produk..."
                value={cariTeks}
                onInput={(e) => setCariTeks((e.target as HTMLInputElement).value)}
                style={{ paddingLeft: '30px' }}
                class="w-full py-1.5 pr-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900"
              />
            </div>
          </div>

          {loading ? (
            <p class="text-xs text-slate-400 text-center py-8">Memuat daftar produk...</p>
          ) : produkTersaring.length === 0 ? (
            <p class="text-xs text-slate-400 text-center py-8">Produk tidak ditemukan.</p>
          ) : (
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-1">
              {produkTersaring.map((p) => {
                const qty = qtySisaMap[p.id] || 0;
                const hpp = p.hpp || 0;
                return (
                  <div
                    key={p.id}
                    class={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                      qty > 0 ? 'bg-rose-50/70 border-rose-300' : 'bg-slate-50/50 border-slate-200'
                    }`}
                  >
                    <div class="min-w-0 flex-1">
                      <p class="text-xs font-bold text-slate-900 leading-snug">{p.paket || p.varian}</p>
                      <p class="text-[10.5px] text-slate-500 tabular-nums">
                        HPP: <strong class="text-slate-800">{formatRupiah(hpp)}</strong>
                        {qty > 0 && (
                          <span class="text-rose-600 font-bold ml-1.5">
                            (−{formatRupiah(qty * hpp)})
                          </span>
                        )}
                      </p>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => ubahQty(p.id, -1)}
                        disabled={qty === 0}
                        class="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                      >
                        <IconMinus size={12} />
                      </button>
                      <span class="w-6 text-center text-xs font-black tabular-nums">{qty}</span>
                      <button
                        type="button"
                        onClick={() => ubahQty(p.id, 1)}
                        class="w-7 h-7 rounded-lg bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center cursor-pointer"
                      >
                        <IconPlus size={12} color="#ffffff" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Ringkasan & Tombol Simpan */}
          {totalQtySisa > 0 && (
            <div class="pt-3 border-t border-slate-100 space-y-2.5">
              <input
                type="text"
                placeholder="Catatan tambahan (opsional, misal: sisa tutup shift malam)"
                value={catatanTambahan}
                onInput={(e) => setCatatanTambahan((e.target as HTMLInputElement).value)}
                class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
              />
              <div class="flex items-center justify-between bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                <div>
                  <span class="text-[10px] font-bold uppercase text-rose-700 block">
                    Total Pengurangan Pendapatan (HPP)
                  </span>
                  <span class="text-[11px] text-rose-600">{totalQtySisa} porsi / item tersisa</span>
                </div>
                <strong class="text-base font-black text-rose-700 tabular-nums">
                  -{formatRupiah(totalKerugianHpp)}
                </strong>
              </div>
              <button
                type="button"
                disabled={menyimpan}
                onClick={handleSimpanKerugian}
                class="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 text-white text-xs font-extrabold cursor-pointer transition-colors"
              >
                {menyimpan ? 'Menyimpan...' : `Simpan Kerugian (${formatRupiah(totalKerugianHpp)})`}
              </button>
            </div>
          )}
        </div>

        {/* Bagian 2: Riwayat Kerugian Tercatat */}
        <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-2.5">
          <h2 class="text-xs font-black uppercase tracking-wider text-slate-800">
            Riwayat Kerugian Tercatat ({riwayatKerugian.length})
          </h2>
          {riwayatKerugian.length === 0 ? (
            <p class="text-xs text-slate-400 text-center py-6">
              Belum ada catatan produk sisa pada tanggal ini.
            </p>
          ) : (
            <div class="space-y-2">
              {riwayatKerugian.map((r) => (
                <div
                  key={r.id}
                  class="p-3 rounded-xl border border-slate-200 bg-slate-50/60 flex items-start justify-between gap-3"
                >
                  <div class="min-w-0 flex-1">
                    <p class="text-xs font-bold text-slate-900 leading-snug">{r.keterangan}</p>
                    <p class="text-[10.5px] text-slate-500 mt-1">
                      {formatWaktu(r.waktu)} • {r.outlet_nama || 'Cabang'} • Dicatat oleh {r.kasir_nama || 'Kasir'}
                    </p>
                  </div>
                  <div class="text-right shrink-0 space-y-1">
                    <strong class="text-xs font-black text-rose-600 block tabular-nums">
                      -{formatRupiah(r.nominal)}
                    </strong>
                    <button
                      type="button"
                      onClick={() => handleHapus(r.id, r.keterangan)}
                      class="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer bg-transparent border-none p-0"
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
