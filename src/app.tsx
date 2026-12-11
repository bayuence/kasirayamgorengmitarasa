import { useState, useEffect } from 'preact/hooks';
import { LayarLogin } from './fitur/login/index.js';
import { LayarKasir } from './fitur/kasir/index.js';
import { LayarBayar } from './fitur/bayar/index.js';
import { LayarRiwayat } from './fitur/riwayat/index.js';
import { LayarRiwayatAdmin } from './fitur/riwayat-admin/index.js';
import { LayarPengeluaran } from './fitur/pengeluaran/index.js';
import { LayarKerugian } from './fitur/kerugian/index.js';
import { LayarPengeluaranAdmin } from './fitur/pengeluaran-admin/index.js';
import { LayarUangAwal } from './fitur/uang-awal/index.js';
import { LayarLaporan } from './fitur/laporan/index.js';
import { LayarLaporanAdmin } from './fitur/laporan-admin/index.js';
import { LayarKelolaProduk } from './fitur/produk/index.js';
import { LayarKelolaOutlet } from './fitur/outlet/index.js';
import { LayarHargaOutlet } from './fitur/harga-outlet/index.js';
import { LayarPengaturanStruk } from './fitur/struk/index.js';
import { LayarPengaturanPembayaran } from './fitur/pengaturan-pembayaran/index.js';
import { SideMenu } from './komponen/SideMenu.js';
import { ModalPilihKasir } from './komponen/ModalPilihKasir.js';
import {
  IconKasir,
  IconRiwayat,
  IconUangAwal,
  IconLaporan,
} from './komponen/Ikon.js';
import { IconPrinter } from './komponen/Icon.js';
import {
  klikTombolPrinter,
  labelPrinter,
  gayaPrinter,
  inisialisasiPrinterBluetooth,
  printerTerhubungSignal,
  printerMenghubungkanSignal,
  isFullscreenPosSignal,
} from './util/printer.js';
import { statusSinkronSignal, pendingOutboxCountSignal } from './state/sinkron.js';
import { sessionSignal, inisialisasiSesi, perkayaSesiDariPresensi, getNamaKasirAktif, hapusSesi } from './state/sesi.js';
import { inisialisasiSinkronisasiOtomatis } from './data/sync.js';
import { mulaiRealtimeSupabase } from './data/realtime.js';

// ── Tab Konfigurasi Bottom Nav (Hanya Operasional Kasir Utama) ──
const TABS = [
  { hash: '#/kasir',     label: 'Kasir',     ikon: IconKasir },
  { hash: '#/riwayat',   label: 'Riwayat',   ikon: IconRiwayat },
  { hash: '#/uang-awal', label: 'Uang Awal', ikon: IconUangAwal },
  { hash: '#/laporan',   label: 'Laporan',   ikon: IconLaporan },
];

