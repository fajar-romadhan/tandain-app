import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Heart,
  RotateCcw,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  Download,
  Loader2,
  ZoomIn,
  ZoomOut,
  Columns2,
} from 'lucide-react';
import type { Photo } from '../../types';
import { downloadPhotoHd } from '../../services/photoDownload';
import { PhotoWatermark } from '../common/PhotoWatermark';

interface ClientSwipeModeProps {
  photos: Photo[];
  selectedFileNames: string[];
  quota: number;
  onToggleSelect: (filename: string) => void;
  onClose: () => void;
  onOpenCompare?: (indexA: number, indexB: number) => void;
  hasWatermark?: boolean;
  studioName?: string;
  initialIndex?: number;
}

export const ClientSwipeMode: React.FC<ClientSwipeModeProps> = ({
  photos,
  selectedFileNames,
  quota,
  onToggleSelect,
  onClose,
  onOpenCompare,
  hasWatermark = false,
  studioName,
  initialIndex = 0,
}) => {
  // Initialize to initialIndex clamped to valid range
  const [currentIndex, setCurrentIndex] = useState<number>(() =>
    Math.max(0, Math.min(initialIndex, Math.max(0, photos.length - 1)))
  );

  const [, setHistory] = useState<{ index: number; wasSelectedBefore: boolean }[]>([]);
  const [dragOffset, setDragOffset] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [exitDirection, setExitDirection] = useState<'right' | 'left' | 'back' | null>(null);
  const [quotaToast, setQuotaToast] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadToast, setDownloadToast] = useState<string | null>(null);

  // Zoom & Pan State (Supports buttons, double-tap, and touch pinch gestures)
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const isPinchingRef = useRef<boolean>(false);
  const pinchStartDistRef = useRef<number>(0);
  const pinchStartScaleRef = useRef<number>(1);
  const isPanningRef = useRef<boolean>(false);
  const panStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const currentPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastTapTimeRef = useRef<number>(0);

  const handleZoomIn = () => {
    setZoomScale((prev) => Math.min(3.5, Number((prev + 0.5).toFixed(1))));
  };

  const handleZoomOut = () => {
    setZoomScale((prev) => {
      const next = Math.max(1, Number((prev - 0.5).toFixed(1)));
      if (next <= 1.05) {
        setPanOffset({ x: 0, y: 0 });
        currentPanRef.current = { x: 0, y: 0 };
        return 1;
      }
      return next;
    });
  };

  const handleResetZoom = () => {
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    currentPanRef.current = { x: 0, y: 0 };
  };

  const handleToggleZoom = () => {
    if (zoomScale > 1.05) {
      handleResetZoom();
    } else {
      setZoomScale(2);
    }
  };

  // Reset zoom on photo navigation
  useEffect(() => {
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    currentPanRef.current = { x: 0, y: 0 };
  }, [currentIndex]);

  const handleDownload = async (photo: Photo) => {
    if (hasWatermark) return;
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

  const isDraggingRef = useRef<boolean>(false);
  const startXRef = useRef<number>(0);
  const startYRef = useRef<number>(0);
  const dragOffsetRef = useRef<number>(0);
  const isPointerDownRef = useRef<boolean>(false);
  const isHorizontalGestureRef = useRef<boolean | null>(null);

  // Preload next images for 0-latency instant rendering
  useEffect(() => {
    [currentIndex + 1, currentIndex + 2, currentIndex + 3].forEach((idx) => {
      if (photos[idx]) {
        const img = new Image();
        img.src = photos[idx].url || photos[idx].thumbnailUrl || '';
      }
    });
  }, [currentIndex, photos]);

  const currentPhoto = photos[currentIndex];
  const bgPhoto =
    exitDirection === 'back'
      ? currentIndex > 0
        ? photos[currentIndex - 1]
        : null
      : currentIndex + 1 < photos.length
      ? photos[currentIndex + 1]
      : null;
  const isSelected = currentPhoto ? selectedFileNames.includes(currentPhoto.name) : false;

  // Trigger swipe action (Choose = right, Skip = left)
  const triggerSwipe = useCallback(
    (choose: boolean) => {
      if (exitDirection) return; // Prevent double trigger while animating exit
      const photo = photos[currentIndex];
      if (!photo) return;

      const photoSelected = selectedFileNames.includes(photo.name);

      if (choose) {
        // Swiping right: PILIH
        if (!photoSelected) {
          if (selectedFileNames.length >= quota) {
            // Quota is full! Show toast and bounce back
            setQuotaToast(`Kuota ${quota} foto sudah penuh! Batalkan foto lain dulu atau lewati foto ini.`);
            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              try { navigator.vibrate([40, 60, 40]); } catch {}
            }
            setDragOffset(0);
            dragOffsetRef.current = 0;
            return;
          }
          onToggleSelect(photo.name);
        }
      } else {
        // Swiping left: LEWATI
        if (photoSelected) {
          onToggleSelect(photo.name);
        }
      }

      // Record history for Undo
      setHistory((prev) => [...prev, { index: currentIndex, wasSelectedBefore: photoSelected }]);

      // Trigger smooth physics-based fly-out exit animation
      setExitDirection(choose ? 'right' : 'left');
      setDragOffset(0);
      dragOffsetRef.current = 0;
      setZoomScale(1);
      setPanOffset({ x: 0, y: 0 });
      currentPanRef.current = { x: 0, y: 0 };

      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(choose ? [15, 25, 20] : 12);
        } catch {}
      }

      setTimeout(() => {
        setCurrentIndex((prev) => prev + 1);
        setExitDirection(null);
      }, 280);
    },
    [currentIndex, exitDirection, photos, selectedFileNames, quota, onToggleSelect]
  );

  // Navigate to previous photo with smooth swipe-back animation
  const handlePrevPhoto = useCallback(() => {
    if (exitDirection || currentIndex <= 0) return;

    setExitDirection('back');
    setDragOffset(0);
    dragOffsetRef.current = 0;
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    currentPanRef.current = { x: 0, y: 0 };

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try { navigator.vibrate(12); } catch {}
    }

    setTimeout(() => {
      setHistory((prev) => {
        if (prev.length > 0) {
          const last = prev[prev.length - 1];
          const prevPhoto = photos[last.index];
          if (prevPhoto) {
            const currentlySelected = selectedFileNames.includes(prevPhoto.name);
            if (currentlySelected !== last.wasSelectedBefore) {
              onToggleSelect(prevPhoto.name);
            }
          }
          setCurrentIndex(last.index);
          return prev.slice(0, -1);
        } else {
          // If history is empty, simply move to previous photo cleanly!
          setCurrentIndex((curr) => Math.max(0, curr - 1));
          return prev;
        }
      });
      setExitDirection(null);
    }, 280);
  }, [exitDirection, currentIndex, photos, selectedFileNames, onToggleSelect]);

  // Navigate to next photo with smooth forward swipe animation
  const handleNextPhoto = useCallback(() => {
    if (exitDirection || currentIndex >= photos.length - 1) return;

    setExitDirection('left');
    setDragOffset(0);
    dragOffsetRef.current = 0;
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    currentPanRef.current = { x: 0, y: 0 };

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try { navigator.vibrate(12); } catch {}
    }

    setTimeout(() => {
      setCurrentIndex((curr) => Math.min(photos.length - 1, curr + 1));
      setExitDirection(null);
    }, 280);
  }, [exitDirection, currentIndex, photos.length]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') triggerSwipe(true);
      if (e.key === 'ArrowLeft') triggerSwipe(false);
      if (e.key === 'Backspace' || e.key.toLowerCase() === 'z') handlePrevPhoto();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [triggerSwipe, handlePrevPhoto, onClose]);

  // Auto-dismiss quota toast
  useEffect(() => {
    if (!quotaToast) return;
    const t = setTimeout(() => setQuotaToast(null), 3000);
    return () => clearTimeout(t);
  }, [quotaToast]);

  // ---------------------------------------------------------------------------
  // Pointer & Touch Handlers (Multi-Touch Pinch-to-Zoom on Mobile + Pan on Drag)
  // ---------------------------------------------------------------------------
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (exitDirection || !currentPhoto) return;
    if (e.button !== 0) return;

    if (zoomScale > 1.05) {
      // Zoomed mode -> pan image
      isPanningRef.current = true;
      panStartRef.current = {
        x: e.clientX - currentPanRef.current.x,
        y: e.clientY - currentPanRef.current.y,
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      return;
    }

    // Normal mode -> card swipe
    isPointerDownRef.current = true;
    isDraggingRef.current = true;
    setIsDragging(true);
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    dragOffsetRef.current = 0;
    isHorizontalGestureRef.current = null;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPanningRef.current && zoomScale > 1.05) {
      const maxPanX = (zoomScale - 1) * 200;
      const maxPanY = (zoomScale - 1) * 240;
      const nextX = Math.max(-maxPanX, Math.min(maxPanX, e.clientX - panStartRef.current.x));
      const nextY = Math.max(-maxPanY, Math.min(maxPanY, e.clientY - panStartRef.current.y));
      currentPanRef.current = { x: nextX, y: nextY };
      setPanOffset({ x: nextX, y: nextY });
      return;
    }

    if (!isDraggingRef.current) return;

    const diffX = e.clientX - startXRef.current;
    const diffY = e.clientY - startYRef.current;

    // Detect gesture axis on initial movement (> 6px)
    if (isHorizontalGestureRef.current === null) {
      if (Math.abs(diffX) > 6 || Math.abs(diffY) > 6) {
        isHorizontalGestureRef.current = Math.abs(diffX) >= Math.abs(diffY);
      }
    }

    if (isHorizontalGestureRef.current === true) {
      dragOffsetRef.current = diffX;
      setDragOffset(diffX);
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPanningRef.current) {
      isPanningRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      return;
    }

    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    isPointerDownRef.current = false;
    setIsDragging(false);

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}

    const offset = dragOffsetRef.current;
    const threshold = 65; // swipe trigger threshold in px

    if (offset > threshold) {
      triggerSwipe(true); // Swipe right -> choose
    } else if (offset < -threshold) {
      triggerSwipe(false); // Swipe left -> skip
    } else {
      // Bounce back to center
      setDragOffset(0);
      dragOffsetRef.current = 0;
    }
  };

  // Touch Handlers for Pinch-to-Zoom Gesture (Multi-Touch on Mobile HP)
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      isPinchingRef.current = true;
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      pinchStartDistRef.current = dist;
      pinchStartScaleRef.current = zoomScale;
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapTimeRef.current < 280) {
        handleToggleZoom();
      }
      lastTapTimeRef.current = now;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isPinchingRef.current && e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (pinchStartDistRef.current > 0) {
        const factor = dist / pinchStartDistRef.current;
        const newScale = Math.min(3.5, Math.max(1, pinchStartScaleRef.current * factor));
        setZoomScale(Number(newScale.toFixed(2)));
        if (newScale <= 1.05) {
          setPanOffset({ x: 0, y: 0 });
          currentPanRef.current = { x: 0, y: 0 };
        }
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      isPinchingRef.current = false;
      if (zoomScale < 1.05) {
        setZoomScale(1);
        setPanOffset({ x: 0, y: 0 });
        currentPanRef.current = { x: 0, y: 0 };
      }
    }
  };

  // Stamp opacity calculation
  const rightOpacity = Math.min(1, Math.max(0, dragOffset / 55));
  const leftOpacity = Math.min(1, Math.max(0, -dragOffset / 55));

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        height: '100dvh',
        zIndex: 2000,
        backgroundColor: '#0F0F12',
        display: 'flex',
        flexDirection: 'column',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        overflow: 'hidden',
        touchAction: 'none',
      }}
    >
      {/* Top Header — Clean 1-Line Mobile-First (Zero Wrap) */}
      <div
        className="safe-top"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          padding: 'max(10px, env(safe-area-inset-top)) 12px 8px',
          zIndex: 10,
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          onClick={onClose}
          style={{
            height: '36px',
            padding: '0 12px',
            borderRadius: '9999px',
            backgroundColor: 'rgba(255, 255, 255, 0.14)',
            border: '1px solid rgba(255, 255, 255, 0.16)',
            color: '#FFFFFF',
            fontSize: '12.5px',
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          <ArrowLeft size={15} /> Grid
        </button>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            padding: '5px 12px',
            borderRadius: '9999px',
            backgroundColor: 'rgba(255, 255, 255, 0.08)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            whiteSpace: 'nowrap',
            minWidth: 0,
          }}
        >
          <Heart size={13} fill="#FF2D55" color="#FF2D55" style={{ flexShrink: 0 }} />
          <span style={{ fontSize: '13.5px', fontWeight: 800, color: '#FFFFFF' }}>
            {selectedFileNames.length}/{quota}
          </span>
          <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'rgba(255, 255, 255, 0.48)' }}>
            · {Math.min(currentIndex + 1, photos.length)}/{photos.length}
          </span>
        </div>

        {onOpenCompare && photos.length >= 2 && currentPhoto ? (
          <button
            type="button"
            onClick={() => {
              const partnerIdx = currentIndex + 1 < photos.length ? currentIndex + 1 : Math.max(0, currentIndex - 1);
              onOpenCompare(currentIndex, partnerIdx);
            }}
            style={{
              height: '36px',
              padding: '0 11px',
              borderRadius: '9999px',
              backgroundColor: 'rgba(10, 132, 255, 0.24)',
              border: '1px solid rgba(100, 210, 255, 0.35)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              color: '#FFFFFF',
              fontSize: '12.5px',
              fontWeight: 700,
              whiteSpace: 'nowrap',
              flexShrink: 0,
              cursor: 'pointer',
            }}
            title="Bandingkan dengan foto sebelahnya"
            aria-label="Bandingkan 2 foto"
          >
            <Columns2 size={14} />
            <span>Banding</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              backgroundColor: 'rgba(255, 255, 255, 0.12)',
              color: '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
            aria-label="Tutup Mode Swipe"
          >
            <X size={17} />
          </button>
        )}
      </div>

      {/* Quota Toast Notification */}
      {quotaToast && (
        <div
          style={{
            position: 'absolute',
            top: '75px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 100,
            backgroundColor: '#FF9500',
            color: '#FFFFFF',
            padding: '10px 18px',
            borderRadius: '9999px',
            fontSize: '13px',
            fontWeight: 700,
            boxShadow: '0 8px 24px rgba(255, 149, 0, 0.4)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            maxWidth: '90%',
            textAlign: 'center',
            animation: 'fadeIn 0.2s ease',
          }}
        >
          <AlertCircle size={18} />
          <span>{quotaToast}</span>
        </div>
      )}

      {/* Download Toast Notification */}
      {downloadToast && (
        <div
          style={{
            position: 'absolute',
            top: '75px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 100,
            backgroundColor: 'rgba(20, 20, 24, 0.95)',
            color: '#FFFFFF',
            padding: '10px 18px',
            borderRadius: '9999px',
            fontSize: '13px',
            fontWeight: 600,
            border: '1px solid rgba(255, 255, 255, 0.25)',
            boxShadow: '0 8px 28px rgba(0, 0, 0, 0.55)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            maxWidth: '90%',
            textAlign: 'center',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            animation: 'fadeIn 0.2s ease',
          }}
        >
          <Download size={16} />
          <span>{downloadToast}</span>
        </div>
      )}

      {/* Card Deck Area (Clean Full-Focus Photo Canvas) */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          padding: '2px 12px 6px',
          overflow: 'hidden',
        }}
      >
        {/* Navigation Arrows for Laptop / Desktop */}
        {currentIndex > 0 && currentPhoto && (
          <button
            type="button"
            onClick={handlePrevPhoto}
            className="desktop-swipe-arrow"
            style={{
              position: 'absolute',
              left: 'max(12px, calc(50% - 245px))',
              zIndex: 30,
              width: '44px',
              height: '44px',
              borderRadius: '50%',
              backgroundColor: 'rgba(255, 255, 255, 0.95)',
              border: 'none',
              boxShadow: '0 4px 16px rgba(0,0,0,0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#1C1C1E',
              cursor: 'pointer',
              transition: 'transform 0.15s ease, background-color 0.15s ease',
            }}
            title="Foto Sebelumnya"
            aria-label="Foto Sebelumnya"
          >
            <ChevronLeft size={24} />
          </button>
        )}

        {currentIndex < photos.length - 1 && currentPhoto && (
          <button
            type="button"
            onClick={handleNextPhoto}
            className="desktop-swipe-arrow"
            style={{
              position: 'absolute',
              right: 'max(12px, calc(50% - 245px))',
              zIndex: 30,
              width: '44px',
              height: '44px',
              borderRadius: '50%',
              backgroundColor: 'rgba(255, 255, 255, 0.95)',
              border: 'none',
              boxShadow: '0 4px 16px rgba(0,0,0,0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#1C1C1E',
              cursor: 'pointer',
              transition: 'transform 0.15s ease, background-color 0.15s ease',
            }}
            title="Foto Selanjutnya"
            aria-label="Foto Selanjutnya"
          >
            <ChevronRight size={24} />
          </button>
        )}

        {/* --- Card 2: Background Card (Smoothly scales up from beneath) --- */}
        {bgPhoto && (
          <div
            style={{
              width: '100%',
              maxWidth: '430px',
              height: 'calc(100dvh - 178px)',
              maxHeight: '620px',
              position: 'absolute',
              borderRadius: '24px',
              overflow: 'hidden',
              backgroundColor: '#18181B',
              boxShadow: '0 10px 30px rgba(0, 0, 0, 0.3)',
              zIndex: 1,
              willChange: 'transform, opacity',
              transform: exitDirection
                ? 'translate3d(0, 0, 0) scale(1)'
                : `translate3d(0, ${10 - Math.min(10, Math.abs(dragOffset) / 35)}px, 0) scale(${
                    0.94 + Math.min(0.06, Math.abs(dragOffset) / 600)
                  })`,
              opacity: exitDirection ? 1 : 0.75 + Math.min(0.25, Math.abs(dragOffset) / 250),
              transition: isDragging
                ? 'none'
                : 'transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.28s ease',
              pointerEvents: 'none',
            }}
          >
            <img
              src={bgPhoto.url || bgPhoto.thumbnailUrl}
              alt={bgPhoto.name}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                display: 'block',
                backgroundColor: '#121214',
              }}
              draggable={false}
            />
          </div>
        )}

        {/* --- Card 1: Active Top Card --- */}
        {currentPhoto ? (
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onDoubleClick={handleToggleZoom}
            onContextMenu={(e) => {
              if (hasWatermark) e.preventDefault();
            }}
            className={`card-ios no-save-preview ${hasWatermark ? 'watermark-protected' : ''}`}
            style={{
              width: '100%',
              maxWidth: '430px',
              height: 'calc(100dvh - 178px)',
              maxHeight: '620px',
              position: 'relative',
              borderRadius: '24px',
              overflow: 'hidden',
              backgroundColor: '#121214',
              boxShadow: '0 18px 45px rgba(0, 0, 0, 0.45)',
              zIndex: 2,
              touchAction: 'none',
              cursor:
                zoomScale > 1.05
                  ? isPanningRef.current
                    ? 'grabbing'
                    : 'grab'
                  : isDragging
                  ? 'grabbing'
                  : 'grab',
              willChange: 'transform, opacity',
              transform:
                exitDirection === 'right' || exitDirection === 'back'
                  ? 'translate3d(min(580px, 110vw), 30px, 0) rotate(16deg)'
                  : exitDirection === 'left'
                  ? 'translate3d(max(-580px, -110vw), 30px, 0) rotate(-16deg)'
                  : `translate3d(${dragOffset}px, ${Math.abs(dragOffset) * 0.08}px, 0) rotate(${dragOffset * 0.045}deg)`,
              opacity: exitDirection ? 0 : 1,
              transition: isDragging
                ? 'none'
                : exitDirection
                ? 'transform 0.28s cubic-bezier(0.2, 0.9, 0.3, 1), opacity 0.22s ease-out'
                : 'transform 0.28s cubic-bezier(0.175, 0.885, 0.32, 1.25)',
            }}
          >
            {/* Minimal Floating Zoom Chip (compact at 100%, expands only when zoomed) */}
            <div
              style={{
                position: 'absolute',
                top: '12px',
                right: '12px',
                zIndex: 25,
                display: 'flex',
                alignItems: 'center',
                gap: '2px',
                padding: zoomScale > 1.05 ? '3px 6px' : '0',
                borderRadius: '9999px',
                backgroundColor: 'rgba(0, 0, 0, 0.62)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                userSelect: 'none',
              }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {zoomScale > 1.05 ? (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleZoomOut();
                    }}
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '50%',
                      color: '#FFFFFF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    aria-label="Perkecil Zoom"
                  >
                    <ZoomOut size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleResetZoom();
                    }}
                    style={{
                      padding: '3px 7px',
                      borderRadius: '9999px',
                      backgroundColor: 'rgba(10, 132, 255, 0.45)',
                      color: '#64D2FF',
                      fontSize: '11px',
                      fontWeight: 700,
                      minWidth: '42px',
                    }}
                    title="Reset zoom ke 100%"
                  >
                    {Math.round(zoomScale * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleZoomIn();
                    }}
                    disabled={zoomScale >= 3.5}
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '50%',
                      color: zoomScale >= 3.5 ? 'rgba(255, 255, 255, 0.35)' : '#FFFFFF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    aria-label="Perbesar Zoom"
                  >
                    <ZoomIn size={15} />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleZoom();
                  }}
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  title="Perbesar 2× (atau ketuk 2× foto)"
                  aria-label="Perbesar foto"
                >
                  <ZoomIn size={16} />
                </button>
              )}
            </div>

            {/* Micro-hint when zoomed */}
            {zoomScale > 1.05 && (
              <div
                style={{
                  position: 'absolute',
                  top: '56px',
                  left: '16px',
                  zIndex: 25,
                  padding: '4px 10px',
                  borderRadius: '9999px',
                  backgroundColor: 'rgba(0, 0, 0, 0.72)',
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                  color: '#64D2FF',
                  fontSize: '11px',
                  fontWeight: 600,
                  border: '1px solid rgba(100, 210, 255, 0.3)',
                  pointerEvents: 'none',
                  animation: 'fadeIn 0.2s ease',
                }}
              >
                🔍 Geser foto untuk memeriksa detail • Ketuk 2x untuk reset
              </div>
            )}

            {/* Inner Photo Container with Zoom & Pan Transform */}
            <div
              style={{
                width: '100%',
                height: '100%',
                overflow: 'hidden',
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img
                src={currentPhoto.url || currentPhoto.thumbnailUrl}
                alt={currentPhoto.name}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  display: 'block',
                  transform: `scale(${zoomScale}) translate3d(${panOffset.x / zoomScale}px, ${panOffset.y / zoomScale}px, 0)`,
                  transition:
                    isPinchingRef.current || isPanningRef.current
                      ? 'none'
                      : 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
                  willChange: 'transform',
                  userSelect: 'none',
                  pointerEvents: 'none',
                }}
                draggable={false}
              />
            </div>

            {/* Pro Photographer Watermark (Tengah + Pill Nama File) */}
            {hasWatermark && (
              <PhotoWatermark studioName={studioName} fileName={currentPhoto.name} size="md" />
            )}

            {/* Clean Bottom Photo Info Overlay (Single download action stays in thumb dock below) */}
            <div
              style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                right: 0,
                padding: '28px 16px 14px',
                background: 'linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.32) 60%, transparent 100%)',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                gap: '10px',
                zIndex: 4,
                pointerEvents: 'none',
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <p style={{ fontSize: '15px', fontWeight: 700, textShadow: '0 1px 4px rgba(0,0,0,0.6)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {currentPhoto.name}
                </p>
                <p style={{ fontSize: '11.5px', opacity: 0.78, marginTop: '2px' }}>
                  {isSelected ? '❤️ Terpilih · Geser kiri untuk batal' : 'Geser kanan pilih · kiri lewati'}
                </p>
              </div>
              {isSelected && (
                <span
                  style={{
                    padding: '4px 10px',
                    borderRadius: '9999px',
                    backgroundColor: 'rgba(255, 45, 85, 0.9)',
                    fontSize: '11px',
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                >
                  Terpilih
                </span>
              )}
            </div>

            {/* Bumble-Style Swipe Right Stamp (PILIH ❤️) */}
            <div
              style={{
                position: 'absolute',
                top: '28px',
                right: '24px',
                padding: '6px 16px',
                border: '3px solid #34C759',
                borderRadius: '14px',
                color: '#34C759',
                fontWeight: 900,
                fontSize: '20px',
                transform: `rotate(14deg) scale(${0.85 + rightOpacity * 0.25})`,
                backgroundColor: 'rgba(0, 0, 0, 0.7)',
                boxShadow: '0 4px 16px rgba(52, 199, 89, 0.45)',
                opacity: rightOpacity,
                pointerEvents: 'none',
                transition: isDragging ? 'none' : 'opacity 0.15s ease, transform 0.15s ease',
              }}
            >
              PILIH ❤️
            </div>

            {/* Bumble-Style Swipe Left Stamp (LEWATI ✕) */}
            <div
              style={{
                position: 'absolute',
                top: '28px',
                left: '24px',
                padding: '6px 16px',
                border: '3px solid #FF3B30',
                borderRadius: '14px',
                color: '#FF3B30',
                fontWeight: 900,
                fontSize: '20px',
                transform: `rotate(-14deg) scale(${0.85 + leftOpacity * 0.25})`,
                backgroundColor: 'rgba(0, 0, 0, 0.7)',
                boxShadow: '0 4px 16px rgba(255, 59, 48, 0.45)',
                opacity: leftOpacity,
                pointerEvents: 'none',
                transition: isDragging ? 'none' : 'opacity 0.15s ease, transform 0.15s ease',
              }}
            >
              LEWATI ✕
            </div>
          </div>
        ) : (
          /* Finished All Photos Screen */
          <div
            style={{
              textAlign: 'center',
              padding: '36px 24px',
              backgroundColor: '#18181B',
              borderRadius: '24px',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              maxWidth: '380px',
              width: '100%',
              boxShadow: '0 16px 40px rgba(0,0,0,0.5)',
              animation: 'fadeIn 0.3s ease',
            }}
          >
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                backgroundColor: 'rgba(52, 199, 89, 0.15)',
                color: '#34C759',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px',
              }}
            >
              <CheckCircle2 size={36} />
            </div>

            <p style={{ fontSize: '20px', fontWeight: 800, color: '#FFFFFF', marginBottom: '8px' }}>
              Semua Foto Selesai Dilihat! 🎉
            </p>

            <p style={{ fontSize: '14px', color: 'rgba(255, 255, 255, 0.7)', marginBottom: '20px' }}>
              Kamu telah memilih <b style={{ color: '#FF2D55' }}>{selectedFileNames.length}</b> dari jatah{' '}
              <b>{quota}</b> foto.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button
                onClick={onClose}
                className="pill-btn pill-btn-primary"
                style={{ width: '100%', height: '48px', fontSize: '15px', fontWeight: 700 }}
              >
                Cek & Kirim Pilihan
              </button>

              <button
                onClick={() => {
                  setCurrentIndex(0);
                  setDragOffset(0);
                }}
                className="pill-btn pill-btn-secondary"
                style={{ width: '100%', height: '44px', fontSize: '14px', gap: '6px' }}
              >
                <RotateCcw size={16} /> Ulangi dari Awal
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Swipe Action Controls (Ergonomic Thumb Zone) */}
      <div
        className="safe-bottom"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '24px',
          padding: '10px 20px max(20px, env(safe-area-inset-bottom))',
          zIndex: 10,
        }}
      >
        {/* Skip (Left) Button */}
        <button
          onClick={() => triggerSwipe(false)}
          disabled={!currentPhoto || !!exitDirection}
          style={{
            width: '58px',
            height: '58px',
            borderRadius: '50%',
            backgroundColor: 'rgba(255, 255, 255, 0.12)',
            border: '1px solid rgba(255, 255, 255, 0.18)',
            boxShadow: '0 4px 14px rgba(0,0,0,0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FF3B30',
            cursor: !currentPhoto ? 'not-allowed' : 'pointer',
            opacity: !currentPhoto ? 0.4 : 1,
            transition: 'transform 0.15s ease, background-color 0.15s ease',
          }}
          aria-label="Lewati foto"
          title="Lewati (Geser Kiri)"
        >
          <X size={28} strokeWidth={2.5} />
        </button>

        {/* Undo Button */}
        <button
          onClick={handlePrevPhoto}
          disabled={currentIndex <= 0 || !!exitDirection}
          style={{
            width: '46px',
            height: '46px',
            borderRadius: '50%',
            backgroundColor: 'rgba(255, 255, 255, 0.08)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: currentIndex <= 0 ? 'rgba(255, 255, 255, 0.25)' : '#FFCC00',
            opacity: currentIndex <= 0 ? 0.35 : 1,
            cursor: currentIndex <= 0 ? 'not-allowed' : 'pointer',
            transition: 'transform 0.15s ease',
          }}
          aria-label="Foto sebelumnya"
          title="Foto Sebelumnya"
        >
          <RotateCcw size={19} />
        </button>

        {/* Download HD Button (Ergonomic Thumb Access) — disembunyikan saat Watermark aktif */}
        {!hasWatermark && (
          <button
            onClick={() => currentPhoto && handleDownload(currentPhoto)}
            disabled={!currentPhoto || downloadingId === currentPhoto.id}
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              backgroundColor: 'rgba(255, 255, 255, 0.12)',
              border: '1px solid rgba(255, 255, 255, 0.25)',
              boxShadow: '0 4px 14px rgba(0,0,0,0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FFFFFF',
              cursor: !currentPhoto ? 'not-allowed' : 'pointer',
              opacity: !currentPhoto ? 0.4 : 1,
              transition: 'transform 0.15s ease, background-color 0.15s ease',
            }}
            aria-label="Unduh foto resolusi HD asli"
            title="Unduh Foto HD Asli (Google Drive)"
          >
            {downloadingId === currentPhoto?.id ? (
              <Loader2 size={20} className="animate-spin" />
            ) : (
              <Download size={20} />
            )}
          </button>
        )}

        {/* Heart / Choose (Right) Button */}
        <button
          onClick={() => triggerSwipe(true)}
          disabled={!currentPhoto || !!exitDirection}
          style={{
            width: '66px',
            height: '66px',
            borderRadius: '50%',
            backgroundColor: '#FF2D55',
            border: 'none',
            color: '#FFFFFF',
            boxShadow: '0 8px 24px rgba(255, 45, 85, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: !currentPhoto ? 'not-allowed' : 'pointer',
            opacity: !currentPhoto ? 0.4 : 1,
            transition: 'transform 0.15s ease',
          }}
          aria-label="Pilih foto ini"
          title="Pilih Foto (Geser Kanan)"
        >
          <Heart size={32} fill="#FFFFFF" />
        </button>
      </div>
    </div>
  );
};
