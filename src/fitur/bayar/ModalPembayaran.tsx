import { useState, useEffect } from 'preact/hooks';
import {
  muatRekeningTransfer,
  kompresGambarKeDataUrl,
  type RekeningTransferItem,
} from '../../data/rekening.js';
import { formatRupiah, formatRibuan, parseRibuan } from '../../util/rupiah.js';
import {
  totalHargaSignal,
  memberAktifSignal,
  pegawaiAktifSignal,
  diskonPegawaiSignal,
  voucherAktifSignal,
  totalQtySignal,
  itemKeranjangSignal,
  jenisPesananSignal,
  namaPemesanSignal,
  catatanPesananSignal,
  resetKeranjang,
} from '../../state/keranjang.js';
import { sessionSignal, getNamaKasirAktif } from '../../state/sesi.js';
import { simpanTransaksiBaru, type HasilTransaksi } from '../../data/outbox.js';
import { kirimTransaksiMemberKantor, redeemVoucherKantor, redeemDiskonPegawaiKantor } from '../../data/kantor-api.js';
import { formatTeksStruk, bagikanStruk } from '../../util/struk.js';
import { cetakStrukBluetooth, printerTerhubungSignal } from '../../util/printer.js';
import {
  konfigurasiTunaiSignal,
  urutkanPecahanKasir,
  muatQrisOutlet,
  type KonfigurasiQrisOutlet,
} from '../../data/pembayaran.js';
import { outletAktifSignal, getProfilOutlet } from '../../data/outlet.js';
import { generateQrisDinamis, generateQrCodeDataUrl } from '../../util/qris.js';
import {
  IconTutup,
  IconPanahKiri,
  IconCheck,
  IconPrinter,
  IconShare,
  IconDompet,
} from '../../komponen/Icon.js';

interface ModalPembayaranProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ModalPembayaran({ isOpen, onClose }: ModalPembayaranProps) {
  if (!isOpen) return null;

  const subtotalKeranjang = totalHargaSignal.value;
  const voucherAktif = voucherAktifSignal.value;
  const memberAktif = memberAktifSignal.value;
  const pegawaiAktif = pegawaiAktifSignal.value;
  const diskonPegawai = diskonPegawaiSignal.value;
  const total = diskonPegawai
    ? diskonPegawai.final_total
    : voucherAktif
    ? voucherAktif.final_total
    : subtotalKeranjang;
  const totalQty = totalQtySignal.value;
  const items = itemKeranjangSignal.value;
  const jenis = jenisPesananSignal.value || 'makan_di_tempat';
  const namaPemesan = namaPemesanSignal.value.trim();
  const catatan = catatanPesananSignal.value;

  const [metode, setMetode] = useState<'tunai' | 'qris' | 'transfer'>('tunai');
  const [daftarRekening] = useState<RekeningTransferItem[]>(() => muatRekeningTransfer());
  const [rekeningTerpilihId, setRekeningTerpilihId] = useState<string>(() => {
    const list = muatRekeningTransfer();
    return list[0]?.id || '';
  });
  const [buktiTransfer, setBuktiTransfer] = useState<string | null>(null);
  const [uangDiterima, setUangDiterima] = useState<number>(total);
  const [inputKustom, setInputKustom] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [hasilTransaksi, setHasilTransaksi] = useState<HasilTransaksi | null>(null);
  const [notifSalin, setNotifSalin] = useState<string>('');

  // ── Data QRIS Toko & Generator QR Dinamis ──
  const [qrisOutlet, setQrisOutlet] = useState<KonfigurasiQrisOutlet | null>(null);
  const [dynamicQrUrl, setDynamicQrUrl] = useState<string>('');
  const [loadingDynamicQr, setLoadingDynamicQr] = useState<boolean>(false);

  useEffect(() => {
    const outletId = outletAktifSignal.value?.id;
    const qris = muatQrisOutlet(outletId);
    setQrisOutlet(qris);

    if (qris && total > 0 && metode === 'qris') {
      setLoadingDynamicQr(true);
      try {
        const payload = generateQrisDinamis(qris.qrisPayload, total);
        generateQrCodeDataUrl(payload)
          .then(setDynamicQrUrl)
          .catch(() => setDynamicQrUrl(''))
          .finally(() => setLoadingDynamicQr(false));
      } catch {
        setDynamicQrUrl('');
        setLoadingDynamicQr(false);
      }
    }
  }, [outletAktifSignal.value?.id, total, metode]);

