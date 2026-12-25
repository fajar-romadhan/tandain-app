import React, { useState } from 'react';
import { Lock, ArrowLeft, ArrowRight, Loader2, Eye, EyeOff } from 'lucide-react';

interface ClientPinModalProps {
  studioName?: string;
  onVerifyPin: (pin: string) => Promise<{
    ok: boolean;
    error?: string;
    remainingAttempts?: number;
    retryAfterSeconds?: number;
  }>;
  onBack?: () => void;
  backLabel?: string;
}

export const ClientPinModal: React.FC<ClientPinModalProps> = ({
  studioName,
  onVerifyPin,
  onBack,
  backLabel = 'Kembali',
}) => {
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!cleaned || isSubmitting) return;

    setIsSubmitting(true);
    setError('');
    try {
      const res = await onVerifyPin(cleaned);
      if (!res.ok) {
        if (res.retryAfterSeconds && res.retryAfterSeconds > 0) {
          const mins = Math.max(1, Math.ceil(res.retryAfterSeconds / 60));
          setError(`Terlalu banyak percobaan PIN salah. Coba lagi dalam sekitar ${mins} menit atau hubungi fotografer.`);
        } else if (typeof res.remainingAttempts === 'number') {
          setError(
            res.remainingAttempts > 0
              ? `PIN salah. Sisa ${res.remainingAttempts} percobaan sebelum jeda sementara.`
              : 'Terlalu banyak percobaan PIN salah. Tunggu beberapa menit lalu coba lagi.'
          );
        } else {
          setError(res.error || 'PIN salah, coba periksa kembali ya.');
        }
        setPinInput('');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'max(20px, env(safe-area-inset-top)) 20px max(20px, env(safe-area-inset-bottom))',
        backgroundColor: 'var(--bg)',
      }}
    >
      <div
        className="card-ios"
        style={{
          width: '100%',
          maxWidth: '400px',
          padding: '36px 28px',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            backgroundColor: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 20px',
            color: 'var(--text)',
          }}
        >
          <Lock size={28} />
        </div>

        <p style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
          {studioName || 'Tandain Galeri'}
        </p>
        <h2 style={{ fontSize: '22px', fontWeight: 700, color: 'var(--text)', marginBottom: '8px' }}>
          Masukkan PIN Galeri
        </h2>
        <p style={{ fontSize: '14px', color: 'var(--text-tertiary)', marginBottom: '28px', lineHeight: 1.5 }}>
          Galeri ini dilindungi PIN oleh fotografermu. Verifikasi dilakukan langsung di server.
        </p>

        <form onSubmit={handleSubmit}>
          <div style={{ position: 'relative', marginBottom: '16px' }}>
            <input
              type={showPin ? 'text' : 'password'}
              inputMode="text"
              autoComplete="one-time-code"
              maxLength={16}
              autoFocus
              disabled={isSubmitting}
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value);
                setError('');
              }}
              placeholder="Masukkan PIN"
              style={{
                width: '100%',
                height: '52px',
                padding: '0 48px',
                textAlign: 'center',
                fontSize: '20px',
                letterSpacing: '3px',
                fontWeight: 700,
                borderRadius: '16px',
                border: error ? '2px solid var(--heart)' : '1px solid var(--border)',
                backgroundColor: 'var(--surface)',
                outline: 'none',
              }}
            />
            <button
              type="button"
              onClick={() => setShowPin((v) => !v)}
              style={{
                position: 'absolute',
                right: '4px',
                top: '50%',
                transform: 'translateY(-50%)',
                width: '44px',
                height: '44px',
                borderRadius: '12px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-tertiary)',
              }}
              aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
            >
              {showPin ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          {error && (
            <p role="alert" style={{ fontSize: '13px', color: 'var(--heart)', fontWeight: 500, marginBottom: '16px', lineHeight: 1.45 }}>
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting || !pinInput.trim()}
            className="pill-btn pill-btn-primary"
            style={{ width: '100%', height: '48px', fontSize: '16px', justifyContent: 'center', gap: '8px' }}
          >
            {isSubmitting ? (
              <>
                <Loader2 size={18} className="animate-spin" /> Memeriksa PIN...
              </>
            ) : (
              <>
                Buka Galeri <ArrowRight size={18} />
              </>
            )}
          </button>

          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="pill-btn pill-btn-ghost"
              style={{ width: '100%', height: '42px', marginTop: '10px', fontSize: '13.5px', justifyContent: 'center', gap: '6px' }}
            >
              <ArrowLeft size={15} /> {backLabel}
            </button>
          )}
        </form>

        <div style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px solid var(--border-light)' }}>
          <p style={{ fontSize: '12.5px', color: 'var(--text-tertiary)', margin: 0 }}>
            Lupa atau belum dapat PIN? Hubungi langsung fotografer yang mengirim link ini.
          </p>
        </div>
      </div>
    </div>
  );
};