export function App() {
  const [route, setRoute] = useState<string>(() => {
    const session = inisialisasiSesi() || sessionSignal.value;
    if (!session) return '#/login';
    let h = window.location.hash;
    if (h === '#/shift') {
      window.location.hash = '#/uang-awal';
      return '#/uang-awal';
    }
    if (h === '#/login' || !h) {
      window.location.hash = '#/kasir';
      return '#/kasir';
    }
    return h;
  });

  const [isSideMenuOpen, setIsSideMenuOpen] = useState(false);
  const [isPilihKasirOpen, setIsPilihKasirOpen] = useState(false);
  const [isDesktopSidebarHidden, setIsDesktopSidebarHidden] = useState(false);
  const isFullscreenPos = isFullscreenPosSignal.value;
  const [waktuSekarang, setWaktuSekarang] = useState<string>(() => {
    const d = new Date();
    return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).replace(/\./g, ':');
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const d = new Date();
      setWaktuSekarang(
        d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).replace(/\./g, ':')
      );
    }, 1000);
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        isFullscreenPosSignal.value = false;
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreenPos = async () => {
    const next = !isFullscreenPosSignal.value;
    isFullscreenPosSignal.value = next;
    try {
      if (next && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else if (!next && document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Tetap lanjutkan mode fokus UI meskipun browser menolak fullscreen API
    }
  };

  useEffect(() => {
    const cleanup = inisialisasiSinkronisasiOtomatis();
    mulaiRealtimeSupabase();
    inisialisasiPrinterBluetooth();

    // Pastikan data profil sesi karyawan selalu diperkaya dengan foto dan divisi terbaru
    if (sessionSignal.value) {
      perkayaSesiDariPresensi(sessionSignal.value);
    }

    const handleHashChange = () => {
      let h = window.location.hash || '#/kasir';
      if (h === '#/shift') {
        window.location.hash = '#/uang-awal';
        h = '#/uang-awal';
      }
      if (!sessionSignal.value) {
        if (h !== '#/login') {
          window.location.hash = '#/login';
          setRoute('#/login');
        }
      } else {
        // Jika sudah login tapi URL hash mengarah ke #/login, otomatis kembalikan ke #/kasir
        if (h === '#/login') {
          window.location.hash = '#/kasir';
          setRoute('#/kasir');
        } else {
          setRoute(h);
        }
      }
    };

    if (!sessionSignal.value && window.location.hash !== '#/login') {
      window.location.hash = '#/login';
    } else if (sessionSignal.value && (window.location.hash === '#/login' || !window.location.hash)) {
      window.location.hash = '#/kasir';
      setRoute('#/kasir');
    }

    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      cleanup?.();
    };
  }, []);

  // Ukur tinggi bottom nav sebenarnya agar bilah keranjang & pop-up selalu berada di atas footer
  useEffect(() => {
    const el = document.querySelector('.bottom-nav') as HTMLElement | null;
    if (!el) {
      document.documentElement.style.setProperty('--nav-h', '0px');
      return;
    }
    const set = () =>
      document.documentElement.style.setProperty('--nav-h', `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    window.addEventListener('resize', set);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', set);
    };
  }, [sessionSignal.value, route]);

  // ── Halaman login — hanya jika belum login ───────────────────
  if (!sessionSignal.value) {
    return <LayarLogin />;
  }

  const baseRoute = route.split('?')[0];

  const renderRoute = () => {
    switch (baseRoute) {
      case '#/kasir':        return <LayarKasir />;
      case '#/bayar':        return <LayarKasir bukaBayarAwal={true} />;
      case '#/riwayat':      return <LayarRiwayat />;
      case '#/riwayat-admin': return <LayarRiwayatAdmin />;
      case '#/pengeluaran':   return <LayarPengeluaran />;
      case '#/kerugian':      return <LayarKerugian />;
      case '#/pengeluaran-admin': return <LayarPengeluaranAdmin />;
      case '#/uang-awal':
      case '#/shift':        return <LayarUangAwal />;
      case '#/laporan':      return <LayarLaporan />;
      case '#/laporan-admin': return <LayarLaporanAdmin />;
      case '#/produk':       return <LayarKelolaProduk />;
      case '#/outlet':       return <LayarKelolaOutlet />;
      case '#/harga-outlet': return <LayarHargaOutlet />;
      case '#/struk':              return <LayarPengaturanStruk />;
      case '#/metode-pembayaran':  return <LayarPengaturanPembayaran />;
      case '#/pengaturan':         return <LayarKelolaOutlet />;
      default:               return <LayarKasir />;
    }
  };

  const isOnline = statusSinkronSignal.value !== 'offline';
  const pending = pendingOutboxCountSignal.value;
  const session = sessionSignal.value;

  return (
    <>
      {/* ── Top Bar Minimalist Enterprise ──────────────────────── */}
      {!isFullscreenPos && (
      <header class="app-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {/* Tombol Hamburger ☰ (Mobile: buka drawer, Desktop/Tablet: hide/show sidebar) */}
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth >= 768) {
                setIsDesktopSidebarHidden((prev) => !prev);
              } else {
                setIsSideMenuOpen(true);
              }
            }}
            aria-label="Toggle Menu Navigasi"
            title="Sembunyikan / Tampilkan Menu"
            style={{
              padding: '6px 8px',
              borderRadius: '6px',
              border: '1px solid #e2e8f0',
              background: '#ffffff',
              color: '#0f172a',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              alignItems: 'center',
              gap: '3.5px',
              minWidth: '34px',
              minHeight: '34px',
              cursor: 'pointer',
            }}
          >
            <span style={{ width: '16px', height: '1.8px', background: '#0f172a', borderRadius: '1px' }} />
            <span style={{ width: '12px', height: '1.8px', background: '#0f172a', borderRadius: '1px', alignSelf: 'flex-start' }} />
            <span style={{ width: '16px', height: '1.8px', background: '#0f172a', borderRadius: '1px' }} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <img
              src="/logo.png"
              alt="Ayam Goreng Mitarasa"
              style={{ width: '26px', height: '26px', borderRadius: '4px', objectFit: 'contain' }}
            />
            <span class="brand-title" style={{ fontSize: '0.9375rem', fontWeight: 700, letterSpacing: '-0.01em', whiteSpace: 'nowrap' }}>
              Ayam Goreng Mitarasa
            </span>
          </div>
        </div>

        {/* Profil Mini, Fullscreen, Printer & Jam Berjalan */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={toggleFullscreenPos}
            title="Mode Layar Penuh (Fokus Kasir & Keranjang)"
            aria-label="Mode Layar Penuh"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '5px 7px',
              borderRadius: '6px',
              border: '1px solid #e2e8f0',
              background: '#ffffff',
              color: '#334155',
              cursor: 'pointer',
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 3 21 3 21 9" />
              <polyline points="9 21 3 21 3 15" />
              <line x1="21" y1="3" x2="14" y2="10" />
              <line x1="3" y1="21" x2="10" y2="14" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => klikTombolPrinter()}
            disabled={printerMenghubungkanSignal.value}
            title={
              printerTerhubungSignal.value
                ? `Terhubung dengan: ${printerTerhubungSignal.value.nama}`
                : labelPrinter()
            }
            aria-label="Status & Koneksi Printer Struk Bluetooth"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '4px 8px',
              borderRadius: '6px',
              border: `1px solid ${gayaPrinter().border}`,
              background: gayaPrinter().bg,
              color: gayaPrinter().color,
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <IconPrinter size={14} />
            <span class="hidden sm:inline">{labelPrinter()}</span>
          </button>
          <div
            class="tabular-nums"
            style={{
              fontSize: '0.75rem',
              fontWeight: 700,
              color: '#334155',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              padding: '4px 8px',
              borderRadius: '6px',
              letterSpacing: '0.02em',
            }}
          >
            {waktuSekarang}
          </div>
          {/* Mini Avatar Pill -> buka Pilih Kasir Bertugas */}
          <button
            type="button"
            onClick={() => setIsPilihKasirOpen(true)}
            title="Buka Profil Akun"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '3px 8px 3px 4px',
              borderRadius: '20px',
              border: '1px solid #e2e8f0',
              background: '#f8fafc',
              cursor: 'pointer',
              minWidth: 'auto',
              minHeight: 'auto',
            }}
          >
            {session?.foto ? (
              <img
                src={session.foto}
                alt={session.nama || 'Akun'}
                style={{ width: '22px', height: '22px', borderRadius: '50%', objectFit: 'cover' }}
              />
            ) : (
              <div
                style={{
                  width: '22px',
                  height: '22px',
                  borderRadius: '50%',
                  background: '#0f172a',
                  color: '#ffffff',
                  fontSize: '0.625rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                }}
              >
                {session?.nama?.slice(0, 1).toUpperCase() || 'U'}
              </div>
            )}
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                color: '#0f172a',
                maxWidth: '70px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {getNamaKasirAktif()}
            </span>
          </button>
        </div>
      </header>
      )}

      {isFullscreenPos && (
        <button
          type="button"
          onClick={toggleFullscreenPos}
          title="Keluar Mode Layar Penuh"
          style={{
            position: 'fixed',
            bottom: '16px',
            left: '16px',
            zIndex: 60,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 12px',
            borderRadius: '9999px',
            border: '1px solid #cbd5e1',
            background: 'rgba(15, 23, 42, 0.85)',
            color: '#ffffff',
            fontSize: '0.75rem',
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: '0 4px 12px rgba(0,0,0,0.18)',
          }}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="4 14 10 14 10 20" />
            <polyline points="20 10 14 10 14 4" />
            <line x1="14" y1="10" x2="21" y2="3" />
            <line x1="3" y1="21" x2="10" y2="14" />
          </svg>
          <span>Keluar Layar Penuh</span>
        </button>
      )}

      {/* ── Side Menu Drawer ────────────────────────────────── */}
      <SideMenu
        isOpen={isSideMenuOpen}
        onClose={() => setIsSideMenuOpen(false)}
        currentRoute={route}
      />

      <ModalPilihKasir
        isOpen={isPilihKasirOpen}
        onClose={() => setIsPilihKasirOpen(false)}
      />

      {/* ── Konten Halaman + Desktop Sidebar ────────────────── */}
      <div class="app-body">
        <aside class={isDesktopSidebarHidden || isFullscreenPos ? 'desktop-sidebar hidden-desktop' : 'desktop-sidebar'}>
          <div style={{ padding: '14px 10px', flex: 1 }}>
            <div style={{ marginBottom: '18px' }}>
              <span
                style={{
                  fontSize: '0.6875rem',
                  fontWeight: 700,
                  color: '#94a3b8',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  padding: '0 10px',
                  display: 'block',
                  marginBottom: '6px',
                }}
              >
                Operasional
              </span>
              {[
                { hash: '#/kasir', label: 'Kasir (POS)', ikon: IconKasir },
                { hash: '#/riwayat', label: 'Riwayat Transaksi', ikon: IconRiwayat },
                { hash: '#/uang-awal', label: 'Uang Awal Toko', ikon: IconUangAwal },
                { hash: '#/pengeluaran', label: 'Pengeluaran Toko', ikon: IconRiwayat },
                { hash: '#/kerugian', label: 'Kerugian Produk', ikon: IconRiwayat },
                { hash: '#/laporan', label: 'Laporan Penjualan', ikon: IconLaporan },
              ].map((item) => {
                const aktif = baseRoute === item.hash || (item.hash === '#/uang-awal' && baseRoute === '#/shift');
                const IkonItem = item.ikon;
                return (
                  <a
                    key={item.hash}
                    href={item.hash}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      marginBottom: '2px',
                      fontSize: '0.8125rem',
                      fontWeight: aktif ? 700 : 500,
                      color: aktif ? '#0f172a' : '#475569',
                      background: aktif ? '#f1f5f9' : 'transparent',
                      textDecoration: 'none',
                    }}
                  >
                    <IkonItem size={17} strokeWidth={aktif ? 2.1 : 1.75} />
                    <span>{item.label}</span>
                  </a>
                );
              })}
            </div>

            {(session?.roleOriginal?.toLowerCase().includes('admin') ||
              session?.roleOriginal?.toLowerCase().includes('owner') ||
              session?.peran === 'owner') && (
              <div>
                <span
                  style={{
                    fontSize: '0.6875rem',
                    fontWeight: 700,
                    color: '#94a3b8',
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    padding: '0 10px',
                    display: 'block',
                    marginBottom: '6px',
                  }}
                >
                  ADMIN
                </span>
                {[
                  { hash: '#/laporan-admin', label: 'Laporan (Admin)' },
                  { hash: '#/riwayat-admin', label: 'Riwayat Transaksi (Admin)' },
                  { hash: '#/pengeluaran-admin', label: 'Pengeluaran (Admin)' },
                  { hash: '#/produk', label: 'Katalog Menu & Kategori' },
                  { hash: '#/outlet', label: 'Lokasi & Cabang Toko' },
                  { hash: '#/harga-outlet', label: 'Atur Menu & Harga per Toko' },
                  { hash: '#/metode-pembayaran', label: 'Atur Metode Pembayaran' },
                  { hash: '#/struk', label: 'Format Struk & Printer' },
                ].map((item) => {
                  const aktif = baseRoute === item.hash;
                  return (
                    <a
                      key={item.hash}
                      href={item.hash}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        marginBottom: '2px',
                        fontSize: '0.8125rem',
                        fontWeight: aktif ? 700 : 500,
                        color: aktif ? '#0f172a' : '#475569',
                        background: aktif ? '#f1f5f9' : 'transparent',
                        textDecoration: 'none',
                      }}
                    >
                      <span>{item.label}</span>
                    </a>
                  );
                })}
              </div>
            )}
          </div>

          <div style={{ padding: '12px 10px', borderTop: '1px solid #f1f5f9' }}>
            <button
              type="button"
              onClick={() => {
                if (confirm('Keluar dari sesi kasir saat ini?')) {
                  hapusSesi();
                  window.location.hash = '#/login';
                }
              }}
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: '8px',
                border: '1px solid #fecaca',
                background: '#ffffff',
                color: '#b91c1c',
                fontSize: '0.8125rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Keluar dari Sesi
            </button>
          </div>
        </aside>

        <main class="page">
          {renderRoute()}
        </main>
      </div>

      {/* ── Bottom Nav Bar (Operasional Kasir: Kasir, Riwayat, Shift, Laporan) ── */}
      <nav
        class="bottom-nav"
        style={{
          height: '56px',
          minHeight: '56px',
          background: '#ffffff',
          borderTop: '1px solid #e2e8f0',
          display: 'flex',
          alignItems: 'stretch',
        }}
      >
        {TABS.map(({ hash, label, ikon: IkonKomponen }) => {
          const active = baseRoute === hash;
          return (
            <a
              key={hash}
              href={hash}
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textDecoration: 'none',
                position: 'relative',
                color: active ? '#0f172a' : '#64748b',
                background: 'transparent',
                gap: '2px',
                padding: '4px 0',
                transition: 'color 0.12s ease',
              }}
            >
              <IkonKomponen size={19} strokeWidth={active ? 2.1 : 1.75} />
              <span
                style={{
                  fontSize: '0.6875rem',
                  fontWeight: active ? 700 : 500,
                  letterSpacing: active ? '-0.01em' : '0',
                }}
              >
                {label}
              </span>

              {/* Active Indicator Top Pill */}
              {active && (
                <span
                  style={{
                    position: 'absolute',
                    top: 0,
                    width: '28px',
                    height: '2.5px',
                    borderRadius: '0 0 2px 2px',
                    background: '#0f172a',
                  }}
                />
              )}
            </a>
          );
        })}
      </nav>
    </>
  );
}