  // Saat modal terbuka, inisialisasi uang pas otomatis jika uangDiterima < total
  useEffect(() => {
    if (uangDiterima < total) {
      setUangDiterima(total);
      setInputKustom('');
    }
  }, [total]);

  // Hitung kembalian dan kekurangan
  const nominalBayar = metode === 'tunai' ? uangDiterima : total;
  const kembalian = Math.max(0, nominalBayar - total);
  const kekurangan = Math.max(0, total - nominalBayar);

  // Buat opsi pecahan nominal dari pengaturan kebiasaan kasir
  const cfgTunai = konfigurasiTunaiSignal.value;
  // Urutan: Uang Pas paling kiri, lalu pecahan dari terkecil ke terbesar (hanya yang cukup membayar)
  const nominalSaran: number[] = [
    ...(cfgTunai.tampilkanUangPas ? [total] : []),
    ...urutkanPecahanKasir(cfgTunai.pecahanCepat, total),
  ];

  const handlePilihNominal = (nom: number) => {
    setUangDiterima(nom);
    setInputKustom(nom === total ? '' : String(nom));
  };

  const handleInputKustom = (val: string) => {
    setInputKustom(val);
    const parsed = parseInt(val.replace(/\D/g, ''), 10);
    setUangDiterima(isNaN(parsed) ? 0 : parsed);
  };

  const handleSelesaikanPesanan = async () => {
    if (metode === 'tunai' && nominalBayar < total) {
      return;
    }
    const rekTerpilih = daftarRekening.find((r) => r.id === rekeningTerpilihId);
    if (metode === 'transfer' && daftarRekening.length > 0 && !rekTerpilih) {
      alert('Pilih bank tujuan transfer terlebih dahulu');
      return;
    }

    setLoading(true);

    try {
      const payloadItems = items.map((i) => ({
        produkId: i.produkId,
        namaProduk: i.catatan?.trim()
          ? `${i.paket || i.varian} (${i.catatan.trim()})`
          : (i.paket || i.varian),
        qty: i.qty,
        hargaSatuan: i.harga,
        tambahan: i.tambahan,
      }));

      const res = await simpanTransaksiBaru({
        jenis,
        metode,
        bank_nama: metode === 'transfer' ? rekTerpilih?.nama_bank || 'Transfer Bank' : null,
        bank_rekening: metode === 'transfer' ? rekTerpilih?.nomor_rekening || null : null,
        bank_atas_nama: metode === 'transfer' ? rekTerpilih?.atas_nama || null : null,
        bukti_transfer: metode === 'transfer' ? buktiTransfer : null,
        total,
        bayar: nominalBayar,
        kembalian,
        catatan: [
          diskonPegawai
            ? `a.n. ${diskonPegawai.employee.name} [PEGAWAI]`
            : pegawaiAktif
            ? `a.n. ${pegawaiAktif.name} [PEGAWAI]`
            : memberAktif
            ? `a.n. ${memberAktif.name} [MEMBER]`
            : namaPemesan
            ? `a.n. ${namaPemesan}`
            : '',
          diskonPegawai
            ? `Diskon Pegawai: ${diskonPegawai.discount_rule.name}${
                diskonPegawai.discount_rule.discount_type === 'percent' ||
                diskonPegawai.discount_rule.discount_type === 'persen'
                  ? ` ${diskonPegawai.discount_rule.discount_value}%`
                  : ''
              } (-Rp ${diskonPegawai.discount_amount.toLocaleString('id-ID')})`
            : '',
          voucherAktif ? `Voucher: ${voucherAktif.code} (-Rp ${voucherAktif.discount_amount.toLocaleString('id-ID')})` : '',
          catatan,
        ].filter(Boolean).join(' • ') || undefined,
        items: payloadItems,
      });

      // Sinkronisasi non-blocking ke API Membership & Voucher Kantor Donattour
      const ringkasanItem = payloadItems.map((i) => `${i.qty}x ${i.namaProduk}`).join(', ');
      if (memberAktif?.phone) {
        kirimTransaksiMemberKantor({
          phone: memberAktif.phone,
          name: memberAktif.name,
          order_ref: res.kodeTransaksi || res.nomorAntreanFormatted,
          amount: total,
          notes: ringkasanItem,
        }).then((r) => {
          if (!r.ok) console.warn('Peringatan sinkronisasi Member Kantor:', r.error);
        });
      }
      if (diskonPegawai?.employee?.phone) {
        redeemDiskonPegawaiKantor({
          phone: diskonPegawai.employee.phone,
          order_ref: res.kodeTransaksi || res.nomorAntreanFormatted,
          subtotal: subtotalKeranjang,
          employee_discount_id: diskonPegawai.discount_rule.id,
        }).then((r) => {
          if (!r.ok) console.warn('Peringatan redeem Diskon Pegawai:', r.error);
        });
      }
      if (voucherAktif?.code) {
        redeemVoucherKantor({
          code: voucherAktif.code,
          order_ref: res.kodeTransaksi || res.nomorAntreanFormatted,
          customer_name: memberAktif?.name || namaPemesan || '',
          member_phone: memberAktif?.phone || '',
          subtotal: subtotalKeranjang,
        }).then((r) => {
          if (!r.ok) console.warn('Peringatan redeem Voucher Kantor:', r.error);
        });
      }

      setHasilTransaksi(res);
      resetKeranjang();
    } catch (err: any) {
      alert(`Gagal menyimpan transaksi: ${err.message || 'Terjadi kesalahan sistem'}`);
    } finally {
      setLoading(false);
    }
  };

