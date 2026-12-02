import type { PesananItem, ItemPesananDetail } from '../data/db.js';
import { formatRupiah } from './rupiah.js';
import { formatNomorAntrean } from '../data/outbox.js';
import { getProfilOutlet, type ProfilStrukOutlet } from '../data/outlet.js';
import { formatStrukWaktu } from './tanggal.js';

export function formatTeksStruk(
  pesanan: PesananItem,
  items: ItemPesananDetail[],
  namaKasir = 'Kasir',
  profilKustom?: ProfilStrukOutlet,
): string {
  const profil = profilKustom || getProfilOutlet();
  const nomorAntrean = formatNomorAntrean(pesanan.kode_perangkat, pesanan.nomor);
  const tanggalFormat = formatStrukWaktu(pesanan.waktu);

  const garisPanjang = '================================';
  const garisPutus = '--------------------------------';
  const centerLine = (text: string, width = 32): string => {
    const clean = text.trim();
    if (clean.length >= width) return clean;
    const pad = Math.floor((width - clean.length) / 2);
    return ' '.repeat(pad) + clean;
  };
  let lines: string[] = [];

  lines.push(garisPanjang);
  lines.push(centerLine((profil.namaToko || 'AYAM GORENG MITARASA').toUpperCase()));
  if (profil.slogan) {
    lines.push(centerLine(profil.slogan));
  }
  if (profil.alamat) {
    lines.push(centerLine(profil.alamat));
  }
  if (profil.telepon) {
    lines.push(centerLine(`Telp: ${profil.telepon}`));
  }
  lines.push(garisPanjang);

  const labelJenis = pesanan.jenis === 'bawa_pulang' ? 'TAKEAWAY' : 'DINE IN';
  lines.push(`<<CENTER_BIG>>${labelJenis}<<END>>`);
  lines.push(`No. Antrean : ${nomorAntrean}`);
  if (pesanan.kode_transaksi) lines.push(`ID Transaksi: ${pesanan.kode_transaksi}`);
  lines.push(`Tanggal     : ${tanggalFormat}`);
  lines.push(`Kasir       : ${namaKasir}`);
  lines.push(garisPutus);

  for (const it of items) {
    const totalTambahan = it.tambahan.reduce((sum, t) => sum + t.harga * t.qty, 0);
    const subtotal = (it.harga_satuan + totalTambahan) * it.qty;

    const namaMenu = it.nama_produk.includes(' - ')
      ? it.nama_produk.split(' - ').slice(1).join(' - ')
      : it.nama_produk;

    lines.push(`${it.qty}x ${namaMenu}`);
    for (const t of it.tambahan) {
      lines.push(`   + ${t.nama} (${formatRupiah(t.harga)})`);
    }
    lines.push(`   Subtotal: ${formatRupiah(subtotal)}`);
  }

  lines.push(garisPutus);
  lines.push(`TOTAL       : ${formatRupiah(pesanan.total)}`);
  lines.push(`Metode      : ${pesanan.metode.toUpperCase()}`);
  lines.push(`Bayar       : ${formatRupiah(pesanan.bayar)}`);
  lines.push(`Kembalian   : ${formatRupiah(pesanan.kembalian)}`);

  if (pesanan.catatan) {
    lines.push(`Catatan     : ${pesanan.catatan}`);
  }

  lines.push(garisPutus);
  if (profil.pesanFooter) {
    lines.push(centerLine(profil.pesanFooter));
  }
  if (profil.instagram) {
    lines.push(centerLine(`IG: ${profil.instagram}`));
  }
  if (profil.wifiInfo) {
    lines.push(centerLine(`WiFi: ${profil.wifiInfo}`));
  }
  lines.push(centerLine('Selamat Menikmati Hidangan!'));
  lines.push(garisPanjang);

  return lines.join('\n');
}

export async function bagikanStruk(
  teks: string,
  nomorAntrean: string,
): Promise<'share' | 'clipboard'> {
  if (navigator.share) {
    try {
      await navigator.share({
        title: `Struk Mitarasa - Antrean ${nomorAntrean}`,
        text: teks,
      });
      return 'share';
    } catch (err: any) {
      if (err.name === 'AbortError') {
        return 'share';
      }
    }
  }

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(teks);
    return 'clipboard';
  }

  return 'clipboard';
}

