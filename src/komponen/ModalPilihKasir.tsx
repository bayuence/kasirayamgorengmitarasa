import { useState, useEffect } from 'preact/hooks';
import { muatDaftarKaryawan, type KaryawanPresensi } from '../data/presensi.js';
import { getNamaKasirAktif, setKasirAktif, sessionSignal } from '../state/sesi.js';

interface ModalPilihKasirProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ModalPilihKasir({ isOpen, onClose }: ModalPilihKasirProps) {
  const [daftar, setDaftar] = useState<KaryawanPresensi[]>([]);
  const [loading, setLoading] = useState(false);
  const [cari, setCari] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    muatDaftarKaryawan()
      .then((list) => {
        const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name, 'id'));
        setDaftar(sorted);
      })
      .finally(() => setLoading(false));
  }, [isOpen]);

  if (!isOpen) return null;

  const kasirAktif = getNamaKasirAktif();
  const loginNama = sessionSignal.value?.nama || '';
  const tersaring = daftar.filter((k) =>
    !cari.trim() || k.name.toLowerCase().includes(cari.toLowerCase().trim())
  );

  const handlePilih = (nama: string) => {
    setKasirAktif(nama);
    onClose();
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 120,
        background: 'rgba(15, 23, 42, 0.45)',
        backdropFilter: 'blur(2px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '380px',
          maxHeight: '80vh',
          background: '#ffffff',
          borderRadius: '18px',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 20px 40px rgba(15, 23, 42, 0.2)',
        }}
      >
        <div style={{ padding: '14px 16px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ fontSize: '0.9375rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
              Pilih Kasir Bertugas
            </h3>
            <p style={{ fontSize: '0.75rem', color: '#64748b', margin: '2px 0 0' }}>
              Aktif sekarang: <strong style={{ color: '#0f172a' }}>{kasirAktif}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '9999px',
              border: 'none',
              background: '#f1f5f9',
              color: '#475569',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        <div style={{ padding: '10px 14px', borderBottom: '1px solid #f1f5f9' }}>
          <input
            type="search"
            placeholder="Cari nama karyawan (A-Z)..."
            value={cari}
            onInput={(e) => setCari((e.target as HTMLInputElement).value)}
            style={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: '10px',
              border: '1px solid #e2e8f0',
              background: '#f8fafc',
              fontSize: '0.8125rem',
            }}
          />
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '8px 10px' }}>
          {loginNama && (
            <button
              type="button"
              onClick={() => handlePilih(loginNama)}
              style={{
                width: '100%',
                textAlign: 'left',
                padding: '10px 12px',
                borderRadius: '10px',
                border: kasirAktif === loginNama ? '1.5px solid #0f172a' : '1px solid #e2e8f0',
                background: kasirAktif === loginNama ? '#f8fafc' : '#ffffff',
                marginBottom: '6px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                cursor: 'pointer',
              }}
            >
              <div>
                <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#0f172a' }}>{loginNama}</div>
                <div style={{ fontSize: '0.6875rem', color: '#64748b' }}>Default (Akun Login)</div>
              </div>
              {kasirAktif === loginNama && (
                <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#16a34a' }}>✓ Aktif</span>
              )}
            </button>
          )}

          {loading ? (
            <div style={{ textAlign: 'center', padding: '20px', fontSize: '0.8125rem', color: '#94a3b8' }}>
              Memuat daftar karyawan...
            </div>
          ) : tersaring.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '20px', fontSize: '0.8125rem', color: '#94a3b8' }}>
              Karyawan tidak ditemukan
            </div>
          ) : (
            tersaring
              .filter((k) => k.name.toLowerCase() !== loginNama.toLowerCase())
              .map((k) => {
                const aktif = kasirAktif === k.name;
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => handlePilih(k.name)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: aktif ? '1.5px solid #0f172a' : '1px solid #f1f5f9',
                      background: aktif ? '#f8fafc' : '#ffffff',
                      marginBottom: '4px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#0f172a' }}>{k.name}</div>
                      <div style={{ fontSize: '0.6875rem', color: '#94a3b8' }}>{k.role || 'Karyawan'}</div>
                    </div>
                    {aktif && (
                      <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#16a34a' }}>✓ Aktif</span>
                    )}
                  </button>
                );
              })
          )}
        </div>
      </div>
    </div>
  );
}
