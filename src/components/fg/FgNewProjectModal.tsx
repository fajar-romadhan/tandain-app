import React, { useState, useRef, useEffect } from 'react';
import {
  PlusCircle,
  Loader2,
  CheckCircle2,
  MessageCircle,
  Camera,
  Copy,
  Check,
  Eye,
  ShieldCheck,
  Clock,
  Lock,
  Calendar,
  FolderOpen,
  Link2,
} from 'lucide-react';
import { Modal } from '../Modal';
import { ModernDatePicker } from '../common/ModernDatePicker';
import { DriveFolderBrowser } from './DriveFolderBrowser';
import { copyTextSafely } from '../../utils/clipboard';
import { renderWaInviteMessage, normalizeWhatsappNumber } from '../../utils/waTemplate';
import {
  extractDriveFolderId,
  getPhotosForDriveFolder,
  detectDriveFolder,
  type SmartDriveFolderInfo,
} from '../../services/drive';
import type { StudioRootDrive, WorkspaceFolder } from '../../services/workspaceFolders';
import type { Project, StudioProfile, Photo } from '../../types';
import type { CloudWriteResult } from '../../services/supabase';

const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

const generateSecureSlug = (length = 20): string => {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length];
  }
  return out;
};

const generateSecurePin = (digits = 6): string => {
  const bytes = new Uint8Array(digits);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < digits; i++) {
    out += String(bytes[i] % 10);
  }
  return out;
};

interface FgNewProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProjectCreated: (project: Project, assignedFolderId?: string | null) => Promise<CloudWriteResult>;
  studio?: StudioProfile;
  rootDrive?: StudioRootDrive | null;
  onSaveRootDrive?: (root: StudioRootDrive | null) => void;
  workspaceFolders?: WorkspaceFolder[];
  defaultWorkspaceFolderId?: string | null;
  initialSourceTab?: 'explorer' | 'link';
  onQuickCreateWorkspaceFolder?: (name: string) => string;
}

