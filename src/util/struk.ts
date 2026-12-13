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
  const wrapAndCenter = (text: string, width = 32): string[] => {
    const words = text.trim().split(/\s+/);
    const wrapped: string[] = [];
    let current = '';
    for (const w of words) {
      if (!current) {
        current = w;
      } else if (current.length + 1 + w.length <= width) {
        current += ' ' + w;
      } else {
        wrapped.push(current);
        current = w;
      }
    }
    if (current) wrapped.push(current);
    return wrapped.map((line) => {
      if (line.length >= width) return line;
      const pad = Math.floor((width - line.length) / 2);
      return ' '.repeat(pad) + line;
    });
  };
  let lines: string[] = [];

  lines.push(garisPanjang);
  lines.push(...wrapAndCenter((profil.namaToko || 'AYAM GORENG MITARASA').toUpperCase()));
  if (profil.slogan) {
    lines.push(...wrapAndCenter(profil.slogan));
  }
  if (profil.alamat) {
    lines.push(...wrapAndCenter(profil.alamat));
  }
  if (profil.telepon) {
    lines.push(...wrapAndCenter(`Telp: ${profil.telepon}`));
  }
  lines.push(garisPanjang);

  const labelJenis = pesanan.jenis === 'bawa_pulang' ? 'TAKEAWAY' : 'DINE IN';
  lines.push(`<<CENTER_BIG>>${labelJenis}<<END>>`);

  // Pisahkan "a.n. Nama" dari catatan agar Atas Nama tampil di atas No. Antrean
  let namaPemesan = '';
  let catatanSisa = pesanan.catatan || '';
  if (catatanSisa.startsWith('a.n. ')) {
    const parts = catatanSisa.split(' • ');
    namaPemesan = parts[0].replace(/^a\.n\.\s*/i, '').trim();
    catatanSisa = parts.slice(1).join(' • ').trim();
  }

  if (namaPemesan) {
    lines.push(`Atas Nama   : ${namaPemesan}`);
  }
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

    const kiri = `${it.qty}x ${namaMenu}`;
    const kanan = formatRupiah(subtotal).replace(/\u00A0/g, ' ');
    if (kiri.length + 1 + kanan.length <= 32) {
      const spasi = ' '.repeat(32 - kiri.length - kanan.length);
      lines.push(`${kiri}${spasi}${kanan}`);
    } else {
      lines.push(kiri);
      lines.push(' '.repeat(Math.max(0, 32 - kanan.length)) + kanan);
    }

    for (const t of it.tambahan) {
      lines.push(` +${t.nama} (${formatRupiah(t.harga)})`);
    }
  }

  lines.push(garisPutus);
  lines.push(`TOTAL       : ${formatRupiah(pesanan.total)}`);
  lines.push(`Metode      : ${pesanan.metode.toUpperCase()}`);
  lines.push(`Bayar       : ${formatRupiah(pesanan.bayar)}`);
  lines.push(`Kembalian   : ${formatRupiah(pesanan.kembalian)}`);

  if (catatanSisa) {
    lines.push(`Catatan     : ${catatanSisa}`);
  }

  lines.push(garisPutus);
  if (profil.pesanFooter) {
    const footerClean = profil.pesanFooter.replace(/Terima kasih atas kunjungan Anda!/gi, 'Terima kasih atas kunjungannya!');
    lines.push(...wrapAndCenter(footerClean));
  }
  if (profil.instagram) {
    lines.push(...wrapAndCenter(`IG: ${profil.instagram}`));
  }
  if (profil.wifiInfo) {
    lines.push(...wrapAndCenter(`WiFi: ${profil.wifiInfo}`));
  }
  lines.push('<<ARABIC>>الْحَمْدُ لِلَّهِ جَزَاكُمُ اللَّهُ خَيْرًا<<END>>');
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

