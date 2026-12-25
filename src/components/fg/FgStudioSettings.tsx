import React, { useState, useRef, useMemo } from 'react';
import {
  Save,
  ArrowLeft,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Plus,
  MessageCircle,
  Sparkles,
} from 'lucide-react';
import {
  DEFAULT_WA_INVITE_TEMPLATE,
  WA_TEMPLATE_VARIABLES,
  validateWaTemplate,
  validateWhatsappNumber,
  renderWaInviteMessage,
} from '../../utils/waTemplate';
import type { StudioProfile } from '../../types';

interface FgStudioSettingsProps {
  studio: StudioProfile;
  onSave: (updated: StudioProfile) => void;
  onBack?: () => void;
}

const COLOR_PRESETS = [
  { name: 'Apple Black', hex: '#1D1D1F' },
  { name: 'Deep Indigo', hex: '#3B49DF' },
  { name: 'Emerald', hex: '#0D7B48' },
  { name: 'Warm Terracotta', hex: '#A34E36' },
  { name: 'Rose Luxury', hex: '#C0392B' },
];

export const FgStudioSettings: React.FC<FgStudioSettingsProps> = ({ studio, onSave, onBack }) => {
  const [studioName, setStudioName] = useState(studio.studioName);
  const [whatsapp, setWhatsapp] = useState(studio.whatsapp);
  const [accentColor, setAccentColor] = useState(studio.accentColor);
  const [waTemplate, setWaTemplate] = useState(
    studio.waTemplate && studio.waTemplate.trim().length > 0
      ? studio.waTemplate
      : DEFAULT_WA_INVITE_TEMPLATE
  );
  const [formError, setFormError] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const waCheck = useMemo(() => validateWhatsappNumber(whatsapp), [whatsapp]);
  const templateCheck = useMemo(() => validateWaTemplate(waTemplate), [waTemplate]);

  const livePreviewMessage = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://tandain-id.pages.dev';
    const sampleExpiry = new Date(Date.now() + 30 * 86400000).toISOString();
    return renderWaInviteMessage({
      template: waTemplate,
      clientName: 'Rani & Aditya',
      galleryLink: `${origin}/?p=contoh-galeri-2026`,
      quota: 50,
      expiresAt: sampleExpiry,
      studioName: studioName.trim() || 'Studio Anda',
    });
  }, [waTemplate, studioName]);

  const handleInsertVariable = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setWaTemplate((prev) => `${prev}${prev.endsWith(' ') || prev.endsWith('\n') || !prev ? '' : ' '}${token}`);
      return;
    }
    const start = el.selectionStart ?? waTemplate.length;
    const end = el.selectionEnd ?? waTemplate.length;
    const before = waTemplate.slice(0, start);
    const after = waTemplate.slice(end);
    const next = `${before}${token}${after}`;
    setWaTemplate(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleResetTemplate = () => {
    setWaTemplate(DEFAULT_WA_INVITE_TEMPLATE);
    setFormError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanStudio = studioName.trim();
    if (!cleanStudio) {
      setFormError('Nama Studio wajib diisi agar tampil di galeri & watermark klien.');
      return;
    }

    if (!waCheck.valid) {
      setFormError(waCheck.warning || 'Nomor WhatsApp belum valid. Periksa kembali angka yang dimasukkan.');
      return;
    }

    // Jaring pengaman Poka-Yoke: jika user mengosongkan template, otomatis kembalikan ke default
    const safeTemplate = waTemplate.trim() ? waTemplate : DEFAULT_WA_INVITE_TEMPLATE;

    onSave({
      ...studio,
      studioName: cleanStudio,
      whatsapp: waCheck.normalized,
      accentColor,
      waTemplate: safeTemplate,
    });
  };

  return (
    <div style={{ maxWidth: '680px', margin: '0 auto', padding: '20px 14px 36px' }}>
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="pill-btn pill-btn-ghost"
          style={{
            height: '38px',
            fontSize: '13px',
            gap: '6px',
            marginBottom: '14px',
            padding: '0 10px',
            color: 'var(--text-secondary)',
          }}
        >
          <ArrowLeft size={15} /> Kembali ke Daftar Project
        </button>
      )}

      <div style={{ marginBottom: '20px' }}>
        <h2 style={{ fontSize: '23px', fontWeight: 800, color: 'var(--text)', marginBottom: '4px', letterSpacing: '-0.3px' }}>
          Pengaturan Studio
        </h2>
        <p style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Atur identitas studio, nomor WhatsApp tujuan konfirmasi, warna aksen galeri, dan template undangan ke klien.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="card-ios" style={{ padding: '22px' }}>
        {/* Studio Name */}
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, marginBottom: '6px', color: 'var(--text)' }}>
            Nama Studio / Brand Fotografer*
          </label>
          <input
            type="text"
            required
            value={studioName}
            onChange={(e) => {
              setStudioName(e.target.value);
              setFormError('');
            }}
            placeholder="Misal: Artcine Studio"
            style={{
              width: '100%',
              height: '46px',
              padding: '0 14px',
              borderRadius: '12px',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--bg)',
              outline: 'none',
              fontSize: '16px',
            }}
          />
          <p style={{ fontSize: '12px', color: 'var(--text-tertiary)', marginTop: '5px' }}>
            Otomatis muncul di judul galeri klien dan lapisan Watermark Nama Studio + Nama File.
          </p>
        </div>

        {/* WhatsApp with Poka-Yoke Auto Normalization */}
        <div style={{ marginBottom: '22px' }}>
          <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, marginBottom: '6px', color: 'var(--text)' }}>
            Nomor WhatsApp Anda / Studio (Bukan Nomor Klien)*
          </label>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '8px', lineHeight: 1.45 }}>
            Cukup isi sekali di sini — otomatis dipakai jadi tujuan kirim hasil pilihan di semua project. Nomor WA masing-masing klien diisi terpisah di tiap project.
          </p>
          <input
            type="tel"
            inputMode="tel"
            required
            value={whatsapp}
            onChange={(e) => {
              setWhatsapp(e.target.value);
              setFormError('');
            }}
            placeholder="081234567890 atau 6281234567890"
            style={{
              width: '100%',
              height: '46px',
              padding: '0 14px',
              borderRadius: '12px',
              border: whatsapp && !waCheck.valid ? '1.5px solid var(--heart)' : '1px solid var(--border)',
              backgroundColor: 'var(--bg)',
              outline: 'none',
              fontSize: '16px',
            }}
          />
          {whatsapp.trim().length > 0 ? (
            waCheck.valid ? (
              <p
                style={{
                  fontSize: '12px',
                  color: waCheck.warning ? '#B45309' : '#1F8A3B',
                  marginTop: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontWeight: 600,
                }}
              >
                <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
                <span>
                  Otomatis disimpan sebagai <code>{waCheck.normalized}</code>
                  {waCheck.warning ? ` — ${waCheck.warning}` : ' (siap dipakai untuk tombol WA klien)'}
                </span>
              </p>
            ) : (
              <p
                style={{
                  fontSize: '12px',
                  color: 'var(--heart)',
                  marginTop: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontWeight: 600,
                }}
              >
                <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                <span>{waCheck.warning}</span>
              </p>
            )
          ) : (
            <p style={{ fontSize: '12px', color: 'var(--text-tertiary)', marginTop: '5px' }}>
              Bebas ketik format <code>0812...</code> atau <code>62812...</code> — sistem otomatis merapikannya ke format internasional.
            </p>
          )}
        </div>

        {/* Accent Color */}
        <div style={{ marginBottom: '24px' }}>
          <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, marginBottom: '8px', color: 'var(--text)' }}>
            Warna Aksen Tombol di Galeri Klien
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {COLOR_PRESETS.map((col) => (
              <button
                key={col.hex}
                type="button"
                onClick={() => setAccentColor(col.hex)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 12px',
                  borderRadius: '9999px',
                  border: accentColor === col.hex ? '2px solid var(--text)' : '1px solid var(--border)',
                  backgroundColor: 'var(--surface)',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <span
                  style={{
                    width: '14px',
                    height: '14px',
                    borderRadius: '50%',
                    backgroundColor: col.hex,
                    display: 'inline-block',
                  }}
                />
                {col.name}
              </button>
            ))}
          </div>

          <div
            style={{
              marginTop: '12px',
              padding: '12px 14px',
              borderRadius: '14px',
              backgroundColor: 'var(--surface-sunken)',
              border: '1px solid var(--border-light)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <p style={{ margin: 0, fontSize: '12px', fontWeight: 600, color: 'var(--text)' }}>
                Preview Tombol Aksi di Galeri Klien:
              </p>
              <span style={{ fontSize: '11.5px', color: 'var(--text-tertiary)' }}>
                Dipakai pada tombol &quot;Cek &amp; Kirim&quot; dan progress bar pilihan klien.
              </span>
            </div>
            <div
              style={{
                height: '36px',
                padding: '0 16px',
                borderRadius: '9999px',
                backgroundColor: accentColor,
                color: '#FFFFFF',
                fontSize: '12px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: `0 4px 14px ${accentColor}50`,
                userSelect: 'none',
              }}
            >
              Cek &amp; Kirim Pilihan ➔
            </div>
          </div>
        </div>

        {/* ─── MODERN WA INVITE TEMPLATE EDITOR + POKA-YOKE GUARD + LIVE PREVIEW ─── */}
        <div
          style={{
            marginBottom: '24px',
            paddingTop: '20px',
            borderTop: '1px solid var(--border-light)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '10px',
              flexWrap: 'wrap',
              marginBottom: '8px',
            }}
          >
            <div>
              <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: 'var(--text)' }}>
                Template Pesan Undangan ke Klien (WhatsApp)
              </label>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px', lineHeight: 1.45 }}>
                Dipakai otomatis saat Anda klik <b>Salin Chat WA</b> atau <b>Buka WA</b> di Dashboard &amp; Project Baru.
              </p>
            </div>

            <button
              type="button"
              onClick={handleResetTemplate}
              className="pill-btn pill-btn-secondary"
              style={{ height: '32px', fontSize: '12px', padding: '0 11px', gap: '5px', flexShrink: 0 }}
              title="Kembalikan teks pesan ke bawaan Tandain"
            >
              <RotateCcw size={13} /> Reset Default
            </button>
          </div>

          {/* 1-Click Variable Insert Chips (Anti-Typo untuk User Non-Tech) */}
          <div style={{ marginBottom: '8px' }}>
            <span style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: 'var(--text-tertiary)', marginBottom: '6px' }}>
              Klik tombol di bawah untuk menyisipkan data otomatis (tidak perlu ketik tanda <code>{'{}'}</code> manual):
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {WA_TEMPLATE_VARIABLES.map((v) => {
                const isPresent = waTemplate.includes(v.token);
                return (
                  <button
                    key={v.token}
                    type="button"
                    onClick={() => handleInsertVariable(v.token)}
                    style={{
                      height: '32px',
                      padding: '0 10px',
                      borderRadius: '9999px',
                      border: v.required && !isPresent
                        ? '1.5px solid #D97706'
                        : isPresent
                        ? '1px solid rgba(31, 138, 59, 0.35)'
                        : '1px solid var(--border)',
                      backgroundColor: v.required && !isPresent
                        ? '#FFFBEB'
                        : isPresent
                        ? '#E6F6EA'
                        : '#FFFFFF',
                      color: v.required && !isPresent
                        ? '#B45309'
                        : isPresent
                        ? '#1F8A3B'
                        : 'var(--text)',
                      fontSize: '12px',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      cursor: 'pointer',
                    }}
                    title={`Sisipkan ${v.token} (contoh: ${v.example})`}
                  >
                    <Plus size={12} />
                    <span>{v.label}</span>
                    {v.required && !isPresent && <span style={{ fontSize: '10px', fontWeight: 800 }}>• Wajib</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tall Readable Textarea */}
          <textarea
            ref={textareaRef}
            rows={7}
            value={waTemplate}
            onChange={(e) => setWaTemplate(e.target.value)}
            placeholder="Tulis pesan undangan ramah untuk klien Anda..."
            style={{
              width: '100%',
              minHeight: '176px',
              padding: '14px 16px',
              borderRadius: '14px',
              border: templateCheck.hasIssues ? '1.5px solid #F59E0B' : '1px solid var(--border)',
              backgroundColor: 'var(--bg)',
              outline: 'none',
              fontSize: '16px',
              fontFamily: 'inherit',
              lineHeight: 1.55,
              resize: 'vertical',
              color: 'var(--text)',
            }}
          />

          {/* Poka-Yoke Smart Warning Panel (Penanganan Kesalahan User Otomatis) */}
          {templateCheck.hasIssues && (
            <div
              style={{
                marginTop: '10px',
                padding: '12px 14px',
                borderRadius: '12px',
                backgroundColor: '#FFFBEB',
                border: '1px solid #FCD34D',
                color: '#78350F',
                fontSize: '12.5px',
                lineHeight: 1.5,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: '#B45309', marginBottom: '4px' }}>
                <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                <span>Pengecekan Otomatis Menemukan Bagian yang Perlu Diperbaiki:</span>
              </div>
              <ul style={{ margin: '0 0 8px 18px', padding: 0, display: 'flex', flexDirection: 'column', gap: '3px' }}>
                {templateCheck.isEmpty && (
                  <li>Template kosong. Jika disimpan kosong, Tandain otomatis memakai template bawaan agar pesan tetap terkirim.</li>
                )}
                {!templateCheck.isEmpty && templateCheck.missingGalleryLink && (
                  <li>
                    Kode <code>{'{gallery_link}'}</code> terhapus! Tenang — bila lupa dipasang, Tandain tetap menempelkan link galeri di bagian bawah pesan agar klien tidak kebingungan.
                  </li>
                )}
                {templateCheck.hasUnclosedBrace && (
                  <li>
                    Ada tanda kurung kurawal <code>{'{'}</code> atau <code>{'}'}</code> yang tidak berpasangan (mungkin terhapus separuh saat mengedit).
                  </li>
                )}
                {templateCheck.unknownTokens.length > 0 && (
                  <li>
                    Variabel tidak dikenali: <code>{templateCheck.unknownTokens.join(', ')}</code> (tidak akan terganti otomatis).
                  </li>
                )}
              </ul>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {templateCheck.missingGalleryLink && !templateCheck.isEmpty && (
                  <button
                    type="button"
                    onClick={() => handleInsertVariable('\n{gallery_link}')}
                    className="pill-btn"
                    style={{
                      height: '32px',
                      padding: '0 12px',
                      fontSize: '12px',
                      fontWeight: 700,
                      backgroundColor: '#D97706',
                      color: '#FFFFFF',
                    }}
                  >
                    + Sisipkan Link Galeri Sekarang
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleResetTemplate}
                  className="pill-btn pill-btn-secondary"
                  style={{ height: '32px', padding: '0 12px', fontSize: '12px', fontWeight: 600 }}
                >
                  <RotateCcw size={12} /> Perbaiki Otomatis (Reset)
                </button>
              </div>
            </div>
          )}

          {/* Live WhatsApp Chat Bubble Preview */}
          <div
            style={{
              marginTop: '14px',
              borderRadius: '16px',
              backgroundColor: '#ECE5DD',
              padding: '14px',
              border: '1px solid rgba(0, 0, 0, 0.06)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  color: '#075E54',
                }}
              >
                <MessageCircle size={13} /> Pratinjau Langsung di WhatsApp Klien
              </span>
              <span style={{ fontSize: '11px', color: '#54656F', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Sparkles size={11} /> Contoh: Rani &amp; Aditya
              </span>
            </div>
            <div
              style={{
                backgroundColor: '#DCF8C6',
                color: '#111B21',
                padding: '10px 12px',
                borderRadius: '12px 12px 2px 12px',
                fontSize: '13px',
                lineHeight: 1.5,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                boxShadow: '0 1px 2px rgba(0, 0, 0, 0.08)',
              }}
            >
              {livePreviewMessage}
              <div style={{ textAlign: 'right', fontSize: '10.5px', color: '#667781', marginTop: '4px' }}>
                19.45 ✓✓
              </div>
            </div>
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            style={{
              marginBottom: '16px',
              padding: '10px 12px',
              borderRadius: '12px',
              backgroundColor: '#FEF2F2',
              border: '1px solid #FECACA',
              color: '#991B1B',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <AlertTriangle size={16} style={{ flexShrink: 0 }} />
            <span>{formError}</span>
          </div>
        )}

        {/* Sticky-feel Clean Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="pill-btn pill-btn-secondary"
              style={{
                height: '48px',
                padding: '0 22px',
                fontSize: '14px',
                fontWeight: 600,
                flex: '0 1 auto',
              }}
            >
              Batal
            </button>
          )}
          <button
            type="submit"
            className="pill-btn pill-btn-primary"
            style={{
              flex: '1 1 220px',
              height: '48px',
              fontSize: '15px',
              fontWeight: 700,
              gap: '8px',
              boxShadow: '0 4px 14px rgba(0, 0, 0, 0.16)',
            }}
          >
            <Save size={18} /> Simpan Pengaturan Studio
          </button>
        </div>
      </form>
    </div>
  );
};
