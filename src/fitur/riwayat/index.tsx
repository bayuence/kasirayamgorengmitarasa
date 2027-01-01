import { useState, useEffect } from 'preact/hooks';
import { kompresGambarKeDataUrl } from '../../data/rekening.js';
import { getLocalDB, type PesananItem, type ItemPesananDetail, type OutletItem } from '../../data/db.js';
import { getTanggalLokal, formatNomorAntrean, batalkanPesananLokal } from '../../data/outbox.js';
import { sinkronkanPesananDariSupabase } from '../../data/riwayat-sync.js';
import { formatRupiah } from '../../util/rupiah.js';
import { getProfilOutlet, outletAktifSignal, muatSemuaOutlet } from '../../data/outlet.js';
import { cetakStrukBluetooth, printerTerhubungSignal } from '../../util/printer.js';
import { formatTeksStruk, bagikanStruk } from '../../util/struk.js';
import { sessionSignal } from '../../state/sesi.js';
import { formatTanggalPanjang, formatWaktu, formatTanggalWaktu, formatStrukWaktu } from '../../util/tanggal.js';

interface PesananDenganItem {
  pesanan: PesananItem;
  items: ItemPesananDetail[];
  nomorAntrean: string;
}

export function LayarRiwayat() {
  const [daftarPesanan, setDaftarPesanan] = useState<PesananDenganItem[]>([]);
  const [daftarOutlet, setDaftarOutlet] = useState<OutletItem[]>([]);
  const [outletPilih, setOutletPilih] = useState<string>('semua');
  const [tanggalPilih, setTanggalPilih] = useState<string>(getTanggalLokal());
  const [cari, setCari] = useState('');
  const [filterPromo, setFilterPromo] = useState<'semua' | 'member' | 'voucher'>('semua');
  const [loading, setLoading] = useState(true);
  const [pesananDipilih, setPesananDipilih] = useState<PesananDenganItem | null>(null);
  const [modalBatal, setModalBatal] = useState(false);
  const [alasanBatal, setAlasanBatal] = useState('');
  const [errorBatal, setErrorBatal] = useState('');
  const [notifSalin, setNotifSalin] = useState('');

  const muatRiwayatHariIni = async (tgl = tanggalPilih) => {
    setLoading(true);
    const db = await getLocalDB();

    const pesananHariIni = await db.getAllFromIndex('pesanan', 'by-tanggal', tgl);
    // Urutkan dari yang terbaru
    pesananHariIni.sort((a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime());

    const hasil: PesananDenganItem[] = [];
    for (const p of pesananHariIni) {
      const items = await db.getAllFromIndex('item_pesanan', 'by-pesanan', p.id);
      hasil.push({
        pesanan: p,
        items,
        nomorAntrean: formatNomorAntrean(p.kode_perangkat, p.nomor),
      });
    }

    setDaftarPesanan(hasil);
    setLoading(false);
  };

  useEffect(() => {
    muatSemuaOutlet().then(setDaftarOutlet).catch(() => {});
  }, []);

  useEffect(() => {
    // Tarik data terbaru dari Supabase cloud terlebih dahulu jika online
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      sinkronkanPesananDariSupabase(tanggalPilih).then(() => {
        muatRiwayatHariIni(tanggalPilih);
      }).catch(() => {});
    }
    muatRiwayatHariIni(tanggalPilih);

    const handleRealtime = () => {
      muatRiwayatHariIni(tanggalPilih);
    };
    window.addEventListener('mitarasa:data-updated', handleRealtime);
    return () => window.removeEventListener('mitarasa:data-updated', handleRealtime);
  }, [tanggalPilih]);

  const handleBatalkan = async (e: Event) => {
    e.preventDefault();
    if (!alasanBatal.trim()) {
      setErrorBatal('Alasan pembatalan wajib diisi');
      return;
    }

    if (!pesananDipilih) return;

    try {
      await batalkanPesananLokal(pesananDipilih.pesanan.id, alasanBatal.trim());
      setModalBatal(false);
      setAlasanBatal('');
      setErrorBatal('');
      setPesananDipilih(null);
      await muatRiwayatHariIni();
    } catch (err: any) {
      setErrorBatal(err.message || 'Gagal membatalkan pesanan');
    }
  };

  const handleCetak = () => {
    window.print();
  };

  const handleBagikan = async () => {
    if (!pesananDipilih) return;
    const namaKasir = sessionSignal.value?.nama || 'Kasir';
    const teks = formatTeksStruk(
      pesananDipilih.pesanan,
      pesananDipilih.items,
      namaKasir,
    );

    const res = await bagikanStruk(teks, pesananDipilih.nomorAntrean);
    if (res === 'clipboard') {
      setNotifSalin('Teks struk berhasil disalin');
      setTimeout(() => setNotifSalin(''), 3000);
    }
  };

  const pesananTersaring = daftarPesanan.filter((item) => {
    if (outletPilih !== 'semua' && item.pesanan.outlet_id !== outletPilih) return false;
    if (filterPromo === 'member' && !item.pesanan.catatan?.includes('[MEMBER]') && !item.pesanan.catatan?.includes('Member:')) return false;
    if (filterPromo === 'voucher' && !item.pesanan.catatan?.includes('Voucher:')) return false;
    if (!cari.trim()) return true;
    const kataKunci = cari.toLowerCase().trim();
    return (
      item.nomorAntrean.toLowerCase().includes(kataKunci) ||
      (item.pesanan.kode_transaksi || '').toLowerCase().includes(kataKunci) ||
      String(item.pesanan.nomor).includes(kataKunci) ||
      item.items.some((it) => it.nama_produk.toLowerCase().includes(kataKunci))
    );
  });

  return (
    <div style={{ padding: '16px', maxWidth: '960px', margin: '0 auto', width: '100%', paddingBottom: '80px' }}>
      <div class="no-print" style={{ marginBottom: '16px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, letterSpacing: '-0.02em', marginBottom: '4px' }}>
            Riwayat Transaksi
          </h2>
          <p style={{ color: 'var(--muted)', fontSize: '0.8125rem' }}>
            Daftar pesanan toko Mitarasa per {formatTanggalPanjang(new Date(`${tanggalPilih}T00:00:00`))}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <select
            value={outletPilih}
            onChange={(e) => setOutletPilih((e.target as HTMLSelectElement).value)}
            style={{
              width: 'auto',
              padding: '8px 12px',
              borderRadius: 'var(--radius)',
              border: '1px solid var(--line)',
              background: 'var(--surface)',
              fontSize: '0.8125rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <option value="semua">Semua Toko</option>
            {daftarOutlet.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nama}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={tanggalPilih}
            onChange={(e) => setTanggalPilih((e.target as HTMLInputElement).value)}
            style={{
              width: 'auto',
              padding: '8px 12px',
              borderRadius: 'var(--radius)',
              border: '1px solid var(--line)',
              background: 'var(--surface)',
              fontSize: '0.8125rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          />
        </div>
      </div>

      {/* Input Pencarian Ringkas + Info Jumlah Transaksi */}
      <div class="no-print" style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '10px' }}>
        <input
          type="search"
          placeholder="Cari nomor antrean / nota..."
          value={cari}
          onInput={(e) => setCari((e.target as HTMLInputElement).value)}
          style={{
            flex: 1,
            minWidth: 0,
            padding: '9px 12px',
            borderRadius: 'var(--radius)',
            border: '1px solid var(--line)',
            background: 'var(--surface)',
            fontSize: '0.8125rem',
          }}
        />
        <div
          style={{
            flexShrink: 0,
            padding: '9px 14px',
            borderRadius: 'var(--radius)',
            border: '1px solid #e2e8f0',
            background: '#ffffff',
            fontSize: '0.8125rem',
            fontWeight: 700,
            color: '#0f172a',
            whiteSpace: 'nowrap',
          }}
        >
          {pesananTersaring.length} Transaksi
        </div>
      </div>

      {/* Filter Cepat Member & Voucher */}
      <div class="no-print" style={{ display: 'flex', gap: '6px', marginBottom: '12px', flexWrap: 'wrap' }}>
        {[
          { id: 'semua', label: 'Semua' },
          { id: 'member', label: 'Member' },
          { id: 'voucher', label: 'Voucher' },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilterPromo(f.id as 'semua' | 'member' | 'voucher')}
            style={{
              padding: '5px 12px',
              borderRadius: '999px',
              fontSize: '0.75rem',
              fontWeight: 700,
              border: filterPromo === f.id ? '1px solid #0f172a' : '1px solid #e2e8f0',
              background: filterPromo === f.id ? '#0f172a' : '#ffffff',
              color: filterPromo === f.id ? '#ffffff' : '#475569',
              cursor: 'pointer',
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div class="no-print" style={{ textAlign: 'center', padding: '32px', color: 'var(--muted)' }}>
          Memuat riwayat transaksi...
        </div>
      ) : pesananTersaring.length === 0 ? (
        <div
          class="card no-print"
          style={{ textAlign: 'center', padding: '40px 16px', color: 'var(--muted)' }}
        >
          {cari ? 'Tidak ada pesanan yang sesuai pencarian.' : 'Belum ada transaksi hari ini.'}
        </div>
      ) : (
        <div class="no-print" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {pesananTersaring.map((item) => {
            const waktu = formatWaktu(item.pesanan.waktu, false);
            const isBatal = item.pesanan.status === 'batal';

            return (
              <div
                key={item.pesanan.id}
                class="card"
                onClick={() => setPesananDipilih(item)}
                style={{
                  cursor: 'pointer',
                  margin: 0,
                  opacity: isBatal ? 0.65 : 1,
                  borderLeft: isBatal ? '3px solid var(--danger)' : '3px solid var(--ink)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <strong class="tabular-nums" style={{ fontSize: '1.125rem' }}>
                        {item.nomorAntrean}
                      </strong>
                      {item.pesanan.kode_transaksi && (
                        <span class="font-mono" style={{ fontSize: '0.6875rem', color: 'var(--muted)' }}>
                          {item.pesanan.kode_transaksi}
                        </span>
                      )}
                      <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>• {waktu}</span>
                      {(() => {
                        const namaToko = daftarOutlet.find((o) => o.id === item.pesanan.outlet_id)?.nama;
                        return namaToko ? (
                          <span
                            style={{
                              fontSize: '0.6875rem',
                              fontWeight: 600,
                              color: '#334155',
                              background: '#f1f5f9',
                              padding: '1px 6px',
                              borderRadius: '4px',
                            }}
                          >
                            {namaToko}
                          </span>
                        ) : null;
                      })()}
                      {item.pesanan.catatan?.includes('[PEGAWAI]') && (
                        <span
                          style={{
                            fontSize: '0.6875rem',
                            fontWeight: 700,
                            color: '#b45309',
                            background: '#fffbeb',
                            border: '1px solid #fde68a',
                            padding: '1px 6px',
                            borderRadius: '4px',
                          }}
                        >
                          PEGAWAI
                        </span>
                      )}
                      {(item.pesanan.catatan?.includes('[MEMBER]') || item.pesanan.catatan?.includes('Member:')) && (
                        <span
                          style={{
                            fontSize: '0.6875rem',
                            fontWeight: 700,
                            color: '#047857',
                            background: '#ecfdf5',
                            border: '1px solid #a7f3d0',
                            padding: '1px 6px',
                            borderRadius: '4px',
                          }}
                        >
                          MEMBER
                        </span>
                      )}
                      {item.pesanan.catatan?.includes('Voucher:') && (
                        <span
                          style={{
                            fontSize: '0.6875rem',
                            fontWeight: 700,
                            color: '#4338ca',
                            background: '#eef2ff',
                            border: '1px solid #c7d2fe',
                            padding: '1px 6px',
                            borderRadius: '4px',
                          }}
                        >
                          VOUCHER
                        </span>
                      )}
                      {isBatal && (
                        <span
                          style={{
                            fontSize: '0.6875rem',
                            fontWeight: 600,
                            color: 'var(--danger)',
                            background: 'var(--danger-soft)',
                            padding: '2px 6px',
                            borderRadius: '4px',
                          }}
                        >
                          BATAL
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.8125rem', color: 'var(--muted)', marginTop: '4px' }}>
                      {item.items.map((i) => `${i.qty}x ${i.nama_produk}`).join(', ')}
                    </div>
                    {item.pesanan.nama_kasir && (
                      <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                        Kasir: <strong>{item.pesanan.nama_kasir}</strong>
                      </div>
                    )}
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div
                      class="tabular-nums"
                      style={{
                        fontWeight: 700,
                        fontSize: '1rem',
                        textDecoration: isBatal ? 'line-through' : 'none',
                      }}
                    >
                      {formatRupiah(item.pesanan.total)}
                    </div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--muted)', textTransform: 'uppercase', display: 'block' }}>
                      {item.pesanan.metode}
                    </span>
                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation();
                        setPesananDipilih(item);
                        if (printerTerhubungSignal.value) {
                          const teks = formatTeksStruk(
                            item.pesanan,
                            item.items,
                            'Kasir',
                            getProfilOutlet(item.pesanan.outlet_id || outletAktifSignal.value?.id),
                          );
                          const ok = await cetakStrukBluetooth(teks);
                          if (ok) return;
                        }
                        setTimeout(() => window.print(), 100);
                      }}
                      style={{
                        marginTop: '6px',
                        padding: '4px 10px',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        color: '#0f172a',
                        cursor: 'pointer',
                      }}
                    >
                      Cetak Struk
                    </button>
                    {item.pesanan.metode === 'transfer' && (
                      <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'flex-end' }}>
                        {item.pesanan.bukti_transfer && (
                          <img
                            src={item.pesanan.bukti_transfer}
                            alt="Bukti TF"
                            onClick={() => setPesananDipilih(item)}
                            style={{ width: '28px', height: '28px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #cbd5e1', cursor: 'pointer' }}
                          />
                        )}
                        <label
                          style={{
                            padding: '4px 8px',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            borderRadius: '6px',
                            border: '1px solid #0f172a',
                            background: item.pesanan.bukti_transfer ? '#ecfdf5' : '#0f172a',
                            color: item.pesanan.bukti_transfer ? '#047857' : '#ffffff',
                            cursor: 'pointer',
                          }}
                        >
                          <span>{item.pesanan.bukti_transfer ? 'Ganti Bukti' : 'Foto / Upload Bukti'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            style={{ display: 'none' }}
                            onChange={async (e) => {
                              const file = (e.target as HTMLInputElement).files?.[0];
                              if (!file) return;
                              try {
                                const dataUrl = await kompresGambarKeDataUrl(file, 480, 0.55);
                                const db = await getLocalDB();
                                const existing = await db.get('pesanan', item.pesanan.id);
                                if (existing) {
                                  await db.put('pesanan', { ...existing, bukti_transfer: dataUrl });
                                  await muatData();
                                }
                              } catch {
                                alert('Gagal menyimpan foto bukti transfer');
                              }
                            }}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Detail Transaksi */}
      {pesananDipilih && !modalBatal && (
        <div
          class="no-print"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.4)',
            backdropFilter: 'blur(2px)',
            display: 'flex',
            alignItems: 'flex-end',
            zIndex: 40,
          }}
        >
          <div
            style={{
              width: '100%',
              background: 'var(--surface)',
              borderTopLeftRadius: '20px',
              borderTopRightRadius: '20px',
              padding: '20px 16px calc(20px + env(safe-area-inset-bottom, 0px))',
              maxHeight: '85vh',
              overflowY: 'auto',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 800 }}>
                  {pesananDipilih.nomorAntrean}
                </h3>
                {pesananDipilih.pesanan.kode_transaksi && (
                  <span class="font-mono" style={{ fontSize: '0.75rem', fontWeight: 700, display: 'block' }}>
                    ID: {pesananDipilih.pesanan.kode_transaksi}
                  </span>
                )}
                <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                  {formatTanggalWaktu(pesananDipilih.pesanan.waktu)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPesananDipilih(null)}
                style={{ fontSize: '0.875rem', color: 'var(--muted)', minHeight: '36px' }}
              >
                Tutup
              </button>
            </div>

            {notifSalin && (
              <div
                style={{
                  padding: '8px',
                  borderRadius: 'var(--radius)',
                  background: 'var(--soft)',
                  fontSize: '0.8125rem',
                  textAlign: 'center',
                  marginBottom: '12px',
                }}
              >
                {notifSalin}
              </div>
            )}

            {pesananDipilih.pesanan.status === 'batal' && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius)',
                  background: 'var(--danger-soft)',
                  border: '1px solid rgba(220, 38, 38, 0.2)',
                  color: 'var(--danger)',
                  fontSize: '0.8125rem',
                  marginBottom: '14px',
                }}
              >
                <strong>Pesanan Dibatalkan</strong>
                <div>Alasan: {pesananDipilih.pesanan.alasan_batal}</div>
              </div>
            )}

            {/* Rincian Produk */}
            <div style={{ borderBottom: '1px solid var(--line)', paddingBottom: '10px', marginBottom: '10px' }}>
              {pesananDipilih.items.map((it) => (
                <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <div>
                    <div style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                      {it.qty}x {it.nama_produk}
                    </div>
                    {(Array.isArray(it.tambahan) ? it.tambahan : []).map((t) => (
                      <div key={t.nama} style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                        + {t.nama} ({formatRupiah(t.harga)})
                      </div>
                    ))}
                  </div>
                  <div class="tabular-nums" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                    {formatRupiah((it.harga_satuan + it.tambahan.reduce((s, x) => s + x.harga * x.qty, 0)) * it.qty)}
                  </div>
                </div>
              ))}
            </div>

            {/* Ringkasan Biaya */}
            {pesananDipilih.pesanan.catatan && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', fontSize: '0.8125rem', color: '#475569' }}>
                <span>Keterangan:</span>
                <span style={{ fontWeight: 600, textAlign: 'right' }}>{pesananDipilih.pesanan.catatan}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', fontSize: '0.875rem' }}>
              <span>Total:</span>
              <strong class="tabular-nums">{formatRupiah(pesananDipilih.pesanan.total)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', fontSize: '0.875rem' }}>
              <span>Metode:</span>
              <span>{pesananDipilih.pesanan.metode.toUpperCase()}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', fontSize: '0.875rem' }}>
              <span>Bayar:</span>
              <span class="tabular-nums">{formatRupiah(pesananDipilih.pesanan.bayar)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px', fontSize: '0.875rem' }}>
              <span>Kembalian:</span>
              <span class="tabular-nums">{formatRupiah(pesananDipilih.pesanan.kembalian)}</span>
            </div>

            {/* Tombol Cetak & Bagikan Struk */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
              <button
                type="button"
                class="btn-secondary"
                onClick={handleCetak}
                style={{ flex: 1, minHeight: '46px' }}
              >
                Cetak Struk
              </button>
              <button
                type="button"
                class="btn-secondary"
                onClick={handleBagikan}
                style={{ flex: 1, minHeight: '46px' }}
              >
                Bagikan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Alasan Pembatalan Pesanan */}
      {modalBatal && pesananDipilih && (
        <div
          class="no-print"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.4)',
            backdropFilter: 'blur(2px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            zIndex: 50,
          }}
        >
          <div class="card" style={{ width: '100%', maxWidth: '380px', margin: 0, background: 'var(--surface)' }}>
            <h3 style={{ fontSize: '1.125rem', fontWeight: 700, marginBottom: '6px' }}>
              Batalkan Pesanan {pesananDipilih.nomorAntrean}
            </h3>
            <p style={{ color: 'var(--muted)', fontSize: '0.8125rem', marginBottom: '14px' }}>
              Alasan pembatalan wajib diisi untuk pencatatan log audit toko.
            </p>

            {errorBatal && (
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: 'var(--radius)',
                  background: 'var(--danger-soft)',
                  color: 'var(--danger)',
                  fontSize: '0.8125rem',
                  marginBottom: '12px',
                }}
              >
                {errorBatal}
              </div>
            )}

            <form onSubmit={handleBatalkan}>
              <textarea
                required
                rows={3}
                placeholder="Contoh: Pelanggan salah pilih menu / batal pesan"
                value={alasanBatal}
                onInput={(e) => setAlasanBatal((e.target as HTMLTextAreaElement).value)}
                style={{
                  width: '100%',
                  padding: '10px',
                  borderRadius: 'var(--radius)',
                  border: '1px solid var(--line)',
                  background: 'var(--surface)',
                  fontSize: '0.875rem',
                  marginBottom: '16px',
                }}
                autoFocus
              />

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  class="btn-secondary"
                  onClick={() => {
                    setModalBatal(false);
                    setErrorBatal('');
                  }}
                  style={{ flex: 1 }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  style={{
                    flex: 1,
                    background: 'var(--danger)',
                    color: '#ffffff',
                    fontWeight: 600,
                    borderRadius: 'var(--radius)',
                    minHeight: '48px',
                  }}
                >
                  Konfirmasi Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Komponen Cetak Fisik 58 mm / 80 mm untuk Riwayat (Mengikuti Setting Struk Cabang) */}
      {pesananDipilih && (() => {
        const profilStruk = getProfilOutlet(pesananDipilih.pesanan.outlet_id || outletAktifSignal.value?.id);
        return (
        <div class={`struk-print-area kertas-${profilStruk.ukuranKertas || '58mm'}`} style={{ display: 'none' }}>
          <div style={{ textAlign: 'center', marginBottom: '8px' }}>
            {profilStruk.tampilkanLogo && profilStruk.logoUrl && (
              <img src={profilStruk.logoUrl} alt="Logo" class="logo-struk" />
            )}
            <strong style={{ fontSize: '13px', display: 'block', textTransform: 'uppercase' }}>
              {profilStruk.namaToko || 'AYAM GORENG MITARASA'}
            </strong>
            {profilStruk.slogan && <div style={{ fontSize: '10px' }}>{profilStruk.slogan}</div>}
            {profilStruk.alamat && <div style={{ fontSize: '10px' }}>{profilStruk.alamat}</div>}
            {profilStruk.telepon && <div style={{ fontSize: '10px' }}>Telp: {profilStruk.telepon}</div>}
          </div>
          {profilStruk.tampilkanAntreanBesar && (
            <div style={{ textAlign: 'center', borderTop: '1px dashed #000', padding: '4px 0' }}>
              <div style={{ fontSize: '10px' }}>NOMOR ANTREAN</div>
              <strong style={{ fontSize: '20px' }}>{pesananDipilih.nomorAntrean}</strong>
            </div>
          )}
          <div style={{ borderTop: '1px dashed #000', borderBottom: '1px dashed #000', padding: '4px 0', margin: '4px 0' }}>
            {!profilStruk.tampilkanAntreanBesar && (
              <div>No. Antrean: <strong>{pesananDipilih.nomorAntrean}</strong></div>
            )}
            {pesananDipilih.pesanan.kode_transaksi && <div>Kode: {pesananDipilih.pesanan.kode_transaksi}</div>}
            <div>Tgl: {formatStrukWaktu(pesananDipilih.pesanan.waktu)}</div>
            {pesananDipilih.pesanan.catatan && <div>Catatan: {pesananDipilih.pesanan.catatan}</div>}
            {pesananDipilih.pesanan.status === 'batal' && (
              <div>STATUS: <strong>DIBATALKAN</strong></div>
            )}
          </div>
          <div style={{ margin: '4px 0' }}>
            {pesananDipilih.items.map((it) => (
              <div key={it.id} style={{ marginBottom: '4px' }}>
                <div>{it.qty}x {it.nama_produk}</div>
                {it.tambahan.map((t) => (
                  <div key={t.nama} style={{ paddingLeft: '8px', fontSize: '10px' }}>
                    + {t.nama} ({formatRupiah(t.harga)})
                  </div>
                ))}
                <div style={{ textAlign: 'right' }}>
                  {formatRupiah((it.harga_satuan + it.tambahan.reduce((s, x) => s + x.harga * x.qty, 0)) * it.qty)}
                </div>
              </div>
            ))}
          </div>
          <div style={{ borderTop: '1px dashed #000', paddingTop: '4px', margin: '4px 0' }}>
            <div>Total: <strong>{formatRupiah(pesananDipilih.pesanan.total)}</strong></div>
            <div>Bayar: {formatRupiah(pesananDipilih.pesanan.bayar)}</div>
            <div>Kembalian: {formatRupiah(pesananDipilih.pesanan.kembalian)}</div>
          </div>
          <div style={{ borderTop: '1px dashed #000', paddingTop: '4px', marginTop: '4px', textAlign: 'center', fontSize: '10px' }}>
            {profilStruk.pesanFooter && <div>{profilStruk.pesanFooter}</div>}
            {profilStruk.instagram && <div>IG: {profilStruk.instagram}</div>}
            {profilStruk.wifiInfo && <div>Wi-Fi: {profilStruk.wifiInfo}</div>}
            <div dir="rtl" style={{ marginTop: '4px', fontWeight: 700, whiteSpace: 'nowrap', fontSize: '10px' }}>
              الْحَمْدُ لِلَّهِ جَزَاكُمُ اللَّهُ خَيْرًا
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}
