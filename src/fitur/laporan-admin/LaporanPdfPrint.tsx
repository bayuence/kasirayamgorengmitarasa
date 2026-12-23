import type { OutletItem, PengeluaranItem, UangAwalItem } from '../../data/db.js';
import { formatRupiah } from '../../util/rupiah.js';
import { formatTanggalPanjang, formatWaktu } from '../../util/tanggal.js';

export interface TopProdukPdfItem {
  nama: string;
  qty: number;
  totalRupiah: number;
  totalHpp: number;
  keuntungan: number;
}

interface LaporanPdfPrintProps {
  outletPilih: string;
  daftarOutlet: OutletItem[];
  tanggalMulai: string;
  tanggalSampai: string;
  jumlahTransaksi: number;
  totalOmzet: number;
  totalTunai: number;
  totalQris: number;
  totalTransfer: number;
  totalHppTerjual: number;
  totalPengeluaran: number;
  totalPengeluaranTunai: number;
  totalPengeluaranTransfer: number;
  totalKerugian: number;
  keuntunganBersih: number;
  totalUangAwal: number;
  uangFisikLaci: number;
  topProduk: TopProdukPdfItem[];
  pengeluaranList: PengeluaranItem[];
  pengeluaranMurniCount: number;
  kerugianCount: number;
  uangAwalList: UangAwalItem[];
}

