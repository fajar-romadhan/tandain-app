import React, { useState } from 'react';
import { CheckCircle2, MessageCircle, Trash2, ArrowLeft, Loader2, AlertCircle, Lock } from 'lucide-react';
import confetti from 'canvas-confetti';
import { Modal } from '../Modal';
import { PhotoWatermark } from '../common/PhotoWatermark';
import type { Photo, Project, StudioProfile } from '../../types';
import type { CloudWriteResult } from '../../services/supabase';

interface ClientReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: Project;
  photos: Photo[];
  selectedFileNames: string[];
  studio: StudioProfile;
  onRemovePhoto: (filename: string) => void;
  onSubmitFinal: () => Promise<CloudWriteResult>;
}

export const ClientReviewModal: React.FC<ClientReviewModalProps> = ({
  isOpen,
  onClose,
  project,
  photos,
  selectedFileNames,
  studio,
  onRemovePhoto,
  onSubmitFinal,
}) => {
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const selectedPhotos = photos.filter((p) => selectedFileNames.includes(p.name));

  const handleConfirmSubmit = async () => {
    if (isSubmitting) return;
    if (selectedFileNames.length === 0) {
      setSubmitError('Pilih minimal 1 foto terlebih dahulu sebelum mengirim.');
      return;
    }
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const res = await onSubmitFinal();
      if (!res.ok) {
        setSubmitError(res.error || 'Gagal mengirim pilihan ke server. Periksa koneksi internet Anda lalu coba lagi.');
        return;
      }
      setIsSubmitted(true);
      try {
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#FF2D55', '#34C759', '#007AFF', '#FF9500'],
        });
      } catch {}
    } catch {
      setSubmitError('Koneksi terputus saat mengirim pilihan. Coba lagi sebentar ya.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const rawWhatsapp = (project.studioWhatsapp || studio.whatsapp || '').replace(/[^0-9]/g, '');
  const targetWhatsapp = rawWhatsapp.startsWith('0') ? '62' + rawWhatsapp.slice(1) : rawWhatsapp;
  const targetStudioName = project.studioName || studio.studioName || 'Fotografer';
  const studioAccent = project.accentColor || studio.accentColor || '#1D1D1F';

  const generateWaMessage = () => {
    const defaultMsg = `Halo ${targetStudioName}! Saya ${project.clientName} sudah selesai memilih ${selectedFileNames.length} foto di Tandain.

Berikut daftar foto yang saya pilih:
${selectedFileNames.map((f, i) => `${i + 1}. ${f}`).join('\n')}

Mohon segera diproses ya kak. Terima kasih! ✨`;
    return encodeURIComponent(defaultMsg);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitted) onClose();
      }}
      title={isSubmitted ? 'Pilihan Terkirim! 🎉' : project.locked ? 'Daftar Pilihan (Terkunci)' : 'Periksa Pilihanmu'}
      maxWidth="600px"
    >
      {!isSubmitted ? (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              flexWrap: 'wrap',
              marginBottom: '16px',
            }}
          >
            <div>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Status Kuota</p>
              <p style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text)' }}>
                {selectedFileNames.length} dari {project.quota} foto dipilih
              </p>
            </div>
            <span
              style={{
                padding: '6px 12px',
                borderRadius: '9999px',
                fontSize: '13px',
                fontWeight: 600,
                backgroundColor: project.locked
                  ? 'var(--status-gray-bg)'
                  : selectedFileNames.length === project.quota
                  ? 'var(--status-green-bg)'
                  : 'var(--status-amber-bg)',
                color: project.locked
                  ? 'var(--status-gray-text)'
                  : selectedFileNames.length === project.quota
                  ? 'var(--status-green-text)'
                  : 'var(--status-amber-text)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              {project.locked ? (
                <>
                  <Lock size={13} /> Terkunci
                </>
              ) : selectedFileNames.length === project.quota ? (
                'Pas sesuai paket ✓'
              ) : (
                `Masih sisa ${project.quota - selectedFileNames.length} foto`
              )}
            </span>
          </div>

          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
            {project.locked
              ? 'Galeri ini sudah dikunci. Jika ingin mengubah pilihan, hubungi fotografer untuk membuka kunci galeri.'
              : 'Setelah dikirim, pilihan akan dikunci agar fotografer bisa langsung menyiapkan file RAW untuk diedit.'}
          </p>

          {/* Selected Photos List */}
          <div
            style={{
              maxHeight: '320px',
              overflowY: 'auto',
              border: '1px solid var(--border-light)',
              borderRadius: '16px',
              padding: '8px',
              marginBottom: '20px',
            }}
          >
            {selectedPhotos.map((photo, idx) => {
              const thumbSrc =
                photo.thumbnailUrl ||
                (photo.url?.includes('lh3.googleusercontent.com')
                  ? photo.url.replace(/=w\d+/i, '=w400')
                  : photo.url);

              return (
                <div
                  key={photo.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '8px 10px',
                    borderRadius: '12px',
                    backgroundColor: idx % 2 === 0 ? 'var(--surface-subtle)' : 'transparent',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                    <div
                      className={`no-save-preview ${project.hasWatermark ? 'watermark-protected' : ''}`}
                      onContextMenu={(e) => {
                        if (project.hasWatermark) e.preventDefault();
                      }}
                      style={{
                        position: 'relative',
                        width: '48px',
                        height: '48px',
                        borderRadius: '8px',
                        overflow: 'hidden',
                        flexShrink: 0,
                        backgroundColor: '#EAEAEA',
                      }}
                    >
                      <img
                        src={thumbSrc}
                        alt={photo.name}
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          display: 'block',
                          pointerEvents: project.hasWatermark ? 'none' : 'auto',
                        }}
                      />
                      {project.hasWatermark && (
                        <PhotoWatermark
                          studioName={targetStudioName}
                          fileName={photo.name}
                          size="sm"
                          compact
                        />
                      )}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <p
                        style={{
                          fontSize: '14px',
                          fontWeight: 600,
                          color: 'var(--text)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {photo.name}
                      </p>
                      <span style={{ fontSize: '12px', color: 'var(--text-tertiary)' }}>
                        Pilihan #{idx + 1}
                      </span>
                    </div>
                  </div>

                  {!project.locked && (
                    <button
                      type="button"
                      onClick={() => onRemovePhoto(photo.name)}
                      style={{
                        width: '40px',
                        height: '40px',
                        flexShrink: 0,
                        color: 'var(--text-tertiary)',
                        borderRadius: '10px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'color 0.15s ease',
                      }}
                      title="Hapus dari pilihan"
                      aria-label={`Hapus ${photo.name} dari pilihan`}
                    >
                      <Trash2 size={17} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {submitError && (
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                padding: '10px 12px',
                borderRadius: '12px',
                backgroundColor: '#FEF2F2',
                border: '1px solid #FECACA',
                color: '#991B1B',
                fontSize: '13px',
                marginBottom: '14px',
                lineHeight: 1.45,
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>{submitError}</span>
            </div>
          )}

          {/* Action Buttons */}
          {project.locked ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {targetWhatsapp && (
                <a
                  href={`https://wa.me/${targetWhatsapp}?text=${generateWaMessage()}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pill-btn pill-btn-whatsapp"
                  style={{ width: '100%', height: '48px', fontSize: '15px', fontWeight: 700 }}
                >
                  <MessageCircle size={18} /> Konfirmasi Ulang ke WA Fotografer
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                className="pill-btn pill-btn-secondary"
                style={{ width: '100%', height: '44px' }}
              >
                Tutup
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '12px' }}>
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="pill-btn pill-btn-secondary"
                style={{ flex: 1, height: '46px' }}
              >
                <ArrowLeft size={16} /> Cek Lagi
              </button>
              <button
                type="button"
                onClick={handleConfirmSubmit}
                disabled={isSubmitting || selectedFileNames.length === 0}
                className="pill-btn"
                style={{
                  flex: 1.5,
                  fontSize: '15px',
                  height: '46px',
                  backgroundColor: studioAccent,
                  color: '#FFFFFF',
                  boxShadow: `0 6px 20px ${studioAccent}55`,
                  fontWeight: 700,
                  opacity: isSubmitting || selectedFileNames.length === 0 ? 0.7 : 1,
                  transition: 'all 0.2s ease',
                }}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Menyimpan...
                  </>
                ) : (
                  'Gas Kirim Pilihan 🚀'
                )}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div style={{ textAlign: 'center', padding: '16px 8px' }}>
          <div
            style={{
              width: '72px',
              height: '72px',
              borderRadius: '50%',
              backgroundColor: 'var(--status-green-bg)',
              color: 'var(--status-green-text)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 20px',
            }}
          >
            <CheckCircle2 size={40} />
          </div>

          <h3 style={{ fontSize: '22px', fontWeight: 700, marginBottom: '8px' }}>
            Pilihanmu Udah Terkirim! 🎉
          </h3>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '24px', lineHeight: 1.6 }}>
            {selectedFileNames.length} foto pilihan kamu sudah tercatat di sistem Tandain.
            Yuk langsung konfirmasi ke WhatsApp fotografer biar langsung digarap!
          </p>

          <a
            href={`https://wa.me/${targetWhatsapp}?text=${generateWaMessage()}`}
            target="_blank"
            rel="noopener noreferrer"
            className="pill-btn"
            style={{
              width: '100%',
              height: '52px',
              backgroundColor: '#25D366',
              color: '#FFFFFF',
              fontSize: '16px',
              fontWeight: 700,
              boxShadow: '0 8px 24px rgba(37, 211, 102, 0.35)',
              marginBottom: '16px',
            }}
          >
            <MessageCircle size={20} /> Konfirmasi ke WhatsApp Fotografer
          </a>

          <button
            onClick={onClose}
            className="pill-btn pill-btn-ghost"
            style={{ width: '100%' }}
          >
            Lihat Kembali Galeri (Terkunci)
          </button>
        </div>
      )}
    </Modal>
  );
};
