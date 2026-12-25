import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';

interface ModernDatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (date: string) => void;
  label?: string;
  placeholder?: string;
}

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

interface PopoverPlacement {
  isMobile: boolean;
  top?: number;
  bottom?: number;
  left?: number;
  width: number;
}

export const ModernDatePicker: React.FC<ModernDatePickerProps> = ({
  value,
  onChange,
  label = 'Tanggal Sesi Foto',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [placement, setPlacement] = useState<PopoverPlacement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const parseDate = (dStr: string) => {
    if (!dStr) return new Date();
    const [y, m, d] = dStr.split('-').map(Number);
    if (!y || !m || !d) return new Date();
    return new Date(y, m - 1, d);
  };

  const selectedDate = parseDate(value);
  const currentYearNow = new Date().getFullYear();

  const [viewYear, setViewYear] = useState<number>(selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(selectedDate.getMonth());

  useEffect(() => {
    const d = parseDate(value);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }, [value]);

  const computePlacement = useCallback(() => {
    if (typeof window === 'undefined' || !triggerRef.current) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMobile = vw < 520;

    if (isMobile) {
      setPlacement({
        isMobile: true,
        width: Math.min(350, vw - 24),
      });
      return;
    }

    const rect = triggerRef.current.getBoundingClientRect();
    const popWidth = Math.min(340, Math.max(300, rect.width));
    const estimatedHeight = 368;
    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;

    const clampedLeft = Math.max(12, Math.min(vw - popWidth - 12, rect.left));

    // Otomatis balik ke ATAS jika ruang bawah kurang & ruang atas lebih lega
    if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
      setPlacement({
        isMobile: false,
        bottom: Math.max(12, vh - rect.top + 8),
        left: clampedLeft,
        width: popWidth,
      });
    } else {
      setPlacement({
        isMobile: false,
        top: Math.max(12, Math.min(vh - estimatedHeight - 12, rect.bottom + 8)),
        left: clampedLeft,
        width: popWidth,
      });
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    computePlacement();

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
      }
    };

    window.addEventListener('resize', computePlacement);
    window.addEventListener('scroll', computePlacement, true);
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('resize', computePlacement);
      window.removeEventListener('scroll', computePlacement, true);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, computePlacement]);

  const handlePrevMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const formatToYmd = (year: number, monthIndex: number, day: number) => {
    const m = String(monthIndex + 1).padStart(2, '0');
    const d = String(day).padStart(2, '0');
    return `${year}-${m}-${d}`;
  };

  const handleSelectDay = (year: number, monthIndex: number, day: number) => {
    const ymd = formatToYmd(year, monthIndex, day);
    onChange(ymd);
    setIsOpen(false);
  };

  const handleSelectToday = (e: React.MouseEvent) => {
    e.stopPropagation();
    const today = new Date();
    const ymd = formatToYmd(today.getFullYear(), today.getMonth(), today.getDate());
    onChange(ymd);
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setIsOpen(false);
  };

  const handleSelectYesterday = (e: React.MouseEvent) => {
    e.stopPropagation();
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const ymd = formatToYmd(d.getFullYear(), d.getMonth(), d.getDate());
    onChange(ymd);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setIsOpen(false);
  };

  // Build grid days
  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const daysInCurrentMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  const prevMonthCells: { day: number; year: number; month: number }[] = [];
  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const d = daysInPrevMonth - i;
    const m = viewMonth === 0 ? 11 : viewMonth - 1;
    const y = viewMonth === 0 ? viewYear - 1 : viewYear;
    prevMonthCells.push({ day: d, year: y, month: m });
  }

  const currentMonthCells: { day: number; year: number; month: number }[] = [];
  for (let i = 1; i <= daysInCurrentMonth; i++) {
    currentMonthCells.push({ day: i, year: viewYear, month: viewMonth });
  }

  const remainingCellsCount = (7 - ((prevMonthCells.length + currentMonthCells.length) % 7)) % 7;
  const nextMonthCells: { day: number; year: number; month: number }[] = [];
  for (let i = 1; i <= remainingCellsCount; i++) {
    const m = viewMonth === 11 ? 0 : viewMonth + 1;
    const y = viewMonth === 11 ? viewYear + 1 : viewYear;
    nextMonthCells.push({ day: i, year: y, month: m });
  }

  const yearOptions: number[] = [];
  const minYear = Math.min(currentYearNow - 5, viewYear - 2);
  const maxYear = Math.max(currentYearNow + 5, viewYear + 2);
  for (let y = minYear; y <= maxYear; y++) {
    yearOptions.push(y);
  }

  const formattedReadableDate = () => {
    if (!value) return 'Pilih Tanggal Sesi';
    const [y, m, d] = value.split('-').map(Number);
    if (!y || !m || !d) return value;
    const dateObj = new Date(y, m - 1, d);
    const dayName = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'][dateObj.getDay()];
    return `${dayName}, ${d} ${MONTH_NAMES[m - 1]} ${y}`;
  };

  const todayStr = formatToYmd(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
  const isToday = value === todayStr;

  const calendarCard = placement && (
    <>
      {placement.isMobile && (
        <div
          onClick={() => setIsOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2499,
            backgroundColor: 'rgba(10, 12, 18, 0.42)',
            backdropFilter: 'blur(4px)',
            WebkitBackdropFilter: 'blur(4px)',
          }}
        />
      )}
      <div
        ref={popoverRef}
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          ...(placement.isMobile
            ? {
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: `${placement.width}px`,
              }
            : {
                top: placement.top !== undefined ? `${placement.top}px` : undefined,
                bottom: placement.bottom !== undefined ? `${placement.bottom}px` : undefined,
                left: `${placement.left}px`,
                width: `${placement.width}px`,
              }),
          maxHeight: 'calc(100dvh - 24px)',
          overflowY: 'auto',
          zIndex: 2500,
          backgroundColor: 'var(--surface)',
          borderRadius: '18px',
          border: '1px solid var(--border)',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.22)',
          padding: '16px',
          animation: placement.isMobile ? 'fadeIn 0.16s ease-out' : 'scaleUp 0.16s cubic-bezier(0.16, 1, 0.3, 1)',
          userSelect: 'none',
        }}
      >
        {/* Calendar Header: Dynamic Month & Year Select + Nav Arrows */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '6px',
            marginBottom: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
            <select
              value={viewMonth}
              onChange={(e) => setViewMonth(Number(e.target.value))}
              aria-label="Pilih bulan"
              style={{
                height: '34px',
                padding: '0 8px',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg)',
                color: 'var(--text)',
                fontSize: '13.5px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {MONTH_NAMES.map((name, idx) => (
                <option key={name} value={idx}>
                  {name}
                </option>
              ))}
            </select>

            <select
              value={viewYear}
              onChange={(e) => setViewYear(Number(e.target.value))}
              aria-label="Pilih tahun"
              style={{
                height: '34px',
                padding: '0 8px',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg)',
                color: 'var(--text)',
                fontSize: '13.5px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {yearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
            <button
              type="button"
              onClick={handlePrevMonth}
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '50%',
                border: '1px solid var(--border-light)',
                backgroundColor: 'var(--bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text)',
                cursor: 'pointer',
              }}
              title="Bulan sebelumnya"
              aria-label="Bulan sebelumnya"
            >
              <ChevronLeft size={16} />
            </button>

            <button
              type="button"
              onClick={handleNextMonth}
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '50%',
                border: '1px solid var(--border-light)',
                backgroundColor: 'var(--bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text)',
                cursor: 'pointer',
              }}
              title="Bulan berikutnya"
              aria-label="Bulan berikutnya"
            >
              <ChevronRight size={16} />
            </button>

            {placement.isMobile && (
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '50%',
                  backgroundColor: 'var(--bg)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-secondary)',
                }}
                aria-label="Tutup kalender"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>

        {/* Quick Preset Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '12px' }}>
          <button
            type="button"
            onClick={handleSelectToday}
            style={{
              padding: '5px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border-light)',
              backgroundColor: 'var(--surface-sunken)',
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--text)',
              cursor: 'pointer',
            }}
          >
            Hari Ini
          </button>
          <button
            type="button"
            onClick={handleSelectYesterday}
            style={{
              padding: '5px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border-light)',
              backgroundColor: 'var(--surface-sunken)',
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--text)',
              cursor: 'pointer',
            }}
          >
            Kemarin
          </button>
        </div>

        {/* Day of Week Labels */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(7, 1fr)',
            textAlign: 'center',
            marginBottom: '6px',
          }}
        >
          {DAY_NAMES.map((name, i) => (
            <span
              key={name}
              style={{
                fontSize: '11.5px',
                fontWeight: 700,
                color: i === 0 ? 'var(--heart)' : 'var(--text-tertiary)',
                padding: '4px 0',
              }}
            >
              {name}
            </span>
          ))}
        </div>

        {/* Days Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(7, 1fr)',
            gap: '4px',
          }}
        >
          {prevMonthCells.map((cell) => (
            <button
              key={`prev-${cell.year}-${cell.month}-${cell.day}`}
              type="button"
              onClick={() => handleSelectDay(cell.year, cell.month, cell.day)}
              style={{
                height: placement.isMobile ? '40px' : '36px',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: 'transparent',
                color: 'var(--text-tertiary)',
                opacity: 0.35,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              {cell.day}
            </button>
          ))}

          {currentMonthCells.map((cell) => {
            const ymd = formatToYmd(cell.year, cell.month, cell.day);
            const isSelected = ymd === value;
            const isCurrentToday = ymd === todayStr;

            return (
              <button
                key={`cur-${cell.day}`}
                type="button"
                onClick={() => handleSelectDay(cell.year, cell.month, cell.day)}
                style={{
                  height: placement.isMobile ? '40px' : '36px',
                  borderRadius: '10px',
                  border: isCurrentToday && !isSelected ? '1px solid var(--accent)' : 'none',
                  backgroundColor: isSelected ? 'var(--text)' : 'transparent',
                  color: isSelected ? '#FFFFFF' : 'var(--text)',
                  fontSize: '13.5px',
                  fontWeight: isSelected || isCurrentToday ? 700 : 500,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                  boxShadow: isSelected ? '0 2px 8px rgba(0, 0, 0, 0.2)' : 'none',
                  transition: 'all 0.12s ease',
                }}
              >
                <span>{cell.day}</span>
                {isSelected && (
                  <span
                    style={{
                      position: 'absolute',
                      top: '3px',
                      right: '3px',
                      width: '4px',
                      height: '4px',
                      borderRadius: '50%',
                      backgroundColor: '#34C759',
                    }}
                  />
                )}
              </button>
            );
          })}

          {nextMonthCells.map((cell) => (
            <button
              key={`next-${cell.year}-${cell.month}-${cell.day}`}
              type="button"
              onClick={() => handleSelectDay(cell.year, cell.month, cell.day)}
              style={{
                height: placement.isMobile ? '40px' : '36px',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: 'transparent',
                color: 'var(--text-tertiary)',
                opacity: 0.35,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              {cell.day}
            </button>
          ))}
        </div>
      </div>
    </>
  );

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      {label && (
        <label
          style={{
            display: 'block',
            fontSize: '13px',
            fontWeight: 600,
            color: 'var(--text)',
            marginBottom: '6px',
          }}
        >
          {label}
        </label>
      )}

      {/* Trigger Button Field */}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        style={{
          width: '100%',
          height: '44px',
          padding: '0 14px',
          borderRadius: '12px',
          border: isOpen ? '1.5px solid var(--accent)' : '1px solid var(--border)',
          backgroundColor: 'var(--bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
          transition: 'all 0.18s ease',
          boxShadow: isOpen ? '0 0 0 3px rgba(0, 122, 255, 0.12)' : 'none',
          outline: 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '8px',
              backgroundColor: 'rgba(0, 122, 255, 0.08)',
              color: 'var(--accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <CalendarIcon size={16} />
          </div>
          <span
            style={{
              fontSize: '14.5px',
              fontWeight: 600,
              color: 'var(--text)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {formattedReadableDate()}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          {isToday && (
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: '9999px',
                backgroundColor: 'rgba(52, 199, 89, 0.12)',
                color: '#34C759',
              }}
            >
              Hari Ini
            </span>
          )}
          <span
            style={{
              fontSize: '12px',
              color: 'var(--text-tertiary)',
              transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 0.2s ease',
            }}
          >
            ▼
          </span>
        </div>
      </button>

      {/* Portal-mounted dynamic calendar (bebas terpotong overflow modal & otomatis balik ke atas/tengah HP) */}
      {isOpen && typeof document !== 'undefined' && createPortal(calendarCard, document.body)}
    </div>
  );
};