export const FgNewProjectModal: React.FC<FgNewProjectModalProps> = ({
  isOpen,
  onClose,
  onProjectCreated,
  studio,
  rootDrive = null,
  onSaveRootDrive,
  workspaceFolders = [],
  defaultWorkspaceFolderId = null,
  initialSourceTab,
  onQuickCreateWorkspaceFolder,
}) => {
  const [sourceTab, setSourceTab] = useState<'explorer' | 'link'>(() =>
    initialSourceTab || (rootDrive ? 'explorer' : 'link')
  );
  const [assignedFolderId, setAssignedFolderId] = useState<string>(defaultWorkspaceFolderId || '');
  const [suggestedNewCategory, setSuggestedNewCategory] = useState<string | null>(null);
  const [selectedFolderPathLabel, setSelectedFolderPathLabel] = useState<string>('');
  const [driveUrl, setDriveUrl] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientWhatsapp, setClientWhatsapp] = useState('');
  const [studioName, setStudioName] = useState(studio?.studioName || '');
  const [whatsapp, setWhatsapp] = useState(studio?.whatsapp || '');
  const [showStudioWaOverride, setShowStudioWaOverride] = useState(false);
  const [quota, setQuota] = useState<string>('50');
  const [retentionDays, setRetentionDays] = useState<string>('30');
  const [sessionDate, setSessionDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [pinEnabled, setPinEnabled] = useState(false);
  const [pinValue, setPinValue] = useState('');
  const [watermarkEnabled, setWatermarkEnabled] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const [detectedInfo, setDetectedInfo] = useState<SmartDriveFolderInfo | null>(null);
  const [selectedSubfolderId, setSelectedSubfolderId] = useState<string>('');
  const [createdProject, setCreatedProject] = useState<Project | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedWaText, setCopiedWaText] = useState(false);
  const detectTimeoutRef = useRef<any>(null);

  useEffect(() => {
    if (studio?.whatsapp && !whatsapp) {
      setWhatsapp(studio.whatsapp);
    }
    if (studio?.studioName && !studioName) {
      setStudioName(studio.studioName);
    }
  }, [studio?.whatsapp, studio?.studioName]);

  useEffect(() => {
    if (isOpen) {
      setAssignedFolderId(defaultWorkspaceFolderId || '');
      if (initialSourceTab) {
        setSourceTab(initialSourceTab);
      } else if (rootDrive && !driveUrl) {
        setSourceTab('explorer');
      }
    }
  }, [isOpen, defaultWorkspaceFolderId, rootDrive, initialSourceTab]);

  // Reset modal state when closed
  const handleModalClose = () => {
    setCreatedProject(null);
    setClientWhatsapp('');
    setShowStudioWaOverride(false);
    setCopiedLink(false);
    setCopiedWaText(false);
    setErrorMsg('');
    onClose();
  };

  const triggerDetect = async (url: string, subId?: string) => {
    const fId = extractDriveFolderId(url);
    if (!fId) {
      setDetectedInfo(null);
      return;
    }

    if (fId.length < 28) {
      setErrorMsg(`Link Google Drive belum lengkap (ID folder baru ${fId.length} karakter, normalnya 33 karakter). Pastikan seluruh link tercopy.`);
      setDetectedInfo(null);
      return;
    }

    setIsDetecting(true);
    setErrorMsg('');

    try {
      const info = await detectDriveFolder(fId, subId);
      setDetectedInfo(info);
      if (!subId && info.subfolders.length > 0) {
        const activeSub = info.subfolders.find((s) => s.name === info.activeFolder) || info.subfolders[0];
        setSelectedSubfolderId(activeSub.id);
      }
      // Auto-populate client name if currently empty
      if (!clientName.trim() && info.folderTitle) {
        const cleaned = info.folderTitle
          .replace(/^[0-9]+[.\-_\s]+/g, '')
          .replace(/\b\w/g, (c) => c.toUpperCase());
        setClientName(cleaned.trim());
      }
    } catch (err: any) {
      console.warn('Auto-detect drive error:', err.message);
      setErrorMsg(err.message || 'Gagal membaca folder Google Drive.');
      setDetectedInfo(null);
    } finally {
      setIsDetecting(false);
    }
  };

  const handleDriveUrlChange = (val: string) => {
    setDriveUrl(val);
    setErrorMsg('');

    if (detectTimeoutRef.current) {
      clearTimeout(detectTimeoutRef.current);
    }

    if (val.trim()) {
      detectTimeoutRef.current = setTimeout(() => {
        triggerDetect(val);
      }, 500);
    } else {
      setDetectedInfo(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driveUrl.trim()) {
      setErrorMsg('Tolong masukkan link Google Drive publik.');
      return;
    }
    if (!clientName.trim()) {
      setErrorMsg('Nama klien tidak boleh kosong.');
      return;
    }
    if (!studioName.trim()) {
      setErrorMsg('Nama Studio / Brand Fotografer wajib diisi untuk watermark & identitas.');
      return;
    }
    const studioWaRaw = (whatsapp || studio?.whatsapp || '').trim();
    if (!studioWaRaw) {
      setErrorMsg('Nomor WhatsApp Studio wajib diisi sekali agar klien bisa kirim hasil pilihan ke kamu.');
      setShowStudioWaOverride(true);
      return;
    }

    const finalWa = normalizeWhatsappNumber(studioWaRaw);
    if (finalWa.length < 9) {
      setErrorMsg('Nomor WhatsApp Studio belum valid. Masukkan nomor yang benar (misal: 081234567890).');
      setShowStudioWaOverride(true);
      return;
    }

    const finalClientWa = clientWhatsapp.trim() ? normalizeWhatsappNumber(clientWhatsapp) : '';
    if (finalClientWa && finalClientWa.length < 9) {
      setErrorMsg('Nomor WhatsApp Klien belum valid. Kosongkan saja jika belum ada, atau isi minimal 9 digit.');
      return;
    }

    const quotaNum = parseInt(quota, 10);
    if (!quota.trim() || isNaN(quotaNum) || quotaNum <= 0) {
      setErrorMsg('Kuota foto minimal 1.');
      return;
    }

    const daysNum = parseInt(retentionDays, 10);
    if (!retentionDays.trim() || isNaN(daysNum) || daysNum <= 0) {
      setErrorMsg('Waktu penyimpanan project wajib diisi (minimal 1 hari, maksimal 40 hari).');
      return;
    }
    if (daysNum > 40) {
      setErrorMsg('Maksimal waktu penyimpanan galeri adalah 40 hari demi efisiensi server.');
      return;
    }

    const folderId = extractDriveFolderId(driveUrl);
    if (!folderId) {
      setErrorMsg('Format link Google Drive belum valid. Pastikan link berisi folder publik.');
      return;
    }

    const cleanedPin = pinEnabled ? pinValue.trim() : '';
    if (pinEnabled && (cleanedPin.length < 6 || cleanedPin.length > 16)) {
      setErrorMsg('PIN galeri harus terdiri dari 6 sampai 16 karakter.');
      return;
    }

    setIsLoading(true);
    setErrorMsg('');

    try {
      let finalPhotos: Photo[] = [];

      if (detectedInfo && detectedInfo.photos.length > 0) {
        finalPhotos = detectedInfo.photos;
      } else {
        const result = await getPhotosForDriveFolder(folderId, clientName, undefined, selectedSubfolderId);
        finalPhotos = result.photos;
      }

      if (finalPhotos.length === 0) {
        setErrorMsg('Tidak ada foto JPG/PNG yang ditemukan di folder Google Drive tersebut.');
        return;
      }

      const slug = generateSecureSlug(20);

      const newProject: Project = {
        id: 'proj_' + Date.now() + '_' + generateSecureSlug(6),
        slug,
        clientName: clientName.trim(),
        clientWhatsapp: finalClientWa || undefined,
        studioWhatsapp: finalWa,
        studioName: studioName.trim(),
        accentColor: studio?.accentColor,
        sessionDate: sessionDate || undefined,
        driveFolderUrl: driveUrl.trim(),
        driveFolderId: folderId,
        quota: quotaNum,
        pin: cleanedPin || undefined,
        hasPin: Boolean(cleanedPin),
        hasWatermark: watermarkEnabled,
        status: 'belum_dibuka',
        locked: false,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86400000 * daysNum).toISOString(),
        photos: finalPhotos,
        selectedFileNames: [],
        revisionRound: 1,
        submissionHistory: [],
      };

      const saveResult = await onProjectCreated(newProject, assignedFolderId || null);
      if (!saveResult.ok) {
        setErrorMsg(saveResult.error || 'Gagal menyimpan galeri ke server. Pastikan koneksi stabil dan Anda sudah login.');
        return;
      }
      setCreatedProject(newProject);
    } catch (err: any) {
      setErrorMsg('Terjadi kesalahan saat memproses galeri: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const clientUrl = createdProject ? `${origin}/?p=${createdProject.slug}` : '';

  const getCasualWaText = () => {
    if (!createdProject) return '';
    return renderWaInviteMessage({
      template: studio?.waTemplate,
      clientName: createdProject.clientName,
      galleryLink: clientUrl,
      quota: createdProject.quota,
      expiresAt: createdProject.expiresAt,
      studioName: createdProject.studioName || studio?.studioName,
      pin: createdProject.pin,
    });
  };

  const handleCopyLink = async () => {
    if (!clientUrl) return;
    const ok = await copyTextSafely(clientUrl);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  const handleCopyWaText = async () => {
    const text = getCasualWaText();
    if (!text) return;
    const ok = await copyTextSafely(text);
    if (ok) {
      setCopiedWaText(true);
      setTimeout(() => setCopiedWaText(false), 2500);
    }
  };

  const handleOpenPreview = () => {
    if (!clientUrl) return;
    window.open(clientUrl, '_blank');
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleModalClose}
      title={createdProject ? 'Project Berhasil Dibuat!' : 'Buat Project Foto Baru'}
      maxWidth="540px"
    >
      {createdProject ? (
        /* ==========================================================
           SUCCESS STATE: CLIENT LINK & DIRECT PREVIEW BUTTON
           ========================================================== */
        <div style={{ textAlign: 'center', padding: '10px 4px 6px' }}>
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              backgroundColor: '#E8F5E9',
              color: '#2E7D32',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
            }}
          >
            <CheckCircle2 size={36} />
          </div>

          <h3 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '6px' }}>
            Galeri Siap Dibagikan & Dipilih!
          </h3>
          <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', marginBottom: '20px' }}>
            Project <b>{createdProject.clientName}</b> oleh <b>{createdProject.studioName}</b> ({createdProject.photos.length} foto) sudah tersimpan di server dan siap dibagikan ke klien.
          </p>

          {/* Client Link Box */}
          <div
            style={{
              padding: '12px 14px',
              borderRadius: '14px',
              backgroundColor: 'var(--surface-subtle, #F9F9FB)',
              border: '1px solid var(--border)',
              marginBottom: '20px',
              textAlign: 'left',
            }}
          >
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-tertiary)', marginBottom: '6px' }}>
              Link Khusus Klien (Pilih Foto):
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                type="text"
                readOnly
                value={clientUrl}
                style={{
                  flex: 1,
                  height: '42px',
                  padding: '0 10px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  backgroundColor: '#FFFFFF',
                  fontSize: '16px',
                  color: 'var(--text)',
                }}
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className="pill-btn pill-btn-secondary"
                style={{ height: '38px', fontSize: '12.5px', padding: '0 14px', gap: '6px' }}
              >
                {copiedLink ? <Check size={14} color="#2E7D32" /> : <Copy size={14} />}
                {copiedLink ? 'Tersalin!' : 'Salin'}
              </button>
            </div>

            {/* Direct WhatsApp Share & Copy Casual Chat */}
            <div style={{ display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleCopyWaText}
                className={`pill-btn ${copiedWaText ? 'pill-btn-heart' : 'pill-btn-primary'}`}
                style={{ height: '38px', fontSize: '12.5px', padding: '0 12px', gap: '6px', flex: 1 }}
                title="Salin format chat WA santai siap kirim ke klien"
              >
                {copiedWaText ? <Check size={14} /> : <Copy size={14} />}
                {copiedWaText ? 'Chat Santai Tersalin!' : 'Salin Chat WA Santai 💬'}
              </button>
              <a
                href={`https://wa.me/${createdProject.clientWhatsapp || ''}?text=${encodeURIComponent(getCasualWaText())}`}
                target="_blank"
                rel="noopener noreferrer"
                className="pill-btn"
                style={{
                  height: '38px',
                  fontSize: '12.5px',
                  padding: '0 14px',
                  gap: '6px',
                  backgroundColor: '#25D366',
                  color: '#FFFFFF',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
                title={
                  createdProject.clientWhatsapp
                    ? `Langsung buka chat WhatsApp klien (${createdProject.clientWhatsapp})`
                    : 'Buka WhatsApp langsung dengan teks santai terisi'
                }
              >
                <MessageCircle size={15} /> {createdProject.clientWhatsapp ? 'Kirim ke WA Klien' : 'Buka WA'}
              </a>
            </div>
          </div>

          {/* Privacy & Protection Reminder */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 14px',
              borderRadius: '10px',
              backgroundColor: 'rgba(0, 0, 0, 0.03)',
              fontSize: '12px',
              color: 'var(--text-secondary)',
              marginBottom: '22px',
              textAlign: 'left',
            }}
          >
            <ShieldCheck size={18} color="#2E7D32" style={{ flexShrink: 0 }} />
            <span>
              <b>Foto Tetap di Google Drive Anda:</b> {createdProject.hasPin ? 'Galeri dilindungi verifikasi PIN di server. ' : ''}{createdProject.hasWatermark ? `Watermark "${createdProject.studioName}" + nama file tampil pada layar preview klien (cabut akses publik folder Drive setelah klien selesai memilih).` : 'Watermark nonaktif.'}
            </span>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <button
              type="button"
              onClick={handleOpenPreview}
              className="pill-btn pill-btn-primary"
              style={{
                width: '100%',
                height: '48px',
                fontSize: '15.5px',
                fontWeight: 700,
                gap: '8px',
                backgroundColor: 'var(--accent)',
              }}
            >
              <Eye size={18} /> Buka Preview Galeri Klien (Tab Baru)
            </button>

            <button
              type="button"
              onClick={handleModalClose}
              className="pill-btn pill-btn-secondary"
              style={{ width: '100%', height: '44px', fontSize: '14px' }}
            >
              Selesai & Masuk ke Manajemen Project
            </button>
          </div>
        </div>
      ) : (
        /* ==========================================================
           FORM STATE: CREATE NEW PROJECT
           ========================================================== */
        <form onSubmit={handleCreate}>
          {/* Mode Switcher: Jelajah Drive Studio (1-Klik) vs Tempel Link Manual */}
          {onSaveRootDrive && (
            <div
              style={{
                display: 'flex',
                padding: '4px',
                borderRadius: '12px',
                backgroundColor: 'var(--bg)',
                border: '1px solid var(--border)',
                marginBottom: '14px',
                gap: '4px',
              }}
            >
              <button
                type="button"
                onClick={() => setSourceTab('explorer')}
                style={{
                  flex: 1,
                  height: '38px',
                  borderRadius: '9px',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  backgroundColor: sourceTab === 'explorer' ? '#FFFFFF' : 'transparent',
                  color: sourceTab === 'explorer' ? '#0071E3' : 'var(--text-secondary)',
                  boxShadow: sourceTab === 'explorer' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
                }}
              >
                <FolderOpen size={15} /> Jelajah Drive Studio
              </button>
              <button
                type="button"
                onClick={() => setSourceTab('link')}
                style={{
                  flex: 1,
                  height: '38px',
                  borderRadius: '9px',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  backgroundColor: sourceTab === 'link' ? '#FFFFFF' : 'transparent',
                  color: sourceTab === 'link' ? 'var(--text)' : 'var(--text-secondary)',
                  boxShadow: sourceTab === 'link' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
                }}
              >
                <Link2 size={15} /> Tempel Link Manual
              </button>
            </div>
          )}

          {sourceTab === 'explorer' && onSaveRootDrive && (
            <DriveFolderBrowser
              rootDrive={rootDrive}
              onSaveRootDrive={onSaveRootDrive}
              onSelectFolderForProject={({
                folderUrl,
                folderName,
                suggestedCategoryName,
                folderPathLabel,
                info,
              }) => {
                setDriveUrl(folderUrl);
                setDetectedInfo(info);
                setSelectedSubfolderId('');
                setSelectedFolderPathLabel(folderPathLabel || '');
                setErrorMsg('');
                if (folderName) {
                  const cleaned = folderName
                    .replace(/^[0-9]+[.\-_\s]+/g, '')
                    .replace(/[_-]+/g, ' ')
                    .replace(/\b\w/g, (c) => c.toUpperCase());
                  setClientName(cleaned.trim());
                }

                // Cocokkan otomatis subfolder kategori Drive (mis. WISUDA / LAMARAN / WEDDING) ke Folder Workspace
                if (suggestedCategoryName && suggestedCategoryName.trim()) {
                  const normCat = suggestedCategoryName.trim().toLowerCase();
                  const matchedFolder = workspaceFolders.find((f) => {
                    const fn = f.name.toLowerCase();
                    return fn === normCat || fn.includes(normCat) || normCat.includes(fn);
                  });
                  if (matchedFolder) {
                    setAssignedFolderId(matchedFolder.id);
                    setSuggestedNewCategory(null);
                  } else {
                    setSuggestedNewCategory(suggestedCategoryName.trim());
                  }
                } else {
                  setSuggestedNewCategory(null);
                }

                setSourceTab('link');
              }}
            />
          )}

          {/* Drive URL (ditampilkan saat tab Link Manual ATAU sudah terpilih dari Explorer) */}
          {(sourceTab === 'link' || Boolean(driveUrl)) && (
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
              Link Folder Google Drive (JPG)*
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                required
                value={driveUrl}
                onChange={(e) => handleDriveUrlChange(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/..."
                style={{
                  width: '100%',
                  height: '46px',
                  padding: '0 80px 0 14px',
                  borderRadius: '12px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--bg)',
                  outline: 'none',
                  fontSize: '16px',
                }}
              />
              {typeof navigator !== 'undefined' && 'clipboard' in navigator && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const text = await navigator.clipboard.readText();
                      if (text) {
                        handleDriveUrlChange(text);
                      }
                    } catch {
                      // Ignore clipboard permission errors
                    }
                  }}
                  className="pill-btn pill-btn-ghost"
                  style={{
                    position: 'absolute',
                    right: '8px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    height: '30px',
                    fontSize: '11.5px',
                    padding: '0 10px',
                    borderRadius: '8px',
                    backgroundColor: 'var(--bg-secondary, #F0F0F2)',
                  }}
                >
                  Tempel
                </button>
              )}
            </div>

            {/* Smart detection indicator */}
            {isDetecting && (
              <div
                style={{
                  marginTop: '8px',
                  padding: '8px 12px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(0, 0, 0, 0.04)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12.5px',
                  color: 'var(--text-secondary)',
                }}
              >
                <Loader2 size={15} style={{ animation: 'spin 1s linear infinite' }} />
                <span>Mendeteksi & membaca foto Google Drive otomatis...</span>
              </div>
            )}

            {detectedInfo && !isDetecting && (
              <div
                style={{
                  marginTop: '8px',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  backgroundColor: '#E8F5E9',
                  border: '1px solid #C8E6C9',
                  fontSize: '12.5px',
                  color: '#1B5E20',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <CheckCircle2 size={16} color="#2E7D32" />
                    {detectedInfo.photos.length} Foto Siap ({detectedInfo.folderTitle || 'Google Drive'})
                  </span>
                  {detectedInfo.subfolders.length > 1 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '11.5px', color: '#2E7D32' }}>Subfolder:</span>
                      <select
                        value={selectedSubfolderId}
                        onChange={(e) => {
                          setSelectedSubfolderId(e.target.value);
                          triggerDetect(driveUrl, e.target.value);
                        }}
                        style={{
                          padding: '6px 10px',
                          fontSize: '16px',
                          fontWeight: 600,
                          borderRadius: '8px',
                          border: '1px solid #A5D6A7',
                          backgroundColor: '#FFFFFF',
                          color: '#1B5E20',
                          cursor: 'pointer',
                        }}
                      >
                        {detectedInfo.subfolders.map((sub) => (
                          <option key={sub.id} value={sub.id}>
                            📁 {sub.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
                {detectedInfo.photos.length > 0 && (
                  <p style={{ margin: '4px 0 0 22px', fontSize: '11px', color: '#388E3C' }}>
                    File: {detectedInfo.photos.slice(0, 3).map((p) => p.name).join(', ')}
                    {detectedInfo.photos.length > 3 ? `, +${detectedInfo.photos.length - 3} lainnya` : ''}
                  </p>
                )}
              </div>
            )}

            <p style={{ fontSize: '12px', color: 'var(--text-tertiary)', marginTop: '6px' }}>
              Pastikan akses folder Google Drive disetel ke "Siapa saja yang memiliki link".
            </p>
          </div>
          )}

          {/* Client Name */}
          <div style={{ marginBottom: '14px' }}>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
              Nama Klien / Acara*
            </label>
            <input
              type="text"
              required
              value={clientName}
              onChange={(e) => {
                setClientName(e.target.value);
                setErrorMsg('');
              }}
              placeholder="Misal: Wisuda Rani & Aditya / Prewedding Sarah"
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
          </div>

          {/* Client WhatsApp (Per-Project, Optional — Direct 1-Click Send!) */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
              Nomor WhatsApp Klien (Opsional)
            </label>
            <div style={{ position: 'relative' }}>
              <div
                style={{
                  position: 'absolute',
                  left: '14px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#25D366',
                  display: 'flex',
                  alignItems: 'center',
                  pointerEvents: 'none',
                }}
              >
                <MessageCircle size={18} />
              </div>
              <input
                type="tel"
                inputMode="tel"
                value={clientWhatsapp}
                onChange={(e) => {
                  setClientWhatsapp(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="Misal: 081234567890 (biar 1 klik langsung chat klien)"
                style={{
                  width: '100%',
                  height: '46px',
                  padding: '0 14px 0 42px',
                  borderRadius: '12px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--bg)',
                  outline: 'none',
                  fontSize: '16px',
                }}
              />
            </div>
            <p style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', marginTop: '4px', lineHeight: 1.4 }}>
              Opsional — isi nomor WA klien ini supaya tombol <b>Kirim ke WA Klien</b> langsung buka chat pribadinya tanpa cari kontak manual.
            </p>
          </div>

          {/* Optional Job Category Folder (Finder Workspace) */}
          {workspaceFolders.length > 0 && (
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                Simpan ke Folder Kategori (Opsional)
              </label>
              {selectedFolderPathLabel && (
                <p style={{ fontSize: '11.5px', color: '#0071E3', fontWeight: 600, marginBottom: '6px' }}>
                  📍 Jalur Drive: {selectedFolderPathLabel}
                </p>
              )}
              <select
                value={assignedFolderId}
                onChange={(e) => setAssignedFolderId(e.target.value)}
                style={{
                  width: '100%',
                  height: '46px',
                  padding: '0 14px',
                  borderRadius: '12px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--bg)',
                  color: 'var(--text)',
                  fontSize: '16px',
                  outline: 'none',
                }}
              >
                <option value="">📁 Tanpa Folder (Tampil di Semua Project)</option>
                {workspaceFolders.map((fld) => (
                  <option key={fld.id} value={fld.id}>
                    {fld.emoji} {fld.name}
                  </option>
                ))}
              </select>

              {suggestedNewCategory && onQuickCreateWorkspaceFolder && (
                <div
                  style={{
                    marginTop: '8px',
                    padding: '8px 10px',
                    borderRadius: '10px',
                    backgroundColor: '#F0F7FF',
                    border: '1px solid #BFDBFE',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    flexWrap: 'wrap',
                    fontSize: '12px',
                    color: '#1E40AF',
                  }}
                >
                  <span>
                    Terdeteksi kategori baru di Drive: <b>{suggestedNewCategory}</b>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const newId = onQuickCreateWorkspaceFolder(suggestedNewCategory);
                      if (newId) {
                        setAssignedFolderId(newId);
                        setSuggestedNewCategory(null);
                      }
                    }}
                    className="pill-btn pill-btn-blue"
                    style={{ height: '30px', padding: '0 10px', fontSize: '11.5px', fontWeight: 700 }}
                  >
                    + Buat &amp; Pilih Folder Ini
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Photographer / Vendor Studio Name for Watermark & Branding */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
              Nama Studio / Vendor Fotografer Anda*
            </label>
            <div style={{ position: 'relative' }}>
              <div
                style={{
                  position: 'absolute',
                  left: '14px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  pointerEvents: 'none',
                }}
              >
                <Camera size={18} />
              </div>
              <input
                type="text"
                required
                value={studioName}
                onChange={(e) => {
                  setStudioName(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="Misal: Tandain Studio / Reka Art Photography"
                style={{
                  width: '100%',
                  height: '46px',
                  padding: '0 14px 0 42px',
                  borderRadius: '12px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--bg)',
                  outline: 'none',
                  fontSize: '16px',
                }}
              />
            </div>

            {/* Pilihan Watermark: Bebas Mau Pakai atau Tidak */}
            <div
              style={{
                marginTop: '10px',
                padding: '12px 14px',
                borderRadius: '12px',
                backgroundColor: watermarkEnabled ? 'rgba(0, 122, 255, 0.05)' : '#F5F5F7',
                border: watermarkEnabled ? '1px solid #B8D5FA' : '1px solid var(--border-light)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                transition: 'all 0.18s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <label
                  htmlFor="wmOptionToggle"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    cursor: 'pointer',
                    fontSize: '13px',
                    fontWeight: 600,
                    color: 'var(--text)',
                  }}
                >
                  <input
                    type="checkbox"
                    id="wmOptionToggle"
                    checked={watermarkEnabled}
                    onChange={(e) => setWatermarkEnabled(e.target.checked)}
                    style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                  />
                  <span>Pasang Watermark Nama Studio di Preview Foto</span>
                </label>

                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    backgroundColor: watermarkEnabled ? '#E3F2FD' : 'var(--border)',
                    color: watermarkEnabled ? '#007AFF' : 'var(--text-secondary)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {watermarkEnabled ? 'WATERMARK ON' : 'BEBAS / OFF'}
                </span>
              </div>

              <p style={{ fontSize: '11.5px', color: 'var(--text-secondary)', margin: 0, paddingLeft: '28px', lineHeight: 1.4 }}>
                {watermarkEnabled
                  ? `✓ Teks "${studioName.trim() || '(Nama Studio)'}" akan dipasang melintang transparan pada preview foto klien.`
                  : '○ Foto preview klien tampil jernih tanpa watermark (opsional, fotografer bebas memilih).'}
              </p>
            </div>
          </div>

          {/* Photographer Studio WhatsApp: Auto-used from Pengaturan Studio (zero repetitive typing!) */}
          <div style={{ marginBottom: '16px' }}>
            {studio?.whatsapp && !showStudioWaOverride ? (
              <div
                style={{
                  padding: '10px 13px',
                  borderRadius: '12px',
                  backgroundColor: '#F0FDF4',
                  border: '1px solid #BBF7D0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '8px',
                  fontSize: '12px',
                  color: '#166534',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                  <MessageCircle size={15} color="#16A34A" style={{ flexShrink: 0 }} />
                  Hasil pilihan klien otomatis masuk ke WA Studio: <b>{whatsapp || studio.whatsapp}</b>
                </span>
                <button
                  type="button"
                  onClick={() => setShowStudioWaOverride(true)}
                  style={{
                    fontSize: '11.5px',
                    fontWeight: 700,
                    color: '#0071E3',
                    textDecoration: 'underline',
                    padding: '2px 4px',
                  }}
                >
                  Ubah
                </button>
              </div>
            ) : (
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  Nomor WhatsApp Studio Anda (Cukup Isi 1×)*
                </label>
                <div style={{ position: 'relative' }}>
                  <div
                    style={{
                      position: 'absolute',
                      left: '14px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: '#25D366',
                      display: 'flex',
                      alignItems: 'center',
                      pointerEvents: 'none',
                    }}
                  >
                    <MessageCircle size={18} />
                  </div>
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    value={whatsapp}
                    onChange={(e) => {
                      setWhatsapp(e.target.value);
                      setErrorMsg('');
                    }}
                    placeholder="Misal: 081234567890 (otomatis disimpan ke Pengaturan)"
                    style={{
                      width: '100%',
                      height: '46px',
                      padding: '0 14px 0 42px',
                      borderRadius: '12px',
                      border: '1px solid var(--border)',
                      backgroundColor: 'var(--bg)',
                      outline: 'none',
                      fontSize: '16px',
                    }}
                  />
                </div>
                <p style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', marginTop: '4px' }}>
                  Otomatis tersimpan ke Pengaturan Profil Studio agar project berikutnya nggak perlu isi ulang.
                </p>
              </div>
            )}
          </div>

          {/* Quota */}
          <div style={{ marginBottom: '18px' }}>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
              Batas Maksimal Foto yang Boleh Dipilih (Kuota)*
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                required
                value={quota}
                onChange={(e) => {
                  // Allow only digits, allow empty string (so user can clear and retype)
                  const val = e.target.value.replace(/[^0-9]/g, '');
                  setQuota(val);
                }}
                onBlur={() => {
                  // On blur, if empty or 0, reset to '1'
                  const n = parseInt(quota, 10);
                  if (!quota || isNaN(n) || n <= 0) setQuota('1');
                }}
                style={{
                  width: '120px',
                  height: '46px',
                  padding: '0 14px',
                  borderRadius: '12px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--bg)',
                  outline: 'none',
                  fontSize: '16px',
                  fontWeight: 700,
                }}
              />
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Foto</span>
            </div>
          </div>

          {/* Waktu Project Tersimpan (Maksimal 40 Hari) */}
          <div style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <label style={{ fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Clock size={16} color="var(--accent)" /> Waktu Project Tersimpan (Hari)*
              </label>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  backgroundColor: '#FFF3E0',
                  color: '#E65100',
                  padding: '2px 8px',
                  borderRadius: '999px',
                }}
              >
                Maksimal 40 Hari
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', width: '120px' }}>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  required
                  value={retentionDays}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9]/g, '');
                    if (val === '') {
                      setRetentionDays('');
                    } else {
                      const num = parseInt(val, 10);
                      if (num > 40) {
                        setRetentionDays('40');
                      } else {
                        setRetentionDays(String(num));
                      }
                    }
                  }}
                  onBlur={() => {
                    const n = parseInt(retentionDays, 10);
                    if (!retentionDays || isNaN(n) || n <= 0) {
                      setRetentionDays('30');
                    } else if (n > 40) {
                      setRetentionDays('40');
                    }
                  }}
                  style={{
                    width: '100%',
                    height: '46px',
                    padding: '0 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--bg)',
                    outline: 'none',
                    fontSize: '16px',
                    fontWeight: 700,
                  }}
                />
              </div>
              <span style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text)' }}>
                Hari
              </span>

              {/* Quick Select Presets */}
              <div style={{ display: 'flex', gap: '6px', marginLeft: 'auto', flexWrap: 'wrap' }}>
                {[7, 14, 30, 40].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setRetentionDays(String(d))}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontWeight: retentionDays === String(d) ? 700 : 500,
                      border: retentionDays === String(d) ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                      backgroundColor: retentionDays === String(d) ? 'rgba(0, 122, 255, 0.08)' : 'var(--bg)',
                      color: retentionDays === String(d) ? 'var(--accent)' : 'var(--text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    {d} Hari{d === 40 ? ' (Maks)' : ''}
                  </button>
                ))}
              </div>
            </div>
            <p style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', marginTop: '6px', lineHeight: 1.4 }}>
              Fotografer wajib mengisi batas waktu simpan galeri (maks. 40 hari). Tidak ada opsi perpanjangan agar kapasitas penyimpanan tetap efisien.
            </p>
          </div>

          {/* Pengaturan Tambahan: Tanggal Sesi & Kunci PIN Galeri (Tampil Langsung, Tanpa Toggle) */}
          <div
            style={{
              marginBottom: '24px',
              borderTop: '1px solid var(--border-light)',
              paddingTop: '18px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
            }}
          >
            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Calendar size={15} color="var(--accent)" /> Pengaturan Tambahan (Tanggal Sesi & Kunci PIN)
            </div>

            {/* Tanggal Sesi Foto (Modern Apple-style Calendar) */}
            <ModernDatePicker
              value={sessionDate}
              onChange={(newDate) => setSessionDate(newDate)}
              label="Tanggal Sesi Foto"
            />

            {/* Kunci PIN Toggle */}
            <div
              style={{
                padding: '14px 16px',
                borderRadius: '14px',
                backgroundColor: pinEnabled ? 'rgba(0, 122, 255, 0.04)' : '#F5F5F7',
                border: pinEnabled ? '1px solid rgba(0, 122, 255, 0.28)' : '1px solid var(--border-light)',
                transition: 'all 0.18s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <label
                  htmlFor="pinToggle"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    cursor: 'pointer',
                    fontSize: '13.5px',
                    fontWeight: 600,
                    color: 'var(--text)',
                  }}
                >
                  <input
                    type="checkbox"
                    id="pinToggle"
                    checked={pinEnabled}
                    onChange={(e) => setPinEnabled(e.target.checked)}
                    style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                  />
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Lock size={15} style={{ color: pinEnabled ? 'var(--accent)' : 'var(--text-secondary)' }} />
                    Kunci Galeri dengan Kode PIN
                  </span>
                </label>

                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '3px 10px',
                    borderRadius: '9999px',
                    backgroundColor: pinEnabled ? 'rgba(0, 122, 255, 0.1)' : 'var(--border-light)',
                    color: pinEnabled ? 'var(--accent)' : 'var(--text-tertiary)',
                    border: pinEnabled ? '1px solid rgba(0, 122, 255, 0.22)' : 'none',
                    letterSpacing: '0.3px',
                  }}
                >
                  {pinEnabled ? 'PIN AKTIF' : 'TANPA PIN'}
                </span>
              </div>

              {pinEnabled && (
                <div
                  style={{
                    marginTop: '12px',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--surface)',
                    border: '1px solid rgba(0, 122, 255, 0.18)',
                    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.02)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    animation: 'scaleUp 0.18s cubic-bezier(0.16, 1, 0.3, 1) forwards',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 180px', maxWidth: '300px' }}>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={16}
                        placeholder="Minimal 6 angka (misal 482910)"
                        value={pinValue}
                        onChange={(e) => setPinValue(e.target.value.replace(/[^0-9]/g, ''))}
                        style={{
                          width: '100%',
                          height: '42px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: '1.5px solid var(--border)',
                          backgroundColor: 'var(--bg)',
                          fontSize: '16px',
                          fontWeight: 700,
                          letterSpacing: '2px',
                          color: 'var(--text)',
                          outline: 'none',
                          boxSizing: 'border-box',
                          transition: 'all 0.18s ease',
                        }}
                        onFocus={(e) => {
                          e.currentTarget.style.borderColor = 'var(--accent)';
                          e.currentTarget.style.boxShadow = '0 0 0 3px rgba(0, 122, 255, 0.15)';
                        }}
                        onBlur={(e) => {
                          e.currentTarget.style.borderColor = 'var(--border)';
                          e.currentTarget.style.boxShadow = 'none';
                        }}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setPinValue(generateSecurePin(6));
                      }}
                      style={{
                        height: '42px',
                        padding: '0 14px',
                        borderRadius: '10px',
                        border: '1px solid var(--border-light)',
                        backgroundColor: 'var(--surface-sunken)',
                        color: 'var(--text)',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                        whiteSpace: 'nowrap',
                      }}
                      title="Buat 6 digit angka acak otomatis"
                    >
                      <span>🎲 Acak 6 Digit</span>
                    </button>
                  </div>

                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
                    Klien wajib memasukkan PIN ini sebelum bisa membuka dan memilih foto di galeri.
                  </p>
                </div>
              )}
            </div>
          </div>

          {errorMsg && (
            <p style={{ color: 'var(--heart)', fontSize: '13px', fontWeight: 500, marginBottom: '16px' }}>
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="pill-btn pill-btn-primary"
            style={{ width: '100%', height: '48px', fontSize: '16px', gap: '8px' }}
          >
            {isLoading ? (
              <>
                <Loader2 size={18} className="animate-spin" /> Memproses Galeri...
              </>
            ) : (
              <>
                <PlusCircle size={18} /> Buat Project & Dapatkan Link
              </>
            )}
          </button>
        </form>
      )}
    </Modal>
  );
};

