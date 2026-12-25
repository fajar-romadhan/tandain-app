import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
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
  steps?: TourStep[];
  ariaLabel?: string;
}

export const FgOnboardingTour: React.FC<FgOnboardingTourProps> = ({
  isOpen,
  onComplete,
  onSkip,
  onOpenSettings,
  onOpenNewProject,
  steps,
  ariaLabel = 'Tur Interaktif Dashboard Tandain',
}) => {
  const activeSteps = steps && steps.length > 0 ? steps : TOUR_STEPS;
  const [stepIndex, setStepIndex] = useState(0);
  const [direction, setDirection] = useState<'next' | 'prev'>('next');
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1024,
    h: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));

  const currentStep = activeSteps[stepIndex] || activeSteps[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === activeSteps.length - 1;
  const isMobile = viewport.w < 640;

  const goToStep = useCallback((nextIdx: number) => {
    setStepIndex((curr) => {
      setDirection(nextIdx >= curr ? 'next' : 'prev');
      return Math.max(0, Math.min(activeSteps.length - 1, nextIdx));
    });
  }, [activeSteps.length]);

  useEffect(() => {
    if (isOpen) {
      setDirection('next');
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
    // Standar UX 2026: buffer nyaman 8–10px mengelilingi tombol target (tidak mepet)
    const pad = 9;
    setRect({
      top: Math.max(6, r.top - pad),
      left: Math.max(6, r.left - pad),
      width: Math.min(window.innerWidth - 12, r.width + pad * 2),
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

    const t1 = setTimeout(measureTarget, 70);
    const t2 = setTimeout(measureTarget, 340);
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSkip();
      if (e.key === 'ArrowRight' && stepIndex < activeSteps.length - 1) {
        goToStep(stepIndex + 1);
      }
      if (e.key === 'ArrowLeft' && stepIndex > 0) {
        goToStep(stepIndex - 1);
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
  }, [isOpen, stepIndex, activeSteps.length, currentStep.targetSelector, measureTarget, onSkip, goToStep]);

  if (!isOpen) return null;

  const progressPct = Math.round(((stepIndex + 1) / activeSteps.length) * 100);

  const getPopoverStyle = (): React.CSSProperties => {
    if (isMobile) {
      return {
        position: 'fixed',
        left: '12px',
        right: '12px',
        bottom: 'max(14px, env(safe-area-inset-bottom))',
        maxHeight: '64dvh',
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

    const cardWidth = Math.min(440, viewport.w - 32);
    const spaceBelow = viewport.h - (rect.top + rect.height);
    const showBelow = spaceBelow >= 290 || rect.top < 260;
    const rawLeft = rect.left + rect.width / 2 - cardWidth / 2;
    const clampedLeft = Math.max(16, Math.min(viewport.w - cardWidth - 16, rawLeft));

    if (showBelow) {
      return {
        position: 'fixed',
        top: `${Math.min(viewport.h - 290, rect.top + rect.height + 16)}px`,
        left: `${clampedLeft}px`,
        width: `${cardWidth}px`,
      };
    }

    return {
      position: 'fixed',
      bottom: `${Math.max(16, viewport.h - rect.top + 16)}px`,
      left: `${clampedLeft}px`,
      width: `${cardWidth}px`,
    };
  };

  const cardAnimClass = isMobile
    ? 'tour-popover-card-mobile'
    : !rect
    ? 'tour-popover-card-center'
    : 'tour-popover-card';

  const tourContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 3000,
        pointerEvents: 'auto',
      }}
    >
      {/* Dimmed backdrop when centered welcome card is active */}
      {!rect && (
        <div
          onClick={onSkip}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(10, 12, 18, 0.66)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            animation: 'tourBackdropFade 0.24s ease-out',
          }}
        />
      )}

      {/* Smooth Spring Spotlight Ring ala Dicoding + Pulsing Beacon */}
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
            className="tour-spotlight-ring"
            style={{
              position: 'fixed',
              top: `${rect.top}px`,
              left: `${rect.left}px`,
              width: `${rect.width}px`,
              height: `${rect.height}px`,
              borderRadius: '16px',
              pointerEvents: 'none',
            }}
          />
        </>
      )}

      {/* Liquid Glass Interactive Guide Card */}
      <div
        className={cardAnimClass}
        style={{
          ...getPopoverStyle(),
          backgroundColor: 'rgba(255, 255, 255, 0.96)',
          backdropFilter: 'blur(20px) saturate(160%)',
          WebkitBackdropFilter: 'blur(20px) saturate(160%)',
          borderRadius: '22px',
          padding: isMobile ? '18px' : '22px',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
          border: '1px solid rgba(255, 255, 255, 0.65)',
          zIndex: 3002,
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
            title="Lewati tur (Esc)"
          >
            <X size={16} />
          </button>
        </div>

        {/* Shimmer Progress Bar + Clickable Step Dots */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
          <div style={{ flex: 1, height: '6px', borderRadius: '9999px', backgroundColor: '#ECECF0', overflow: 'hidden' }}>
            <div
              className="tour-progress-fill"
              style={{
                width: `${progressPct}%`,
                height: '100%',
                borderRadius: '9999px',
              }}
            />
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            {activeSteps.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => goToStep(idx)}
                aria-label={`Lompat ke langkah ${idx + 1}`}
                style={{
                  width: idx === stepIndex ? '16px' : '6px',
                  height: '6px',
                  borderRadius: '9999px',
                  backgroundColor:
                    idx === stepIndex ? '#0071E3' : idx < stepIndex ? '#93C5FD' : '#D1D1D6',
                  transition: 'all 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
                  padding: 0,
                }}
              />
            ))}
          </div>
        </div>

        {/* Directional Animated Step Body */}
        <div
          key={currentStep.id}
          className={direction === 'next' ? 'tour-step-next' : 'tour-step-prev'}
        >
          <h3 style={{ fontSize: '17.5px', fontWeight: 800, color: '#1D1D1F', marginBottom: '8px', lineHeight: 1.3 }}>
            {currentStep.title}
          </h3>
          <p style={{ fontSize: '13.5px', color: '#4B5563', lineHeight: 1.55, marginBottom: '12px' }}>
            {currentStep.description}
          </p>

          {/* Saran Pemakaian Maksimal Box */}
          <div
            className="tour-tip-box"
            style={{
              padding: '10px 12px',
              borderRadius: '13px',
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
              onClick={() => goToStep(stepIndex - 1)}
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
              onClick={() => goToStep(stepIndex + 1)}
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

  return typeof document !== 'undefined' ? createPortal(tourContent, document.body) : tourContent;
};
