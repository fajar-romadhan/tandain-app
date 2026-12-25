import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Heart,
  Search,
  SlidersHorizontal,
  Layers,
  Lock,
  ArrowLeft,
  ArrowRight,
  ShieldAlert,
  ShieldCheck,
  Download,
  Loader2,
  Columns2,
  X,
  Eye,
  MessageCircle,
} from 'lucide-react';
import { ClientLightbox } from './ClientLightbox';
import { ClientSwipeMode } from './ClientSwipeMode';
import { ClientReviewModal } from './ClientReviewModal';
import { ClientCompareModal } from './ClientCompareModal';
import { StatusBadge } from '../StatusBadge';
import type { Project, StudioProfile, Photo } from '../../types';
import type { CloudWriteResult } from '../../services/supabase';
import { getDeviceId } from '../../services/storage';
import { downloadPhotoHd } from '../../services/photoDownload';
import { PhotoWatermark } from '../common/PhotoWatermark';
import { normalizeWhatsappNumber } from '../../utils/waTemplate';

interface ClientGalleryProps {
  project: Project;
  studio: StudioProfile;
  onUpdateSelections: (fileNames: string[]) => void;
  onSubmitFinal: () => Promise<CloudWriteResult>;
  onTakeover?: () => void;
  isOwnerPreview?: boolean;
  onBackFromPreview?: () => void;
  backFromPreviewLabel?: string;
  onBackToDashboard?: () => void;
}

