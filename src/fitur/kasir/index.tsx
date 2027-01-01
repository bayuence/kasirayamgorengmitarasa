import { useState, useEffect } from 'preact/hooks';
import { muatMenuLokal, sinkronkanMenuDariSupabase } from '../../data/menu.js';
import { muatSemuaOutlet, pilihOutletAktif, outletAktifSignal } from '../../data/outlet.js';
import type { ProdukItem, TambahanItem, KategoriItem, OutletItem } from '../../data/db.js';
import { cekMemberKantor, cekVoucherKantor, cekDiskonPegawaiKantor } from '../../data/kantor-api.js';
import { cekPegawaiByPhone } from '../../data/presensi.js';
import { formatRupiah } from '../../util/rupiah.js';
import { sessionSignal, getNamaKasirAktif } from '../../state/sesi.js';
import { ModalPilihKasir } from '../../komponen/ModalPilihKasir.js';
import {
  itemKeranjangSignal,
  totalHargaSignal,
  totalQtySignal,
  catatanPesananSignal,
  jenisPesananSignal,
  namaPemesanSignal,
  memberAktifSignal,
  pegawaiAktifSignal,
  diskonPegawaiSignal,
  rewardMemberSignal,
  voucherAktifSignal,
  setJenisPesanan,
  setCatatanItem,
  hapusItem,
  itemTerakhirDihapusSignal,
  batalkanHapusItem,
  bersihkanUndo,
} from '../../state/keranjang.js';
import {
  IconToko,
  IconCari,
  IconTutup,
  IconPlus,
  IconMinus,
  IconCheck,
  IconChevronDown,
  IconLokasi,
  IconCatatan,
  IconPiringSendok,
  IconMinumanPlaceholder,
  IconPrinter,
} from '../../komponen/Icon.js';
import {
  klikTombolPrinter,
  labelPrinter,
  gayaPrinter,
  printerTerhubungSignal,
  printerMenghubungkanSignal,
  isFullscreenPosSignal,
} from '../../util/printer.js';
import { ModalPembayaran } from '../bayar/ModalPembayaran.js';

interface LayarKasirProps {
  bukaBayarAwal?: boolean;
}

