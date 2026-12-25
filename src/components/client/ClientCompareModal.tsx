import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Heart,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Rows2,
  ZoomIn,
  ZoomOut,
  AlertCircle,
  Lock,
} from 'lucide-react';
import type { Photo } from '../../types';
import { PhotoWatermark } from '../common/PhotoWatermark';

interface ClientCompareModalProps {
  photos: Photo[];
  initialIndexA: number;
  initialIndexB: number;
  selectedFileNames: string[];
  quota: number;
  locked: boolean;
  isCurrentDeviceSelector: boolean;
  hasWatermark?: boolean;
  studioName?: string;
  onToggleSelect: (filename: string) => void;
  onClose: () => void;
}

/** Pilih resolusi hemat RAM HP (=w800) dan naik ke =w1200 hanya saat klien memperbesar foto */
function getComparePhotoSrc(photo: Photo, zoomed: boolean): string {
  const isNarrowMobile = typeof window !== 'undefined' && window.innerWidth <= 480;
  const baseUrl = photo.url || photo.thumbnailUrl || '';
  if (!baseUrl) return '';
  if (baseUrl.includes('lh3.googleusercontent.com')) {
    const targetSize = zoomed ? '=w1200' : isNarrowMobile ? '=w800' : '=w1000';
    return baseUrl.replace(/=w\d+/i, targetSize);
  }
  return baseUrl;
}

function getShortPhotoLabel(name: string): string {
  const withoutExt = name.replace(/\.[^.]+$/, '');
  if (withoutExt.length <= 14) return withoutExt;
  return `…${withoutExt.slice(-10)}`;
}

