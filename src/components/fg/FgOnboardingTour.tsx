import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Lightbulb,
  CheckCircle2,
  Sliders,
  Plus,
} from 'lucide-react';

export interface TourStep {
  id: string;
  targetSelector?: string;
  badge: string;
  title: string;
  description: string;
  proTip: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    badge: 'SELAMAT DATANG DI TANDAIN',
    title: 'Tur Singkat Operasional Studio (1 Menit)',
    description:
      'Kami akan tunjukkan langsung bagian penting di dashboard ini agar Anda bisa kirim galeri pilih foto ke klien dan sortir file RAW otomatis tanpa ribet.',
    proTip:
      'Ikuti 6 langkah singkat berikut — Anda juga bisa mengulang tur ini kapan saja lewat tombol "Tur Singkat" di dashboard.',
  },
  {
    id: 'new-project',
    targetSelector: '[data-tour="btn-new-project"]',
    badge: 'LANGKAH 1 · BUAT GALERI',
    title: 'Buat Project Galeri Klien (+ Project Baru)',
    description:
      'Klik tombol ini untuk membuat link galeri pilih foto. Anda bisa atur jatah kuota foto, kode PIN keamanan, masa aktif, hingga Watermark Nama Studio + Nama File.',
    proTip:
      'Upload foto JPG pratinjau ringan (lebar ~1200–1600px) ke Google Drive agar klien lancar membuka ratusan foto di HP, sementara file RAW asli tetap aman di laptop Anda.',
  },
  {
    id: 'drive-root',
    targetSelector: '[data-tour="btn-drive-root"]',
    badge: 'LANGKAH 2 · TANPA SALIN LINK',
    title: 'Hubungkan 1 Folder Induk Google Drive',
    description:
      'Tempel link 1 folder induk Google Drive Anda sekali saja (misal folder TANDAIN_KLIEN). Setiap kali Anda upload folder klien baru di dalamnya, tinggal 1 klik pilih ala File Explorer.',
    proTip:
      'Setel folder induk ke "Siapa saja yang memiliki link", lalu cabut akses publik folder klien tertentu setelah proyeknya selesai & lunas.',
  },
  {
    id: 'finder-folders',
    targetSelector: '[data-tour="finder-folders"]',
    badge: 'LANGKAH 3 · MERAPIKAN JOB',
    title: 'Susun Folder Kategori Job ala Finder',
    description:
      'Buat folder kategori (Wedding, Wisuda, Prewedding, atau kustom), ganti nama folder, urutkan proyek, dan pindahkan proyek lewat Drag & Drop di laptop atau dropdown 1-klik di HP.',
    proTip:
      'Pisahkan proyek berdasarkan jenis acara atau bulan (mis. "Wedding Mei") agar tim editor tidak bingung saat menangani banyak klien bersamaan.',
  },
  {
    id: 'live-sync',
    targetSelector: '[data-tour="live-sync-badge"]',
    badge: 'LANGKAH 4 · PANTAU OTOMATIS',
    title: 'Pantau Pilihan Klien Secara Real-Time (Live Sync)',
    description:
      'Begitu pengantin/klien nge-love foto di HP (lewat Grid, Mode Swipe, atau Bandingkan 2 Foto), jumlah pilihan & status ("Lagi milih" → "Udah kirim") otomatis ter-update di dashboard.',
    proTip:
      'Aktifkan Watermark Nama File selama klien masih memilih. Setelah klien selesai & melunasi tagihan, Anda bisa matikan Watermark jika ingin membuka tombol Unduh HD.',
  },
  {
    id: 'raw-wa',
    targetSelector: '[data-tour="btn-raw-wa"]',
    badge: 'LANGKAH 5 · AMBIL RAW OTOMATIS',
    title: 'Sortir & Salin RAW dari Chat WA (Gratis & Bisa Offline)',
    description:
      'Punya klien yang kirim daftar nomor foto berantakan lewat chat WA? Tempel langsung di sini untuk otomatis menyalin file RAW ke folder baru (di Chrome/Edge laptop) atau salin Filter Lightroom 1-Baris (bisa di HP).',
    proTip:
      'Buka alat ini sekali di Chrome/Edge laptop lalu klik "Pasang ke Laptop" — setelah itu alat tetap bisa berjalan 100% tanpa internet di lokasi pemotretan.',
  },
  {
    id: 'settings',
    targetSelector: '[data-tour="btn-settings"]',
    badge: 'LANGKAH TERAKHIR · BRANDING STUDIO',
    title: 'Lengkapi Nama Studio & Nomor WA Konfirmasi',
    description:
      'Atur Nama Studio (otomatis tampil di Watermark & judul galeri klien), warna aksen tombol, serta nomor WhatsApp tujuan saat klien selesai mengirim pilihan.',
    proTip:
      'Lengkapi Pengaturan Studio terlebih dahulu sebelum membuat proyek pertama agar setiap galeri klien langsung tampil profesional atas nama studio Anda.',
  },
];

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface FgOnboardingTourProps {
  isOpen: boolean;
  onComplete: () => void;
  onSkip: () => void;
  onOpenSettings?: () => void;
  onOpenNewProject?: () => void;
}

