const KANTOR_API_BASE = 'https://kantor.donattour.com/api';
const KANTOR_API_TOKEN = 'donattour-bridge-2026-rahasia';
export const KANTOR_BUSINESS_UNIT = 'ayam-goreng-bawang-putih';

function getHeaders(): HeadersInit {
  return {
    Authorization: `Bearer ${KANTOR_API_TOKEN}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

export interface MemberKantor {
  id: string | number;
  name: string;
  phone: string;
  total_visits?: number;
  total_spent?: number;
}

export interface RewardMemberKantor {
  id: string | number;
  reward_name: string;
  items?: string[];
  min_transactions?: number;
  min_spent?: number;
  eligible: boolean;
}

export interface VoucherKantor {
  code: string;
  name: string;
  discount_type: string;
  discount_value: number;
  remaining_quota?: number;
  ends_at?: string | null;
  discount_amount: number;
  final_total: number;
}

export interface DiskonPegawaiKantor {
  employee: {
    id: string | number;
    name: string;
    phone: string;
    division?: string | null;
  };
  discount_rule: {
    id: string | number;
    name: string;
    discount_type: string;
    discount_value: number;
  };
  discount_amount: number;
  final_total: number;
}

export async function cekMemberKantor(
  q: string,
): Promise<{ ok: boolean; member?: MemberKantor; rewards?: RewardMemberKantor[]; error?: string }> {
  try {
    const url = `${KANTOR_API_BASE}/membership/lookup?q=${encodeURIComponent(q.trim())}&unit=${KANTOR_BUSINESS_UNIT}`;
    const res = await fetch(url, { method: 'GET', headers: getHeaders() });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      return { ok: false, error: json?.error || json?.message || `Member tidak ditemukan (${res.status})` };
    }
    return {
      ok: true,
      member: json.member,
      rewards: Array.isArray(json.rewards) ? json.rewards : [],
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Gagal terhubung ke API Membership Kantor' };
  }
}

export async function cekVoucherKantor(
  code: string,
  subtotal: number,
): Promise<{ ok: boolean; voucher?: VoucherKantor; error?: string }> {
  try {
    const url = `${KANTOR_API_BASE}/voucher/check?code=${encodeURIComponent(code.trim())}&unit=${KANTOR_BUSINESS_UNIT}&subtotal=${Math.max(0, Math.round(subtotal))}`;
    const res = await fetch(url, { method: 'GET', headers: getHeaders() });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok || !json?.voucher) {
      return { ok: false, error: json?.error || json?.message || `Voucher tidak valid (${res.status})` };
    }
    return {
      ok: true,
      voucher: {
        ...json.voucher,
        discount_amount: Number(json.discount_amount || 0),
        final_total: Number(json.final_total ?? subtotal),
      },
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Gagal terhubung ke API Voucher Kantor' };
  }
}

export async function kirimTransaksiMemberKantor(params: {
  phone: string;
  name: string;
  order_ref: string;
  amount: number;
  notes?: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${KANTOR_API_BASE}/membership/transactions`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        phone: params.phone,
        name: params.name,
        business_unit: KANTOR_BUSINESS_UNIT,
        order_ref: params.order_ref,
        amount: params.amount,
        notes: params.notes || '',
      }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      return { ok: false, error: json?.error || json?.message || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Gagal sinkronisasi transaksi member' };
  }
}

export async function redeemVoucherKantor(params: {
  code: string;
  order_ref: string;
  customer_name?: string;
  member_phone?: string;
  subtotal: number;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${KANTOR_API_BASE}/voucher/redeem`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        code: params.code,
        business_unit: KANTOR_BUSINESS_UNIT,
        order_ref: params.order_ref,
        customer_name: params.customer_name || '',
        member_phone: params.member_phone || '',
        subtotal: params.subtotal,
      }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      return { ok: false, error: json?.error || json?.message || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Gagal redeem voucher' };
  }
}

/**
 * Batalkan / hapus transaksi member & voucher di Kantor saat pesanan dibatalkan atau dihapus di Kasir
 */
export async function batalkanSinkronKantor(orderRef: string, catatan?: string | null): Promise<void> {
  if (!orderRef) return;
  const hasMember = catatan?.includes('[MEMBER]') || catatan?.includes('Member:');
  const hasVoucher = catatan?.includes('Voucher:');
  const hasPegawai = catatan?.includes('[PEGAWAI]') || catatan?.includes('Diskon Pegawai:');
  if (!hasMember && !hasVoucher && !hasPegawai) return;

  const body = JSON.stringify({
    business_unit: KANTOR_BUSINESS_UNIT,
    order_ref: orderRef,
  });

  if (hasMember) {
    fetch(`${KANTOR_API_BASE}/membership/transactions`, {
      method: 'DELETE',
      headers: getHeaders(),
      body,
    }).catch(() => {});
  }
  if (hasVoucher) {
    fetch(`${KANTOR_API_BASE}/voucher/redeem`, {
      method: 'DELETE',
      headers: getHeaders(),
      body,
    }).catch(() => {});
  }
  if (hasPegawai) {
    fetch(`${KANTOR_API_BASE}/employee-discount/redeem`, {
      method: 'DELETE',
      headers: getHeaders(),
      body,
    }).catch(() => {});
  }
}

export async function cekDiskonPegawaiKantor(
  phone: string,
  subtotal: number,
): Promise<{ ok: boolean; diskon?: DiskonPegawaiKantor; error?: string }> {
  try {
    const clean = phone.replace(/\D/g, '');
    const url = `${KANTOR_API_BASE}/employee-discount/check?phone=${encodeURIComponent(clean)}&unit=${KANTOR_BUSINESS_UNIT}&subtotal=${Math.max(0, Math.round(subtotal))}`;
    const res = await fetch(url, { method: 'GET', headers: getHeaders() });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok || !json?.employee || !json?.discount_rule) {
      return { ok: false, error: json?.error || json?.message || `HTTP ${res.status}` };
    }
    const discAmt = Number(json.discount_amount || 0);
    const calcFinal = Math.max(0, subtotal - discAmt);
    return {
      ok: true,
      diskon: {
        employee: json.employee,
        discount_rule: json.discount_rule,
        discount_amount: discAmt,
        final_total: json.final_total != null && (discAmt > 0 || Number(json.final_total) > 0) ? Number(json.final_total) : calcFinal,
      },
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Gagal cek diskon pegawai' };
  }
}

export async function redeemDiskonPegawaiKantor(params: {
  phone: string;
  order_ref: string;
  subtotal: number;
  employee_discount_id: string | number;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${KANTOR_API_BASE}/employee-discount/redeem`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        phone: params.phone,
        business_unit: KANTOR_BUSINESS_UNIT,
        order_ref: params.order_ref,
        subtotal: params.subtotal,
        employee_discount_id: params.employee_discount_id,
      }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      return { ok: false, error: json?.error || json?.message || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Gagal redeem diskon pegawai' };
  }
}