export const ClientCompareModal: React.FC<ClientCompareModalProps> = ({
  photos,
  initialIndexA,
  initialIndexB,
  selectedFileNames,
  quota,
  locked,
  isCurrentDeviceSelector,
  hasWatermark = false,
  studioName,
  onToggleSelect,
  onClose,
}) => {
  const safeCount = photos.length;
  const [indexA, setIndexA] = useState<number>(() =>
    Math.max(0, Math.min(initialIndexA, Math.max(0, safeCount - 1)))
  );
  const [indexB, setIndexB] = useState<number>(() => {
    const clamped = Math.max(0, Math.min(initialIndexB, Math.max(0, safeCount - 1)));
    if (clamped === initialIndexA && safeCount > 1) {
      return initialIndexA + 1 < safeCount ? initialIndexA + 1 : 0;
    }
    return clamped;
  });

  const [ratios, setRatios] = useState<Record<string, number>>({});
  const [manualLayout, setManualLayout] = useState<'side' | 'stack' | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : true
  );
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0 });
  const currentPanRef = useRef({ x: 0, y: 0 });
  const lastTapRef = useRef(0);

  const photoA = photos[indexA];
  const photoB = photos[indexB];

  // Lock body scroll while compare modal is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onResize = () => setIsMobileViewport(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('resize', onResize);
    };
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 2800);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Reset pan when zoom resets
  const resetZoom = () => {
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    currentPanRef.current = { x: 0, y: 0 };
  };

  const toggleZoom = () => {
    if (zoomScale > 1.05) {
      resetZoom();
    } else {
      setZoomScale(2);
    }
  };

  // Auto-layout adaptif untuk HP portrait:
  // - Keduanya portrait (ratio < 0.95) -> Kiri-Kanan
  // - Salah satu/keduanya landscape (ratio >= 0.95) -> Atas-Bawah agar wajah tetap lebar di layar 360-430px
  const effectiveLayout = useMemo<'side' | 'stack'>(() => {
    if (manualLayout) return manualLayout;
    if (!isMobileViewport) return 'side';
    const rA = photoA ? ratios[photoA.id] ?? photoA.aspectRatio : undefined;
    const rB = photoB ? ratios[photoB.id] ?? photoB.aspectRatio : undefined;
    if ((rA !== undefined && rA >= 0.95) || (rB !== undefined && rB >= 0.95)) {
      return 'stack';
    }
    return 'side';
  }, [manualLayout, isMobileViewport, photoA, photoB, ratios]);

  const handleImageLoad = (photoId: string, e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      const ratio = img.naturalWidth / img.naturalHeight;
      setRatios((prev) => (prev[photoId] === ratio ? prev : { ...prev, [photoId]: ratio }));
    }
  };

  const stepSlot = (slot: 'A' | 'B', delta: -1 | 1) => {
    if (safeCount <= 1) return;
    resetZoom();
    if (slot === 'A') {
      setIndexA((prev) => {
        let next = (prev + delta + safeCount) % safeCount;
        if (next === indexB && safeCount > 2) {
          next = (next + delta + safeCount) % safeCount;
        }
        return next;
      });
    } else {
      setIndexB((prev) => {
        let next = (prev + delta + safeCount) % safeCount;
        if (next === indexA && safeCount > 2) {
          next = (next + delta + safeCount) % safeCount;
        }
        return next;
      });
    }
  };

  const handleSelectPhoto = (photo: Photo) => {
    if (locked) {
      setToastMsg('Galeri sudah dikunci fotografer (mode lihat saja).');
      return;
    }
    if (!isCurrentDeviceSelector) {
      setToastMsg('Perangkat lain sedang memilih. Ambil alih dulu di halaman galeri.');
      return;
    }
    const alreadySelected = selectedFileNames.includes(photo.name);
    if (!alreadySelected && selectedFileNames.length >= quota) {
      setToastMsg(`Kuota ${quota} foto sudah penuh! Batalkan salah satu foto dulu ya.`);
      return;
    }
    onToggleSelect(photo.name);
  };

  const handlePanelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (zoomScale > 1.05) {
      isPanningRef.current = true;
      panStartRef.current = {
        x: e.clientX - currentPanRef.current.x,
        y: e.clientY - currentPanRef.current.y,
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
    }
  };

  const handlePanelPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanningRef.current || zoomScale <= 1.05) return;
    const maxPan = (zoomScale - 1) * 180;
    const nextX = Math.max(-maxPan, Math.min(maxPan, e.clientX - panStartRef.current.x));
    const nextY = Math.max(-maxPan, Math.min(maxPan, e.clientY - panStartRef.current.y));
    currentPanRef.current = { x: nextX, y: nextY };
    setPanOffset({ x: nextX, y: nextY });
  };

  const handlePanelPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPanningRef.current) {
      isPanningRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  const handlePanelTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      toggleZoom();
    }
    lastTapRef.current = now;
  };

  if (!photoA || !photoB) return null;

  const isSelectedA = selectedFileNames.includes(photoA.name);
  const isSelectedB = selectedFileNames.includes(photoB.name);

  const renderPanel = (slot: 'A' | 'B', photo: Photo, isSelected: boolean, photoIdx: number) => {
    const badgeColor = slot === 'A' ? '#0A84FF' : '#AF52DE';
    const imgSrc = getComparePhotoSrc(photo, zoomScale > 1.05);

    return (
      <div
        key={`${slot}-${photo.id}`}
        className={`no-save-preview ${hasWatermark ? 'watermark-protected' : ''}`}
        onContextMenu={(e) => {
          if (hasWatermark) e.preventDefault();
        }}
        onPointerDown={handlePanelPointerDown}
        onPointerMove={handlePanelPointerMove}
        onPointerUp={handlePanelPointerUp}
        onPointerCancel={handlePanelPointerUp}
        onClick={handlePanelTap}
        style={{
          position: 'relative',
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          backgroundColor: '#141418',
          borderRadius: '14px',
          overflow: 'hidden',
          border: isSelected
            ? '2.5px solid var(--heart)'
            : '1px solid rgba(255, 255, 255, 0.12)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          touchAction: zoomScale > 1.05 ? 'none' : 'manipulation',
          cursor: zoomScale > 1.05 ? 'grab' : 'zoom-in',
        }}
      >
        <img
          src={imgSrc}
          alt={photo.name}
          decoding="async"
          draggable={false}
          onLoad={(e) => handleImageLoad(photo.id, e)}
          onError={(e) => {
            const target = e.currentTarget;
            if (photo.id && !target.src.includes('drive.google.com/thumbnail')) {
              target.src = `https://drive.google.com/thumbnail?id=${photo.id}&sz=w800`;
            }
          }}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            display: 'block',
            transform: `scale(${zoomScale}) translate3d(${panOffset.x / zoomScale}px, ${panOffset.y / zoomScale}px, 0)`,
            transition: isPanningRef.current ? 'none' : 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
            willChange: 'transform',
            pointerEvents: 'none',
            userSelect: 'none',
          }}
        />

        {hasWatermark && (
          <PhotoWatermark studioName={studioName} fileName={photo.name} size="sm" compact />
        )}

        {/* Top-left slot & filename chip */}
        <div
          style={{
            position: 'absolute',
            top: '8px',
            left: '8px',
            right: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '6px',
            pointerEvents: 'none',
            zIndex: 8,
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '3px 8px 3px 4px',
              borderRadius: '9999px',
              backgroundColor: 'rgba(10, 10, 14, 0.78)',
              border: '1px solid rgba(255, 255, 255, 0.16)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              maxWidth: 'calc(100% - 34px)',
            }}
          >
            <span
              style={{
                width: '18px',
                height: '18px',
                borderRadius: '50%',
                backgroundColor: badgeColor,
                color: '#FFFFFF',
                fontSize: '10.5px',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {slot}
            </span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: '#FFFFFF',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {photo.name}
            </span>
          </div>

          {isSelected && (
            <span
              style={{
                width: '24px',
                height: '24px',
                borderRadius: '50%',
                backgroundColor: 'var(--heart)',
                color: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                boxShadow: '0 2px 8px rgba(255, 45, 85, 0.5)',
              }}
            >
              <Heart size={13} fill="#FFFFFF" color="#FFFFFF" />
            </span>
          )}
        </div>

        {/* Bottom subtle switcher to step adjacent photos inside Compare */}
        {safeCount > 2 && (
          <div
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              bottom: '6px',
              left: '50%',
              transform: 'translateX(-50%)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '2px',
              padding: '2px 4px',
              borderRadius: '9999px',
              backgroundColor: 'rgba(10, 10, 14, 0.72)',
              border: '1px solid rgba(255, 255, 255, 0.16)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              zIndex: 9,
            }}
          >
            <button
              type="button"
              onClick={() => stepSlot(slot, -1)}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                color: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              aria-label={`Foto ${slot} sebelumnya`}
            >
              <ChevronLeft size={16} />
            </button>
            <span style={{ fontSize: '10.5px', fontWeight: 700, color: 'rgba(255,255,255,0.75)', padding: '0 4px' }}>
              {photoIdx + 1}/{safeCount}
            </span>
            <button
              type="button"
              onClick={() => stepSlot(slot, 1)}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                color: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              aria-label={`Foto ${slot} berikutnya`}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        height: '100dvh',
        zIndex: 2100,
        backgroundColor: '#0B0B0E',
        display: 'flex',
        flexDirection: 'column',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        overflow: 'hidden',
        animation: 'fadeIn 0.18s ease-out',
      }}
    >
      {/* Top Bar (Safe-Area Aware) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          padding: 'max(10px, env(safe-area-inset-top)) 12px 8px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          onClick={onClose}
          style={{
            width: '44px',
            height: '44px',
            borderRadius: '50%',
            backgroundColor: 'rgba(255, 255, 255, 0.12)',
            color: '#FFFFFF',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
          aria-label="Tutup mode bandingkan"
        >
          <X size={20} />
        </button>

        <div style={{ textAlign: 'center', minWidth: 0, flex: 1 }}>
          <p style={{ fontSize: '11px', fontWeight: 700, color: 'rgba(255,255,255,0.58)', letterSpacing: '0.6px', textTransform: 'uppercase' }}>
            Bandingkan 2 Foto
          </p>
          <p style={{ fontSize: '14px', fontWeight: 800, color: '#FFFFFF' }}>
            {selectedFileNames.length}/{quota} Dipilih
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          {/* Sync Zoom 2x button */}
          <button
            type="button"
            onClick={toggleZoom}
            style={{
              height: '44px',
              minWidth: '44px',
              padding: '0 10px',
              borderRadius: '9999px',
              backgroundColor: zoomScale > 1.05 ? 'rgba(10, 132, 255, 0.35)' : 'rgba(255, 255, 255, 0.12)',
              border: zoomScale > 1.05 ? '1px solid rgba(100, 210, 255, 0.5)' : '1px solid rgba(255, 255, 255, 0.14)',
              color: zoomScale > 1.05 ? '#64D2FF' : '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4px',
              fontSize: '12px',
              fontWeight: 700,
            }}
            title={zoomScale > 1.05 ? 'Reset zoom ke 100%' : 'Zoom 2x serentak untuk cek ekspresi'}
            aria-label="Zoom serentak"
          >
            {zoomScale > 1.05 ? <ZoomOut size={16} /> : <ZoomIn size={16} />}
            <span>{zoomScale > 1.05 ? '1×' : '2×'}</span>
          </button>

          {/* Toggle Kiri-Kanan / Atas-Bawah */}
          <button
            type="button"
            onClick={() => setManualLayout(effectiveLayout === 'side' ? 'stack' : 'side')}
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '50%',
              backgroundColor: 'rgba(255, 255, 255, 0.12)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              color: '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title={effectiveLayout === 'side' ? 'Ubah ke tampilan Atas-Bawah' : 'Ubah ke tampilan Kiri-Kanan'}
            aria-label="Ganti posisi bandingkan"
          >
            {effectiveLayout === 'side' ? <Rows2 size={18} /> : <Columns2 size={18} />}
          </button>
        </div>
      </div>

      {/* Micro helper hint */}
      <div
        style={{
          textAlign: 'center',
          fontSize: '11.5px',
          color: 'rgba(255, 255, 255, 0.6)',
          padding: '5px 12px',
          flexShrink: 0,
        }}
      >
        {zoomScale > 1.05
          ? '🔍 Geser salah satu foto untuk memeriksa detail wajah serentak • Ketuk 2× reset'
          : 'Ketuk 2× foto untuk Zoom 2× serentak • Pakai tombol ‹ › untuk ganti pembanding'}
      </div>

      {/* Toast message */}
      {toastMsg && (
        <div
          style={{
            position: 'absolute',
            top: 'max(68px, calc(env(safe-area-inset-top) + 56px))',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 30,
            backgroundColor: '#FF9500',
            color: '#FFFFFF',
            padding: '9px 16px',
            borderRadius: '9999px',
            fontSize: '12.5px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            maxWidth: '90%',
            boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
          }}
        >
          <AlertCircle size={15} style={{ flexShrink: 0 }} />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Dual Comparison Stage */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: effectiveLayout === 'side' ? 'row' : 'column',
          gap: '8px',
          padding: '4px 10px 10px',
        }}
      >
        {renderPanel('A', photoA, isSelectedA, indexA)}
        {renderPanel('B', photoB, isSelectedB, indexB)}
      </div>

      {/* Bottom Action Dock (Thumb Zone, Safe-Area Aware) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '10px 12px max(14px, env(safe-area-inset-bottom))',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          backgroundColor: 'rgba(15, 15, 18, 0.96)',
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          onClick={() => handleSelectPhoto(photoA)}
          style={{
            flex: 1,
            minHeight: '48px',
            padding: '8px 12px',
            borderRadius: '14px',
            backgroundColor: isSelectedA ? 'var(--heart)' : 'rgba(255, 255, 255, 0.12)',
            border: isSelectedA ? '1px solid var(--heart)' : '1px solid rgba(10, 132, 255, 0.55)',
            color: '#FFFFFF',
            fontSize: '13.5px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            minWidth: 0,
            opacity: locked ? 0.65 : 1,
          }}
        >
          {locked ? (
            <Lock size={15} style={{ flexShrink: 0 }} />
          ) : (
            <Heart size={16} fill={isSelectedA ? '#FFFFFF' : 'none'} color="#FFFFFF" style={{ flexShrink: 0 }} />
          )}
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {isSelectedA ? `A Terpilih` : `Pilih A`} ({getShortPhotoLabel(photoA.name)})
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectPhoto(photoB)}
          style={{
            flex: 1,
            minHeight: '48px',
            padding: '8px 12px',
            borderRadius: '14px',
            backgroundColor: isSelectedB ? 'var(--heart)' : 'rgba(255, 255, 255, 0.12)',
            border: isSelectedB ? '1px solid var(--heart)' : '1px solid rgba(175, 82, 222, 0.6)',
            color: '#FFFFFF',
            fontSize: '13.5px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            minWidth: 0,
            opacity: locked ? 0.65 : 1,
          }}
        >
          {locked ? (
            <Lock size={15} style={{ flexShrink: 0 }} />
          ) : (
            <Heart size={16} fill={isSelectedB ? '#FFFFFF' : 'none'} color="#FFFFFF" style={{ flexShrink: 0 }} />
          )}
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {isSelectedB ? `B Terpilih` : `Pilih B`} ({getShortPhotoLabel(photoB.name)})
          </span>
        </button>
      </div>
    </div>
  );
};
