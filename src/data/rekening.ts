export interface RekeningTransferItem {
  id: string;
  nama_bank: string;
  nomor_rekening: string;
  atas_nama: string;
  logo_url?: string | null;
}

const KEY_REKENING = 'mitarasa_rekening_transfer';

export function muatRekeningTransfer(): RekeningTransferItem[] {
  try {
    const raw = localStorage.getItem(KEY_REKENING);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function simpanRekeningTransferList(list: RekeningTransferItem[]): void {
  localStorage.setItem(KEY_REKENING, JSON.stringify(list));
}

/**
 * Kompres gambar cepat & ringan menggunakan ObjectURL + Canvas.
 * Default maxDim=480, quality=0.55 menghasilkan ukuran ~15-35 KB agar instan disimpan.
 */
export function kompresGambarKeDataUrl(file: File, maxDim = 480, quality = 0.55): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Format gambar tidak valid'));
    };
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas tidak tersedia'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(objectUrl);
        const pertahankanTransparan = file.type === 'image/png' || file.type === 'image/webp';
        resolve(canvas.toDataURL(pertahankanTransparan ? 'image/png' : 'image/jpeg', quality));
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.src = objectUrl;
  });
}
