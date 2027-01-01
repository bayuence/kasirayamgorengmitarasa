import { signal, computed } from '@preact/signals';
import type { MemberKantor, RewardMemberKantor, VoucherKantor, DiskonPegawaiKantor } from '../data/kantor-api.js';
import type { KaryawanPresensi } from '../data/presensi.js';

export interface ItemKeranjang {
  produkId: string;
  varian: string;
  paket: string;
  harga: number;
  qty: number;
  catatan?: string;
  tambahan: Array<{ nama: string; harga: number; qty: number }>;
}

// Jenis pesanan wajib dipilih kasir (null sebelum dipilih)
export const jenisPesananSignal = signal<'makan_di_tempat' | 'bawa_pulang' | null>(null);
export const namaPemesanSignal = signal<string>('');
export const memberAktifSignal = signal<MemberKantor | null>(null);
export const pegawaiAktifSignal = signal<KaryawanPresensi | null>(null);
export const diskonPegawaiSignal = signal<DiskonPegawaiKantor | null>(null);
export const rewardMemberSignal = signal<RewardMemberKantor[]>([]);
export const voucherAktifSignal = signal<VoucherKantor | null>(null);
export const catatanPesananSignal = signal<string>('');
export const itemKeranjangSignal = signal<ItemKeranjang[]>([]);
export const itemTerakhirDihapusSignal = signal<{
  item: ItemKeranjang;
  index: number;
} | null>(null);

export function setJenisPesanan(jenis: 'makan_di_tempat' | 'bawa_pulang' | null) {
  jenisPesananSignal.value = jenis;
  if (typeof localStorage !== 'undefined') {
    if (jenis) {
      localStorage.setItem('mitarasa_last_jenis_pesanan', jenis);
    } else {
      localStorage.removeItem('mitarasa_last_jenis_pesanan');
    }
  }
}

export const totalHargaSignal = computed(() => {
  return itemKeranjangSignal.value.reduce((total, item) => {
    const totalTambahan = item.tambahan.reduce(
      (sum, t) => sum + t.harga * t.qty,
      0,
    );
    return total + (item.harga + totalTambahan) * item.qty;
  }, 0);
});

export const totalQtySignal = computed(() => {
  return itemKeranjangSignal.value.reduce((sum, item) => sum + item.qty, 0);
});

export function hapusItem(produkId: string) {
  const index = itemKeranjangSignal.value.findIndex(
    (i) => i.produkId === produkId,
  );
  if (index !== -1) {
    const item = itemKeranjangSignal.value[index];
    itemTerakhirDihapusSignal.value = { item, index };
    itemKeranjangSignal.value = itemKeranjangSignal.value.filter(
      (i) => i.produkId !== produkId,
    );
  }
}

export function batalkanHapusItem() {
  if (itemTerakhirDihapusSignal.value) {
    const { item, index } = itemTerakhirDihapusSignal.value;
    const items = [...itemKeranjangSignal.value];
    items.splice(index, 0, item);
    itemKeranjangSignal.value = items;
    itemTerakhirDihapusSignal.value = null;
  }
}

export function bersihkanUndo() {
  itemTerakhirDihapusSignal.value = null;
}

export function setCatatanItem(produkId: string, catatan: string) {
  itemKeranjangSignal.value = itemKeranjangSignal.value.map((i) =>
    i.produkId === produkId ? { ...i, catatan } : i
  );
}

export function resetKeranjang() {
  itemKeranjangSignal.value = [];
  catatanPesananSignal.value = '';
  namaPemesanSignal.value = '';
  memberAktifSignal.value = null;
  pegawaiAktifSignal.value = null;
  diskonPegawaiSignal.value = null;
  rewardMemberSignal.value = [];
  voucherAktifSignal.value = null;
  jenisPesananSignal.value = null;
  itemTerakhirDihapusSignal.value = null;
}