export function LayarKasir({ bukaBayarAwal = false }: LayarKasirProps) {
  const [produkList, setProdukList] = useState<ProdukItem[]>([]);
  const [tambahanList, setTambahanList] = useState<TambahanItem[]>([]);
  const [kategoriList, setKategoriList] = useState<KategoriItem[]>([]);
  const [kategoriAktif, setKategoriAktif] = useState<string>('Semua');
  const [loading, setLoading] = useState(true);
  const [bukaCatatan, setBukaCatatan] = useState(false);
  const [bukaRincian, setBukaRincian] = useState(false);
  const [bukaModalBayar, setBukaModalBayar] = useState(bukaBayarAwal);
  const [sedangCekKantor, setSedangCekKantor] = useState(false);
  const [pesanCekKantor, setPesanCekKantor] = useState('');

  const handleCekMemberAtauVoucher = async () => {
    const q = namaPemesanSignal.value.trim();
    if (!q) return;
    setSedangCekKantor(true);
    setPesanCekKantor('');
    try {
      // 1. Jika tidak ada spasi & panjang >= 3, cek Voucher dulu
      if (!/\s/.test(q) && q.length >= 3) {
        const resV = await cekVoucherKantor(q, totalHargaSignal.value);
        if (resV.ok && resV.voucher) {
          voucherAktifSignal.value = resV.voucher;
          setPesanCekKantor(`Voucher ${resV.voucher.code} aktif (-${formatRupiah(resV.voucher.discount_amount)})`);
          return;
        }
      }
      // 2. Cek Diskon Pegawai & Pegawai Presensi (berdasarkan no HP 08...)
      if (/^\d{8,}$/.test(q.replace(/\D/g, ''))) {
        const resD = await cekDiskonPegawaiKantor(q, totalHargaSignal.value);
        if (resD.ok && resD.diskon) {
          diskonPegawaiSignal.value = resD.diskon;
          pegawaiAktifSignal.value = null;
          setPesanCekKantor('');
          return;
        }
        const peg = await cekPegawaiByPhone(q);
        if (peg) {
          pegawaiAktifSignal.value = peg;
          diskonPegawaiSignal.value = null;
          setPesanCekKantor('');
          return;
        }
      }
      // 3. Cek Member (nama atau no HP)
      const resM = await cekMemberKantor(q);
      if (resM.ok && resM.member) {
        memberAktifSignal.value = resM.member;
        rewardMemberSignal.value = resM.rewards || [];
        setPesanCekKantor('');
        return;
      }
      setPesanCekKantor('Tidak terdaftar sebagai Member/Pegawai/Voucher — dicatat sebagai nama pemesan.');
    } finally {
      setSedangCekKantor(false);
    }
  };

  useEffect(() => {
    const q = namaPemesanSignal.value.trim();
    if (!q) {
      setPesanCekKantor('');
      return;
    }
    if (q.length < 3) return;
    const timer = setTimeout(() => {
      handleCekMemberAtauVoucher();
    }, 350);
    return () => clearTimeout(timer);
  }, [namaPemesanSignal.value]);

  // Hitung ulang diskon pegawai / voucher otomatis saat isi keranjang berubah
  useEffect(() => {
    if (!diskonPegawaiSignal.value && !voucherAktifSignal.value) return;
    if (totalHargaSignal.value <= 0) return;
    const timer = setTimeout(() => {
      handleCekMemberAtauVoucher();
    }, 200);
    return () => clearTimeout(timer);
  }, [totalHargaSignal.value]);

  // Pop-up Ganti Cabang
  const [bukaModalCabang, setBukaModalCabang] = useState(false);
  const [daftarOutlet, setDaftarOutlet] = useState<OutletItem[]>([]);

  // Pop-up Tambahan / Topping untuk item terpilih
  const [bukaToppingProdukId, setBukaToppingProdukId] = useState<string | null>(null);

  // Pencarian Cepat
  const [cariTeks, setCariTeks] = useState('');
  const [pesanSukses, setPesanSukses] = useState('');
  const [keranjangTersembunyi, setKeranjangTersembunyi] = useState(false);
  const [bukaPilihKasir, setBukaPilihKasir] = useState(false);
  const [waktuKasir, setWaktuKasir] = useState<string>(() => {
    const d = new Date();
    return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).replace(/\./g, ':');
  });

  useEffect(() => {
    const t = setInterval(() => {
      const d = new Date();
      setWaktuKasir(
        d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).replace(/\./g, ':')
      );
    }, 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    muatSemuaOutlet().then(setDaftarOutlet).catch(() => {});
  }, []);

  const muatDataKasir = () => {
    muatMenuLokal(outletAktifSignal.value?.id).then(({ produk, tambahan, kategori }) => {
      setProdukList(produk);
      setTambahanList(tambahan);
      const kategoriFinal =
        kategori && kategori.length > 0
          ? kategori
          : Array.from(new Set(produk.map((p) => p.kategori).filter(Boolean))).map((nama, idx) => ({
              id: nama,
              nama,
              urutan: idx + 1,
            }));
      setKategoriList(kategoriFinal);
      setLoading(false);
    });
  };

  useEffect(() => {
    setLoading(true);
    muatDataKasir();

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      sinkronkanMenuDariSupabase().then(() => {
        muatDataKasir();
      }).catch(() => {});
    }

    const handleUpdate = () => {
      muatDataKasir();
    };
    window.addEventListener('mitarasa:data-updated', handleUpdate);
    return () => window.removeEventListener('mitarasa:data-updated', handleUpdate);
  }, [outletAktifSignal.value?.id]);

  // Timer otomatis membersihkan notifikasi undo setelah 5 detik
  useEffect(() => {
    if (itemTerakhirDihapusSignal.value) {
      const timer = setTimeout(() => {
        bersihkanUndo();
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [itemTerakhirDihapusSignal.value]);

  // Tutup rincian otomatis jika keranjang sudah kosong
  useEffect(() => {
    if (totalQtySignal.value === 0) setBukaRincian(false);
  }, [totalQtySignal.value]);

  const notifikasi = (teks: string) => {
    setPesanSukses(teks);
    setTimeout(() => setPesanSukses(''), 2500);
  };

  const handlePilihCabang = (o: OutletItem) => {
    pilihOutletAktif(o);
    setBukaModalCabang(false);
    notifikasi(`Cabang aktif: ${o.nama}`);
  };

  const matchesKategori = (p: ProdukItem, katNama: string) => {
    const k = p.kategori || p.varian || '';
    if (k.toLowerCase() === katNama.toLowerCase()) return true;
    if (katNama === 'Paket Ayam') {
      return !k || k === 'Original' || k === 'Spicy' || k.toLowerCase().includes('ayam') || p.paket?.toLowerCase().includes('paket');
    }
    if (katNama === 'Minuman') {
      return k.toLowerCase().includes('minum') || p.paket?.toLowerCase().includes('teh') || p.paket?.toLowerCase().includes('jeruk') || p.paket?.toLowerCase().includes('kopi');
    }
    if (katNama === 'Tambahan & Sambal') {
      return k.toLowerCase().includes('tambahan') || k.toLowerCase().includes('sambal') || k.toLowerCase().includes('sambel') || p.paket?.toLowerCase().includes('kremes');
    }
    if (katNama === 'Ala Carte / Satuan') {
      return k.toLowerCase().includes('ala carte') || k.toLowerCase().includes('satuan');
    }
    return false;
  };

  const produkTersaring = produkList.filter((p) => {
    const cocokKategori = kategoriAktif === 'Semua' || matchesKategori(p, kategoriAktif);
    if (!cocokKategori) return false;

    if (!cariTeks.trim()) return true;
    const q = cariTeks.toLowerCase();
    const nama = (p.paket || '').toLowerCase();
    const isi = (p.isi || '').toLowerCase();
    const kat = (p.kategori || p.varian || '').toLowerCase();
    return nama.includes(q) || isi.includes(q) || kat.includes(q);
  }).sort((a, b) => (b.harga || 0) - (a.harga || 0));

  const getQty = (produkId: string) => {
    const item = itemKeranjangSignal.value.find((i) => i.produkId === produkId);
    return item ? item.qty : 0;
  };

  const getItemKeranjang = (produkId: string) => {
    return itemKeranjangSignal.value.find((i) => i.produkId === produkId);
  };

  const handleTambah = (p: ProdukItem) => {
    bersihkanUndo();
    const existing = itemKeranjangSignal.value.find((i) => i.produkId === p.id);
    if (existing) {
      itemKeranjangSignal.value = itemKeranjangSignal.value.map((i) =>
        i.produkId === p.id ? { ...i, qty: i.qty + 1 } : i,
      );
    } else {
      itemKeranjangSignal.value = [
        ...itemKeranjangSignal.value,
        {
          produkId: p.id,
          varian: p.varian,
          paket: p.paket,
          harga: p.harga,
          qty: 1,
          tambahan: [],
        },
      ];
    }
  };

  const handleKurang = (produkId: string) => {
    const existing = itemKeranjangSignal.value.find((i) => i.produkId === produkId);
    if (!existing) return;

    if (existing.qty > 1) {
      itemKeranjangSignal.value = itemKeranjangSignal.value.map((i) =>
        i.produkId === produkId ? { ...i, qty: i.qty - 1 } : i,
      );
    } else {
      hapusItem(produkId);
    }
  };

  const toggleTambahan = (produkId: string, t: TambahanItem) => {
    const item = itemKeranjangSignal.value.find((i) => i.produkId === produkId);
    if (!item) return;

    const ada = item.tambahan.some((tb) => tb.nama === t.nama);
    const tambahanBaru = ada
      ? item.tambahan.filter((tb) => tb.nama !== t.nama)
      : [...item.tambahan, { nama: t.nama, harga: t.harga, qty: 1 }];

    itemKeranjangSignal.value = itemKeranjangSignal.value.map((i) =>
      i.produkId === produkId ? { ...i, tambahan: tambahanBaru } : i,
    );
  };

  // Thumbnail visual menu clean (Zoom-out uncropped & modern)
  const renderThumbnail = (p: ProdukItem) => {
    if (p.gambar && (p.gambar.startsWith('data:') || p.gambar.startsWith('http'))) {
      return (
        <div class="w-full h-full flex items-center justify-center bg-white p-2">
          <img
            src={p.gambar}
            alt={p.paket}
            class="max-w-full max-h-full object-contain"
            loading="lazy"
          />
        </div>
      );
    }

    const teks = `${p.kategori || ''} ${p.varian || ''} ${p.paket || ''}`.toLowerCase();
    const isMinuman = teks.includes('minum') || teks.includes('teh') || teks.includes('jeruk') || teks.includes('kopi');

    return (
      <div class="w-full h-full flex items-center justify-center bg-slate-50 text-slate-400">
        {isMinuman ? (
          <IconMinumanPlaceholder size={22} color="#94a3b8" />
        ) : (
          <IconPiringSendok size={22} color="#94a3b8" />
        )}
      </div>
    );
  };

  if (loading) {
    return (
      <div class="py-20 text-center text-slate-500 text-sm font-medium">
        <div class="inline-block animate-spin w-7 h-7 border-2 border-slate-300 border-t-slate-900 rounded-full mb-3" />
        <p>Memuat katalog menu...</p>
      </div>
    );
  }

  // Topping item aktif saat modal topping dibuka
  const produkToppingAktif = bukaToppingProdukId ? produkList.find((p) => p.id === bukaToppingProdukId) : null;
  const cartItemToppingAktif = bukaToppingProdukId ? getItemKeranjang(bukaToppingProdukId) : null;

  return (
    <div class="w-full max-w-full pb-36 md:pb-0 bg-slate-50 min-h-screen md:min-h-0 md:h-full md:overflow-hidden md:flex md:items-stretch">
      {/* ── SISI KIRI: KATALOG MENU (65-70% di Tablet/Desktop) ── */}
      <div class="flex-1 min-w-0 md:h-full md:overflow-y-auto">
      {/* ── Toast Notifikasi Cepat ── */}
      {pesanSukses && (
        <div class="fixed top-14 left-1/2 -translate-x-1/2 bg-slate-900 text-white px-4 py-2 rounded-full text-xs font-semibold z-50 shadow-lg flex items-center gap-2">
          <IconCheck size={14} color="#22c55e" />
          <span>{pesanSukses}</span>
        </div>
      )}

      {/* ── 1. Header Bilah Cabang Toko (Sleek Minimal Bar) ── */}
      <div class="bg-white border-b border-slate-200 px-3 py-2 flex items-center justify-between gap-2 shadow-xs sticky top-0 z-30">
        <div class="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setBukaModalCabang(true)}
            class="flex items-center gap-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1.5 text-left w-fit max-w-full min-w-0 transition-colors"
          >
            <div class="text-slate-700 shrink-0">
              <IconToko size={14} color="#334155" />
            </div>
            <div class="min-w-0 overflow-hidden">
              <div class="flex items-center gap-1.5">
                {outletAktifSignal.value?.kode && (
                  <span class="text-[9.5px] font-extrabold bg-slate-900 text-white px-1.5 py-0.5 rounded tracking-wider shrink-0 uppercase">
                    {outletAktifSignal.value.kode}
                  </span>
                )}
                <span class="text-[11.5px] font-bold text-slate-900 truncate">
                  {outletAktifSignal.value?.nama || 'Pilih Cabang Kasir'}
                </span>
              </div>
            </div>
            <IconChevronDown size={12} color="#64748b" className="shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setBukaModalCabang(true)}
            class="text-[11px] font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 border border-blue-200/60 rounded-lg px-2 py-1.5 shrink-0 transition-colors flex items-center gap-1"
          >
            <span>Ganti</span>
            <IconChevronDown size={10} color="currentColor" />
          </button>
        </div>

        {/* Kanan: Tombol Printer Bluetooth & Jam Berjalan (Hanya saat Mode Layar Penuh) */}
        {isFullscreenPosSignal.value && (
        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => klikTombolPrinter()}
            disabled={printerMenghubungkanSignal.value}
            title={
              printerTerhubungSignal.value
                ? `Terhubung dengan: ${printerTerhubungSignal.value.nama}`
                : labelPrinter()
            }
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 10px',
              borderRadius: '8px',
              border: `1px solid ${gayaPrinter().border}`,
              background: gayaPrinter().bg,
              color: gayaPrinter().color,
              fontSize: '11px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <IconPrinter size={13} color="currentColor" />
            <span class="hidden sm:inline">{labelPrinter()}</span>
          </button>

          <div class="tabular-nums text-[11px] font-bold text-slate-700 bg-slate-50 border border-slate-200 px-2 py-1.5 rounded-lg">
            {waktuKasir}
          </div>

          <button
            type="button"
            onClick={() => setBukaPilihKasir(true)}
            title="Klik untuk ganti kasir bertugas"
            class="flex items-center gap-1.5 px-2 py-1 rounded-full bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer"
          >
            {sessionSignal.value?.foto ? (
              <img
                src={sessionSignal.value.foto}
                alt={getNamaKasirAktif()}
                class="w-5 h-5 rounded-full object-cover"
              />
            ) : (
              <div class="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center">
                {getNamaKasirAktif().slice(0, 1).toUpperCase()}
              </div>
            )}
            <span class="text-[11px] font-bold text-slate-800 max-w-[72px] truncate">
              {getNamaKasirAktif()}
            </span>
          </button>
        </div>
        )}
      </div>

      {/* ── 2. Search Bar & Horizontal Category Scroll ── */}
      <div class="bg-white border-b border-slate-200 pt-2 pb-1.5">
        {/* Kolom Pencarian Cepat */}
        <div class="px-3 mb-2">
          <div class="relative w-full">
            <div class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none flex items-center justify-center">
              <IconCari size={13} color="#94a3b8" />
            </div>
            <input
              type="text"
              placeholder="Cari menu atau paket..."
              value={cariTeks}
              onInput={(e) => setCariTeks((e.target as HTMLInputElement).value)}
              style={{ paddingLeft: '30px', paddingRight: '28px' }}
              class="w-full py-1.5 bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 rounded-lg text-[11.5px] font-medium text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:border-slate-900 focus:ring-1 focus:ring-slate-900 transition-all box-border"
            />
            {cariTeks && (
              <button
                type="button"
                onClick={() => setCariTeks('')}
                class="absolute right-2 top-1/2 -translate-y-1/2 bg-slate-200 hover:bg-slate-300 rounded-full w-4.5 h-4.5 flex items-center justify-center text-slate-600 transition-colors cursor-pointer"
                aria-label="Hapus pencarian"
              >
                <IconTutup size={9} color="#475569" />
              </button>
            )}
          </div>
        </div>

        {/* Tab Filter Kategori (Smooth Horizontal Swipeable Capsule Bar) */}
        <div
          class="flex gap-1.5 overflow-x-auto px-3 pb-1 no-scrollbar w-full max-w-full"
          style={{
            WebkitOverflowScrolling: 'touch',
            scrollbarWidth: 'none',
            touchAction: 'pan-x',
          }}
        >
          <button
            type="button"
            onClick={() => setKategoriAktif('Semua')}
            style={{
              flexShrink: 0,
              minWidth: 'auto',
              whiteSpace: 'nowrap',
              borderRadius: '9999px',
              padding: '4px 11px',
              fontSize: '11px',
              fontWeight: 700,
              border: kategoriAktif === 'Semua' ? 'none' : '1px solid #e2e8f0',
              backgroundColor: kategoriAktif === 'Semua' ? '#0f172a' : '#f1f5f9',
              color: kategoriAktif === 'Semua' ? '#ffffff' : '#475569',
              boxShadow: kategoriAktif === 'Semua' ? '0 1px 2px rgba(15,23,42,0.15)' : 'none',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            Semua ({produkList.length})
          </button>
          {kategoriList.map((k) => {
            const isAktif = kategoriAktif === k.nama;
            const count = produkList.filter((p) => matchesKategori(p, k.nama)).length;
            return (
              <button
                key={k.id}
                type="button"
                onClick={() => setKategoriAktif(k.nama)}
                style={{
                  flexShrink: 0,
                  minWidth: 'auto',
                  whiteSpace: 'nowrap',
                  borderRadius: '9999px',
                  padding: '4px 11px',
                  fontSize: '11px',
                  fontWeight: isAktif ? 700 : 600,
                  border: isAktif ? 'none' : '1px solid #e2e8f0',
                  backgroundColor: isAktif ? '#0f172a' : '#f1f5f9',
                  color: isAktif ? '#ffffff' : '#475569',
                  boxShadow: isAktif ? '0 1px 2px rgba(15,23,42,0.15)' : 'none',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {k.nama} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Notifikasi Undo Hapus Item ── */}
      {itemTerakhirDihapusSignal.value && (
        <div class="mx-3.5 mt-2.5 p-3 bg-white border border-slate-200 rounded-xl shadow-xs flex items-center justify-between text-xs">
          <span class="text-slate-600 font-medium">Item dihapus dari keranjang</span>
          <button
            type="button"
            onClick={batalkanHapusItem}
            class="text-blue-600 font-bold hover:underline cursor-pointer"
          >
            Urungkan
          </button>
        </div>
      )}

      {/* ── 3. Grid Menu 2 Kolom Kanan-Kiri (Ultra Compact & Modern) ── */}
      <div class="p-2.5">
        {produkTersaring.length === 0 ? (
          <div class="text-center py-14 px-4 bg-white rounded-2xl border border-dashed border-slate-300">
            <div class="w-10 h-10 mx-auto mb-2 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
              <IconCari size={18} color="#94a3b8" />
            </div>
            <p class="text-xs font-bold text-slate-800 mb-1">Menu Tidak Ditemukan</p>
            <p class="text-[11px] text-slate-500 max-w-xs mx-auto">
              Coba ganti kata kunci pencarian atau pilih tab kategori lain di atas.
            </p>
            {cariTeks && (
              <button
                type="button"
                onClick={() => setCariTeks('')}
                class="mt-2.5 text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                Reset Pencarian
              </button>
            )}
          </div>
        ) : (
          <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {produkTersaring.map((p) => {
              const qty = getQty(p.id);
              const cartItem = getItemKeranjang(p.id);

              return (
                <div
                  key={p.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleTambah(p)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleTambah(p);
                    }
                  }}
                  class={`bg-white rounded-xl overflow-hidden border transition-all flex flex-col justify-between cursor-pointer select-none active:scale-[0.98] ${
                    qty > 0
                      ? 'border-slate-900 shadow-sm ring-1 ring-slate-900/15'
                      : 'border-slate-200 shadow-xs hover:border-slate-300'
                  }`}
                >
                  {/* Bagian Visual Gambar (Compact & Zoom-out fit) */}
                  <div class="relative w-full h-20 bg-slate-50 overflow-hidden shrink-0 border-b border-slate-100 flex items-center justify-center">
                    {renderThumbnail(p)}

                    {/* Badge Kategori Mengambang */}
                    <span class="absolute top-1.5 left-1.5 bg-slate-900/80 backdrop-blur-xs text-white text-[8px] font-bold px-1.5 py-0.5 rounded tracking-wide uppercase">
                      {p.kategori || p.varian || 'Menu'}
                    </span>

                    {/* Badge Qty Mengambang jika sudah dipesan */}
                    {qty > 0 && (
                      <span class="absolute top-1.5 right-1.5 bg-emerald-600 text-white text-[9px] font-extrabold w-4.5 h-4.5 rounded-full flex items-center justify-center shadow-xs tabular-nums">
                        {qty}
                      </span>
                    )}
                  </div>

                  {/* Konten Keterangan Menu */}
                  <div class="p-2 flex-1 flex flex-col justify-between">
                    <div>
                      <h4 class="text-[11px] font-bold text-slate-900 leading-snug">
                        {p.paket}
                      </h4>

                      {p.isi ? (
                        <p class="text-[9px] text-slate-500 line-clamp-1 mt-0.5 leading-tight">
                          {p.isi}
                        </p>
                      ) : (
                        <div class="h-2" />
                      )}

                      <div class="text-[11.5px] font-extrabold text-slate-900 mt-1 tabular-nums">
                        {formatRupiah(p.harga)}
                      </div>
                    </div>

                    {/* Tombol Aksi / Stepper di Bawah Kartu */}
                    <div
                      class="mt-2 pt-1.5 border-t border-slate-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {qty === 0 ? (
                        <button
                          type="button"
                          onClick={() => handleTambah(p)}
                          style={{
                            width: '100%',
                            padding: '4px 6px',
                            backgroundColor: '#0f172a',
                            color: '#ffffff',
                            borderRadius: '7px',
                            fontSize: '10.5px',
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '3px',
                            cursor: 'pointer',
                            border: 'none',
                            boxShadow: '0 1px 2px rgba(15,23,42,0.08)',
                          }}
                        >
                          <IconPlus size={11} color="#ffffff" />
                          <span>Tambah</span>
                        </button>
                      ) : (
                        <div>
                          <div
                            style={{
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              backgroundColor: '#0f172a',
                              color: '#ffffff',
                              borderRadius: '7px',
                              padding: '2px',
                              boxShadow: '0 1px 2px rgba(15,23,42,0.12)',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => handleKurang(p.id)}
                              aria-label={`Kurangi ${p.paket}`}
                              style={{
                                width: '22px',
                                height: '22px',
                                borderRadius: '5px',
                                backgroundColor: '#1e293b',
                                color: '#ffffff',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                border: 'none',
                                padding: 0,
                              }}
                            >
                              <IconMinus size={10} color="#ffffff" />
                            </button>
                            <span class="text-[10.5px] font-extrabold px-1 text-white tabular-nums">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleTambah(p)}
                              aria-label={`Tambah ${p.paket}`}
                              style={{
                                width: '22px',
                                height: '22px',
                                borderRadius: '5px',
                                backgroundColor: '#1e293b',
                                color: '#ffffff',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                border: 'none',
                                padding: 0,
                              }}
                            >
                              <IconPlus size={10} color="#ffffff" />
                            </button>
                          </div>

                          {/* Tombol Topping / Tambahan jika tersedia */}
                          {tambahanList.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setBukaToppingProdukId(p.id)}
                              style={{
                                width: '100%',
                                marginTop: '4px',
                                padding: '2px 4px',
                                borderRadius: '5px',
                                border: '1px solid #dbeafe',
                                backgroundColor: '#eff6ff',
                                color: '#1d4ed8',
                                fontSize: '9px',
                                fontWeight: 700,
                                cursor: 'pointer',
                                textAlign: 'center',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {cartItem?.tambahan.length ? `✓ ${cartItem.tambahan.length} Tambahan` : '+ Tambahan'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Pop-Up Modal: Pilih Cabang Kasir (Modern Bottom Sheet) ── */}
      {bukaModalCabang && (
        <div class="sheet-backdrop" onClick={() => setBukaModalCabang(false)}>
          <div
            class="sheet no-scrollbar p-5 rounded-t-3xl max-w-md bg-white shadow-2xl flex flex-col max-h-[82vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div class="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-3 shrink-0" />

            <div class="flex items-start justify-between mb-3 shrink-0">
              <div class="flex items-center gap-2.5">
                <div class="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                  <IconToko size={18} color="#0f172a" />
                </div>
                <div>
                  <h3 class="text-base font-bold text-slate-900">Pilih Cabang Kasir</h3>
                  <p class="text-xs text-slate-500">Pilih lokasi outlet yang aktif melayani pesanan</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setBukaModalCabang(false)}
                class="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer border-none"
                aria-label="Tutup"
              >
                <IconTutup size={14} color="#475569" />
              </button>
            </div>

            <div class="flex-1 overflow-y-auto space-y-2 py-1 no-scrollbar">
              {daftarOutlet.length === 0 ? (
                <div class="text-center py-8 text-xs text-slate-500">
                  Belum ada cabang terdaftar di sistem.
                </div>
              ) : (
                daftarOutlet.map((o) => {
                  const isAktif = o.id === outletAktifSignal.value?.id;
                  return (
                    <div
                      key={o.id}
                      onClick={() => handlePilihCabang(o)}
                      class={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-3 ${
                        isAktif
                          ? 'border-slate-900 bg-slate-50 shadow-xs ring-1 ring-slate-900/10'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                      }`}
                    >
                      <div class="flex items-center gap-3 min-w-0">
                        <div
                          class={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            isAktif ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isAktif && <div class="w-2 h-2 rounded-full bg-white" />}
                        </div>

                        <div class="min-w-0">
                          <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="text-sm font-bold text-slate-900">{o.nama}</span>
                            {o.kode && (
                              <span class="text-[10px] font-bold bg-slate-900 text-white px-1.5 py-0.5 rounded tracking-wide uppercase">
                                {o.kode}
                              </span>
                            )}
                            {o.sumber === 'presensi' && (
                              <span class="text-[10px] font-semibold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-200">
                                Presensi
                              </span>
                            )}
                          </div>
                          {o.alamat && (
                            <p class="text-xs text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                              <IconLokasi size={11} color="#94a3b8" />
                              <span class="truncate">{o.alamat}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      {isAktif && (
                        <span class="shrink-0 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          Aktif
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div class="pt-3 mt-2 border-t border-slate-100 text-center shrink-0">
              <a
                href="#/outlet"
                onClick={() => setBukaModalCabang(false)}
                class="text-xs font-bold text-blue-600 hover:underline inline-flex items-center gap-1"
              >
                <span>Kelola atau Tambah Cabang Baru</span>
                <span class="text-sm">›</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* ── Pop-Up Modal: Pilih Tambahan / Topping untuk Menu ── */}
      {bukaToppingProdukId && produkToppingAktif && (
        <div class="sheet-backdrop z-40" onClick={() => setBukaToppingProdukId(null)}>
          <div
            class="sheet no-scrollbar p-5 rounded-t-3xl max-w-md bg-white shadow-2xl flex flex-col max-h-[75vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div class="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-3 shrink-0" />

            <div class="flex items-center justify-between mb-3 pb-2 border-b border-slate-100 shrink-0">
              <div>
                <h3 class="text-sm font-bold text-slate-900">Pilihan Tambahan / Sambal</h3>
                <p class="text-xs text-slate-500 truncate max-w-xs">{produkToppingAktif.paket}</p>
              </div>
              <button
                type="button"
                onClick={() => setBukaToppingProdukId(null)}
                class="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer border-none"
              >
                <IconTutup size={14} color="#475569" />
              </button>
            </div>

            <div class="flex-1 overflow-y-auto space-y-2 py-1 no-scrollbar">
              {tambahanList.map((t) => {
                const isSelected = cartItemToppingAktif?.tambahan.some((tb) => tb.nama === t.nama);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleTambahan(produkToppingAktif.id, t)}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '12px',
                      border: isSelected ? '1.5px solid #0f172a' : '1px solid #e2e8f0',
                      backgroundColor: isSelected ? '#f8fafc' : '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                    }}
                  >
                    <div class="flex items-center gap-2">
                      <div
                        style={{
                          width: '18px',
                          height: '18px',
                          borderRadius: '4px',
                          backgroundColor: isSelected ? '#0f172a' : '#f1f5f9',
                          border: isSelected ? 'none' : '1px solid #cbd5e1',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {isSelected && <IconCheck size={11} color="#ffffff" />}
                      </div>
                      <span class="text-xs font-bold text-slate-900">{t.nama}</span>
                    </div>
                    <span class="text-xs font-extrabold text-slate-900 tabular-nums">
                      +{formatRupiah(t.harga)}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setBukaToppingProdukId(null)}
              style={{
                marginTop: '12px',
                width: '100%',
                padding: '10px',
                backgroundColor: '#0f172a',
                color: '#ffffff',
                borderRadius: '12px',
                fontWeight: 700,
                fontSize: '12px',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Selesai Memilih
            </button>
          </div>
        </div>
      )}

      {/* ── Dialog Catatan Pesanan ── */}
      {bukaCatatan && (
        <div class="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div class="bg-white rounded-2xl p-5 w-full max-w-sm shadow-xl">
            <div class="flex items-center justify-between mb-3">
              <div class="flex items-center gap-2 text-slate-900">
                <IconCatatan size={16} color="#0f172a" />
                <h3 class="text-sm font-bold">Catatan Pesanan</h3>
              </div>
              <button
                type="button"
                onClick={() => setBukaCatatan(false)}
                class="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 border-none cursor-pointer"
              >
                <IconTutup size={12} color="#475569" />
              </button>
            </div>
            <p class="text-xs text-slate-500 mb-2">Tuliskan permintaan khusus pelanggan (misal: sambal dipisah, paha bawah):</p>
            <textarea
              rows={3}
              placeholder="Ketik catatan di sini..."
              value={catatanPesananSignal.value}
              onInput={(e) => {
                catatanPesananSignal.value = (e.target as HTMLTextAreaElement).value;
              }}
              class="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-900 focus:outline-hidden focus:border-slate-900 focus:bg-white transition-all mb-3 box-border"
            />
            <button
              type="button"
              onClick={() => setBukaCatatan(false)}
              style={{
                width: '100%',
                padding: '10px',
                backgroundColor: '#0f172a',
                color: '#ffffff',
                borderRadius: '12px',
                fontSize: '12px',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Simpan Catatan
            </button>
          </div>
        </div>
      )}

      {/* ── Bottom Sheet Rincian Keranjang ── */}
      {bukaRincian && (
        <div class="sheet-backdrop z-45" onClick={() => setBukaRincian(false)}>
          <div
            class="sheet no-scrollbar p-5 rounded-t-3xl max-w-md bg-white shadow-2xl flex flex-col max-h-[80vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div class="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-3 shrink-0" />

            <div class="flex items-center justify-between mb-3 pb-3 border-b border-slate-100 shrink-0">
              <div>
                <h3 class="text-base font-bold text-slate-900">Periksa Detail Pesanan</h3>
                <span class="text-xs text-slate-500">
                  Pastikan pesanan sudah benar sebelum membayar • {totalQtySignal.value} item
                </span>
              </div>
              <button
                type="button"
                onClick={() => setBukaRincian(false)}
                class="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 border-none cursor-pointer"
                aria-label="Tutup"
              >
                <IconTutup size={14} color="#475569" />
              </button>
            </div>

            <div class="flex-1 overflow-y-auto space-y-2 py-1 no-scrollbar">
              {itemKeranjangSignal.value.map((item) => {
                const totalTambahan = item.tambahan.reduce((sum, t) => sum + t.harga * t.qty, 0);
                const subtotal = (item.harga + totalTambahan) * item.qty;

                return (
                  <div
                    key={item.produkId}
                    class="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs"
                  >
                    <div class="flex items-start justify-between gap-3">
                      <div class="min-w-0">
                        <strong class="font-bold text-slate-900 block">{item.paket}</strong>
                        <span class="text-[11px] text-slate-500 block tabular-nums">
                          {formatRupiah(item.harga)} / porsi
                        </span>
                        {item.tambahan.length > 0 && (
                          <span class="text-[11px] text-slate-500 block mt-0.5">
                            + {item.tambahan.map((t) => t.nama).join(', ')}
                          </span>
                        )}
                      </div>
                      <div class="font-bold text-slate-900 tabular-nums shrink-0">
                        {formatRupiah(subtotal)}
                      </div>
                    </div>

                    <div class="flex items-center justify-between mt-2.5">
                      <div class="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5">
                        <button
                          type="button"
                          onClick={() => handleKurang(item.produkId)}
                          aria-label={`Kurangi ${item.paket}`}
                          class="w-7 h-7 rounded-md bg-slate-100 hover:bg-slate-200 flex items-center justify-center border-none cursor-pointer"
                        >
                          <IconMinus size={12} color="#0f172a" />
                        </button>
                        <span class="w-7 text-center text-xs font-extrabold text-slate-900 tabular-nums">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const p = produkList.find((x) => x.id === item.produkId);
                            if (p) handleTambah(p);
                          }}
                          aria-label={`Tambah ${item.paket}`}
                          class="w-7 h-7 rounded-md bg-slate-100 hover:bg-slate-200 flex items-center justify-center border-none cursor-pointer"
                        >
                          <IconPlus size={12} color="#0f172a" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => hapusItem(item.produkId)}
                        class="text-[11px] font-semibold text-rose-600 hover:underline border-none bg-transparent cursor-pointer"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                );
              })}

              {catatanPesananSignal.value && (
                <div class="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900">
                  <strong class="font-bold block mb-0.5">Catatan Pesanan</strong>
                  {catatanPesananSignal.value}
                </div>
              )}
            </div>

            <div class="pt-3 mt-2 border-t border-slate-100 flex items-center justify-between shrink-0">
              <span class="text-xs font-semibold text-slate-600">Total Pembayaran:</span>
              <strong class="text-base font-extrabold text-slate-900 tabular-nums">
                {formatRupiah(totalHargaSignal.value)}
              </strong>
            </div>

            <div class="flex gap-2 mt-3 shrink-0">
              <button
                type="button"
                onClick={() => setBukaRincian(false)}
                class="px-3.5 py-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer shrink-0"
              >
                Tambah Menu
              </button>
              <button
                type="button"
                style={{
                  flex: 1,
                  padding: '12px',
                  backgroundColor: '#0f172a',
                  color: '#ffffff',
                  borderRadius: '12px',
                  fontWeight: 700,
                  fontSize: '13px',
                  border: 'none',
                  cursor: 'pointer',
                }}
                onClick={() => {
                  setBukaRincian(false);
                  setBukaModalBayar(true);
                }}
              >
                Lanjut Bayar ›
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Bilah Keranjang Melekat di Bawah (Khusus Mobile) ── */}
      {totalQtySignal.value > 0 && (
        <div class="bottom-bar md:hidden">
          <div class="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setBukaRincian(true)}
              style={{
                textAlign: 'left',
                cursor: 'pointer',
                padding: 0,
                border: 'none',
                background: 'transparent',
              }}
            >
              <div class="text-xs font-extrabold text-slate-900">
                {totalQtySignal.value} Item
              </div>
              <span class="text-[11px] text-blue-600 underline font-semibold block">
                Lihat Rincian Keranjang
              </span>
            </button>

            <button
              type="button"
              onClick={() => setBukaCatatan(true)}
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#334155',
                backgroundColor: '#f1f5f9',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                padding: '5px 8px',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                cursor: 'pointer',
              }}
            >
              <IconCatatan size={12} color="#475569" />
              <span>{catatanPesananSignal.value ? 'Catatan ✓' : 'Catatan'}</span>
            </button>

            <span class="text-sm font-extrabold text-slate-900 tabular-nums">
              {formatRupiah(totalHargaSignal.value)}
            </span>
          </div>

          <button
            type="button"
            style={{
              width: '100%',
              marginTop: '10px',
              padding: '12px',
              backgroundColor: '#0f172a',
              color: '#ffffff',
              borderRadius: '12px',
              fontSize: '13px',
              fontWeight: 800,
              boxShadow: '0 2px 8px rgba(15,23,42,0.2)',
              cursor: 'pointer',
              border: 'none',
            }}
            onClick={() => {
              setBukaRincian(true);
            }}
          >
            Lanjut Detail ›
          </button>
        </div>
      )}
      </div>

      {/* ── SISI KANAN: PANEL KERANJANG PERMANEN (Khusus Tablet / Landscape / Desktop) ── */}
      {keranjangTersembunyi ? (
        <button
          type="button"
          onClick={() => setKeranjangTersembunyi(false)}
          class="hidden md:flex fixed bottom-5 right-5 z-30 items-center gap-2 px-4 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold shadow-lg cursor-pointer"
        >
          <span>Keranjang ({totalQtySignal.value})</span>
          {totalHargaSignal.value > 0 && (
            <span class="bg-white/20 px-2 py-0.5 rounded-full tabular-nums">
              {formatRupiah(totalHargaSignal.value)}
            </span>
          )}
        </button>
      ) : (
      <aside class="hidden md:flex md:flex-col md:w-80 lg:w-96 md:shrink-0 md:h-full md:bg-white md:border-l md:border-slate-200">
        <div class="p-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
          <div>
            <h2 class="text-sm font-black text-slate-900">Keranjang Pesanan</h2>
            <p class="text-[11px] text-slate-500">
              {totalQtySignal.value > 0 ? `${totalQtySignal.value} item dipilih` : 'Belum ada item'}
            </p>
          </div>
          <div class="flex items-center gap-1.5">
            {totalQtySignal.value > 0 && (
              <button
                type="button"
                onClick={() => setBukaCatatan(true)}
                class="text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <IconCatatan size={12} color="#475569" />
                <span>{catatanPesananSignal.value ? 'Catatan ✓' : 'Catatan'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setKeranjangTersembunyi(true)}
              title="Sembunyikan Keranjang"
              aria-label="Sembunyikan Keranjang"
              class="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            >
              <IconTutup size={13} color="currentColor" />
            </button>
          </div>
        </div>

        {/* Pilihan Dine In / Takeaway (Desktop Cart) */}
        <div class="px-3 pt-2.5 pb-1 space-y-2">
          <div class="flex gap-1.5">
            {[
              { id: 'makan_di_tempat' as const, label: 'Dine In' },
              { id: 'bawa_pulang' as const, label: 'Takeaway' },
            ].map((opt) => {
              const aktif = jenisPesananSignal.value === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setJenisPesanan(opt.id)}
                  class={`flex-1 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                    aktif
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <div class="flex items-center gap-1.5">
            <input
              type="text"
              placeholder="Nama pemesan / Member / Kode Voucher (opsional)"
              value={namaPemesanSignal.value}
              onInput={(e) => { namaPemesanSignal.value = (e.target as HTMLInputElement).value; }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCekMemberAtauVoucher();
                }
              }}
              class="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-[11px] font-medium text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:border-slate-900"
            />
            <button
              type="button"
              disabled={sedangCekKantor || !namaPemesanSignal.value.trim()}
              onClick={handleCekMemberAtauVoucher}
              class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-[11px] font-bold cursor-pointer shrink-0 transition-colors"
            >
              {sedangCekKantor ? '...' : 'Cek'}
            </button>
          </div>
          {pesanCekKantor && (
            <p class="text-[10px] text-slate-500 leading-tight">{pesanCekKantor}</p>
          )}
          {diskonPegawaiSignal.value && (
            <div class="p-2 rounded-lg bg-amber-50 border border-amber-200 text-[10.5px] flex items-center justify-between gap-2">
              <div class="min-w-0">
                <strong class="text-amber-900 block truncate">
                  Pegawai: {diskonPegawaiSignal.value.employee.name}
                  {diskonPegawaiSignal.value.employee.division ? ` - ${diskonPegawaiSignal.value.employee.division}` : ''}
                </strong>
                <span class="text-amber-800 font-bold block truncate">
                  {diskonPegawaiSignal.value.discount_rule.name}: -{formatRupiah(diskonPegawaiSignal.value.discount_amount)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => { diskonPegawaiSignal.value = null; }}
                class="text-rose-600 font-bold cursor-pointer px-1"
              >
                ✕
              </button>
            </div>
          )}
          {pegawaiAktifSignal.value && (
            <div class="p-2 rounded-lg bg-amber-50 border border-amber-200 text-[10.5px] flex items-center justify-between gap-2">
              <div class="min-w-0">
                <strong class="text-amber-900 block truncate">
                  Pegawai: {pegawaiAktifSignal.value.name}
                </strong>
                <span class="text-amber-700 font-bold">Label struk: [PEGAWAI]</span>
              </div>
              <button
                type="button"
                onClick={() => { pegawaiAktifSignal.value = null; }}
                class="text-rose-600 font-bold cursor-pointer px-1"
              >
                ✕
              </button>
            </div>
          )}
          {memberAktifSignal.value && (
            <div class="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[10.5px] space-y-1">
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <strong class="text-emerald-900 block truncate">
                    Member: {memberAktifSignal.value.name} ({memberAktifSignal.value.phone})
                  </strong>
                  <span class="text-emerald-700">
                    {memberAktifSignal.value.total_visits || 0}x kunjungan · {formatRupiah(memberAktifSignal.value.total_spent || 0)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    memberAktifSignal.value = null;
                    rewardMemberSignal.value = [];
                  }}
                  class="text-rose-600 font-bold cursor-pointer px-1"
                >
                  ✕
                </button>
              </div>
              {rewardMemberSignal.value.filter((r) => r.eligible).length > 0 && (
                <div class="pt-1 border-t border-emerald-200/70 text-emerald-900 font-bold">
                  🎁 Reward Eligible:{' '}
                  {rewardMemberSignal.value
                    .filter((r) => r.eligible)
                    .map((r) => r.reward_name)
                    .join(', ')}
                </div>
              )}
            </div>
          )}
          {voucherAktifSignal.value && (
            <div class="p-2 rounded-lg bg-indigo-50 border border-indigo-200 text-[10.5px] flex items-center justify-between gap-2">
              <div class="min-w-0">
                <strong class="text-indigo-900 block truncate">
                  Voucher: {voucherAktifSignal.value.code} ({voucherAktifSignal.value.name})
                </strong>
                <span class="text-indigo-700 font-bold">
                  Potongan: -{formatRupiah(voucherAktifSignal.value.discount_amount)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => { voucherAktifSignal.value = null; }}
                class="text-rose-600 font-bold cursor-pointer px-1"
              >
                ✕
              </button>
            </div>
          )}
        </div>

        <div class="flex-1 overflow-y-auto p-3 space-y-2">
          {itemKeranjangSignal.value.length === 0 ? (
            <div class="h-full flex flex-col items-center justify-center text-center text-slate-400 px-4">
              <IconPiringSendok size={28} color="#cbd5e1" />
              <p class="text-xs font-semibold text-slate-500 mt-2">Keranjang masih kosong</p>
              <p class="text-[11px] text-slate-400 mt-0.5">Klik menu di sebelah kiri untuk menambahkan pesanan</p>
            </div>
          ) : (
            itemKeranjangSignal.value.map((item) => {
              const produkInfo = produkList.find((p) => p.id === item.produkId);
              const namaTampil = produkInfo?.paket || item.paket || produkInfo?.varian || item.varian || 'Menu';
              return (
              <div key={item.produkId} class="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <p class="text-xs font-bold text-slate-900 leading-snug">{namaTampil}</p>
                    <p class="text-[11px] font-semibold text-slate-500 tabular-nums">
                      {formatRupiah(item.harga)} × {item.qty}
                    </p>
                  </div>
                  <div class="flex items-center gap-1.5 shrink-0">
                    <span class="text-xs font-extrabold text-slate-900 tabular-nums">
                      {formatRupiah(item.harga * item.qty)}
                    </span>
                    <button
                      type="button"
                      onClick={() => hapusItem(item.produkId)}
                      class="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      aria-label="Hapus item"
                    >
                      <IconTutup size={12} color="currentColor" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  placeholder="Catatan menu (misal: paha atas, sambal pisah)..."
                  value={item.catatan || ''}
                  onInput={(e) => setCatatanItem(item.produkId, (e.target as HTMLInputElement).value)}
                  class="w-full px-2 py-1 bg-white border border-slate-200 rounded-md text-[10.5px] text-slate-800 placeholder:text-slate-400 focus:outline-hidden focus:border-slate-900"
                />
              </div>
              );
            })
          )}
        </div>

        <div class="p-3.5 border-t border-slate-200 bg-slate-50 space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-slate-600">Total Tagihan</span>
            <div class="text-right">
              {(voucherAktifSignal.value || diskonPegawaiSignal.value) && (
                <span class="text-[11px] text-slate-400 line-through mr-1.5 tabular-nums">
                  {formatRupiah(totalHargaSignal.value)}
                </span>
              )}
              <span class="text-base font-black text-slate-900 tabular-nums">
                {formatRupiah(
                  diskonPegawaiSignal.value
                    ? diskonPegawaiSignal.value.final_total
                    : voucherAktifSignal.value
                    ? voucherAktifSignal.value.final_total
                    : totalHargaSignal.value,
                )}
              </span>
            </div>
          </div>
          <button
            type="button"
            disabled={totalQtySignal.value === 0 || !jenisPesananSignal.value}
            onClick={() => setBukaModalBayar(true)}
            class="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer"
          >
            {!jenisPesananSignal.value && totalQtySignal.value > 0
              ? 'Pilih Dine In / Takeaway Dulu'
              : `Bayar Sekarang (${totalQtySignal.value} Item)`}
          </button>
        </div>
      </aside>
      )}

      {/* ── Pop-Up Pilih Kasir Bertugas (Mode Layar Penuh) ── */}
      <ModalPilihKasir
        isOpen={bukaPilihKasir}
        onClose={() => setBukaPilihKasir(false)}
      />

      {/* ── Pop-Up Modal Pembayaran Fleksibel (Bottom Sheet) ── */}
      <ModalPembayaran
        isOpen={bukaModalBayar}
        onClose={() => {
          setBukaModalBayar(false);
          if (window.location.hash === '#/bayar') {
            window.location.hash = '#/kasir';
          }
        }}
      />
    </div>
  );
}
