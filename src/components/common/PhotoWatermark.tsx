import React from 'react';
import { Camera } from 'lucide-react';

interface PhotoWatermarkProps {
  studioName?: string;
  /** Nama / nomor file foto (mis. IMG_4821.JPG) yang otomatis ditampilkan di watermark tengah */
  fileName?: string;
  size?: 'sm' | 'md' | 'lg';
  /** Mode ringkas untuk thumbnail sangat kecil (3 kolom HP / modal review) */
  compact?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/** Memendekkan nama file sangat panjang sambil mempertahankan akhiran nomor uniknya */
function formatWatermarkFileName(raw?: string, maxLen = 24): string {
  if (!raw) return '';
  const cleaned = raw.trim();
  if (cleaned.length <= maxLen) return cleaned;
  const dotIdx = cleaned.lastIndexOf('.');
  const base = dotIdx > 0 ? cleaned.slice(0, dotIdx) : cleaned;
  if (base.length <= maxLen) return base;
  return `…${base.slice(-(maxLen - 1))}`;
}

/**
 * PhotoWatermark — Watermark 2 lapis ringan (Pure CSS, nol Canvas, hemat RAM HP):
 * 1. Lapisan tengah semi-transparan (Nama Studio + Nama/Nomor File) yang tidak bisa di-crop pinggir
 *    namun tetap halus agar klien nyaman menilai ekspresi wajah.
 * 2. Pill minimalis di bagian atas (disembunyikan pada mode compact agar thumbnail 3-kolom HP bersih).
 */
export const PhotoWatermark: React.FC<PhotoWatermarkProps> = ({
  studioName,
  fileName,
  size = 'md',
  compact = false,
  className = '',
  style = {},
}) => {
  const displayBrand =
    studioName && studioName.trim().length > 0 ? studioName.trim() : 'TANDAIN STUDIO';
  const displayFile = formatWatermarkFileName(fileName, size === 'sm' ? 18 : 26);

  const isSm = size === 'sm';
  const isLg = size === 'lg';

  const iconSize = isSm ? 10 : isLg ? 13 : 11;
  const pillFontSize = isSm ? '9px' : isLg ? '11.5px' : '10.5px';
  const tagSize = isSm ? '7.5px' : isLg ? '9.5px' : '8.5px';
  const padding = isSm ? '3px 9px' : isLg ? '5px 14px' : '4px 12px';
  const gap = isSm ? '4px' : '6px';
  const topPos = isSm ? '8px' : isLg ? '18px' : '14px';

  const centerBrandSize = compact ? '9px' : isSm ? '10.5px' : isLg ? '14px' : '12.5px';
  const centerFileSize = compact ? '9.5px' : isSm ? '11px' : isLg ? '16px' : '13.5px';

  return (
    <div
      className={`pro-photo-watermark-layer ${className}`}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 5,
        pointerEvents: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        overflow: 'hidden',
      }}
      aria-hidden="true"
    >
      {/* Lapisan 1: Watermark Tengah Halus (Studio + Nama/Nomor File — Anti-Crop Pinggir) */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: compact ? '4px' : '12px',
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: compact ? '1px' : '3px',
            transform: compact ? 'rotate(-14deg)' : 'rotate(-16deg)',
            textAlign: 'center',
            maxWidth: '94%',
            padding: compact ? '3px 6px' : isLg ? '8px 18px' : '6px 12px',
            borderRadius: '10px',
            backgroundColor: 'rgba(10, 12, 18, 0.16)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
          }}
        >
          <span
            style={{
              color: 'rgba(255, 255, 255, 0.62)',
              fontSize: centerBrandSize,
              fontWeight: 800,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              textShadow: '0 1px 4px rgba(0, 0, 0, 0.72), 0 0 10px rgba(0, 0, 0, 0.4)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: compact ? '88px' : isSm ? '150px' : '260px',
              lineHeight: 1.2,
            }}
          >
            {displayBrand}
          </span>
          {displayFile && (
            <span
              style={{
                color: 'rgba(255, 255, 255, 0.78)',
                fontSize: centerFileSize,
                fontWeight: 700,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                letterSpacing: '0.06em',
                textShadow: '0 1px 4px rgba(0, 0, 0, 0.8), 0 0 10px rgba(0, 0, 0, 0.45)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: compact ? '92px' : isSm ? '160px' : '280px',
                lineHeight: 1.2,
              }}
            >
              {displayFile}
            </span>
          )}
        </div>
      </div>

      {/* Lapisan 2: Pill Minimalis Atas (Disembunyikan di compact agar tidak menutupi thumbnail kecil) */}
      {!compact && (
        <div
          className="pro-photo-watermark"
          style={{
            position: 'absolute',
            top: topPos,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'inline-flex',
            alignItems: 'center',
            gap,
            padding,
            backgroundColor: 'rgba(10, 12, 18, 0.58)',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            border: '1px solid rgba(255, 255, 255, 0.18)',
            borderRadius: '9999px',
            boxShadow: '0 4px 14px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
            maxWidth: isSm ? '84%' : '88%',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            animation: 'fadeInWatermark 0.25s ease-out forwards',
            ...style,
          }}
        >
          <Camera
            size={iconSize}
            strokeWidth={2.4}
            style={{
              color: 'rgba(255, 255, 255, 0.92)',
              flexShrink: 0,
              filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5))',
            }}
          />
          <span
            style={{
              color: '#FFFFFF',
              fontSize: pillFontSize,
              fontWeight: 700,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              textShadow: '0 1px 3px rgba(0, 0, 0, 0.7)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              maxWidth: isSm ? '96px' : '180px',
            }}
          >
            {displayBrand}
          </span>
          <span
            style={{
              color: 'rgba(255, 255, 255, 0.35)',
              fontSize: '9px',
              lineHeight: 1,
              flexShrink: 0,
            }}
          >
            •
          </span>
          <span
            style={{
              color: 'rgba(255, 255, 255, 0.75)',
              fontSize: tagSize,
              fontWeight: 600,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              flexShrink: 0,
            }}
          >
            PROOF
          </span>
        </div>
      )}
    </div>
  );
};