export const ClientGallery: React.FC<ClientGalleryProps> = ({
  project,
  studio,
  onUpdateSelections,
  onSubmitFinal,
  onTakeover,
  isOwnerPreview = false,
  onBackFromPreview,
  backFromPreviewLabel = 'Kembali ke Detail Project',
  onBackToDashboard,
}) => {
  // View states
  const [filterMode, setFilterMode] = useState<'all' | 'selected'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [gridColumns, setGridColumns] = useState<2 | 3 | 4>(() => {
    if (typeof window !== 'undefined') {
      if (window.innerWidth >= 1024) return 4;
      if (window.innerWidth >= 640) return 3;
    }
    return 2;
  });
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [isSwipeMode, setIsSwipeMode] = useState(false);
  const [swipeInitialIndex, setSwipeInitialIndex] = useState<number>(0);
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [isCompareSelecting, setIsCompareSelecting] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [comparePair, setComparePair] = useState<[number, number] | null>(null);
  const [burstPhotoId, setBurstPhotoId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadToast, setDownloadToast] = useState<string | null>(null);
  const [showTakeoverConfirm, setShowTakeoverConfirm] = useState(false);
  const deviceId = getDeviceId();
  const isCurrentDeviceSelector = !project.activeSelectorDeviceId || project.activeSelectorDeviceId === deviceId;
  const activeStudioName = project.studioName || studio.studioName || 'Studio Fotografi';
  const studioAccent = project.accentColor || studio.accentColor || '#1D1D1F';
  const photographerWa = normalizeWhatsappNumber(project.studioWhatsapp || studio.whatsapp || '');

  const handleDownloadPhoto = async (photo: Photo) => {
    if (project.hasWatermark) return;
    if (!photo || downloadingId) return;
    setDownloadingId(photo.id);
    setDownloadToast(`Mengunduh ${photo.name} HD...`);
    try {
      await downloadPhotoHd(photo);
      setDownloadToast(`✓ Berhasil mengunduh ${photo.name} (HD)!`);
      setTimeout(() => setDownloadToast(null), 3000);
    } catch (_e) {
      setDownloadToast(`Membuka unduhan ${photo.name}...`);
      setTimeout(() => setDownloadToast(null), 2500);
    } finally {
      setDownloadingId(null);
    }
  };

  // Dynamic document title for client
  useEffect(() => {
    document.title = `Silahkan Tandain yaa! — Galeri ${project.clientName} 📸✨`;
    return () => {
      document.title = 'Silahkan Tandain yaa! 📸✨';
    };
  }, [project.clientName]);

  // Real-time lock & watermark toast notification for client
  const prevLockedRef = useRef(project.locked);
  const prevWmRef = useRef(project.hasWatermark);

  useEffect(() => {
    if (prevLockedRef.current !== project.locked) {
      if (!project.locked) {
        setDownloadToast('🎉 Fotografer membuka kunci galeri! Kamu bisa mengubah foto pilihan.');
      } else {
        setDownloadToast('🔒 Galeri telah dikunci oleh fotografer.');
      }
      setTimeout(() => setDownloadToast(null), 3800);
      prevLockedRef.current = project.locked;
    }
  }, [project.locked]);

  useEffect(() => {
    if (prevWmRef.current !== project.hasWatermark) {
      setDownloadToast(
        project.hasWatermark
          ? '🛡️ Watermark foto diperbarui (Aktif)'
          : '🛡️ Watermark dinonaktifkan oleh fotografer (Foto Bersih)'
      );
      setTimeout(() => setDownloadToast(null), 3200);
      prevWmRef.current = project.hasWatermark;
    }
  }, [project.hasWatermark]);

  // Filtered photos
  const displayedPhotos = useMemo(() => {
    let list = project.photos;
    if (filterMode === 'selected') {
      list = list.filter((p) => project.selectedFileNames.includes(p.name));
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((p) => p.name.toLowerCase().includes(q));
    }
    return list;
  }, [project.photos, project.selectedFileNames, filterMode, searchQuery]);

  // Stable multi-column partition (Pinterest-style: eliminates column-count splitting bugs and layout shift)
  const photoColumns = useMemo(() => {
    const count = gridColumns;
    const cols: { photo: Photo; globalIndex: number }[][] = Array.from(
      { length: count },
      () => []
    );
    displayedPhotos.forEach((photo, idx) => {
      cols[idx % count].push({ photo, globalIndex: idx });
    });
    return cols;
  }, [displayedPhotos, gridColumns]);

  // Tapping any photo opens Swipe Mode (or selects slot A/B when Compare picker is active)
  const handlePhotoClick = (index: number) => {
    const clicked = displayedPhotos[index];
    if (!clicked) return;

    if (isCompareSelecting) {
      if (compareIds.includes(clicked.id)) {
        setCompareIds((prev) => prev.filter((id) => id !== clicked.id));
        return;
      }
      if (compareIds.length === 0) {
        setCompareIds([clicked.id]);
        return;
      }
      // Auto-open Compare immediately on the 2nd photo tap (zero extra 3rd tap needed!)
      const idxA = project.photos.findIndex((p) => p.id === compareIds[0]);
      const idxB = project.photos.findIndex((p) => p.id === clicked.id);
      if (idxA >= 0 && idxB >= 0) {
        setComparePair([idxA, idxB]);
        setIsCompareSelecting(false);
        setCompareIds([]);
      }
      return;
    }

    const realIndex = project.photos.findIndex((p) => p.id === clicked.id || p.name === clicked.name);
    setSwipeInitialIndex(realIndex >= 0 ? realIndex : 0);
    setIsSwipeMode(true);
  };

  const handleOpenCompareSelected = () => {
    if (compareIds.length !== 2) return;
    const idxA = project.photos.findIndex((p) => p.id === compareIds[0]);
    const idxB = project.photos.findIndex((p) => p.id === compareIds[1]);
    if (idxA >= 0 && idxB >= 0) {
      setComparePair([idxA, idxB]);
      setIsCompareSelecting(false);
      setCompareIds([]);
    }
  };

  const handleTogglePhoto = (filename: string) => {
    if (project.locked) return;
    if (!isCurrentDeviceSelector) return;

    const isSelected = project.selectedFileNames.includes(filename);

    if (!isSelected) {
      // Check quota (non-blocking toast — safe for WhatsApp WebView)
      if (project.selectedFileNames.length >= project.quota) {
        setDownloadToast(`Kuota ${project.quota} foto sudah penuh! Batalkan salah satu foto dulu ya.`);
        setTimeout(() => setDownloadToast(null), 3200);
        return;
      }
      // Trigger heart animation & haptic
      setBurstPhotoId(filename);
      setTimeout(() => setBurstPhotoId(null), 650);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try { navigator.vibrate([15, 30, 20]); } catch {}
      }
      onUpdateSelections([...project.selectedFileNames, filename]);
    } else {
      onUpdateSelections(project.selectedFileNames.filter((f) => f !== filename));
    }
  };

  const progressPercent = Math.min(100, (project.selectedFileNames.length / project.quota) * 100);

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: 'var(--bg)', paddingBottom: '16px' }}>
      {/* Dedicated Photographer Preview Bar (Clear Back Button on HP & Laptop!) */}
      {isOwnerPreview && (onBackFromPreview || onBackToDashboard) && (
        <div
          style={{
            backgroundColor: '#111827',
            color: '#FFFFFF',
            padding: 'max(10px, env(safe-area-inset-top)) 14px 10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.12)',
          }}
        >
          <button
            type="button"
            onClick={onBackFromPreview || onBackToDashboard}
            style={{
              height: '36px',
              padding: '0 13px',
              borderRadius: '9999px',
              backgroundColor: '#FFFFFF',
              color: '#111827',
              fontSize: '12.5px',
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <ArrowLeft size={15} /> {backFromPreviewLabel}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                fontSize: '11.5px',
                fontWeight: 700,
                color: '#93C5FD',
                backgroundColor: 'rgba(59, 130, 246, 0.18)',
                padding: '4px 10px',
                borderRadius: '9999px',
              }}
            >
              <Eye size={13} /> Mode Preview Fotografer
            </span>
            {onBackFromPreview && onBackToDashboard && backFromPreviewLabel !== 'Kembali ke Dashboard' && (
              <button
                type="button"
                onClick={onBackToDashboard}
                style={{
                  height: '32px',
                  padding: '0 10px',
                  borderRadius: '9999px',
                  backgroundColor: 'rgba(255, 255, 255, 0.12)',
                  color: '#E5E7EB',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                Dashboard
              </button>
            )}
          </div>
        </div>
      )}

      {/* Read-Only / Other Device Warning Banner (With 2-Step Confirmation Poka-Yoke) */}
      {!isCurrentDeviceSelector && !project.locked && (
        <div
          style={{
            backgroundColor: '#FFF4E5',
            borderBottom: '1px solid #FFE0B2',
            padding: '10px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 220px' }}>
            <ShieldAlert size={19} color="#B25E00" style={{ flexShrink: 0 }} />
            <p style={{ fontSize: '13px', color: '#92400E', fontWeight: 600, lineHeight: 1.45 }}>
              {isOwnerPreview
                ? 'Klien lagi milih di HP-nya nih 👀 Kamu di mode lihat saja ya biar nggak ganggu klien.'
                : 'HP lain lagi milih nih 👀 Kamu sekarang di mode lihat saja biar pilihan nggak saling timpa.'}
            </p>
          </div>
          {onTakeover && !isOwnerPreview && (
            <button
              type="button"
              onClick={() => setShowTakeoverConfirm(true)}
              className="pill-btn pill-btn-primary"
              style={{ height: '36px', fontSize: '12.5px', padding: '0 14px', flexShrink: 0 }}
            >
              Ambil Alih
            </button>
          )}
        </div>
      )}

      {/* Top Header */}
      <header
        style={{
          backgroundColor: 'var(--surface)',
          borderBottom: '1px solid var(--border-light)',
          padding: isOwnerPreview ? '12px 16px' : 'max(14px, env(safe-area-inset-top)) 16px 12px',
          position: 'sticky',
          top: 0,
          zIndex: 100,
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div
          style={{
            maxWidth: '1200px',
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          {/* Studio & Project Info */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
              <p style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-secondary)' }}>
                {activeStudioName}
              </p>
              <StatusBadge status={project.status} />
              {project.hasWatermark && (
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    color: '#2E7D32',
                    backgroundColor: '#E8F5E9',
                    padding: '2px 8px',
                    borderRadius: '6px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <ShieldCheck size={12} /> Preview Berwatermark
                </span>
              )}
            </div>
            <h1 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text)' }}>
              {project.clientName}
            </h1>
          </div>

          {/* Quick Actions (Authentic Client View — Back bar is dedicated at top for Preview) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {!isOwnerPreview && photographerWa && (
              <a
                href={`https://wa.me/${photographerWa}?text=${encodeURIComponent(`Halo ${activeStudioName}, saya ${project.clientName} mau tanya soal galeri foto di Tandain ya kak 🙏`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="pill-btn"
                style={{
                  height: '40px',
                  fontSize: '13px',
                  padding: '0 13px',
                  gap: '6px',
                  backgroundColor: 'rgba(37, 211, 102, 0.12)',
                  color: '#15803D',
                  border: '1px solid rgba(37, 211, 102, 0.35)',
                  fontWeight: 700,
                }}
                title={`Chat langsung ke WhatsApp ${activeStudioName}`}
              >
                <MessageCircle size={15} /> Chat Fotografer
              </a>
            )}
            {project.photos.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  setIsCompareSelecting((prev) => {
                    const next = !prev;
                    if (!next) setCompareIds([]);
                    return next;
                  });
                }}
                className="pill-btn"
                style={{
                  height: '40px',
                  fontSize: '13px',
                  padding: '0 14px',
                  gap: '6px',
                  backgroundColor: isCompareSelecting ? '#0A84FF' : 'var(--surface-secondary)',
                  color: isCompareSelecting ? '#FFFFFF' : 'var(--text)',
                  border: `1px solid ${isCompareSelecting ? '#0A84FF' : 'var(--border)'}`,
                  fontWeight: 600,
                }}
                title="Pilih 2 foto untuk dibandingkan berdampingan"
              >
                <Columns2 size={15} /> {isCompareSelecting ? 'Batal Bandingkan' : 'Bandingkan'}
              </button>
            )}

            <button
              onClick={() => setIsSwipeMode(true)}
              className="pill-btn"
              style={{
                height: '40px',
                fontSize: '13px',
                padding: '0 14px',
                gap: '6px',
                backgroundColor: studioAccent !== '#1D1D1F' ? `${studioAccent}12` : 'var(--surface-secondary)',
                color: studioAccent !== '#1D1D1F' ? studioAccent : 'var(--text)',
                border: `1px solid ${studioAccent !== '#1D1D1F' ? `${studioAccent}40` : 'var(--border)'}`,
                fontWeight: 600,
              }}
            >
              <Layers size={15} /> Mode Swipe
            </button>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div
          style={{
            maxWidth: '1200px',
            margin: '14px auto 0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          {/* Search bar */}
          <div
            style={{
              position: 'relative',
              flex: '1 1 200px',
              maxWidth: '360px',
            }}
          >
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: '14px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-tertiary)',
              }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nomor foto (misal 4821)..."
              style={{
                width: '100%',
                height: '40px',
                paddingLeft: '38px',
                paddingRight: '14px',
                borderRadius: '9999px',
                backgroundColor: 'var(--bg)',
                border: '1px solid var(--border)',
                outline: 'none',
                fontSize: '16px',
              }}
            />
          </div>

          {/* Segmented Filter (Semua vs Dipilih) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div
              style={{
                display: 'inline-flex',
                backgroundColor: 'var(--bg)',
                padding: '3px',
                borderRadius: '9999px',
                border: '1px solid var(--border)',
              }}
            >
              <button
                onClick={() => setFilterMode('all')}
                style={{
                  padding: '6px 14px',
                  borderRadius: '9999px',
                  fontSize: '13px',
                  fontWeight: filterMode === 'all' ? 600 : 500,
                  backgroundColor: filterMode === 'all' ? 'var(--surface)' : 'transparent',
                  color: filterMode === 'all' ? 'var(--text)' : 'var(--text-secondary)',
                  boxShadow: filterMode === 'all' ? '0 1px 4px rgba(0,0,0,0.06)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                Semua ({project.photos.length})
              </button>
              <button
                onClick={() => setFilterMode('selected')}
                style={{
                  padding: '6px 14px',
                  borderRadius: '9999px',
                  fontSize: '13px',
                  fontWeight: filterMode === 'selected' ? 600 : 500,
                  backgroundColor: filterMode === 'selected' ? 'var(--surface)' : 'transparent',
                  color: filterMode === 'selected' ? 'var(--heart)' : 'var(--text-secondary)',
                  boxShadow: filterMode === 'selected' ? '0 1px 4px rgba(0,0,0,0.06)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                Dipilih ({project.selectedFileNames.length})
              </button>
            </div>

            {/* Grid Size Toggle */}
            <button
              onClick={() => {
                setGridColumns((prev) => {
                  if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                    return prev === 4 ? 3 : prev === 3 ? 2 : 4;
                  }
                  return prev === 2 ? 3 : 2;
                });
              }}
              className="pill-btn pill-btn-ghost"
              style={{ width: '40px', height: '40px', padding: 0 }}
              title="Ganti ukuran kotak"
            >
              <SlidersHorizontal size={18} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Photo Gallery Grid */}
      <main style={{ maxWidth: '1200px', margin: '0 auto', padding: '14px 12px 24px' }}>
        {isCompareSelecting && (
          <div
            style={{
              marginBottom: '12px',
              padding: '10px 14px',
              borderRadius: '14px',
              backgroundColor: '#EFF6FF',
              border: '1px solid #BFDBFE',
              color: '#1E40AF',
              fontSize: '13px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
            }}
          >
            <span>👆 Ketuk 2 foto yang ingin kamu bandingkan berdampingan ({compareIds.length}/2)</span>
            <button
              type="button"
              onClick={() => {
                setIsCompareSelecting(false);
                setCompareIds([]);
              }}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                backgroundColor: 'rgba(30, 64, 175, 0.1)',
                color: '#1E40AF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
              aria-label="Keluar mode bandingkan"
            >
              <X size={16} />
            </button>
          </div>
        )}
        {displayedPhotos.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px' }}>
            <p style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>
              {filterMode === 'selected' ? 'Belum ada foto yang kamu pilih nih.' : 'Foto tidak ditemukan.'}
            </p>
            <p style={{ fontSize: '14px', color: 'var(--text-tertiary)' }}>
              {filterMode === 'selected' ? 'Yuk ketuk tanda hati ❤️ di foto favoritmu!' : 'Coba kata kunci pencarian lain ya.'}
            </p>
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              gap: '12px',
              alignItems: 'flex-start',
            }}
          >
            {photoColumns.map((colPhotos, colIdx) => (
              <div
                key={colIdx}
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  minWidth: 0,
                }}
              >
                {colPhotos.map(({ photo, globalIndex }) => {
                  const isSelected = project.selectedFileNames.includes(photo.name);
                  const compareSlotIndex = compareIds.indexOf(photo.id);
                  const compareLabel = compareSlotIndex === 0 ? 'A' : compareSlotIndex === 1 ? 'B' : null;
                  const isBurst = burstPhotoId === photo.name;
                  const isCompactGrid = gridColumns >= 3;
                  const thumbUrl =
                    photo.thumbnailUrl ||
                    (photo.url?.includes('lh3.googleusercontent.com')
                      ? photo.url.replace('=w1200', '=w600')
                      : photo.url);

                  return (
                    <div
                      key={photo.id}
                      className={`no-save-preview ${project.hasWatermark ? 'watermark-protected' : ''}`}
                      onContextMenu={(e) => {
                        if (project.hasWatermark) e.preventDefault();
                      }}
                      onClick={() => handlePhotoClick(globalIndex)}
                      style={{
                        position: 'relative',
                        borderRadius: isCompactGrid ? '12px' : '16px',
                        overflow: 'hidden',
                        backgroundColor: '#EAEAEA',
                        cursor: 'pointer',
                        boxShadow: compareLabel
                          ? `0 0 0 3px ${compareLabel === 'A' ? '#0A84FF' : '#AF52DE'}, 0 8px 24px rgba(10,132,255,0.28)`
                          : isSelected
                          ? '0 0 0 3px var(--heart), 0 8px 24px var(--heart-glow)'
                          : '0 2px 10px rgba(0, 0, 0, 0.05)',
                        transition: 'all 0.18s var(--ease-spring)',
                        transform: isSelected || compareLabel ? 'scale(0.985)' : 'scale(1)',
                        contain: 'content',
                      }}
                    >
                      <img
                        src={thumbUrl}
                        alt={photo.name}
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (photo.id && !target.src.includes('drive.google.com/thumbnail')) {
                            target.src = `https://drive.google.com/thumbnail?id=${photo.id}&sz=w600`;
                          }
                        }}
                        style={{
                          width: '100%',
                          height: 'auto',
                          display: 'block',
                          objectFit: 'cover',
                          pointerEvents: project.hasWatermark ? 'none' : 'auto',
                        }}
                      />

                      {/* Watermark Nama Studio + Nama/Nomor File Otomatis */}
                      {project.hasWatermark && (
                        <PhotoWatermark
                          studioName={activeStudioName}
                          fileName={photo.name}
                          size="sm"
                          compact={isCompactGrid}
                        />
                      )}

                      {/* Compare Slot Badge (A / B) */}
                      {compareLabel && (
                        <div
                          style={{
                            position: 'absolute',
                            top: '8px',
                            right: '8px',
                            width: '30px',
                            height: '30px',
                            borderRadius: '50%',
                            backgroundColor: compareLabel === 'A' ? '#0A84FF' : '#AF52DE',
                            color: '#FFFFFF',
                            fontSize: '14px',
                            fontWeight: 800,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
                            border: '2px solid #FFFFFF',
                            zIndex: 8,
                          }}
                        >
                          {compareLabel}
                        </div>
                      )}

                      {/* Filename Badge — diletakkan rapi di kiri bawah saat watermark aktif (ruang kosong) */}
                      <div
                        style={{
                          position: 'absolute',
                          top: project.hasWatermark ? undefined : '8px',
                          bottom: project.hasWatermark ? '10px' : undefined,
                          left: '8px',
                          padding: isCompactGrid ? '2px 6px' : '3px 8px',
                          borderRadius: '6px',
                          backgroundColor: 'rgba(0, 0, 0, 0.58)',
                          backdropFilter: 'blur(8px)',
                          WebkitBackdropFilter: 'blur(8px)',
                          color: '#FFFFFF',
                          fontSize: isCompactGrid ? '10px' : '11px',
                          fontWeight: 600,
                          letterSpacing: '0.2px',
                          maxWidth: project.hasWatermark ? 'calc(100% - 62px)' : 'calc(100% - 16px)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          pointerEvents: 'none',
                          zIndex: 6,
                        }}
                      >
                        {photo.name}
                      </div>

                      {/* Download HD Button Bottom-Left — disembunyikan saat Watermark aktif ATAU mode 3-kolom sempit */}
                      {!project.hasWatermark && !isCompactGrid && !isCompareSelecting && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadPhoto(photo);
                          }}
                          disabled={downloadingId === photo.id}
                          style={{
                            position: 'absolute',
                            bottom: '10px',
                            left: '10px',
                            width: '44px',
                            height: '44px',
                            borderRadius: '50%',
                            backgroundColor: 'rgba(0, 0, 0, 0.52)',
                            border: '1px solid rgba(255, 255, 255, 0.35)',
                            color: '#FFFFFF',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: '0 4px 14px rgba(0, 0, 0, 0.3)',
                            backdropFilter: 'blur(10px)',
                            WebkitBackdropFilter: 'blur(10px)',
                            cursor: downloadingId === photo.id ? 'wait' : 'pointer',
                            zIndex: 6,
                            transition: 'all 0.18s ease',
                          }}
                          aria-label={`Unduh ${photo.name} resolusi HD`}
                          title="Unduh foto resolusi HD asli (Google Drive)"
                        >
                          {downloadingId === photo.id ? (
                            <Loader2 size={18} className="animate-spin" />
                          ) : (
                            <Download size={18} />
                          )}
                        </button>
                      )}

                      {/* Corner Heart Button (Touch target 44x44px — disembunyikan saat mode pilih Compare) */}
                      {!isCompareSelecting && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTogglePhoto(photo.name);
                          }}
                          style={{
                            position: 'absolute',
                            bottom: isCompactGrid ? '6px' : '10px',
                            right: isCompactGrid ? '6px' : '10px',
                            width: '44px',
                            height: '44px',
                            borderRadius: '50%',
                            backgroundColor: isCompactGrid
                              ? 'transparent'
                              : isSelected
                              ? 'var(--heart)'
                              : 'rgba(255, 255, 255, 0.94)',
                            color: isSelected ? '#FFFFFF' : 'var(--text-secondary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: isCompactGrid
                              ? 'none'
                              : isSelected
                              ? '0 4px 18px rgba(255,45,85,0.45)'
                              : '0 4px 14px rgba(0,0,0,0.18)',
                            backdropFilter: isCompactGrid ? 'none' : 'blur(8px)',
                            transition: 'all 0.22s var(--ease-spring)',
                            transform: isSelected ? 'scale(1.05)' : 'scale(1)',
                            zIndex: 6,
                          }}
                          aria-label={isSelected ? 'Batal pilih' : 'Pilih foto'}
                        >
                          {isBurst && (
                            <span
                              className="animate-heart-ripple"
                              style={{
                                position: 'absolute',
                                inset: 0,
                                borderRadius: '50%',
                                pointerEvents: 'none',
                              }}
                            />
                          )}
                          <span
                            style={
                              isCompactGrid
                                ? {
                                    width: '34px',
                                    height: '34px',
                                    borderRadius: '50%',
                                    backgroundColor: isSelected ? 'var(--heart)' : 'rgba(255, 255, 255, 0.94)',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    boxShadow: isSelected
                                      ? '0 3px 12px rgba(255,45,85,0.45)'
                                      : '0 2px 10px rgba(0,0,0,0.2)',
                                  }
                                : { display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }
                            }
                          >
                            <Heart
                              size={isCompactGrid ? 17 : 20}
                              fill={isSelected ? '#FFFFFF' : 'none'}
                              color={isSelected ? '#FFFFFF' : 'var(--text)'}
                              className={isSelected ? 'animate-heart-pop' : ''}
                            />
                          </span>
                        </button>
                      )}

                      {/* Big Heart Burst Animation on toggle */}
                      {isBurst && (
                        <div
                          className="animate-heart-burst"
                          style={{
                            position: 'absolute',
                            inset: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            pointerEvents: 'none',
                            zIndex: 10,
                            filter: 'drop-shadow(0 8px 24px rgba(255,45,85,0.9))',
                          }}
                        >
                          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Heart size={68} fill="var(--heart)" color="var(--heart)" />
                            <span style={{ position: 'absolute', top: '-14px', right: '-12px', fontSize: '18px' }}>✨</span>
                            <span style={{ position: 'absolute', bottom: '-10px', left: '-12px', fontSize: '16px' }}>💖</span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Floating Bottom Bar (Sticky Selection Counter OR Compare Picker Bar) */}
      <div
        style={{
          position: 'fixed',
          bottom: 'max(14px, calc(env(safe-area-inset-bottom) + 8px))',
          left: '50%',
          transform: 'translateX(-50%)',
          width: 'calc(100% - 24px)',
          maxWidth: '540px',
          zIndex: 150,
          animation: 'slideUpFade 0.3s var(--ease-smooth)',
        }}
      >
        {isCompareSelecting ? (
          <div
            style={{
              backgroundColor: 'rgba(18, 20, 26, 0.95)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              borderRadius: '9999px',
              padding: '8px 10px 8px 14px',
              boxShadow: 'var(--shadow-float)',
              border: '1px solid rgba(255, 255, 255, 0.16)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
              {[0, 1].map((slotIdx) => {
                const chosenPhoto = compareIds[slotIdx]
                  ? project.photos.find((p) => p.id === compareIds[slotIdx])
                  : null;
                const badgeColor = slotIdx === 0 ? '#0A84FF' : '#AF52DE';
                return (
                  <div
                    key={slotIdx}
                    style={{
                      position: 'relative',
                      width: '38px',
                      height: '38px',
                      borderRadius: '10px',
                      overflow: 'hidden',
                      border: `2px solid ${chosenPhoto ? badgeColor : 'rgba(255,255,255,0.25)'}`,
                      backgroundColor: 'rgba(255,255,255,0.08)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      color: 'rgba(255,255,255,0.6)',
                      fontSize: '12px',
                      fontWeight: 800,
                    }}
                  >
                    {chosenPhoto ? (
                      <img
                        src={chosenPhoto.thumbnailUrl || chosenPhoto.url}
                        alt={chosenPhoto.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none' }}
                      />
                    ) : (
                      slotIdx === 0 ? 'A' : 'B'
                    )}
                  </div>
                );
              })}
              <span style={{ fontSize: '12.5px', fontWeight: 600, color: '#FFFFFF', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {compareIds.length === 0 ? 'Ketuk 2 foto untuk dibandingin' : 'Ketuk 1 foto lagi (langsung buka)'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                if (compareIds.length === 2) {
                  handleOpenCompareSelected();
                } else {
                  setIsCompareSelecting(false);
                  setCompareIds([]);
                }
              }}
              className="pill-btn"
              style={{
                height: '40px',
                padding: '0 14px',
                fontSize: '13px',
                fontWeight: 700,
                backgroundColor: 'rgba(255, 255, 255, 0.14)',
                color: '#FFFFFF',
                border: '1px solid rgba(255, 255, 255, 0.2)',
              }}
            >
              <X size={14} /> Batal
            </button>
          </div>
        ) : (
        <div
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.94)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            borderRadius: '9999px',
            padding: '10px 14px 10px 18px',
            boxShadow: 'var(--shadow-float)',
            border: '1px solid rgba(229, 229, 234, 0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '14px',
          }}
        >
          {/* Progress & Counter */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginBottom: '4px' }}>
              <span style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text)' }}>
                {project.selectedFileNames.length}/{project.quota}
              </span>
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                foto kepilih
              </span>
            </div>
            {/* Visual Thin Pink Progress Bar */}
            <div
              style={{
                width: '100%',
                height: '4px',
                backgroundColor: 'var(--border-light)',
                borderRadius: '9999px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${progressPercent}%`,
                  height: '100%',
                  backgroundColor: studioAccent,
                  transition: 'width 0.25s var(--ease-spring)',
                }}
              />
            </div>
          </div>

          {/* Action Button */}
          {project.locked ? (
            <button
              onClick={() => setIsReviewOpen(true)}
              className="pill-btn pill-btn-secondary"
              style={{ height: '44px', gap: '6px' }}
            >
              <Lock size={16} /> Terkunci (Lihat)
            </button>
          ) : (
            <button
              onClick={() => setIsReviewOpen(true)}
              disabled={project.selectedFileNames.length === 0}
              className="pill-btn"
              style={{
                height: '44px',
                backgroundColor: studioAccent,
                color: '#FFFFFF',
                boxShadow: `0 4px 16px ${studioAccent}50`,
                opacity: project.selectedFileNames.length === 0 ? 0.45 : 1,
                cursor: project.selectedFileNames.length === 0 ? 'not-allowed' : 'pointer',
                fontWeight: 700,
                gap: '8px',
                transition: 'all 0.2s ease',
              }}
            >
              Cek & Kirim <ArrowRight size={16} />
            </button>
          )}
        </div>
        )}
      </div>

      {/* Lightbox Modal */}
      {lightboxIndex !== null && (
        <ClientLightbox
          photos={displayedPhotos}
          currentIndex={lightboxIndex}
          selectedFileNames={project.selectedFileNames}
          quota={project.quota}
          onClose={() => setLightboxIndex(null)}
          onToggleSelect={handleTogglePhoto}
          onNavigate={(newIdx) => setLightboxIndex(newIdx)}
          hasWatermark={project.hasWatermark}
          studioName={activeStudioName}
        />
      )}

      {/* Swipe Mode Screen - Auto triggered upon tapping any photo */}
      {isSwipeMode && (
        <ClientSwipeMode
          photos={project.photos}
          selectedFileNames={project.selectedFileNames}
          quota={project.quota}
          onToggleSelect={handleTogglePhoto}
          onClose={() => setIsSwipeMode(false)}
          onOpenCompare={(idxA, idxB) => {
            setIsSwipeMode(false);
            setComparePair([idxA, idxB]);
          }}
          hasWatermark={project.hasWatermark}
          studioName={activeStudioName}
          initialIndex={swipeInitialIndex}
        />
      )}

      {/* Compare 2 Photos Side-by-Side / Stacked Mobile-First Modal */}
      {comparePair && (
        <ClientCompareModal
          photos={project.photos}
          initialIndexA={comparePair[0]}
          initialIndexB={comparePair[1]}
          selectedFileNames={project.selectedFileNames}
          quota={project.quota}
          locked={project.locked}
          isCurrentDeviceSelector={isCurrentDeviceSelector}
          hasWatermark={project.hasWatermark}
          studioName={activeStudioName}
          onToggleSelect={handleTogglePhoto}
          onClose={() => setComparePair(null)}
        />
      )}

      {/* Review Modal */}
      <ClientReviewModal
        isOpen={isReviewOpen}
        onClose={() => setIsReviewOpen(false)}
        project={project}
        photos={project.photos}
        selectedFileNames={project.selectedFileNames}
        studio={studio}
        onRemovePhoto={(fn) => handleTogglePhoto(fn)}
        onSubmitFinal={onSubmitFinal}
      />

      {/* 2-Step Takeover Confirmation Modal (Prevents accidental kick of another family member!) */}
      {showTakeoverConfirm && onTakeover && (
        <div
          onClick={() => setShowTakeoverConfirm(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2500,
            backgroundColor: 'rgba(10, 12, 18, 0.58)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            animation: 'fadeIn 0.16s ease-out',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="raw-util-reveal"
            style={{
              width: '100%',
              maxWidth: '400px',
              backgroundColor: '#FFFFFF',
              borderRadius: '22px',
              padding: '22px',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.28)',
              border: '1px solid rgba(0, 0, 0, 0.08)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '12px',
                  backgroundColor: '#FFF4E5',
                  color: '#D97706',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <ShieldAlert size={20} />
              </div>
              <h3 style={{ fontSize: '16.5px', fontWeight: 800, color: '#1D1D1F', margin: 0 }}>
                Lanjut pilih dari HP ini?
              </h3>
            </div>
            <p style={{ fontSize: '13.5px', color: '#4B5563', lineHeight: 1.55, marginBottom: '16px' }}>
              HP lain yang lagi milih bakal pindah ke mode lihat saja biar pilihan kalian nggak saling timpa. Tenang, <b>semua foto yang udah kepilih tetap aman tersimpan</b> kok!
            </p>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setShowTakeoverConfirm(false)}
                className="pill-btn pill-btn-secondary"
                style={{ flex: '1 1 120px', height: '44px', fontSize: '13.5px', fontWeight: 700 }}
              >
                Batal (Lihat Saja)
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTakeoverConfirm(false);
                  onTakeover();
                  setDownloadToast('✓ Kendali pindah ke HP ini — yuk lanjut pilih foto!');
                  setTimeout(() => setDownloadToast(null), 2800);
                }}
                className="pill-btn pill-btn-primary"
                style={{ flex: '1 1 150px', height: '44px', fontSize: '13.5px', fontWeight: 700 }}
              >
                Ya, Lanjut di HP Ini
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Download HD Toast Notification */}
      {downloadToast && (
        <div
          style={{
            position: 'fixed',
            bottom: 'calc(84px + env(safe-area-inset-bottom))',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 9999,
            backgroundColor: 'rgba(20, 20, 24, 0.95)',
            color: '#FFFFFF',
            padding: '10px 18px',
            borderRadius: '9999px',
            fontSize: '13px',
            fontWeight: 600,
            boxShadow: '0 8px 28px rgba(0, 0, 0, 0.45)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            border: '1px solid rgba(255, 255, 255, 0.25)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            animation: 'fadeIn 0.2s ease',
            pointerEvents: 'none',
            maxWidth: '90%',
            textAlign: 'center',
          }}
        >
          <Download size={16} />
          <span>{downloadToast}</span>
        </div>
      )}
    </div>
  );
};
