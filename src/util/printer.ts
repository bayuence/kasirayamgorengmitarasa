import { signal } from '@preact/signals';

export interface InfoPrinterBluetooth {
  id: string;
  nama: string;
}

export type StatusPrinter =
  | 'tidak_didukung'
  | 'bluetooth_mati'
  | 'belum_dipasangkan'
  | 'mencari'
  | 'terhubung';

export const printerTerhubungSignal = signal<InfoPrinterBluetooth | null>(null);
export const printerMenghubungkanSignal = signal<boolean>(false);
export const isFullscreenPosSignal = signal<boolean>(false);
export const statusPrinterSignal = signal<StatusPrinter>('belum_dipasangkan');

/** Label singkat untuk tombol printer di header */
export function labelPrinter(): string {
  switch (statusPrinterSignal.value) {
    case 'terhubung':
      return printerTerhubungSignal.value?.nama || 'Printer';
    case 'mencari':
      return 'Menyambung...';
    case 'bluetooth_mati':
      return 'Bluetooth Mati';
    case 'tidak_didukung':
      return 'Tidak Didukung';
    default:
      return 'Pilih Printer';
  }
}

/** Warna tombol printer sesuai status */
export function gayaPrinter(): { bg: string; border: string; color: string } {
  switch (statusPrinterSignal.value) {
    case 'terhubung':
      return { bg: '#2563eb', border: '#2563eb', color: '#ffffff' };
    case 'mencari':
      return { bg: '#eff6ff', border: '#bfdbfe', color: '#1d4ed8' };
    case 'bluetooth_mati':
      return { bg: '#fef2f2', border: '#fecaca', color: '#b91c1c' };
    default:
      return { bg: '#ffffff', border: '#e2e8f0', color: '#334155' };
  }
}

const STORAGE_KEY = 'mitarasa_bt_printer';
const BT_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e555',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
];

let deviceAktif: any = null;
let gattServerAktif: any = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let manualDisconnect = false;

function tandaiTerhubung(device: any) {
  printerTerhubungSignal.value = {
    id: device.id || 'bt-printer',
    nama: device.name || 'Printer Thermal',
  };
  statusPrinterSignal.value = 'terhubung';
}

async function sambungkanGatt(device: any): Promise<boolean> {
  if (!device?.gatt) return false;
  try {
    if (device.gatt.connected) {
      gattServerAktif = device.gatt;
      tandaiTerhubung(device);
      return true;
    }

    gattServerAktif = await device.gatt.connect();
    tandaiTerhubung(device);
    return true;
  } catch {
    gattServerAktif = null;
    return false;
  }
}

/** Dengarkan iklan sinyal printer: begitu printer menyala & terjangkau, langsung sambung otomatis */
async function pantauKehadiranPrinter(device: any) {
  if (!device || device.__mitarasaWatching || typeof device.watchAdvertisements !== 'function') return;
  try {
    device.__mitarasaWatching = true;
    device.addEventListener('advertisementreceived', async () => {
      if (manualDisconnect || gattServerAktif?.connected) return;
      await sambungkanGatt(device);
    });
    await device.watchAdvertisements();
  } catch {
    device.__mitarasaWatching = false;
  }
}

function bacaPrinterTersimpan(): InfoPrinterBluetooth | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as InfoPrinterBluetooth) : null;
  } catch {
    return null;
  }
}

/**
 * Cek status Bluetooth perangkat & coba sambung otomatis ke printer yang pernah diizinkan.
 * Tidak membutuhkan klik pengguna.
 */