export const FgOnboardingTour: React.FC<FgOnboardingTourProps> = ({
  isOpen,
  onComplete,
  onSkip,
  onOpenSettings,
  onOpenNewProject,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1024,
    h: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));

  const currentStep = TOUR_STEPS[stepIndex] || TOUR_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;
  const isMobile = viewport.w < 640;

  // Reset step index whenever opened
  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
    }
  }, [isOpen]);

  const measureTarget = useCallback(() => {
    if (typeof window === 'undefined') return;
    setViewport({ w: window.innerWidth, h: window.innerHeight });

    if (!currentStep.targetSelector) {
      setRect(null);
      return;
    }
    const el = document.querySelector(currentStep.targetSelector) as HTMLElement | null;
    if (!el) {
      setRect(null);
      return;
    }

    const r = el.getBoundingClientRect();
    const pad = 6;
    setRect({
      top: Math.max(4, r.top - pad),
      left: Math.max(4, r.left - pad),
      width: Math.min(window.innerWidth - 8, r.width + pad * 2),
      height: r.height + pad * 2,
    });
  }, [currentStep.targetSelector]);

  useEffect(() => {
    if (!isOpen) return;

    if (currentStep.targetSelector) {
      const el = document.querySelector(currentStep.targetSelector) as HTMLElement | null;
      if (el) {
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        } catch {
          // ignore
        }
      }
    }

    const t1 = setTimeout(measureTarget, 80);
    const t2 = setTimeout(measureTarget, 340);
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSkip();
      if (e.key === 'ArrowRight') {
        if (stepIndex < TOUR_STEPS.length - 1) setStepIndex((i) => i + 1);
      }
      if (e.key === 'ArrowLeft') {
        if (stepIndex > 0) setStepIndex((i) => i - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, stepIndex, currentStep.targetSelector, measureTarget, onSkip]);

  if (!isOpen) return null;

  const progressPct = Math.round(((stepIndex + 1) / TOUR_STEPS.length) * 100);

  // Compute popover card position cleanly (Desktop near spotlight; Mobile docked bottom sheet)
  const getPopoverStyle = (): React.CSSProperties => {
    if (isMobile) {
      return {
        position: 'fixed',
        left: '12px',
        right: '12px',
        bottom: 'max(14px, env(safe-area-inset-bottom))',
        maxHeight: '62dvh',
        overflowY: 'auto',
      };
    }

    if (!rect) {
      return {
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: 'min(480px, calc(100vw - 32px))',
      };
    }

    const cardWidth = Math.min(430, viewport.w - 32);
    const spaceBelow = viewport.h - (rect.top + rect.height);
    const showBelow = spaceBelow >= 270 || rect.top < 250;
    const rawLeft = rect.left + rect.width / 2 - cardWidth / 2;
    const clampedLeft = Math.max(16, Math.min(viewport.w - cardWidth - 16, rawLeft));

    if (showBelow) {
      return {
        position: 'fixed',
        top: `${Math.min(viewport.h - 260, rect.top + rect.height + 14)}px`,
        left: `${clampedLeft}px`,
        width: `${cardWidth}px`,
      };
    }

    return {
      position: 'fixed',
      bottom: `${Math.max(16, viewport.h - rect.top + 14)}px`,
      left: `${clampedLeft}px`,
      width: `${cardWidth}px`,
    };
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tur Interaktif Dashboard Tandain"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 3000,
        pointerEvents: 'auto',
      }}
    >
      {/* Dimmed backdrop (ketika tanpa spotlight target, tampilkan layar gelap penuh) */}
      {!rect && (
        <div
          onClick={onSkip}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(10, 12, 18, 0.68)',
            backdropFilter: 'blur(3px)',
            WebkitBackdropFilter: 'blur(3px)',
          }}
        />
      )}

      {/* Spotlight Cutout Ring ala Dicoding */}
      {rect && (
        <>
          <div
            onClick={onSkip}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'transparent',
            }}
          />
          <div
            style={{
              position: 'fixed',
              top: `${rect.top}px`,
              left: `${rect.left}px`,
              width: `${rect.width}px`,
              height: `${rect.height}px`,
              borderRadius: '14px',
              boxShadow: '0 0 0 9999px rgba(10, 12, 18, 0.68), 0 0 0 3px #0A84FF, 0 0 24px rgba(10, 132, 255, 0.55)',
              pointerEvents: 'none',
              transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
        </>
      )}

      {/* Interactive Guide Card */}
      <div
        style={{
          ...getPopoverStyle(),
          backgroundColor: '#FFFFFF',
          borderRadius: '20px',
          padding: isMobile ? '18px' : '22px',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.32)',
          border: '1px solid rgba(0, 0, 0, 0.08)',
          zIndex: 3002,
          animation: 'scaleUp 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {/* Top Header: Badge + Close */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '10.5px',
              fontWeight: 800,
              letterSpacing: '0.7px',
              color: '#0071E3',
              backgroundColor: 'rgba(0, 113, 227, 0.1)',
              padding: '4px 10px',
              borderRadius: '9999px',
            }}
          >
            <Sparkles size={12} /> {currentStep.badge}
          </span>

          <button
            type="button"
            onClick={onSkip}
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              backgroundColor: '#F2F2F7',
              color: '#6E6E73',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
            aria-label="Lewati tur"
            title="Lewati tur"
          >
            <X size={16} />
          </button>
        </div>

        {/* Progress Bar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
          <div style={{ flex: 1, height: '5px', borderRadius: '9999px', backgroundColor: '#F2F2F7', overflow: 'hidden' }}>
            <div
              style={{
                width: `${progressPct}%`,
                height: '100%',
                backgroundColor: '#0071E3',
                transition: 'width 0.25s ease',
              }}
            />
          </div>
          <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#86868B', whiteSpace: 'nowrap' }}>
            {stepIndex + 1} / {TOUR_STEPS.length}
          </span>
        </div>

        {/* Title & Description */}
        <h3 style={{ fontSize: '17px', fontWeight: 800, color: '#1D1D1F', marginBottom: '8px', lineHeight: 1.3 }}>
          {currentStep.title}
        </h3>
        <p style={{ fontSize: '13.5px', color: '#4B5563', lineHeight: 1.55, marginBottom: '12px' }}>
          {currentStep.description}
        </p>

        {/* Saran Pemakaian Maksimal Box */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: '12px',
            backgroundColor: '#FFFBEB',
            border: '1px solid #FDE68A',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '8px',
            marginBottom: '16px',
          }}
        >
          <Lightbulb size={16} color="#D97706" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div style={{ fontSize: '12px', color: '#78350F', lineHeight: 1.5 }}>
            <b style={{ color: '#92400E' }}>Saran Pemakaian Maksimal:</b> {currentStep.proTip}
          </div>
        </div>

        {/* Final Step Quick Actions */}
        {isLast && (onOpenSettings || onOpenNewProject) && (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
            {onOpenSettings && (
              <button
                type="button"
                onClick={() => {
                  onComplete();
                  onOpenSettings();
                }}
                className="pill-btn pill-btn-secondary"
                style={{ flex: '1 1 150px', height: '42px', fontSize: '12.5px', fontWeight: 700 }}
              >
                <Sliders size={14} /> Isi Profil Studio
              </button>
            )}
            {onOpenNewProject && (
              <button
                type="button"
                onClick={() => {
                  onComplete();
                  onOpenNewProject();
                }}
                className="pill-btn pill-btn-heart"
                style={{ flex: '1 1 150px', height: '42px', fontSize: '12.5px', fontWeight: 700 }}
              >
                <Plus size={14} /> Buat Project Pertama
              </button>
            )}
          </div>
        )}

        {/* Footer Controls */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          {isFirst ? (
            <button
              type="button"
              onClick={onSkip}
              className="pill-btn pill-btn-ghost"
              style={{ height: '42px', fontSize: '13px', padding: '0 12px' }}
            >
              Lewati Dulu
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              className="pill-btn pill-btn-secondary"
              style={{ height: '42px', fontSize: '13px', padding: '0 14px', gap: '5px' }}
            >
              <ArrowLeft size={15} /> Kembali
            </button>
          )}

          {isLast ? (
            <button
              type="button"
              onClick={onComplete}
              className="pill-btn pill-btn-blue"
              style={{ height: '42px', fontSize: '13.5px', fontWeight: 700, padding: '0 18px', gap: '6px' }}
            >
              <CheckCircle2 size={16} /> Selesai &amp; Mulai
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
              className="pill-btn pill-btn-blue"
              style={{ height: '42px', fontSize: '13.5px', fontWeight: 700, padding: '0 18px', gap: '6px' }}
            >
              {isFirst ? 'Mulai Tur' : 'Lanjut'} <ArrowRight size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