export function LaporanPdfPrint({
  outletPilih,
  daftarOutlet,
  tanggalMulai,
  tanggalSampai,
  jumlahTransaksi,
  totalOmzet,
  totalTunai,
  totalQris,
  totalTransfer,
  totalHppTerjual,
  totalPengeluaran,
  totalPengeluaranTunai,
  totalPengeluaranTransfer,
  totalKerugian,
  keuntunganBersih,
  totalUangAwal,
  uangFisikLaci,
  topProduk,
  pengeluaranList,
  pengeluaranMurniCount,
  kerugianCount,
  uangAwalList,
}: LaporanPdfPrintProps) {
  const namaCabang =
    outletPilih === 'semua'
      ? 'Semua Cabang'
      : daftarOutlet.find((o) => o.id === outletPilih)?.nama || '-';

  const periodeLabel =
    tanggalMulai === tanggalSampai
      ? formatTanggalPanjang(tanggalMulai)
      : `${formatTanggalPanjang(tanggalMulai)} - ${formatTanggalPanjang(tanggalSampai)}`;

  const waktuCetak = `${formatTanggalPanjang(new Date())}, ${new Date()
    .toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    .replace(/\./g, ':')} WIB`;

  return (
    <div class="hidden print:block w-full box-border text-black bg-white space-y-4 text-xs">
      {/* Kop Laporan Resmi */}
      <div class="border-b-2 border-black pb-3 flex justify-between items-end">
        <div>
          <h1 class="text-lg font-black uppercase tracking-tight">AYAM GORENG MITARASA</h1>
          <p class="text-xs font-bold">LAPORAN KEUANGAN &amp; OPERASIONAL TOKO</p>
        </div>
        <div class="text-right text-[11px]">
          <div>Cabang: <strong>{namaCabang}</strong></div>
          <div>Periode: <strong>{periodeLabel}</strong></div>
          <div>Dicetak: <strong>{waktuCetak}</strong></div>
        </div>
      </div>

      {/* 1. Ringkasan Keuangan & Laba Bersih */}
      <div>
        <h2 class="text-xs font-black uppercase mb-1.5">1. Ringkasan Keuangan &amp; Laba Bersih</h2>
        <table class="w-full border-collapse border border-black text-xs">
          <tbody>
            <tr>
              <td class="border border-black p-1.5 font-bold">Total Omzet Penjualan ({jumlahTransaksi} Transaksi)</td>
              <td class="border border-black p-1.5 text-right font-bold tabular-nums">{formatRupiah(totalOmzet)}</td>
            </tr>
            <tr>
              <td class="border border-black p-1.5 pl-4">• Penerimaan Tunai</td>
              <td class="border border-black p-1.5 text-right tabular-nums">{formatRupiah(totalTunai)}</td>
            </tr>
            <tr>
              <td class="border border-black p-1.5 pl-4">• Penerimaan QRIS</td>
              <td class="border border-black p-1.5 text-right tabular-nums">{formatRupiah(totalQris)}</td>
            </tr>
            <tr>
              <td class="border border-black p-1.5 pl-4">• Penerimaan Transfer Bank</td>
              <td class="border border-black p-1.5 text-right tabular-nums">{formatRupiah(totalTransfer)}</td>
            </tr>
            <tr>
              <td class="border border-black p-1.5">Total HPP (Modal Bahan Baku)</td>
              <td class="border border-black p-1.5 text-right tabular-nums">-{formatRupiah(totalHppTerjual)}</td>
            </tr>
            <tr>
              <td class="border border-black p-1.5">Pengeluaran Toko ({pengeluaranMurniCount} catatan)</td>
              <td class="border border-black p-1.5 text-right tabular-nums">-{formatRupiah(totalPengeluaran)}</td>
            </tr>
            <tr>
              <td class="border border-black p-1.5">Kerugian Produk Sisa ({kerugianCount} item)</td>
              <td class="border border-black p-1.5 text-right tabular-nums">-{formatRupiah(totalKerugian)}</td>
            </tr>
            <tr class="bg-slate-100">
              <td class="border border-black p-2 font-black uppercase">Keuntungan Bersih (Laba Bersih)</td>
              <td class="border border-black p-2 text-right font-black text-sm tabular-nums">{formatRupiah(keuntunganBersih)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* 1B. Rekap Keuangan Laci & Rekening */}
      <div>
        <h2 class="text-xs font-black uppercase mb-1.5">1B. Rekap Keuangan Laci &amp; Rekening (Arus Kas Fisik)</h2>
        <table class="w-full border-collapse border border-black text-[11px]">
          <tbody>
            <tr>
              <td class="border border-black p-1.5">Uang Awal Toko ({uangAwalList.length} catatan)</td>
              <td class="border border-black p-1.5 text-right tabular-nums">{formatRupiah(totalUangAwal)}</td>
            </tr>
            <tr>
              <td class="border border-black p-1.5">Penjualan Tunai (Masuk Laci)</td>
              <td class="border border-black p-1.5 text-right tabular-nums">+{formatRupiah(totalTunai)}</td>
            </tr>
            <tr>
              <td class="border border-black p-1.5">Pengeluaran dari Kas Laci (Tunai)</td>
              <td class="border border-black p-1.5 text-right tabular-nums">-{formatRupiah(totalPengeluaranTunai)}</td>
            </tr>
            <tr class="bg-slate-100 font-black">
              <td class="border border-black p-1.5 uppercase">Total Uang Fisik di Laci (Setoran Tunai)</td>
              <td class="border border-black p-1.5 text-right tabular-nums">{formatRupiah(uangFisikLaci)}</td>
            </tr>
            <tr>
              <td class="border border-black p-1.5">Penjualan QRIS (Masuk Rekening)</td>
              <td class="border border-black p-1.5 text-right tabular-nums">{formatRupiah(totalQris)}</td>
            </tr>
            <tr>
              <td class="border border-black p-1.5">Penjualan Transfer Bank (Masuk Rekening)</td>
              <td class="border border-black p-1.5 text-right tabular-nums">{formatRupiah(totalTransfer)}</td>
            </tr>
            <tr>
              <td class="border border-black p-1.5">Pengeluaran Transfer / Non-Tunai</td>
              <td class="border border-black p-1.5 text-right tabular-nums">-{formatRupiah(totalPengeluaranTransfer)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* 2. Rincian Penjualan, HPP & Keuntungan per Menu */}
      {topProduk.length > 0 && (
        <div>
          <h2 class="text-xs font-black uppercase mb-1.5">2. Rincian Penjualan, HPP &amp; Keuntungan per Menu</h2>
          <table class="w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr class="bg-slate-100">
                <th class="border border-black p-1.5 text-center w-8">No</th>
                <th class="border border-black p-1.5 text-left">Nama Menu</th>
                <th class="border border-black p-1.5 text-center">Terjual</th>
                <th class="border border-black p-1.5 text-right">Total HPP</th>
                <th class="border border-black p-1.5 text-right">Total Omzet</th>
                <th class="border border-black p-1.5 text-right">Keuntungan</th>
              </tr>
            </thead>
            <tbody>
              {topProduk.map((p, i) => (
                <tr key={p.nama}>
                  <td class="border border-black p-1.5 text-center">{i + 1}</td>
                  <td class="border border-black p-1.5 font-semibold">{p.nama}</td>
                  <td class="border border-black p-1.5 text-center font-bold">{p.qty} Porsi</td>
                  <td class="border border-black p-1.5 text-right tabular-nums">{formatRupiah(p.totalHpp)}</td>
                  <td class="border border-black p-1.5 text-right tabular-nums font-bold">{formatRupiah(p.totalRupiah)}</td>
                  <td class="border border-black p-1.5 text-right tabular-nums font-bold">{formatRupiah(p.keuntungan)}</td>
                </tr>
              ))}
              <tr class="bg-slate-100 font-black">
                <td colSpan={2} class="border border-black p-1.5 text-right uppercase">Total Menu Terjual</td>
                <td class="border border-black p-1.5 text-center">{topProduk.reduce((s, p) => s + p.qty, 0)} Porsi</td>
                <td class="border border-black p-1.5 text-right tabular-nums">{formatRupiah(totalHppTerjual)}</td>
                <td class="border border-black p-1.5 text-right tabular-nums">{formatRupiah(totalOmzet)}</td>
                <td class="border border-black p-1.5 text-right tabular-nums">{formatRupiah(totalOmzet - totalHppTerjual)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* 3. Lampiran Rincian Pengeluaran & Kerugian */}
      {pengeluaranList.length > 0 && (
        <div>
          <h2 class="text-xs font-black uppercase mb-1.5">3. Lampiran Rincian Pengeluaran &amp; Kerugian</h2>
          <table class="w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr class="bg-slate-100">
                <th class="border border-black p-1.5 text-center w-8">No</th>
                <th class="border border-black p-1.5 text-left">Waktu</th>
                <th class="border border-black p-1.5 text-left">Cabang</th>
                <th class="border border-black p-1.5 text-left">Keterangan</th>
                <th class="border border-black p-1.5 text-left">Petugas</th>
                <th class="border border-black p-1.5 text-left">Jenis</th>
                <th class="border border-black p-1.5 text-right">Nominal</th>
              </tr>
            </thead>
            <tbody>
              {pengeluaranList.map((b, i) => (
                <tr key={b.id}>
                  <td class="border border-black p-1.5 text-center">{i + 1}</td>
                  <td class="border border-black p-1.5 whitespace-nowrap">{b.tanggal} {formatWaktu(b.waktu)}</td>
                  <td class="border border-black p-1.5">{b.outlet_nama || '-'}</td>
                  <td class="border border-black p-1.5">{b.keterangan}</td>
                  <td class="border border-black p-1.5">{b.kasir_nama || '-'}</td>
                  <td class="border border-black p-1.5">{b.kategori}</td>
                  <td class="border border-black p-1.5 text-right tabular-nums font-bold">{formatRupiah(b.nominal)}</td>
                </tr>
              ))}
              <tr class="bg-slate-100 font-black">
                <td colSpan={6} class="border border-black p-1.5 text-right uppercase">Total Pengeluaran &amp; Kerugian</td>
                <td class="border border-black p-1.5 text-right tabular-nums">{formatRupiah(totalPengeluaran + totalKerugian)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* 4. Lampiran Detail Uang Awal Toko */}
      {uangAwalList.length > 0 && (
        <div>
          <h2 class="text-xs font-black uppercase mb-1.5">4. Lampiran Detail Uang Awal Toko</h2>
          <table class="w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr class="bg-slate-100">
                <th class="border border-black p-1.5 text-center w-8">No</th>
                <th class="border border-black p-1.5 text-left">Waktu</th>
                <th class="border border-black p-1.5 text-left">Sumber / Diserahkan</th>
                <th class="border border-black p-1.5 text-left">Penerima Uang</th>
                <th class="border border-black p-1.5 text-left">Catatan</th>
                <th class="border border-black p-1.5 text-right">Nominal</th>
              </tr>
            </thead>
            <tbody>
              {uangAwalList.map((u, i) => (
                <tr key={u.id}>
                  <td class="border border-black p-1.5 text-center">{i + 1}</td>
                  <td class="border border-black p-1.5 whitespace-nowrap">{u.tanggal || '-'} {formatWaktu(u.buka_pada)}</td>
                  <td class="border border-black p-1.5">{u.sumber_dana || '-'}</td>
                  <td class="border border-black p-1.5">{u.kasir_nama || u.nama_kasir || '-'}</td>
                  <td class="border border-black p-1.5">{u.catatan || '-'}</td>
                  <td class="border border-black p-1.5 text-right tabular-nums font-bold">{formatRupiah(u.kas_awal)}</td>
                </tr>
              ))}
              <tr class="bg-slate-100 font-black">
                <td colSpan={5} class="border border-black p-1.5 text-right uppercase">Total Uang Awal Toko</td>
                <td class="border border-black p-1.5 text-right tabular-nums">{formatRupiah(totalUangAwal)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