export async function cobaSambungOtomatis(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('bluetooth' in navigator)) {
    statusPrinterSignal.value = 'tidak_didukung';
    return false;
  }
  const bt = (navigator as any).bluetooth;

  try {
    if (typeof bt.getAvailability === 'function') {
      const aktif = await bt.getAvailability();
      if (!aktif) {
        statusPrinterSignal.value = 'bluetooth_mati';
        printerTerhubungSignal.value = null;
        return false;
      }
    }

    if (gattServerAktif?.connected && deviceAktif) {
      tandaiTerhubung(deviceAktif);
      return true;
    }

    if (!deviceAktif && typeof bt.getDevices === 'function') {
      const devices: any[] = await bt.getDevices();
      const saved = bacaPrinterTersimpan();
      const match =
        devices.find((d) => saved && (d.id === saved.id || d.name === saved.nama)) || devices[0];
      if (match) {
        deviceAktif = match;
        pasangListenerPutus(match);
        pantauKehadiranPrinter(match);
      }
    }

    if (!deviceAktif) {
      statusPrinterSignal.value = 'belum_dipasangkan';
      return false;
    }

    if (!printerTerhubungSignal.value) statusPrinterSignal.value = 'mencari';
    const ok = await sambungkanGatt(deviceAktif);
    if (!ok && !printerTerhubungSignal.value) statusPrinterSignal.value = 'mencari';
    return ok;
  } catch {
    return false;
  }
}

let autoLoopAktif = false;

/** Jalankan pemantauan otomatis: cek berkala, saat tab aktif lagi, & saat Bluetooth dinyalakan */
function mulaiAutoLoop() {
  if (autoLoopAktif || typeof window === 'undefined') return;
  autoLoopAktif = true;

  setInterval(() => {
    if (!manualDisconnect && !gattServerAktif?.connected) cobaSambungOtomatis();
  }, 5000);

  const cek = () => {
    if (!manualDisconnect) cobaSambungOtomatis();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') cek();
  });
  window.addEventListener('focus', cek);
  try {
    (navigator as any).bluetooth?.addEventListener?.('availabilitychanged', cek);
  } catch {}
}

function pasangListenerPutus(device: any) {
  if (!device || device.__mitarasaBound) return;
  device.__mitarasaBound = true;

  device.addEventListener('gattserverdisconnected', () => {
    gattServerAktif = null;
    printerTerhubungSignal.value = null;
    statusPrinterSignal.value = 'mencari';

    if (manualDisconnect) return;

    // Auto-reconnect otomatis tanpa batas percobaan selama tidak dilepas manual
    if (reconnectTimer) clearTimeout(reconnectTimer);
    let percobaan = 0;
    const cobaUlang = async () => {
      if (manualDisconnect || !deviceAktif) return;
      percobaan += 1;
      const ok = await sambungkanGatt(deviceAktif);
      if (!ok) {
        reconnectTimer = setTimeout(cobaUlang, Math.min(800 * percobaan, 4000));
      }
    };
    reconnectTimer = setTimeout(cobaUlang, 500);
  });
}

/**
 * Inisialisasi otomatis saat aplikasi dibuka: cek printer yang pernah dipasangkan
 */
export async function inisialisasiPrinterBluetooth(): Promise<void> {
  if (typeof navigator === 'undefined' || !('bluetooth' in navigator)) {
    statusPrinterSignal.value = 'tidak_didukung';
    return;
  }
  await cobaSambungOtomatis();
  mulaiAutoLoop();
}

/**
 * Aksi tombol printer di header: otomatis pintar.
 * - Sudah terhubung  -> tampilkan info, tawarkan ganti printer
 * - Printer sudah pernah diizinkan -> sambung otomatis tanpa memilih ulang
 * - Bluetooth mati -> beri tahu untuk menyalakan
 * - Belum pernah dipasangkan -> buka pemilih perangkat sekali saja
 */
