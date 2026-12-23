import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export interface KategoriItem {
  id: string;
  nama: string;
  urutan: number;
  aktif: boolean;
  diubah_pada: string;
}

export interface ProdukItem {
  id: string;
  varian: string; // fallback / subgrup
  paket: string;  // nama menu
  kategori?: string; // nama kategori
  kategori_id?: string | null;
  gambar?: string; // data URL base64 atau image URL
  hpp?: number;    // Harga Pokok Penjualan / Modal Awal (Rp)
  harga: number;  // Harga Jual Standar (Rp)
  isi: string;    // Deskripsi menu / isi paket
  urutan: number;
  aktif: boolean;
  diubah_pada: string;
}

export interface TambahanItem {
  id: string;
  nama: string;
  harga: number;
  urutan: number;
  aktif: boolean;
  diubah_pada: string;
}

export interface OutletItem {
  id: string;
  kode: string;
  nama: string;
  alamat: string;
  telepon: string;
  catatan_struk: string;
  aktif: boolean;
  sumber?: 'manual' | 'presensi';
  presensi_location_id?: string | null;
  diubah_pada: string;
}

export interface HargaProdukOutletItem {
  id: string;
  outlet_id: string;
  produk_id: string;
  harga: number;
  hpp?: number | null;
  aktif: boolean;
  diubah_pada: string;
}

export interface HargaTambahanOutletItem {
  id: string;
  outlet_id: string;
  tambahan_id: string;
  harga: number;
  aktif: boolean;
  diubah_pada: string;
}

export interface PesananItem {
  id: string;
  kode_perangkat: string;
  /** ID riwayat: kodetoko + DD + MM + YY + urutan hari itu, mis. lodan1111261 */
  kode_transaksi?: string;
  nomor: number;
  tanggal: string;
  waktu: string;
  jenis: 'makan_di_tempat' | 'bawa_pulang';
  status: 'selesai' | 'batal';
  metode: 'tunai' | 'qris' | 'transfer';
  bank_nama?: string | null;
  bank_rekening?: string | null;
  bank_atas_nama?: string | null;
  bukti_transfer?: string | null;
  total: number;
  bayar: number;
  kembalian: number;
  catatan?: string | null;
  alasan_batal?: string | null;
  uang_awal_id?: string | null;
  shift_id?: string | null;
  kasir_id: string;
  nama_kasir?: string;
  outlet_id?: string | null;
}

export interface ItemPesananDetail {
  id: string;
  pesanan_id: string;
  produk_id: string;
  nama_produk: string;
  qty: number;
  harga_satuan: number;
  tambahan: Array<{ nama: string; harga: number; qty: number }>;
}

export interface PengeluaranItem {
  id: string;
  tanggal: string; // YYYY-MM-DD
  waktu: string;   // ISO timestamp
  kategori: string; // 'Bahan Baku & Dapur' | 'Operasional & Listrik/Air' | 'Gas & Minyak' | 'Plastik & Kemasan' | 'Gaji & Uang Makan' | 'Lain-lain'
  keterangan: string;
  nominal: number;
  metode: 'tunai' | 'transfer';
  outlet_id?: string | null;
  outlet_nama?: string | null;
  kasir_id?: string | null;
  kasir_nama?: string | null;
  bukti_foto?: string | null;
  diubah_pada: string;
}

export interface UangAwalItem {
  id: string;
  outlet_id?: string | null;
  kasir_id: string;
  nama_kasir?: string;
  kasir_nama?: string;
  tanggal?: string; // YYYY-MM-DD
  buka_pada: string; // ISO 8601 lengkap dengan jam:menit:detik
  tutup_pada?: string | null; // ISO 8601 lengkap dengan jam:menit:detik
  kas_awal: number;
  kas_akhir?: number | null;
  selisih?: number | null;
  total_tunai?: number;
  total_qris?: number;
  jumlah_pesanan?: number;
  catatan?: string | null;
  sumber_dana?: string | null;
  rincian_pecahan?: Record<string, number> | null;
}

// Alias backward compatibility
export type ShiftItem = UangAwalItem;

export interface OutboxItem {
  id: string;
  tabel: 'pesanan' | 'item_pesanan' | 'uang_awal' | 'shift' | 'batal_pesanan';
  data: any;
  waktu: string;
  status: 'pending' | 'syncing' | 'failed';
  percobaan: number;
}

