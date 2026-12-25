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
  Grid,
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

/** Pilih resolusi hemat RAM HP (=w800) dan naik ke =w1200 hanya saat klien zoom */
function getComparePhotoSrc(photo: Photo, size: 'thumb' | 'normal' | 'zoom'): string {
  const isNarrowMobile = typeof window !== 'undefined' && window.innerWidth <= 480;
  const baseUrl = photo.url || photo.thumbnailUrl || '';
  if (!baseUrl) return '';
  if (baseUrl.includes('lh3.googleusercontent.com')) {
    const targetSize =
      size === 'thumb' ? '=w300' : size === 'zoom' ? '=w1200' : isNarrowMobile ? '=w800' : '=w1000';
    return baseUrl.replace(/=w\d+/i, targetSize);
  }
  return baseUrl;
}

function getShortPhotoLabel(name: string): string {
  const withoutExt = name.replace(/\.[^.]+$/, '');
  if (withoutExt.length <= 12) return withoutExt;
  return `…${withoutExt.slice(-8)}`;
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

  // Quick 1-tap visual thumbnail picker drawer for swapping Photo A or Photo B directly
  const [pickerSlot, setPickerSlot] = useState<'A' | 'B' | null>(null);
  const [pickerFilter, setPickerFilter] = useState<'all' | 'selected'>('all');

  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0 });
  const currentPanRef = useRef({ x: 0, y: 0 });
  const lastTapRef = useRef(0);

  // Horizontal swipe gesture per slot when not zoomed (natural mobile feel)
  const swipeStartRef = useRef<{ x: number; y: number; slot: 'A' | 'B' } | null>(null);

  const photoA = photos[indexA];
  const photoB = photos[indexB];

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pickerSlot) setPickerSlot(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, pickerSlot]);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 2600);
    return () => clearTimeout(t);
  }, [toastMsg]);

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
  // Keduanya portrait -> Kiri-Kanan; ada landscape -> Atas-Bawah agar wajah tetap lebar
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

  const handlePickFromDrawer = (idx: number) => {
    if (!pickerSlot) return;
    resetZoom();
    if (pickerSlot === 'A') {
      if (idx === indexB && safeCount > 1) {
        // Swap cleanly if user picks the exact photo currently in B
        setIndexB(indexA);
      }
      setIndexA(idx);
    } else {
      if (idx === indexA && safeCount > 1) {
        setIndexA(indexB);
      }
      setIndexB(idx);
    }
    setPickerSlot(null);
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
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(alreadySelected ? 10 : [15, 25, 15]);
      } catch {}
    }
    onToggleSelect(photo.name);
  };

  const handlePanelPointerDown = (slot: 'A' | 'B', e: React.PointerEvent<HTMLDivElement>) => {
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
    } else {
      swipeStartRef.current = { x: e.clientX, y: e.clientY, slot };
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
      return;
    }

    if (swipeStartRef.current) {
      const dx = e.clientX - swipeStartRef.current.x;
      const dy = e.clientY - swipeStartRef.current.y;
      const slot = swipeStartRef.current.slot;
      swipeStartRef.current = null;

      // Natural swipe left/right on either photo to switch to adjacent photo
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        stepSlot(slot, dx < 0 ? 1 : -1);
        return;
      }
    }
  };

  const handlePanelTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      toggleZoom();
    }
    lastTapRef.current = now;
  };

  const pickerPhotos = useMemo(() => {
    return photos
      .map((photo, idx) => ({ photo, idx }))
      .filter(({ photo }) =>
        pickerFilter === 'selected' ? selectedFileNames.includes(photo.name) : true
      );
  }, [photos, pickerFilter, selectedFileNames]);

  if (!photoA || !photoB) return null;

  const isSelectedA = selectedFileNames.includes(photoA.name);
  const isSelectedB = selectedFileNames.includes(photoB.name);

  const renderPanel = (slot: 'A' | 'B', photo: Photo, isSelected: boolean, photoIdx: number) => {
    const badgeColor = slot === 'A' ? '#0A84FF' : '#AF52DE';
    const imgSrc = getComparePhotoSrc(photo, zoomScale > 1.05 ? 'zoom' : 'normal');

    return (
      <div
        key={`${slot}-${photo.id}`}
        className={`no-save-preview ${hasWatermark ? 'watermark-protected' : ''}`}
        onContextMenu={(e) => {
          if (hasWatermark) e.preventDefault();
        }}
        onPointerDown={(e) => handlePanelPointerDown(slot, e)}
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
          touchAction: 'none',
          cursor: zoomScale > 1.05 ? 'grab' : 'pointer',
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

        {/* Slim Non-Blocking Top Overlay: 1-Tap Ganti Foto + Quick Prev/Next */}
        <div
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: '8px',
            left: '8px',
            right: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '6px',
            zIndex: 10,
          }}
        >
          {/* Tap chip to pick ANY photo from visual grid */}
          <button
            type="button"
            onClick={() => {
              setPickerFilter('all');
              setPickerSlot(slot);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              height: '30px',
              padding: '0 9px 0 4px',
              borderRadius: '9999px',
              backgroundColor: 'rgba(10, 10, 14, 0.78)',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              maxWidth: 'calc(100% - 86px)',
              color: '#FFFFFF',
            }}
            title={`Ganti foto ${slot} dari daftar galeri`}
          >
            <span
              style={{
                width: '20px',
                height: '20px',
                borderRadius: '50%',
                backgroundColor: badgeColor,
                color: '#FFFFFF',
                fontSize: '11px',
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
                fontWeight: 700,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {getShortPhotoLabel(photo.name)}
            </span>
            <span
              style={{
                fontSize: '10px',
                fontWeight: 700,
                color: '#93C5FD',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
                flexShrink: 0,
              }}
            >
              <Grid size={10} /> Ganti
            </span>
          </button>

          {/* Compact adjacent flip buttons (top-right, never blocks subject/bottom!) */}
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
            {safeCount > 2 && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  borderRadius: '9999px',
                  backgroundColor: 'rgba(10, 10, 14, 0.72)',
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                  height: '30px',
                }}
              >
                <button
                  type="button"
                  onClick={() => stepSlot(slot, -1)}
                  style={{
                    width: '28px',
                    height: '28px',
                    color: '#FFFFFF',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  aria-label={`Foto ${slot} sebelumnya`}
                >
                  <ChevronLeft size={15} />
                </button>
                <span style={{ fontSize: '10px', fontWeight: 700, color: 'rgba(255,255,255,0.72)' }}>
                  {photoIdx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => stepSlot(slot, 1)}
                  style={{
                    width: '28px',
                    height: '28px',
                    color: '#FFFFFF',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  aria-label={`Foto ${slot} berikutnya`}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            )}

            {isSelected && (
              <span
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '50%',
                  backgroundColor: 'var(--heart)',
                  color: '#FFFFFF',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 2px 8px rgba(255, 45, 85, 0.5)',
                }}
              >
                <Heart size={13} fill="#FFFFFF" color="#FFFFFF" />
              </span>
            )}
          </div>
        </div>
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
      {/* Ultra-Clean 1-Line Top Bar (Safe-Area Aware) */}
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
            width: '38px',
            height: '38px',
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
          <X size={19} />
        </button>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '5px 12px',
            borderRadius: '9999px',
            backgroundColor: 'rgba(255, 255, 255, 0.08)',
            whiteSpace: 'nowrap',
          }}
        >
          <Heart size={13} fill="#FF2D55" color="#FF2D55" />
          <span style={{ fontSize: '13.5px', fontWeight: 800, color: '#FFFFFF' }}>
            {selectedFileNames.length}/{quota}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          {/* Sync Zoom 2x */}
          <button
            type="button"
            onClick={toggleZoom}
            style={{
              height: '36px',
              padding: '0 10px',
              borderRadius: '9999px',
              backgroundColor: zoomScale > 1.05 ? 'rgba(10, 132, 255, 0.35)' : 'rgba(255, 255, 255, 0.12)',
              border: zoomScale > 1.05 ? '1px solid rgba(100, 210, 255, 0.5)' : '1px solid rgba(255, 255, 255, 0.14)',
              color: zoomScale > 1.05 ? '#64D2FF' : '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '12px',
              fontWeight: 700,
              whiteSpace: 'nowrap',
            }}
          >
            {zoomScale > 1.05 ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
            <span>{zoomScale > 1.05 ? '1×' : '2×'}</span>
          </button>

          {/* Clear Labelled Layout Switcher */}
          <button
            type="button"
            onClick={() => setManualLayout(effectiveLayout === 'side' ? 'stack' : 'side')}
            style={{
              height: '36px',
              padding: '0 10px',
              borderRadius: '9999px',
              backgroundColor: 'rgba(255, 255, 255, 0.12)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              color: '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '11.5px',
              fontWeight: 700,
              whiteSpace: 'nowrap',
            }}
          >
            {effectiveLayout === 'side' ? <Rows2 size={14} /> : <Columns2 size={14} />}
            <span>{effectiveLayout === 'side' ? 'Atas-Bawah' : 'Kiri-Kanan'}</span>
          </button>
        </div>
      </div>

      {/* Toast message */}
      {toastMsg && (
        <div
          style={{
            position: 'absolute',
            top: 'max(64px, calc(env(safe-area-inset-top) + 54px))',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 35,
            backgroundColor: '#FF9500',
            color: '#FFFFFF',
            padding: '8px 15px',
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

      {/* Dual Comparison Stage (Maximized View Area — Swipeable & Double-Tap Zoomable) */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: effectiveLayout === 'side' ? 'row' : 'column',
          gap: '8px',
          padding: '8px 10px',
        }}
      >
        {renderPanel('A', photoA, isSelectedA, indexA)}
        {renderPanel('B', photoB, isSelectedB, indexB)}
      </div>

      {/* Bottom Action Dock (Ergonomic Thumb Zone) */}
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
            padding: '8px 10px',
            borderRadius: '14px',
            backgroundColor: isSelectedA ? 'var(--heart)' : 'rgba(255, 255, 255, 0.1)',
            border: isSelectedA ? '1px solid var(--heart)' : '1.5px solid rgba(10, 132, 255, 0.65)',
            color: '#FFFFFF',
            fontSize: '13.5px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            minWidth: 0,
            opacity: locked ? 0.65 : 1,
            transition: 'all 0.18s ease',
          }}
        >
          {locked ? (
            <Lock size={15} style={{ flexShrink: 0 }} />
          ) : (
            <Heart size={16} fill={isSelectedA ? '#FFFFFF' : 'none'} color="#FFFFFF" style={{ flexShrink: 0 }} />
          )}
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {isSelectedA ? 'A Terpilih' : 'Pilih A'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectPhoto(photoB)}
          style={{
            flex: 1,
            minHeight: '48px',
            padding: '8px 10px',
            borderRadius: '14px',
            backgroundColor: isSelectedB ? 'var(--heart)' : 'rgba(255, 255, 255, 0.1)',
            border: isSelectedB ? '1px solid var(--heart)' : '1.5px solid rgba(175, 82, 222, 0.7)',
            color: '#FFFFFF',
            fontSize: '13.5px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            minWidth: 0,
            opacity: locked ? 0.65 : 1,
            transition: 'all 0.18s ease',
          }}
        >
          {locked ? (
            <Lock size={15} style={{ flexShrink: 0 }} />
          ) : (
            <Heart size={16} fill={isSelectedB ? '#FFFFFF' : 'none'} color="#FFFFFF" style={{ flexShrink: 0 }} />
          )}
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {isSelectedB ? 'B Terpilih' : 'Pilih B'}
          </span>
        </button>
      </div>

      {/* ─── QUICK VISUAL PHOTO PICKER SHEET (1-TAP SWAP ANY PHOTO A/B) ───── */}
      {pickerSlot && (
        <div
          onClick={() => setPickerSlot(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2200,
            backgroundColor: 'rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            animation: 'fadeIn 0.16s ease-out',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="raw-util-reveal"
            style={{
              width: '100%',
              maxWidth: '540px',
              maxHeight: '72dvh',
              backgroundColor: '#16161B',
              borderTopLeftRadius: '22px',
              borderTopRightRadius: '22px',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderBottom: 'none',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              paddingBottom: 'max(14px, env(safe-area-inset-bottom))',
            }}
          >
            {/* Picker Header */}
            <div
              style={{
                padding: '14px 16px 10px',
                borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    backgroundColor: pickerSlot === 'A' ? '#0A84FF' : '#AF52DE',
                    color: '#FFFFFF',
                    fontSize: '12px',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {pickerSlot}
                </span>
                <span style={{ fontSize: '14.5px', fontWeight: 800, color: '#FFFFFF' }}>
                  Pilih Foto untuk {pickerSlot}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <div
                  style={{
                    display: 'inline-flex',
                    padding: '2px',
                    borderRadius: '9999px',
                    backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setPickerFilter('all')}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '9999px',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      backgroundColor: pickerFilter === 'all' ? '#FFFFFF' : 'transparent',
                      color: pickerFilter === 'all' ? '#111827' : 'rgba(255, 255, 255, 0.7)',
                    }}
                  >
                    Semua ({photos.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerFilter('selected')}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '9999px',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      backgroundColor: pickerFilter === 'selected' ? '#FF2D55' : 'transparent',
                      color: pickerFilter === 'selected' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.7)',
                    }}
                  >
                    ❤️ ({selectedFileNames.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setPickerSlot(null)}
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    backgroundColor: 'rgba(255, 255, 255, 0.12)',
                    color: '#FFFFFF',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  aria-label="Tutup pemilih foto"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Thumbnail Grid (RAM-safe =w300, watermark-protected) */}
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '12px',
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: '8px',
              }}
            >
              {pickerPhotos.map(({ photo, idx }) => {
                const isSlotA = idx === indexA;
                const isSlotB = idx === indexB;
                const isHearted = selectedFileNames.includes(photo.name);
                return (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => handlePickFromDrawer(idx)}
                    className={`no-save-preview ${hasWatermark ? 'watermark-protected' : ''}`}
                    style={{
                      position: 'relative',
                      aspectRatio: '1',
                      borderRadius: '10px',
                      overflow: 'hidden',
                      backgroundColor: '#24242A',
                      border: isSlotA
                        ? '2.5px solid #0A84FF'
                        : isSlotB
                          ? '2.5px solid #AF52DE'
                          : '1px solid rgba(255, 255, 255, 0.1)',
                      padding: 0,
                    }}
                  >
                    <img
                      src={getComparePhotoSrc(photo, 'thumb')}
                      alt={photo.name}
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', pointerEvents: 'none' }}
                    />
                    {hasWatermark && (
                      <PhotoWatermark studioName={studioName} size="sm" compact />
                    )}
                    {(isSlotA || isSlotB) && (
                      <span
                        style={{
                          position: 'absolute',
                          top: '4px',
                          left: '4px',
                          width: '20px',
                          height: '20px',
                          borderRadius: '50%',
                          backgroundColor: isSlotA ? '#0A84FF' : '#AF52DE',
                          color: '#FFFFFF',
                          fontSize: '10.5px',
                          fontWeight: 800,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {isSlotA ? 'A' : 'B'}
                      </span>
                    )}
                    {isHearted && (
                      <span
                        style={{
                          position: 'absolute',
                          top: '4px',
                          right: '4px',
                          width: '18px',
                          height: '18px',
                          borderRadius: '50%',
                          backgroundColor: '#FF2D55',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Heart size={10} fill="#FFFFFF" color="#FFFFFF" />
                      </span>
                    )}
                    <span
                      style={{
                        position: 'absolute',
                        bottom: '3px',
                        right: '4px',
                        padding: '1px 5px',
                        borderRadius: '5px',
                        backgroundColor: 'rgba(0, 0, 0, 0.65)',
                        color: '#FFFFFF',
                        fontSize: '9.5px',
                        fontWeight: 700,
                      }}
                    >
                      #{idx + 1}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