export async function klikTombolPrinter(): Promise<void> {
  if (typeof navigator === 'undefined' || !('bluetooth' in navigator)) {
    alert('Browser ini belum mendukung Web Bluetooth. Gunakan Google Chrome / Edge di Android, Windows, atau macOS.');
    return;
  }

  if (statusPrinterSignal.value === 'terhubung' && gattServerAktif?.connected) {
    // 1 klik saat terhubung -> langsung lepas koneksi agar HP/perangkat lain bisa memakai printer
    manualDisconnect = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    try {
      gattServerAktif.disconnect();
    } catch {}
    gattServerAktif = null;
    printerTerhubungSignal.value = null;
    statusPrinterSignal.value = 'mencari';
    return;
  }

  manualDisconnect = false;
  printerMenghubungkanSignal.value = true;
  try {
    const ok = await cobaSambungOtomatis();
    if (ok) return;
    if (statusPrinterSignal.value === 'bluetooth_mati') {
      alert('Bluetooth perangkat ini sedang mati. Nyalakan Bluetooth terlebih dahulu, lalu coba lagi.');
      return;
    }
  } finally {
    printerMenghubungkanSignal.value = false;
  }

  if (deviceAktif) {
    // Printer sudah dikenal tapi belum terjangkau: pastikan printer menyala & dekat
    const lanjutPilihLain = confirm(
      `Printer "${deviceAktif.name || 'tersimpan'}" belum terdeteksi.\nPastikan printer menyala dan berada dekat perangkat (aplikasi akan menyambung otomatis begitu terdeteksi).\n\nPilih printer lain sekarang?`,
    );
    if (!lanjutPilihLain) return;
  }
  await hubungkanPrinterBluetooth();
}

/**
 * Memindai dan menyambungkan ke printer thermal Bluetooth terdekat via Web Bluetooth API
 */
export async function hubungkanPrinterBluetooth(): Promise<void> {
  if (typeof navigator === 'undefined' || !('bluetooth' in navigator)) {
    alert('Browser ini belum mendukung Web Bluetooth. Gunakan Google Chrome / Edge di Android, Windows, atau macOS.');
    return;
  }

  manualDisconnect = false;
  printerMenghubungkanSignal.value = true;
  try {
    const device = await (navigator as any).bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: BT_SERVICES,
    });

    if (!device) return;

    deviceAktif = device;
    pasangListenerPutus(device);
    pantauKehadiranPrinter(device);
    await sambungkanGatt(device);
    mulaiAutoLoop();

    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          id: device.id || 'bt-printer',
          nama: device.name || 'Printer Thermal',
        })
      );
    }
  } catch (err: any) {
    if (err?.name !== 'NotFoundError') {
      alert(`Gagal menyambungkan printer Bluetooth: ${err?.message || 'Periksa Bluetooth perangkat Anda'}`);
    }
  } finally {
    printerMenghubungkanSignal.value = false;
  }
}

/**
 * Pastikan koneksi GATT aktif sebelum mencetak; otomatis sambung ulang jika sempat terputus
 */
export async function pastikanPrinterTerhubung(): Promise<any> {
  if (gattServerAktif?.connected) return gattServerAktif;
  const ok = await cobaSambungOtomatis();
  if (ok && gattServerAktif?.connected) return gattServerAktif;
  return null;
}

export function getGattServerPrinter(): any {
  return gattServerAktif;
}

/**
 * Kirim teks struk ESC/POS langsung ke printer thermal Bluetooth (EPPOS EP58M, dll.)
 */
