import React, { useState, useEffect } from 'react';
import {
  Save,
  Loader2,
  Lock,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
  Calendar,
  MessageCircle,
  ShieldCheck,
  Shuffle,
} from 'lucide-react';
import { Modal } from '../Modal';
import { ModernDatePicker } from '../common/ModernDatePicker';
import { extractDriveFolderId, detectDriveFolder, buildCanonicalDriveFolderUrl } from '../../services/drive';
import { normalizeWhatsappNumber } from '../../utils/waTemplate';
import type { Project, ProjectStatus } from '../../types';
import type { CloudWriteResult } from '../../services/supabase';

interface FgEditProjectModalProps {
  isOpen: boolean;
  project: Project | null;
  onClose: () => void;
  onSaveProject: (updated: Project, options?: { syncPhotos?: boolean }) => Promise<CloudWriteResult>;
}

const generateSecurePin = (digits = 6): string => {
  const bytes = new Uint8Array(digits);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < digits; i++) {
    out += String(bytes[i] % 10);
  }
  return out;
};

export const FgEditProjectModal: React.FC<FgEditProjectModalProps> = ({
  isOpen,
  project,
  onClose,
  onSaveProject,
}) => {
  const [clientName, setClientName] = useState('');
  const [clientWhatsapp, setClientWhatsapp] = useState('');
  const [studioName, setStudioName] = useState('');
  const [sessionDate, setSessionDate] = useState('');
  const [quota, setQuota] = useState('50');
  const [status, setStatus] = useState<ProjectStatus>('belum_dibuka');
  const [hasWatermark, setHasWatermark] = useState(false);
  const [retentionDays, setRetentionDays] = useState('30');
  const [extendExpiry, setExtendExpiry] = useState(false);

  // PIN action: 'keep' (undefined -> DB keeps pin_hash), 'set' (6-16 chars), 'clear' ('' -> DB clears pin_hash)
  const [pinAction, setPinAction] = useState<'keep' | 'set' | 'clear'>('keep');
  const [newPinValue, setNewPinValue] = useState('');

  // Optional Google Drive photo resync
  const [driveUrl, setDriveUrl] = useState('');
  const [resyncedPhotos, setResyncedPhotos] = useState<Project['photos'] | null>(null);
  const [isSyncingDrive, setIsSyncingDrive] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!project || !isOpen) return;
    setClientName(project.clientName || '');
    setClientWhatsapp(project.clientWhatsapp || '');
    setStudioName(project.studioName || '');
    setSessionDate(project.sessionDate || '');
    setQuota(String(project.quota || 50));
    setStatus(project.status);
    setHasWatermark(Boolean(project.hasWatermark));
    const currentDaysLeft = Math.max(
      1,
      Math.min(40, Math.ceil((new Date(project.expiresAt).getTime() - Date.now()) / 86400000) || 30),
    );
    setRetentionDays(String(currentDaysLeft));
    setExtendExpiry(false);
    setPinAction('keep');
    setNewPinValue('');
    setDriveUrl(project.driveFolderUrl || '');
    setResyncedPhotos(null);
    setErrorMsg('');
  }, [project, isOpen]);

  if (!project) return null;

  const handleResyncDrive = async () => {
    const fId = extractDriveFolderId(driveUrl);
    if (!fId) {
      setErrorMsg('Link folder Google Drive belum valid.');
      return;
    }
    setIsSyncingDrive(true);
    setErrorMsg('');
    try {
      const info = await detectDriveFolder(fId);
      if (!info.photos || info.photos.length === 0) {
        setErrorMsg('Tidak ditemukan foto JPG/PNG pada folder Google Drive tersebut.');
        return;
      }
      setResyncedPhotos(info.photos);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal membaca ulang folder Google Drive.');
    } finally {
      setIsSyncingDrive(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!clientName.trim()) {
      setErrorMsg('Nama klien wajib diisi.');
      return;
    }

    const quotaNum = parseInt(quota, 10);
    if (isNaN(quotaNum) || quotaNum < 1) {
      setErrorMsg('Kuota minimal 1 foto.');
      return;
    }
    if (quotaNum < project.selectedFileNames.length) {
      setErrorMsg(
        `Kuota (${quotaNum}) tidak boleh lebih kecil dari jumlah foto yang sudah dipilih klien (${project.selectedFileNames.length} foto).`,
      );
      return;
    }

    const finalClientWa = clientWhatsapp.trim() ? normalizeWhatsappNumber(clientWhatsapp) : '';
    if (finalClientWa && finalClientWa.length < 9) {
      setErrorMsg('Nomor WhatsApp Klien belum valid. Kosongkan saja jika tidak ingin disimpan.');
      return;
    }

    const daysNum = parseInt(retentionDays, 10);
    if (extendExpiry && (isNaN(daysNum) || daysNum < 1 || daysNum > 40)) {
      setErrorMsg('Masa simpan harus antara 1 sampai 40 hari.');
      return;
    }

    let pinPayload: string | undefined = undefined;
    let nextHasPin = Boolean(project.hasPin);
    if (pinAction === 'set') {
      const cleanedPin = newPinValue.trim();
      if (cleanedPin.length < 6 || cleanedPin.length > 16) {
        setErrorMsg('PIN baru harus terdiri dari 6 sampai 16 karakter.');
        return;
      }
      pinPayload = cleanedPin;
      nextHasPin = true;
    } else if (pinAction === 'clear') {
      pinPayload = '';
      nextHasPin = false;
    }

    const extractedFolderId = driveUrl.trim() ? extractDriveFolderId(driveUrl) : project.driveFolderId;
    if (driveUrl.trim() && !extractedFolderId) {
      setErrorMsg('Link folder Google Drive tidak valid. Pastikan link berasal dari drive.google.com.');
      return;
    }
    const folderId = extractedFolderId || project.driveFolderId;
    const canonicalDriveUrl = buildCanonicalDriveFolderUrl(folderId);
    const nextLocked = status === 'udah_kirim' || status === 'selesai' ? true : false;

    const nextPhotos = resyncedPhotos ? resyncedPhotos : project.photos;
    const validPhotoNames = new Set(nextPhotos.map((p) => p.name));
    const prunedSelections = resyncedPhotos
      ? project.selectedFileNames.filter((name) => validPhotoNames.has(name))
      : project.selectedFileNames;

    const updated: Project = {
      ...project,
      clientName: clientName.trim(),
      clientWhatsapp: finalClientWa,
      studioName: studioName.trim() || project.studioName,
      studioWhatsapp: project.studioWhatsapp,
      sessionDate: sessionDate || undefined,
      quota: quotaNum,
      status,
      locked: nextLocked,
      hasWatermark,
      driveFolderUrl: canonicalDriveUrl,
      driveFolderId: folderId,
      expiresAt: extendExpiry
        ? new Date(Date.now() + 86400000 * daysNum).toISOString()
        : project.expiresAt,
      photos: nextPhotos,
      selectedFileNames: prunedSelections,
      pin: pinPayload,
      hasPin: nextHasPin,
    };

    setIsSaving(true);
    try {
      const res = await onSaveProject(updated, { syncPhotos: Boolean(resyncedPhotos) });
      if (!res.ok) {
        setErrorMsg(res.error || 'Gagal menyimpan perubahan project ke server.');
        return;
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Edit Project: ${project.clientName}`} maxWidth="560px">
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Client Name */}
        <div>
          <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
            Nama Klien / Acara*
          </label>
          <input
            type="text"
            required
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            style={{
              width: '100%',
              height: '44px',
              padding: '0 14px',
              borderRadius: '12px',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--bg)',
              fontSize: '16px',
              outline: 'none',
            }}
          />
        </div>

        {/* Studio Name & Client WA */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
              <MessageCircle size={13} style={{ display: 'inline', marginRight: '4px', color: '#25D366' }} />
              Nomor WA Klien (Opsional)
            </label>
            <input
              type="tel"
              inputMode="tel"
              value={clientWhatsapp}
              onChange={(e) => setClientWhatsapp(e.target.value)}
              placeholder="081234567890 (untuk 1-klik WA)"
              style={{
                width: '100%',
                height: '44px',
                padding: '0 14px',
                borderRadius: '12px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg)',
                fontSize: '16px',
                outline: 'none',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
              Nama Studio
            </label>
            <input
              type="text"
              value={studioName}
              onChange={(e) => setStudioName(e.target.value)}
              placeholder="Nama Studio Anda"
              style={{
                width: '100%',
                height: '44px',
                padding: '0 14px',
                borderRadius: '12px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg)',
                fontSize: '16px',
                outline: 'none',
              }}
            />
          </div>
        </div>
        <p style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', marginTop: '-10px' }}>
          Nomor WA Studio (penerima hasil pilihan klien) diatur sekali di menu <b>Pengaturan Studio</b>.
        </p>

        {/* Quota & Status */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
              Kuota Pilihan Foto*
            </label>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              required
              value={quota}
              onChange={(e) => setQuota(e.target.value.replace(/[^0-9]/g, ''))}
              style={{
                width: '100%',
                height: '44px',
                padding: '0 14px',
                borderRadius: '12px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg)',
                fontSize: '16px',
                fontWeight: 700,
                outline: 'none',
              }}
            />
            <p style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', marginTop: '4px' }}>
              Saat ini dipilih: {project.selectedFileNames.length} foto
            </p>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
              Status Proyek
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ProjectStatus)}
              style={{
                width: '100%',
                height: '44px',
                padding: '0 12px',
                borderRadius: '12px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg)',
                fontSize: '16px',
                outline: 'none',
              }}
            >
              <option value="belum_dibuka">Belum dibuka (Terbuka)</option>
              <option value="lagi_milih">Lagi milih (Terbuka / Revisi)</option>
              <option value="udah_kirim">Udah kirim (Terkunci)</option>
              <option value="selesai">Selesai (Terkunci)</option>
            </select>
          </div>
        </div>

        {/* Session Date */}
        <div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
            <Calendar size={14} color="var(--accent)" /> Tanggal Pemotretan
          </label>
          <ModernDatePicker value={sessionDate} onChange={setSessionDate} />
        </div>

        {/* Extend Expiry & Watermark */}
        <div
          style={{
            padding: '12px 14px',
            borderRadius: '14px',
            backgroundColor: 'var(--surface-sunken)',
            border: '1px solid var(--border-light)',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={hasWatermark}
              onChange={(e) => setHasWatermark(e.target.checked)}
              style={{ width: '18px', height: '18px' }}
            />
            <ShieldCheck size={15} color="var(--accent)" /> Aktifkan Watermark Nama Studio pada Preview
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={extendExpiry}
              onChange={(e) => setExtendExpiry(e.target.checked)}
              style={{ width: '18px', height: '18px' }}
            />
            <Clock size={15} color="var(--accent)" /> Atur Ulang Masa Aktif Galeri (maks. 40 hari dari hari ini)
          </label>

          {extendExpiry && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingLeft: '26px' }}>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={retentionDays}
                onChange={(e) => setRetentionDays(e.target.value.replace(/[^0-9]/g, ''))}
                style={{
                  width: '90px',
                  height: '38px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface)',
                  fontSize: '16px',
                  fontWeight: 700,
                }}
              />
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>hari ke depan (1–40)</span>
            </div>
          )}
        </div>

        {/* PIN Management (compatible with 003: null/undefined keeps hash, '' clears, 6-16 sets new) */}
        <div
          style={{
            padding: '12px 14px',
            borderRadius: '14px',
            backgroundColor: 'var(--surface-sunken)',
            border: '1px solid var(--border-light)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', flexWrap: 'wrap', gap: '6px' }}>
            <span style={{ fontSize: '13px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Lock size={15} color="var(--accent)" /> Pengaturan PIN Galeri
            </span>
            <span style={{ fontSize: '11.5px', fontWeight: 600, color: project.hasPin ? '#1F8A3B' : 'var(--text-tertiary)' }}>
              Status: {project.hasPin ? 'PIN Aktif' : 'Tanpa PIN'}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: pinAction === 'set' ? '10px' : '0' }}>
            <button
              type="button"
              onClick={() => setPinAction('keep')}
              style={{
                flex: 1,
                height: '36px',
                borderRadius: '10px',
                fontSize: '12px',
                fontWeight: 600,
                border: pinAction === 'keep' ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                backgroundColor: pinAction === 'keep' ? 'var(--surface)' : 'transparent',
                color: 'var(--text)',
                cursor: 'pointer',
              }}
            >
              Tetap ({project.hasPin ? 'Aktif' : 'Tanpa PIN'})
            </button>
            <button
              type="button"
              onClick={() => setPinAction('set')}
              style={{
                flex: 1,
                height: '36px',
                borderRadius: '10px',
                fontSize: '12px',
                fontWeight: 600,
                border: pinAction === 'set' ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                backgroundColor: pinAction === 'set' ? 'var(--surface)' : 'transparent',
                color: 'var(--text)',
                cursor: 'pointer',
              }}
            >
              {project.hasPin ? 'Ganti PIN Baru' : 'Pasang PIN'}
            </button>
            {project.hasPin && (
              <button
                type="button"
                onClick={() => setPinAction('clear')}
                style={{
                  flex: 1,
                  height: '36px',
                  borderRadius: '10px',
                  fontSize: '12px',
                  fontWeight: 600,
                  border: pinAction === 'clear' ? '1.5px solid var(--heart)' : '1px solid var(--border)',
                  backgroundColor: pinAction === 'clear' ? '#FFF0F3' : 'transparent',
                  color: pinAction === 'clear' ? 'var(--heart)' : 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                Hapus PIN
              </button>
            )}
          </div>

          {pinAction === 'set' && (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <input
                type="text"
                maxLength={16}
                value={newPinValue}
                onChange={(e) => setNewPinValue(e.target.value.replace(/\s+/g, ''))}
                placeholder="Minimal 6 karakter (mis. 482910)"
                style={{
                  flex: 1,
                  height: '42px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface)',
                  fontSize: '16px',
                  fontWeight: 700,
                  letterSpacing: '1.5px',
                }}
              />
              <button
                type="button"
                onClick={() => setNewPinValue(generateSecurePin(6))}
                className="pill-btn pill-btn-secondary"
                style={{ height: '42px', padding: '0 12px', fontSize: '12px', gap: '5px' }}
              >
                <Shuffle size={14} /> Acak 6 Digit
              </button>
            </div>
          )}
        </div>

        {/* Google Drive Resync */}
        <div
          style={{
            padding: '12px 14px',
            borderRadius: '14px',
            backgroundColor: 'var(--surface-sunken)',
            border: '1px solid var(--border-light)',
          }}
        >
          <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
            Link Folder Google Drive (Opsional: Cek Foto Baru)
          </label>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              type="text"
              value={driveUrl}
              onChange={(e) => {
                setDriveUrl(e.target.value);
                setResyncedPhotos(null);
              }}
              placeholder="https://drive.google.com/drive/folders/..."
              style={{
                flex: '1 1 220px',
                height: '42px',
                padding: '0 12px',
                borderRadius: '10px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface)',
                fontSize: '16px',
              }}
            />
            <button
              type="button"
              onClick={handleResyncDrive}
              disabled={isSyncingDrive}
              className="pill-btn pill-btn-secondary"
              style={{ height: '42px', padding: '0 14px', fontSize: '12.5px', gap: '6px' }}
            >
              <RefreshCw size={14} className={isSyncingDrive ? 'animate-spin' : ''} />
              {isSyncingDrive ? 'Memeriksa...' : 'Cek Foto Baru'}
            </button>
          </div>
          {resyncedPhotos && (
            <p style={{ fontSize: '12px', color: '#1F8A3B', fontWeight: 600, marginTop: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <CheckCircle2 size={14} /> {resyncedPhotos.length} foto baru berhasil dipindai & siap disimpan.
            </p>
          )}
        </div>

        {errorMsg && (
          <div
            role="alert"
            style={{
              padding: '10px 14px',
              borderRadius: '12px',
              backgroundColor: '#FFF0F3',
              border: '1px solid #FFD1DC',
              color: 'var(--heart)',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Footer Buttons */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '6px' }}>
          <button
            type="button"
            onClick={onClose}
            className="pill-btn pill-btn-secondary"
            style={{ height: '44px', padding: '0 18px', fontSize: '14px' }}
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="pill-btn pill-btn-primary"
            style={{ height: '44px', padding: '0 22px', fontSize: '14px', fontWeight: 700, gap: '8px' }}
          >
            {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