export interface MitarasaDBSchema extends DBSchema {
  kategori: {
    key: string;
    value: KategoriItem;
    indexes: { 'by-urutan': number };
  };
  produk: {
    key: string;
    value: ProdukItem;
    indexes: { 'by-urutan': number };
  };
  tambahan: {
    key: string;
    value: TambahanItem;
    indexes: { 'by-urutan': number };
  };
  outlet: {
    key: string;
    value: OutletItem;
    indexes: { 'by-kode': string };
  };
  harga_produk_outlet: {
    key: string;
    value: HargaProdukOutletItem;
    indexes: { 'by-outlet': string };
  };
  harga_tambahan_outlet: {
    key: string;
    value: HargaTambahanOutletItem;
    indexes: { 'by-outlet': string };
  };
  pesanan: {
    key: string;
    value: PesananItem;
    indexes: { 'by-tanggal': string };
  };
  item_pesanan: {
    key: string;
    value: ItemPesananDetail;
    indexes: { 'by-pesanan': string };
  };
  uang_awal: {
    key: string;
    value: UangAwalItem;
  };
  shift: {
    key: string;
    value: UangAwalItem;
  };
  outbox: {
    key: string;
    value: OutboxItem;
  };
  pengeluaran: {
    key: string;
    value: PengeluaranItem;
    indexes: { 'by-tanggal': string; 'by-outlet': string };
  };
  meta: {
    key: string;
    value: { key: string; val: any };
  };
}

let dbPromise: Promise<IDBPDatabase<MitarasaDBSchema>> | null = null;

export function getLocalDB(): Promise<IDBPDatabase<MitarasaDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<MitarasaDBSchema>('mitarasa-kasir-db', 5, {
      upgrade(db) {
        // Store kategori
        if (!db.objectStoreNames.contains('kategori')) {
          const kategoriStore = db.createObjectStore('kategori', { keyPath: 'id' });
          kategoriStore.createIndex('by-urutan', 'urutan');
        }
        // Store produk
        if (!db.objectStoreNames.contains('produk')) {
          const produkStore = db.createObjectStore('produk', { keyPath: 'id' });
          produkStore.createIndex('by-urutan', 'urutan');
        }
        // Store tambahan
        if (!db.objectStoreNames.contains('tambahan')) {
          const tambahanStore = db.createObjectStore('tambahan', { keyPath: 'id' });
          tambahanStore.createIndex('by-urutan', 'urutan');
        }
        // Store outlet
        if (!db.objectStoreNames.contains('outlet')) {
          const outletStore = db.createObjectStore('outlet', { keyPath: 'id' });
          outletStore.createIndex('by-kode', 'kode');
        }
        // Store harga produk per outlet
        if (!db.objectStoreNames.contains('harga_produk_outlet')) {
          const hpoStore = db.createObjectStore('harga_produk_outlet', { keyPath: 'id' });
          hpoStore.createIndex('by-outlet', 'outlet_id');
        }
        // Store harga tambahan per outlet
        if (!db.objectStoreNames.contains('harga_tambahan_outlet')) {
          const htoStore = db.createObjectStore('harga_tambahan_outlet', { keyPath: 'id' });
          htoStore.createIndex('by-outlet', 'outlet_id');
        }
        // Store pesanan
        if (!db.objectStoreNames.contains('pesanan')) {
          const pesananStore = db.createObjectStore('pesanan', { keyPath: 'id' });
          pesananStore.createIndex('by-tanggal', 'tanggal');
        }
        // Store item_pesanan
        if (!db.objectStoreNames.contains('item_pesanan')) {
          const itemStore = db.createObjectStore('item_pesanan', { keyPath: 'id' });
          itemStore.createIndex('by-pesanan', 'pesanan_id');
        }
        // Store uang_awal
        if (!db.objectStoreNames.contains('uang_awal')) {
          db.createObjectStore('uang_awal', { keyPath: 'id' });
        }
        // Store shift (kompatibilitas)
        if (!db.objectStoreNames.contains('shift')) {
          db.createObjectStore('shift', { keyPath: 'id' });
        }
        // Store pengeluaran operasional toko
        if (!db.objectStoreNames.contains('pengeluaran')) {
          const pengeluaranStore = db.createObjectStore('pengeluaran', { keyPath: 'id' });
          pengeluaranStore.createIndex('by-tanggal', 'tanggal');
          pengeluaranStore.createIndex('by-outlet', 'outlet_id');
        }
        // Store outbox (antrean sinkronisasi)
        if (!db.objectStoreNames.contains('outbox')) {
          db.createObjectStore('outbox', { keyPath: 'id' });
        }
        // Store meta (catatan timestamp sinkron terakhir, pengaturan lokal)
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      },
      blocked() {
        console.warn('Upgrade IndexedDB tertunda karena ada tab lain yang membuka.');
      },
      blocking() {
        console.warn('Menutup koneksi IndexedDB untuk upgrade versi.');
        dbPromise = null;
      },
      terminated() {
        dbPromise = null;
      },
    });
  }
  return dbPromise;
}