export async function cetakStrukBluetooth(teksStruk: string): Promise<boolean> {
  const server = await pastikanPrinterTerhubung();
  if (!server) return false;

  try {
    const services = await server.getPrimaryServices();
    let targetChar: any = null;

    for (const service of services) {
      const chars = await service.getCharacteristics();
      for (const c of chars) {
        if (c.properties?.write || c.properties?.writeWithoutResponse) {
          targetChar = c;
          break;
        }
      }
      if (targetChar) break;
    }

    if (!targetChar) {
      alert('Karakteristik tulis (Write) pada printer Bluetooth tidak ditemukan.');
      return false;
    }

    const encoder = new TextEncoder();
    // Bersihkan non-breaking space (\u00A0) dari Intl.NumberFormat agar tidak jadi karakter aneh di printer thermal
    const cleanText = teksStruk.replace(/\u00A0/g, ' ');

    const chunksToSend: Uint8Array[] = [new Uint8Array([0x1b, 0x40])]; // ESC @ Init
    const parts = cleanText.split(/(<<CENTER_BIG>>[\s\S]*?<<END>>|<<ARABIC>>[\s\S]*?<<END>>)/g);

    for (const part of parts) {
      if (part.startsWith('<<CENTER_BIG>>') && part.endsWith('<<END>>')) {
        const inner = part.slice(14, -7).trim();
        chunksToSend.push(new Uint8Array([0x1b, 0x61, 0x01])); // Center
        chunksToSend.push(new Uint8Array([0x1b, 0x45, 0x01])); // Bold ON
        chunksToSend.push(new Uint8Array([0x1d, 0x21, 0x11])); // Double width & height
        chunksToSend.push(encoder.encode(inner + '\n'));
        chunksToSend.push(new Uint8Array([0x1d, 0x21, 0x00])); // Normal size
        chunksToSend.push(new Uint8Array([0x1b, 0x45, 0x00])); // Bold OFF
        chunksToSend.push(new Uint8Array([0x1b, 0x61, 0x00])); // Left align
      } else if (part.startsWith('<<ARABIC>>') && part.endsWith('<<END>>')) {
        const inner = part.slice(10, -7).trim();
        const raster = renderArabicToEscPosRaster(inner);
        if (raster) {
          chunksToSend.push(raster);
        }
      } else if (part) {
        chunksToSend.push(encoder.encode(part));
      }
    }

    chunksToSend.push(new Uint8Array([0x0a, 0x0a])); // 2x LF (hemat kertas)

    const totalLen = chunksToSend.reduce((s, a) => s + a.length, 0);
    const fullPayload = new Uint8Array(totalLen);
    let offset = 0;
    for (const arr of chunksToSend) {
      fullPayload.set(arr, offset);
      offset += arr.length;
    }

    // Kirim per 20 byte agar aman untuk semua MTU Bluetooth LE (termasuk EPPOS EP58M)
    const chunkSize = 20;
    for (let i = 0; i < fullPayload.length; i += chunkSize) {
      const chunk = fullPayload.slice(i, i + chunkSize);
      if (targetChar.properties?.writeWithoutResponse && typeof targetChar.writeValueWithoutResponse === 'function') {
        await targetChar.writeValueWithoutResponse(chunk);
      } else {
        await targetChar.writeValue(chunk);
      }
    }

    return true;
  } catch (err: any) {
    console.warn('Gagal cetak via Bluetooth:', err);
    alert(`Gagal mengirim data ke printer Bluetooth: ${err?.message || 'Coba sambungkan ulang printer'}`);
    return false;
  }
}

/**
 * Render teks Arab ke gambar raster monokrom ESC/POS (GS v 0) agar tercetak sempurna di printer thermal 58mm
 */
function renderArabicToEscPosRaster(text: string): Uint8Array | null {
  if (typeof document === 'undefined') return null;
  const width = 384; // Lebar standar kertas thermal 58mm (48 bytes * 8)
  const height = 30;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#000000';
  ctx.font = 'bold 22px "Segoe UI", Tahoma, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';
  ctx.fillText(text, width / 2, height / 2);

  const imgData = ctx.getImageData(0, 0, width, height).data;
  const widthBytes = width / 8; // 48
  const header = new Uint8Array([
    0x1d, 0x76, 0x30, 0x00, // GS v 0 m=0
    widthBytes & 0xff, (widthBytes >> 8) & 0xff,
    height & 0xff, (height >> 8) & 0xff,
  ]);
  const body = new Uint8Array(widthBytes * height);

  for (let y = 0; y < height; y++) {
    for (let xByte = 0; xByte < widthBytes; xByte++) {
      let byteVal = 0;
      for (let bit = 0; bit < 8; bit++) {
        const x = xByte * 8 + bit;
        const idx = (y * width + x) * 4;
        const lum = 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2];
        if (lum < 160) {
          byteVal |= (1 << (7 - bit));
        }
      }
      body[y * widthBytes + xByte] = byteVal;
    }
  }

  const res = new Uint8Array(header.length + body.length + 1);
  res.set(header, 0);
  res.set(body, header.length);
  res[res.length - 1] = 0x0a; // LF
  return res;
}
