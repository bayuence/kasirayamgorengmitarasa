const PRESENSI_BRIDGE_URL =
  import.meta.env.VITE_PRESENSI_BRIDGE_URL || 'https://kantor.donattour.com/api/presensi-bridge';
const PRESENSI_BRIDGE_SECRET =
  import.meta.env.VITE_PRESENSI_BRIDGE_SECRET || 'donattour-bridge-2026-rahasia';

async function queryPresensiBridge<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  const baseUrl = PRESENSI_BRIDGE_URL.replace(/\/+$/, '');
  const res = await fetch(`${baseUrl}/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${PRESENSI_BRIDGE_SECRET}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sql,
      params,
      mode: 'select',
    }),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} dari Presensi Bridge`);
  }

  const json = await res.json();
  if (!json?.ok) {
    throw new Error(json?.message || json?.error || 'Query Presensi Bridge gagal');
  }

  return Array.isArray(json.rows) ? (json.rows as T[]) : [];
}

export interface KaryawanPresensi {
  id: string;
  name: string;
  dob: string;
  role: string;
  phone?: string | null;
  photo?: string | null;
  divisionId?: string | null;
  divisionName?: string | null;
}

/**
 * Normalisasi format tanggal lahir ke format YYYY-MM-DD
 */
export function normalisasiTanggalLahir(input: string): string {
  const clean = input.trim();
  // Jika format YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return clean;
  }
  // Jika format DD-MM-YYYY atau DD/MM/YYYY
  const parts = clean.split(/[-/]/);
  if (parts.length === 3) {
    if (parts[0].length === 2 && parts[2].length === 4) {
      return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
  }
  return clean;
}

/**
 * Ambil daftar semua karyawan aktif dari database donattou_hadir via HTTPS Bridge
 */
export async function muatDaftarKaryawan(): Promise<KaryawanPresensi[]> {
  try {
    const rows = await queryPresensiBridge<KaryawanPresensi>(
      'SELECT `id`, `name`, `dob`, `role`, `divisionId`, `phone` FROM `user` ORDER BY `name` ASC',
    );
    return rows;
  } catch (err) {
    console.warn('Gagal memuat daftar karyawan dari Presensi Bridge:', err);
    return [];
  }
}

/**
 * Cari pegawai aktif berdasarkan nomor telepon (`phone`) di database donattou_hadir
 */
export async function cekPegawaiByPhone(phone: string): Promise<KaryawanPresensi | null> {
  const clean = phone.replace(/\D/g, '');
  if (clean.length < 8) return null;
  try {
    const rows = await queryPresensiBridge<KaryawanPresensi>(
      'SELECT `id`, `name`, `dob`, `role`, `divisionId`, `phone` FROM `user` WHERE `phone` = ? LIMIT 1',
      [clean],
    );
    return rows[0] || null;
  } catch {
    return null;
  }
}

/**
 * Verifikasi login karyawan dengan Nama dan Tanggal Lahir
 * Mengambil juga foto profil dan nama divisi
 */
export async function verifikasiKaryawan(
  nama: string,
  tanggalLahir: string,
): Promise<{ sukses: boolean; user?: KaryawanPresensi; pesan?: string }> {
  try {
    const namaBersih = nama.trim();
    const dobBersih = normalisasiTanggalLahir(tanggalLahir);

    if (!namaBersih || !dobBersih) {
      return { sukses: false, pesan: 'Nama dan tanggal lahir wajib diisi.' };
    }

    const rows = await queryPresensiBridge<any>(
      'SELECT u.`id`, u.`name`, u.`dob`, u.`role`, u.`photo`, u.`divisionId`, d.`name` AS `divisionName` ' +
        'FROM `user` u LEFT JOIN `division` d ON u.`divisionId` = d.`id` ' +
        'WHERE LOWER(TRIM(u.`name`)) = LOWER(?)',
      [namaBersih],
    );

    if (!rows || rows.length === 0) {
      return { sukses: false, pesan: `Karyawan dengan nama "${namaBersih}" tidak ditemukan.` };
    }

    // Cocokkan tanggal lahir
    const match = rows.find((k: any) => k.dob === dobBersih);
    if (!match) {
      return { sukses: false, pesan: 'Tanggal lahir tidak sesuai.' };
    }

    return {
      sukses: true,
      user: {
        id: match.id,
        name: match.name,
        dob: match.dob,
        role: match.role || 'Karyawan',
        photo: match.photo || null,
        divisionId: match.divisionId || null,
        divisionName: match.divisionName || 'Operasional',
      },
    };
  } catch (err: any) {
    return {
      sukses: false,
      pesan: `Terjadi kesalahan koneksi: ${err.message || 'Periksa jaringan internet'}`,
    };
  }
}

/**
 * Muat profil lengkap karyawan (foto, role, divisi) berdasarkan ID atau Nama
 */
export async function muatProfilKaryawanLengkap(userIdOrName: string): Promise<KaryawanPresensi | null> {
  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userIdOrName);
    const sql = isUuid
      ? 'SELECT u.`id`, u.`name`, u.`dob`, u.`role`, u.`photo`, u.`divisionId`, d.`name` AS `divisionName` ' +
        'FROM `user` u LEFT JOIN `division` d ON u.`divisionId` = d.`id` WHERE u.`id` = ? LIMIT 1'
      : 'SELECT u.`id`, u.`name`, u.`dob`, u.`role`, u.`photo`, u.`divisionId`, d.`name` AS `divisionName` ' +
        'FROM `user` u LEFT JOIN `division` d ON u.`divisionId` = d.`id` WHERE LOWER(TRIM(u.`name`)) = LOWER(?) LIMIT 1';

    const rows = await queryPresensiBridge<any>(sql, [userIdOrName.trim()]);
    if (!rows || rows.length === 0) return null;

    const row = rows[0];
    return {
      id: row.id,
      name: row.name,
      dob: row.dob,
      role: row.role || 'Karyawan',
      photo: row.photo || null,
      divisionId: row.divisionId || null,
      divisionName: row.divisionName || 'Operasional',
    };
  } catch (err) {
    console.warn('Gagal memuat profil karyawan lengkap:', err);
    return null;
  }
}

export interface LokasiPresensi {
  id: string;
  name: string;
  latitude?: number | null;
  longitude?: number | null;
  radius?: number | null;
  createdAt?: string;
}

/**
 * Muat daftar seluruh cabang/lokasi yang terdaftar di database donattou_hadir
 */
export async function muatDaftarLokasiPresensi(): Promise<LokasiPresensi[]> {
  try {
    const rows = await queryPresensiBridge<LokasiPresensi>(
      'SELECT `id`, `name`, `latitude`, `longitude`, `radiusMeters` AS `radius`, `createdAt` FROM `location` ORDER BY `name` ASC',
    );
    return rows;
  } catch (err) {
    console.warn('Gagal memuat lokasi dari Presensi Bridge:', err);
    return [];
  }
}
