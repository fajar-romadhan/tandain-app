import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, Inbox, CheckCircle2 } from 'lucide-react';
import type { ProjectStatus } from '../types';

interface StatusBadgeProps {
  status: ProjectStatus;
  className?: string;
  animateOnChange?: boolean;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  className = '',
  animateOnChange = true,
}) => {
  const prevStatusRef = useRef<ProjectStatus>(status);
  const [animating, setAnimating] = useState(false);

  useEffect(() => {
    if (prevStatusRef.current !== status) {
      prevStatusRef.current = status;
      if (animateOnChange) {
        setAnimating(true);
        const timer = setTimeout(() => setAnimating(false), 700);
        return () => clearTimeout(timer);
      }
    }
  }, [status, animateOnChange]);

  const animationClass = animating
    ? status === 'udah_kirim'
      ? 'animate-badge-pop'
      : status === 'selesai'
      ? 'animate-badge-success'
      : 'animate-badge-pop'
    : '';

  const baseStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '4px 12px',
    borderRadius: '9999px',
    fontSize: '12px',
    fontWeight: 600,
    lineHeight: 1.2,
    whiteSpace: 'nowrap',
    transition: 'all 0.25s ease',
  };

  switch (status) {
    case 'belum_dibuka':
      return (
        <span
          className={`${animationClass} ${className}`}
          style={{
            ...baseStyle,
            backgroundColor: 'rgba(142, 142, 147, 0.1)',
            color: '#636366',
            border: '1px solid rgba(142, 142, 147, 0.22)',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.03)',
          }}
        >
          <Inbox size={12} />
          <span>Belum dibuka</span>
        </span>
      );
    case 'lagi_milih':
      return (
        <span
          className={`${animationClass} ${className}`}
          style={{
            ...baseStyle,
            backgroundColor: 'rgba(255, 149, 0, 0.12)',
            color: '#B25E00',
            border: '1px solid rgba(255, 149, 0, 0.28)',
            boxShadow: '0 1px 4px rgba(255, 149, 0, 0.08)',
          }}
        >
          <span className="status-dot-pulse" style={{ backgroundColor: '#FF9500' }} />
          <span>Lagi milih</span>
        </span>
      );
    case 'udah_kirim':
      return (
        <span
          className={`${animationClass} ${className}`}
          style={{
            ...baseStyle,
            padding: '4px 13px',
            fontWeight: 700,
            background: 'linear-gradient(135deg, rgba(255, 45, 85, 0.15) 0%, rgba(255, 45, 85, 0.08) 100%)',
            color: '#D70040',
            border: '1px solid rgba(255, 45, 85, 0.32)',
            boxShadow: '0 2px 8px rgba(255, 45, 85, 0.14)',
            letterSpacing: '-0.1px',
          }}
        >
          <Sparkles size={13} style={{ color: '#FF2D55' }} />
          <span>Udah kirim 🎉</span>
        </span>
      );
    case 'selesai':
      return (
        <span
          className={`${animationClass} ${className}`}
          style={{
            ...baseStyle,
            padding: '4px 13px',
            background: 'linear-gradient(135deg, rgba(52, 199, 89, 0.15) 0%, rgba(52, 199, 89, 0.08) 100%)',
            color: '#1F8A3B',
            border: '1px solid rgba(52, 199, 89, 0.32)',
            boxShadow: '0 2px 8px rgba(52, 199, 89, 0.12)',
          }}
        >
          <CheckCircle2 size={13} style={{ color: '#34C759' }} />
          <span>Selesai ✓</span>
        </span>
      );
    default:
      return null;
  }
};
