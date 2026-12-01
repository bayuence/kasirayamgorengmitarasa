import { signal } from '@preact/signals';

export interface InfoPrinterBluetooth {
  id: string;
  nama: string;
}

export const printerTerhubungSignal = signal<InfoPrinterBluetooth | null>(null);
export const printerMenghubungkanSignal = signal<boolean>(false);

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

async function sambungkanGatt(device: any): Promise<boolean> {
  if (!device?.gatt) return false;
  try {
    if (device.gatt.connected) {
      gattServerAktif = device.gatt;
      printerTerhubungSignal.value = {
        id: device.id || 'bt-printer',
        nama: device.name || 'Printer Thermal',
      };
      return true;
    }

    gattServerAktif = await device.gatt.connect();
    printerTerhubungSignal.value = {
      id: device.id || 'bt-printer',
      nama: device.name || 'Printer Thermal',
    };
    return true;
  } catch {
    return false;
  }
}

function pasangListenerPutus(device: any) {
  if (!device || device.__mitarasaBound) return;
  device.__mitarasaBound = true;

  device.addEventListener('gattserverdisconnected', () => {
    gattServerAktif = null;
    printerTerhubungSignal.value = null;

    if (manualDisconnect) return;

    // Auto-reconnect otomatis jika terputus saat idle atau setelah cetak
    if (reconnectTimer) clearTimeout(reconnectTimer);
    let percobaan = 0;
    const cobaUlang = async () => {
      if (manualDisconnect || !deviceAktif) return;
      percobaan += 1;
      const ok = await sambungkanGatt(deviceAktif);
      if (!ok && percobaan < 10) {
        reconnectTimer = setTimeout(cobaUlang, Math.min(2000 * percobaan, 10000));
      }
    };
    reconnectTimer = setTimeout(cobaUlang, 1000);
  });
}

/**
 * Inisialisasi otomatis saat aplikasi dibuka: cek printer yang pernah dipasangkan
 */
export async function inisialisasiPrinterBluetooth(): Promise<void> {
  if (typeof navigator === 'undefined' || !('bluetooth' in navigator)) return;
  if (typeof localStorage === 'undefined') return;

  const savedRaw = localStorage.getItem(STORAGE_KEY);
  if (!savedRaw) return;

  try {
    const saved = JSON.parse(savedRaw) as InfoPrinterBluetooth;
    const bt = (navigator as any).bluetooth;
    if (typeof bt.getDevices !== 'function') return;

    const devices: any[] = await bt.getDevices();
    const match = devices.find((d) => d.id === saved.id || (saved.nama && d.name === saved.nama));
    if (match) {
      deviceAktif = match;
      pasangListenerPutus(match);
      await sambungkanGatt(match);
    }
  } catch {
    // Abaikan jika browser belum mengizinkan getDevices
  }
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
    await sambungkanGatt(device);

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
  if (deviceAktif) {
    const ok = await sambungkanGatt(deviceAktif);
    if (ok) return gattServerAktif;
  }
  return null;
}

export function getGattServerPrinter(): any {
  return gattServerAktif;
}
