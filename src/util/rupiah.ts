const formatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatRupiah(amount: number): string {
  return formatter.format(amount || 0).replace('Rp', 'Rp ');
}

export function formatRibuan(amount: number): string {
  if (!amount) return '';
  return new Intl.NumberFormat('id-ID').format(amount);
}

export function parseRibuan(teks: string): number {
  const digits = teks.replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}