  const handleCetak = async () => {
    if (printerTerhubungSignal.value && hasilTransaksi) {
      const namaKasir = hasilTransaksi.pesanan.nama_kasir || getNamaKasirAktif();
      const teks = formatTeksStruk(
        hasilTransaksi.pesanan,
        hasilTransaksi.itemPesanan,
        namaKasir,
        getProfilOutlet(),
      );
      const ok = await cetakStrukBluetooth(teks);
      if (ok) return;
    }
    window.print();
  };

  const handleBagikan = async () => {
    if (!hasilTransaksi) return;
    const namaKasir = sessionSignal.value?.nama || 'Kasir';
    const teks = formatTeksStruk(
      hasilTransaksi.pesanan,
      hasilTransaksi.itemPesanan,
      namaKasir,
    );

    const cara = await bagikanStruk(teks, hasilTransaksi.nomorAntreanFormatted);
    if (cara === 'clipboard') {
      setNotifSalin('Teks struk berhasil disalin ke clipboard');
      setTimeout(() => setNotifSalin(''), 3000);
    }
  };

  const handlePesananBaru = () => {
    resetKeranjang();
    setHasilTransaksi(null);
    onClose();
  };

  return (
    <div
      class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs transition-opacity p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        class="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[92vh] sm:max-h-[88vh] overflow-hidden animate-in slide-in-from-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Handle Sheet Bar (Mobile) */}
        <div class="w-10 h-1 bg-slate-300 rounded-full mx-auto mt-2.5 mb-1.5 sm:hidden shrink-0" />

        {/* ── TAMPILAN 1: HASIL STRUK SUKSES RESTORAN MODERN ── */}
        {hasilTransaksi ? (() => {
          const profilStruk = getProfilOutlet();
          const waktuFormatted = new Date(hasilTransaksi.pesanan.waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';
          const tanggalFormatted = new Date(hasilTransaksi.pesanan.waktu).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

          return (
            <div class="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col justify-between no-scrollbar">
              <div>
                {/* Header Struk Modern */}
                <div class="text-center py-1 mb-2">
                  <div class="w-10 h-10 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-2 shadow-2xs">
                    <IconCheck size={20} color="#16a34a" />
                  </div>

                  {profilStruk.tampilkanLogo && profilStruk.logoUrl && (
                    <div class="w-16 h-16 mx-auto mb-1 flex items-center justify-center">
                      <img
                        src={profilStruk.logoUrl}
                        alt="Logo Resto"
                        class="max-w-full max-h-full object-contain filter contrast-125"
                      />
                    </div>
                  )}

                  <h2 class="text-sm font-black uppercase text-slate-900 tracking-tight leading-tight">
                    {profilStruk.namaToko || 'Ayam Goreng Mitarasa'}
                  </h2>
                  {profilStruk.slogan && (
                    <p class="text-[10px] text-slate-500 italic leading-tight">
                      {profilStruk.slogan}
                    </p>
                  )}
                  {profilStruk.alamat && (
                    <p class="text-[10px] text-slate-400 leading-tight">
                      {profilStruk.alamat}
                    </p>
                  )}
                </div>

                {/* Nomor Antrean Jumbo Khas Restoran Cepat Saji (Format Kertas Thermal) */}
                <div class="bg-white rounded-2xl border border-slate-300/80 p-4 my-2.5 shadow-sm font-mono text-slate-900 text-xs leading-tight relative overflow-hidden">
                  <div class="text-center pb-2 mb-2 border-b border-dashed border-slate-300">
                    {hasilTransaksi.pesanan.catatan?.includes('a.n. ') && (
                      <p class="text-[11px] font-sans font-black text-slate-900 uppercase tracking-wide mb-1">
                        {hasilTransaksi.pesanan.catatan
                          .split(' • ')
                          .find((p) => p.startsWith('a.n. '))}
                      </p>
                    )}
                    <span class="text-[10px] font-sans font-bold text-slate-500 uppercase tracking-wider block">
                      Nomor Antrean
                    </span>
                    <h1 class="text-3xl font-black font-sans text-slate-900 tracking-tight leading-none my-1 tabular-nums">
                      {hasilTransaksi.nomorAntreanFormatted}
                    </h1>
                    <p class="text-[10px] text-slate-600 font-medium mt-1">
                      Nota: {hasilTransaksi.kodeTransaksi} • {tanggalFormatted} {waktuFormatted}
                    </p>
                    <p class="text-[10px] text-slate-500">
                      Kasir: {sessionSignal.value?.nama || 'Kasir'}
                    </p>
                  </div>

                {notifSalin && (
                  <div class="bg-slate-900 text-white text-xs px-3 py-1.5 rounded-xl text-center my-2 font-sans font-medium shadow-sm animate-in fade-in">
                    {notifSalin}
                  </div>
                )}

                {/* Rincian Transaksi Lengkap */}
                <div class="space-y-2">
                  <div class="space-y-2 pb-2.5 border-b border-dashed border-slate-300">
                    {hasilTransaksi.itemPesanan.map((it) => {
                      const totalTambahan = it.tambahan.reduce((sum, t) => sum + t.harga * t.qty, 0);
                      const subtotal = (it.harga_satuan + totalTambahan) * it.qty;
                      return (
                        <div key={it.id} class="flex justify-between items-start gap-2">
                          <div class="flex-1">
                            <span class="font-bold text-slate-900 block leading-tight">
                              {it.qty}x {it.nama_produk}
                            </span>
                            {it.tambahan.map((t) => (
                              <span key={t.nama} class="block text-[10px] text-slate-500 pl-2 leading-tight">
                                + {t.nama} ({formatRupiah(t.harga)})
                              </span>
                            ))}
                          </div>
                          <span class="font-bold text-slate-900 tabular-nums">
                            {formatRupiah(subtotal)}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div class="pt-1 space-y-1">
                    {(() => {
                      const catatanSaja = (hasilTransaksi.pesanan.catatan || '')
                        .split(' • ')
                        .filter((p) => p && !p.startsWith('a.n. '))
                        .join(' • ');
                      if (!catatanSaja) return null;
                      return (
                        <div class="flex justify-between text-slate-800 text-[11px] pb-1 border-b border-dashed border-slate-200">
                          <span>Catatan:</span>
                          <strong class="font-bold text-right">{catatanSaja}</strong>
                        </div>
                      );
                    })()}
                    <div class="flex justify-between text-slate-700 font-bold">
                      <span>Total Tagihan:</span>
                      <strong class="font-black text-slate-900 text-sm tabular-nums">
                        {formatRupiah(hasilTransaksi.pesanan.total)}
                      </strong>
                    </div>
                    <div class="flex justify-between text-slate-600 text-[11px]">
                      <span>Metode:</span>
                      <span class="font-bold text-slate-900 uppercase">
                        {hasilTransaksi.pesanan.metode === 'qris'
                          ? 'QRIS DINAMIS (LUNAS)'
                          : hasilTransaksi.pesanan.metode === 'transfer'
                          ? `TRANSFER (${hasilTransaksi.pesanan.bank_nama || 'BANK'})`
                          : 'TUNAI'}
                      </span>
                    </div>
                    <div class="flex justify-between text-slate-600 text-[11px]">
                      <span>Bayar:</span>
                      <span class="font-semibold text-slate-900 tabular-nums">
                        {formatRupiah(hasilTransaksi.pesanan.bayar)}
                      </span>
                    </div>
                    <div class="flex justify-between pt-1 border-t border-dashed border-slate-300 font-bold text-slate-900 text-xs">
                      <span>Kembalian:</span>
                      <span class="tabular-nums font-black">
                        {formatRupiah(hasilTransaksi.pesanan.kembalian)}
                      </span>
                    </div>
                  </div>

                  {/* Pesan Footer / Catatan Struk */}
                  {(profilStruk.pesanFooter || profilStruk.instagram || profilStruk.wifiInfo) && (
                    <div class="pt-2 border-t border-dashed border-slate-300 text-center text-[10px] text-slate-600 space-y-0.5 font-sans">
                      {profilStruk.pesanFooter && <p class="font-medium text-slate-800">{profilStruk.pesanFooter}</p>}
                      {profilStruk.instagram && <p>Instagram: {profilStruk.instagram}</p>}
                      {profilStruk.wifiInfo && <p>Wi-Fi: {profilStruk.wifiInfo}</p>}
                      <p dir="rtl" class="pt-1 font-bold text-slate-900 whitespace-nowrap text-[11px]">
                        الْحَمْدُ لِلَّهِ جَزَاكُمُ اللَّهُ خَيْرًا
                      </p>
                    </div>
                  )}
                </div>
                </div>

                {/* Tombol Cetak & Bagikan */}
                <div class="grid grid-cols-2 gap-2 my-2">
                  <button
                    type="button"
                    onClick={handleCetak}
                    class="py-2.5 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                  >
                    <IconPrinter size={15} color="#0f172a" />
                    <span>Cetak ({profilStruk.ukuranKertas})</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBagikan}
                    class="py-2.5 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                  >
                    <IconShare size={15} color="#0f172a" />
                    <span>Bagikan Struk</span>
                  </button>
                </div>
              </div>

              {/* Tombol Pesanan Baru */}
              <div class="pt-2">
                <button
                  type="button"
                  onClick={handlePesananBaru}
                  class="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-extrabold tracking-wide cursor-pointer transition-all shadow-md"
                >
                  Selesai / Pesanan Baru ›
                </button>
              </div>

              {/* ════ TEMPLATE CETAK FISIK THERMAL RESMI (Window.Print) ════ */}
              <div class={`struk-print-area ${profilStruk.ukuranKertas === '80mm' ? 'kertas-80mm' : 'kertas-58mm'}`} style={{ display: 'none' }}>
                <div style={{ textAlign: 'center', marginBottom: '6px' }}>
                  {profilStruk.tampilkanLogo && profilStruk.logoUrl && (
                    <img
                      src={profilStruk.logoUrl}
                      class="logo-struk"
                      alt="Logo"
                      style={{ maxWidth: '36mm', maxHeight: '25mm', margin: '0 auto 4px auto', display: 'block' }}
                    />
                  )}
                  <strong style={{ fontSize: '13px', display: 'block', textTransform: 'uppercase' }}>
                    {profilStruk.namaToko || 'AYAM GORENG MITARASA'}
                  </strong>
                  {profilStruk.slogan && <div style={{ fontSize: '10px' }}>{profilStruk.slogan}</div>}
                  {profilStruk.alamat && <div style={{ fontSize: '9px', marginTop: '2px' }}>{profilStruk.alamat}</div>}
                  {profilStruk.telepon && <div style={{ fontSize: '9px' }}>Telp: {profilStruk.telepon}</div>}
                </div>

                {profilStruk.tampilkanAntreanBesar && (
                  <div style={{ borderTop: '1px dashed #000', borderBottom: '1px dashed #000', padding: '6px 0', margin: '6px 0', textAlign: 'center' }}>
                    <div style={{ fontSize: '10px' }}>NOMOR ANTREAN</div>
                    <div style={{ fontSize: '26px', fontWeight: 'bold' }}>
                      {hasilTransaksi.nomorAntreanFormatted}
                    </div>
                  </div>
                )}

                <div style={{ fontSize: '10px', margin: '4px 0', lineHeight: 1.3 }}>
                  <div>No. Nota : {hasilTransaksi.kodeTransaksi}</div>
                  <div>Waktu    : {tanggalFormatted} {waktuFormatted}</div>
                  <div>Kasir    : {sessionSignal.value?.nama || 'Kasir'}</div>
                </div>

                <div style={{ borderTop: '1px dashed #000', borderBottom: '1px dashed #000', padding: '4px 0', margin: '4px 0' }}>
                  {hasilTransaksi.itemPesanan.map((it) => {
                    const totalTambahan = it.tambahan.reduce((sum, t) => sum + t.harga * t.qty, 0);
                    const subtotal = (it.harga_satuan + totalTambahan) * it.qty;
                    return (
                      <div key={it.id} style={{ marginBottom: '4px' }}>
                        <div>{it.qty}x {it.nama_produk}</div>
                        {it.tambahan.map((t) => (
                          <div key={t.nama} style={{ paddingLeft: '8px', fontSize: '9px' }}>
                            + {t.nama} ({formatRupiah(t.harga)})
                          </div>
                        ))}
                        <div style={{ textAlign: 'right' }}>{formatRupiah(subtotal)}</div>
                      </div>
                    );
                  })}
                </div>

                <div style={{ margin: '4px 0', fontSize: '11px', lineHeight: 1.35 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>TOTAL:</strong>
                    <strong>{formatRupiah(hasilTransaksi.pesanan.total)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px' }}>
                    <span>Metode:</span>
                    <span style={{ textTransform: 'uppercase' }}>{hasilTransaksi.pesanan.metode}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px' }}>
                    <span>Bayar:</span>
                    <span>{formatRupiah(hasilTransaksi.pesanan.bayar)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px' }}>
                    <span>Kembalian:</span>
                    <span>{formatRupiah(hasilTransaksi.pesanan.kembalian)}</span>
                  </div>
                </div>

                <div style={{ borderTop: '1px dashed #000', paddingTop: '6px', marginTop: '6px', textAlign: 'center', fontSize: '10px', lineHeight: 1.3 }}>
                  {profilStruk.pesanFooter && <div>{profilStruk.pesanFooter}</div>}
                  {profilStruk.instagram && <div>IG: {profilStruk.instagram}</div>}
                  {profilStruk.wifiInfo && <div>{profilStruk.wifiInfo}</div>}
                  <div style={{ marginTop: '4px', fontSize: '9px' }}>Selamat Menikmati Hidangan!</div>
                </div>
              </div>
            </div>
          );
        })() : (
          /* ── TAMPILAN 2: FORM PEMBAYARAN POP-UP FLEKSIBEL ── */
          <div class="flex flex-col flex-1 overflow-hidden">
            {/* Header Pop-up dengan Tombol Tutup & Tambah Menu */}
            <div class="p-3.5 sm:p-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="w-8 h-8 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                  <IconDompet size={17} color="#0f172a" />
                </div>
                <div class="min-w-0">
                  <h3 class="text-sm font-bold text-slate-900 leading-tight">Konfirmasi Pembayaran</h3>
                  <p class="text-[11px] text-slate-500 truncate leading-tight">
                    {totalQty} item pesanan • {formatRupiah(total)}
                  </p>
                </div>
              </div>

              <div class="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  class="flex items-center gap-1 text-[11px] font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 border border-blue-200/60 rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer"
                  title="Kembali ke kasir untuk menambah menu"
                >
                  <IconPanahKiri size={12} color="#2563eb" />
                  <span>Tambah Menu</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  class="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer border-none"
                  aria-label="Tutup"
                >
                  <IconTutup size={13} color="#475569" />
                </button>
              </div>
            </div>

            {/* Isi Form Pembayaran (Scrollable jika layar pendek) */}
            <div class="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3 no-scrollbar">
              {/* Kartu Ringkasan Total */}
              <div class="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-3">
                <div>
                  <span class="text-[11px] text-slate-500 block font-medium">Total Tagihan:</span>
                  <strong class="text-xl sm:text-2xl font-black text-slate-900 tabular-nums block leading-tight">
                    {formatRupiah(total)}
                  </strong>
                  <span class="text-[10px] text-slate-600 mt-0.5 block font-medium">
                    {items.length} jenis paket
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  class="text-[10.5px] font-bold text-blue-600 hover:underline shrink-0 bg-white border border-blue-100 rounded-lg px-2 py-1 shadow-2xs cursor-pointer"
                >
                  Ubah Item
                </button>
              </div>

              {/* Segmented Control: Tunai vs QRIS */}
              <div>
                <label class="block text-[11px] font-bold text-slate-700 mb-1.5">
                  Metode Pembayaran:
                </label>
                <div class="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setMetode('tunai')}
                    class={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      metode === 'tunai'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Tunai (Cash)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetode('qris')}
                    class={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      metode === 'qris'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    QRIS
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetode('transfer')}
                    class={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      metode === 'transfer'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Transfer
                  </button>
                </div>
              </div>

              {/* Bagian Tunai */}
              {metode === 'tunai' ? (
                <div class="space-y-3">
                  <div>
                    <label class="block text-[11px] font-bold text-slate-700 mb-1.5">
                      Pilihan Nominal Uang Diterima:
                    </label>

                    {/* Tombol Saran Cepat */}
                    <div class="grid grid-cols-3 gap-1.5 mb-2">
                      {nominalSaran.map((nom) => {
                        const isSelected = uangDiterima === nom;
                        return (
                          <button
                            key={nom}
                            type="button"
                            onClick={() => handlePilihNominal(nom)}
                            class={`py-2 px-1.5 rounded-lg border text-[11px] font-bold transition-all cursor-pointer tabular-nums text-center ${
                              isSelected
                                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {nom === total ? 'Uang Pas' : formatRupiah(nom)}
                          </button>
                        );
                      })}
                    </div>

                    {/* Input Nominal Kustom (Besar & Auto-Format Titik) */}
                    <div class="relative">
                      <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-extrabold text-slate-400">
                        Rp
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="Ketik nominal uang diterima..."
                        value={inputKustom ? formatRibuan(parseRibuan(inputKustom)) : ''}
                        onInput={(e) => handleInputKustom((e.target as HTMLInputElement).value)}
                        class="w-full pl-11 pr-3.5 py-3 bg-white border-2 border-slate-300 rounded-xl text-lg sm:text-xl font-black text-slate-900 placeholder:text-slate-400 placeholder:font-medium placeholder:text-sm focus:outline-hidden focus:border-slate-900 focus:ring-1 focus:ring-slate-900 transition-all tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Kotak Info Kembalian / Kekurangan (Sebaris Ringkas) */}
                  <div
                    class={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 ${
                      kekurangan > 0
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                    }`}
                  >
                    <span class="text-xs font-bold uppercase tracking-wider">
                      {kekurangan > 0 ? 'Uang Kurang' : 'Kembalian'}
                    </span>
                    <strong class="text-sm font-extrabold tabular-nums">
                      {kekurangan > 0 ? formatRupiah(kekurangan) : formatRupiah(kembalian)}
                    </strong>
                  </div>
                </div>
              ) : metode === 'qris' ? (
                /* Bagian QRIS Dinamis */
                qrisOutlet ? (
                  <div class="bg-white border border-slate-200 rounded-2xl p-4 text-center shadow-2xs space-y-2">
                    <div class="inline-block p-2 bg-white rounded-xl shadow-xs border border-slate-200">
                      {loadingDynamicQr ? (
                        <div class="w-48 h-48 flex items-center justify-center text-xs text-slate-400">
                          <div class="animate-spin w-5 h-5 border-2 border-slate-300 border-t-slate-900 rounded-full mr-2" />
                          <span>Menyiapkan QRIS Dinamis...</span>
                        </div>
                      ) : dynamicQrUrl ? (
                        <img
                          src={dynamicQrUrl}
                          alt="QRIS Dinamis"
                          class="w-48 h-48 mx-auto"
                        />
                      ) : (
                        <div class="w-48 h-48 flex items-center justify-center text-xs text-rose-500">
                          Gagal memuat QRIS
                        </div>
                      )}
                    </div>

                    <div class="space-y-0.5">
                      <span class="inline-block text-[9.5px] font-extrabold bg-emerald-600 text-white px-2 py-0.5 rounded-full uppercase tracking-wider">
                        ✓ QRIS Dinamis Otomatis
                      </span>
                      <h4 class="text-xs font-bold text-slate-900">
                        {qrisOutlet.merchantName || qrisOutlet.outletNama}
                      </h4>
                      <p class="text-sm font-black text-slate-900 tabular-nums">
                        Total Tagihan: {formatRupiah(total)}
                      </p>
                      <p class="text-[10px] text-slate-500 max-w-xs mx-auto">
                        Pelanggan tinggal scan dengan m-Banking / e-Wallet (BCA, Mandiri, BRI, GoPay, ShopeePay, Dana). <strong>Nominal tagihan langsung pas otomatis!</strong>
                      </p>
                    </div>
                  </div>
                ) : (
                  /* Cabang Ini Belum Ada QRIS Statis */
                  <div class="bg-amber-50/80 border border-amber-200/80 rounded-2xl p-4 text-center space-y-2">
                    <div class="w-9 h-9 bg-amber-100 text-amber-700 rounded-full flex items-center justify-center mx-auto">
                      <IconDompet size={18} color="#b45309" />
                    </div>
                    <h4 class="text-xs font-bold text-amber-900">
                      QRIS Belum Didaftarkan untuk Cabang Ini
                    </h4>
                    <p class="text-[11px] text-amber-800 max-w-xs mx-auto leading-relaxed">
                      Upload foto QRIS statis outlet Anda di menu admin agar kasir bisa langsung menghasilkan QRIS dinamis otomatis.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        window.location.hash = '#/metode-pembayaran';
                      }}
                      class="inline-block py-1.5 px-3 bg-amber-900 text-white text-[11px] font-bold rounded-lg cursor-pointer hover:bg-amber-800 transition-colors shadow-2xs"
                    >
                      Buka Atur Metode Pembayaran ›
                    </button>
                  </div>
                )
              ) : (
                <div class="space-y-3">
                  <div>
                    <label class="block text-[11px] font-bold text-slate-700 mb-1.5">
                      Pilih Bank Tujuan Transfer:
                    </label>
                    {daftarRekening.length === 0 ? (
                      <div class="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 space-y-2">
                        <p class="font-bold">Belum ada rekening bank yang diatur.</p>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            window.location.hash = '#/metode-pembayaran';
                          }}
                          class="underline font-extrabold cursor-pointer"
                        >
                          Buka Atur Metode Pembayaran ›
                        </button>
                      </div>
                    ) : (
                      <div class="grid grid-cols-1 gap-2 max-h-44 overflow-y-auto pr-1">
                        {daftarRekening.map((r) => {
                          const aktif = rekeningTerpilihId === r.id;
                          return (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => setRekeningTerpilihId(r.id)}
                              class={`flex items-center justify-between p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                aktif
                                  ? 'border-slate-900 bg-slate-900/5 ring-1 ring-slate-900'
                                  : 'border-slate-200 bg-white hover:bg-slate-50'
                              }`}
                            >
                              <div class="flex items-center gap-2.5 min-w-0">
                                {r.logo_url ? (
                                  <img src={r.logo_url} alt={r.nama_bank} class="h-10 w-16 object-contain rounded-lg border border-slate-200 bg-white p-1 shrink-0" />
                                ) : (
                                  <div class="w-8 h-8 rounded-lg bg-slate-200 text-slate-700 font-black text-[10px] flex items-center justify-center shrink-0">
                                    {r.nama_bank.slice(0, 3).toUpperCase()}
                                  </div>
                                )}
                                <div class="min-w-0">
                                  <p class="text-xs font-black text-slate-900 truncate">{r.nama_bank}</p>
                                  <p class="text-[11px] font-bold text-slate-700 tabular-nums">{r.nomor_rekening}</p>
                                  <p class="text-[10px] text-slate-500 truncate">a.n. {r.atas_nama}</p>
                                </div>
                              </div>
                              {aktif && (
                                <span class="text-[10px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full shrink-0">
                                  Dipilih
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div>
                    <label class="block text-[11px] font-bold text-slate-700 mb-1.5">
                      Bukti Transfer (Opsional — bisa juga di-upload nanti di Riwayat Transaksi):
                    </label>
                    <div class="flex items-center gap-2.5">
                      <label class="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold cursor-pointer transition-colors">
                        <span>{buktiTransfer ? 'Ganti Foto Bukti' : 'Foto / Upload Bukti'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          class="hidden"
                          onChange={async (e) => {
                            const file = (e.target as HTMLInputElement).files?.[0];
                            if (!file) return;
                            try {
                              const dataUrl = await kompresGambarKeDataUrl(file, 720, 0.78);
                              setBuktiTransfer(dataUrl);
                            } catch {
                              alert('Gagal memproses foto bukti transfer');
                            }
                          }}
                        />
                      </label>
                      {buktiTransfer && (
                        <div class="flex items-center gap-2">
                          <img src={buktiTransfer} alt="Bukti Transfer" class="h-10 w-10 object-cover rounded-lg border border-slate-200" />
                          <button
                            type="button"
                            onClick={() => setBuktiTransfer(null)}
                            class="text-[11px] font-bold text-rose-600 cursor-pointer"
                          >
                            Hapus
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bilah Tombol Aksi Bawah Pop-Up */}
            <div class="p-3 sm:p-4 bg-white border-t border-slate-100 flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                class="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer shrink-0"
              >
                ← Tambah Menu
              </button>

              <button
                type="button"
                onClick={handleSelesaikanPesanan}
                disabled={loading || (metode === 'tunai' && nominalBayar < total)}
                class={`flex-1 py-2.5 px-4 rounded-xl text-xs font-extrabold text-white transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm ${
                  loading || (metode === 'tunai' && nominalBayar < total)
                    ? 'bg-slate-300 cursor-not-allowed opacity-75'
                    : 'bg-slate-900 hover:bg-slate-800'
                }`}
              >
                {loading
                  ? 'Menyimpan...'
                  : metode === 'tunai'
                  ? `Selesaikan Tunai (${formatRupiah(total)})`
                  : metode === 'transfer'
                  ? `Tandai Lunas Transfer (${formatRupiah(total)})`
                  : `Tandai Lunas QRIS (${formatRupiah(total)})`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

