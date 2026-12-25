import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Copy,
  Check,
  HardDrive,
  FileText,
  ExternalLink,
  Unlock,
  Lock,
  Share2,
  Trash2,
  Eye,
  ShieldCheck,
  ShieldAlert,
  MessageCircle,
  Download,
  BookOpen,
  Pencil,
  Compass,
} from 'lucide-react';
import { StatusBadge } from '../StatusBadge';
import { FgRawModal } from './FgRawModal';
import { FgGuideModal } from './FgGuideModal';
import { FgEditProjectModal } from './FgEditProjectModal';
import { FgOnboardingTour, type TourStep } from './FgOnboardingTour';
import { formatAsTxtList, formatAsLightroomFilter, downloadBlobFile } from '../../services/exportList';
import { findDuplicatePhotoNames, resolveSelectedPhotos } from '../../services/photoIdentity';
import { buildCanonicalDriveFolderUrl } from '../../services/drive';
import { downloadPhotoHd } from '../../services/photoDownload';
import { fetchOwnerProjectById, type CloudWriteResult } from '../../services/supabase';
import { copyTextSafely } from '../../utils/clipboard';
import { renderWaInviteMessage } from '../../utils/waTemplate';
import type { Project, StudioProfile } from '../../types';

interface FgProjectDetailProps {
  project: Project;
  studio: StudioProfile;
  onBack: () => void;
  onUpdateProject: (updated: Project, options?: { syncPhotos?: boolean }) => Promise<CloudWriteResult>;
  onSyncProjectFromServer?: (synced: Project) => void;
  onOpenClientView: (slug: string) => void;
  onOpenRawTool?: () => void;
  onDeleteProject: (id: string) => void;
}

const PROJECT_TOUR_STEPS: TourStep[] = [
  {
    id: 'project-share-wa',
    targetSelector: '[data-tour="project-share-wa"]',
    badge: 'LANGKAH 1/4 · KIRIM KE KLIEN',
    title: 'Bagikan Link Galeri via WhatsApp',
    description:
      'Klik "Salin Chat WA Santai" atau "Buka WA" untuk langsung mengirim link galeri ke HP klien lengkap dengan template pesan studio Anda.',
    proTip:
      'Template pesan undangan WA bisa Anda ubah kapan saja di menu Pengaturan Studio agar langsung sesuai gaya bahasa studio Anda.',
  },
  {
    id: 'project-preview-wm',
    targetSelector: '[data-tour="project-preview-btn"]',
    badge: 'LANGKAH 2/4 · CEK TAMPILAN KLIEN',
    title: 'Cek Preview Galeri & Kontrol Watermark',
    description:
      'Gunakan "Preview Galeri Klien" untuk melihat persis tampilan yang dibuka pengantin/klien di HP. Anda juga bisa nyalakan atau matikan Watermark kapan saja lewat tombol Watermark.',
    proTip:
      'Nyalakan Watermark selama klien masih memilih foto agar tidak discreenshot mentah, lalu matikan setelah selesai jika ingin membuka tombol Unduh HD.',
  },
  {
    id: 'project-raw',
    targetSelector: '[data-tour="project-raw-btn"]',
    badge: 'LANGKAH 3/4 · AMBIL FILE RAW OTOMATIS',
    title: 'Salin File RAW Pilihan Klien di Laptop',
    description:
      'Begitu klien selesai memilih foto di HP, daftar foto otomatis muncul di bawah. Klik "Ambil RAW dari Laptop" untuk langsung menyalin file RAW dari SD Card/SSD ke subfolder baru siap edit.',
    proTip:
      'Sedang edit langsung di Lightroom Classic? Klik "Filter Lightroom (1 Baris)" lalu tempel di Library Filter → Text → Filename.',
  },
  {
    id: 'project-edit-lock',
    targetSelector: '[data-tour="project-edit-btn"]',
    badge: 'LANGKAH 4/4 · REVISI & PENGATURAN',
    title: 'Edit Pengaturan & Kunci / Buka Revisi',
    description:
      'Klik "Edit Project" untuk mengubah kuota, PIN, masa aktif, atau scan ulang foto baru dari Google Drive. Tombol "Kunci Pilihan" mengunci/membuka revisi pilihan klien secara real-time.',
    proTip:
      'Jika klien sudah kirim pilihan tapi minta ganti 2 foto lagi, cukup klik "Buka Kunci (Beri Revisi)" tanpa perlu membuat link baru.',
  },
];

export const FgProjectDetail: React.FC<FgProjectDetailProps> = ({
  project,
  studio,
  onBack,
  onUpdateProject,
  onSyncProjectFromServer,
  onOpenClientView,
  onOpenRawTool,
  onDeleteProject,
}) => {
  const [isRawModalOpen, setIsRawModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isProjectTourOpen, setIsProjectTourOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedNames, setCopiedNames] = useState(false);
  const [copiedLrFilter, setCopiedLrFilter] = useState(false);
  const [copiedWaText, setCopiedWaText] = useState(false);
  const [watermarkAnimating, setWatermarkAnimating] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const projectRef = useRef(project);
  const onSyncRef = useRef(onSyncProjectFromServer);
  projectRef.current = project;
  onSyncRef.current = onSyncProjectFromServer;

  const projectTourStorageKey = `tandain_project_tour_seen_${project.ownerId || 'local'}`;

  useEffect(() => {
    try {
      if (!localStorage.getItem(projectTourStorageKey)) {
        const timer = setTimeout(() => setIsProjectTourOpen(true), 420);
        return () => clearTimeout(timer);
      }
    } catch {
      // ignore storage errors
    }
  }, [projectTourStorageKey]);

  const markProjectTourSeen = () => {
    setIsProjectTourOpen(false);
    try {
      localStorage.setItem(projectTourStorageKey, '1');
    } catch {
      // ignore
    }
  };

  const showActionToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => {
      setActionToast((current) => (current === msg ? null : current));
    }, 2800);
  };

  // Fallback polling ringan (18 detik) melengkapi Supabase Realtime tanpa restart tiap render
  useEffect(() => {
    let isCancelled = false;
    const checkLiveUpdates = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const curr = projectRef.current;
      if (!curr.ownerId) return;
      try {
        const remote = await fetchOwnerProjectById(curr.id, curr.ownerId);
        if (isCancelled || !remote) return;
        const latest = projectRef.current;
        const statusChanged = remote.status !== latest.status;
        const lockChanged = remote.locked !== latest.locked;
        const watermarkChanged = remote.hasWatermark !== latest.hasWatermark;
        const selectionChanged =
          remote.selectedFileNames.length !== latest.selectedFileNames.length ||
          remote.selectedFileNames.some((name, idx) => name !== latest.selectedFileNames[idx]);

        if (statusChanged || lockChanged || watermarkChanged || selectionChanged) {
          const synced: Project = {
            ...latest,
            status: remote.status,
            locked: remote.locked,
            hasWatermark: remote.hasWatermark,
            selectedFileNames: remote.selectedFileNames,
            submissionHistory: remote.submissionHistory || latest.submissionHistory,
            revisionRound: remote.revisionRound || latest.revisionRound,
          };
          if (onSyncRef.current) {
            onSyncRef.current(synced);
          }

          if (statusChanged && remote.status === 'udah_kirim') {
            showActionToast('🎉 Klien baru saja mengirimkan pilihan foto!');
          }
        }
      } catch {
        // ignore network error
      }
    };

    const interval = setInterval(checkLiveUpdates, 18000);
    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }, [project.id, project.ownerId]);

  const selectedPhotos = resolveSelectedPhotos(project);
  const duplicatePhotoNames = findDuplicatePhotoNames(project.photos);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const clientUrl = `${origin}/?p=${project.slug}`;

  const getCasualWaText = () => {
    return renderWaInviteMessage({
      template: project.waTemplate || studio.waTemplate,
      clientName: project.clientName,
      galleryLink: clientUrl,
      quota: project.quota,
      expiresAt: project.expiresAt,
      studioName: project.studioName || studio.studioName,
    });
  };

  const handleCopyClientLink = async () => {
    const ok = await copyTextSafely(clientUrl);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  const handleCopyWaText = async () => {
    const ok = await copyTextSafely(getCasualWaText());
    if (ok) {
      setCopiedWaText(true);
      setTimeout(() => setCopiedWaText(false), 2500);
    }
  };

  const handleCopyRawFilenames = async () => {
    const ok = await copyTextSafely(project.selectedFileNames.join('\n'));
    if (ok) {
      setCopiedNames(true);
      setTimeout(() => setCopiedNames(false), 2500);
    }
  };

  const handleCopyLightroomFilter = async () => {
    const ok = await copyTextSafely(formatAsLightroomFilter(project.selectedFileNames));
    if (ok) {
      setCopiedLrFilter(true);
      setTimeout(() => setCopiedLrFilter(false), 2500);
    }
  };

  const handleExportTxt = () => {
    const content = formatAsTxtList(project.selectedFileNames);
    downloadBlobFile(content, `${project.clientName.replace(/\s+/g, '_')}_pilihan.txt`, 'text/plain;charset=utf-8;');
  };

  const handleToggleLock = () => {
    const nextLocked = !project.locked;
    const updated: Project = {
      ...project,
      locked: nextLocked,
      status: nextLocked ? 'udah_kirim' : 'lagi_milih',
      revisionRound: !nextLocked ? project.revisionRound + 1 : project.revisionRound,
    };
    onUpdateProject(updated);
    showActionToast(nextLocked ? '🔒 Galeri dikunci (pilihan tersimpan)' : '🔓 Galeri dibuka kembali (mode revisi)');
  };

  const handleToggleWatermark = () => {
    const nextWm = !project.hasWatermark;
    const updated: Project = {
      ...project,
      hasWatermark: nextWm,
    };
    setWatermarkAnimating(true);
    setTimeout(() => setWatermarkAnimating(false), 450);
    onUpdateProject(updated);
    showActionToast(nextWm ? '🛡️ Watermark diaktifkan di galeri klien' : '🛡️ Watermark dinonaktifkan (foto bersih)');
  };

  const daysLeft = Math.max(
    0,
    Math.ceil((new Date(project.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
  );

  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '24px 16px' }}>
      {/* Top Breadcrumb & Controls */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '20px' }}>
        <button onClick={onBack} className="pill-btn pill-btn-ghost" style={{ gap: '6px' }}>
          <ArrowLeft size={16} /> Kembali ke Daftar Project
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            data-tour="project-edit-btn"
            onClick={() => setIsEditModalOpen(true)}
            className="pill-btn pill-btn-secondary"
            style={{ height: '38px', fontSize: '13px', gap: '6px' }}
            title="Edit nama klien, kuota, PIN, masa aktif, atau scan ulang Drive"
          >
            <Pencil size={15} /> Edit Project
          </button>
          <button
            type="button"
            onClick={() => setIsProjectTourOpen(true)}
            className="pill-btn pill-btn-ghost"
            style={{
              height: '38px',
              fontSize: '13px',
              gap: '5px',
              border: '1px solid var(--border)',
              color: 'var(--text-secondary)',
              fontWeight: 600,
            }}
            title="Ulangi tur singkat 4 langkah halaman project"
          >
            <Compass size={15} /> Tur
          </button>
          <button
            onClick={() => setIsGuideOpen(true)}
            className="pill-btn pill-btn-ghost"
            style={{
              height: '38px',
              fontSize: '13px',
              gap: '6px',
              border: '1px solid rgba(0, 122, 255, 0.28)',
              backgroundColor: 'rgba(0, 122, 255, 0.06)',
              color: 'var(--accent)',
              fontWeight: 600,
            }}
            title="Buka panduan alur kerja & fungsi fitur"
          >
            <BookOpen size={15} /> Panduan
          </button>
          <button
            data-tour="project-preview-btn"
            onClick={() => onOpenClientView(project.slug)}
            className="pill-btn pill-btn-primary"
            style={{ height: '38px', fontSize: '13px', gap: '6px' }}
          >
            <Eye size={15} /> Preview Galeri Klien
          </button>
          <button
            onClick={() => {
              if (confirm('Yakin ingin menghapus project ini?')) {
                onDeleteProject(project.id);
                onBack();
              }
            }}
            className="pill-btn pill-btn-ghost"
            style={{
              height: '38px',
              width: '38px',
              padding: 0,
              color: 'var(--text-tertiary)',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.18s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = 'var(--heart)';
              e.currentTarget.style.backgroundColor = 'var(--heart-light)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = 'var(--text-tertiary)';
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
            title="Hapus project"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      {/* Main Project Header Card */}
      <div className="card-ios" style={{ padding: '24px', marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px', flexWrap: 'wrap' }}>
              <StatusBadge status={project.status} />
              {(project.hasPin || project.pin) && (
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Lock size={13} /> PIN Aktif (terenkripsi)
                </span>
              )}
              {/* Watermark Toggle Badge */}
              <button
                type="button"
                onClick={handleToggleWatermark}
                className={watermarkAnimating ? 'animate-watermark-flip' : ''}
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  padding: '4px 12px',
                  borderRadius: '9999px',
                  cursor: 'pointer',
                  backgroundColor: project.hasWatermark ? 'rgba(0, 122, 255, 0.1)' : 'rgba(142, 142, 147, 0.1)',
                  color: project.hasWatermark ? '#007AFF' : '#636366',
                  border: project.hasWatermark ? '1px solid rgba(0, 122, 255, 0.3)' : '1px solid rgba(142, 142, 147, 0.22)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: project.hasWatermark ? '0 1px 4px rgba(0, 122, 255, 0.12)' : 'none',
                  transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                title="Bebas ubah watermark: klik untuk nyalakan/matikan di galeri klien secara realtime"
              >
                {project.hasWatermark ? (
                  <>
                    <ShieldCheck size={13} style={{ color: '#007AFF' }} />
                    <span>Watermark: ON</span>
                    <span className="status-dot-pulse" style={{ backgroundColor: '#007AFF' }} />
                  </>
                ) : (
                  <>
                    <ShieldAlert size={13} style={{ color: '#8E8E93' }} />
                    <span>Watermark: OFF</span>
                  </>
                )}
              </button>
              {daysLeft <= 5 && (
                <span style={{ fontSize: '12px', color: '#B25E00', fontWeight: 600 }}>
                  ⚠️ Habis dalam {daysLeft} hari
                </span>
              )}
            </div>

            <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text)', marginBottom: '6px' }}>
              {project.clientName}
            </h1>

            <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
              Progres pilihan: <b>{project.selectedFileNames.length}</b> dari kuota <b>{project.quota} foto</b>
            </p>
          </div>

          {/* Quick Share Actions (clean — zero duplicate Preview button) */}
          <div data-tour="project-share-wa" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              onClick={handleCopyClientLink}
              className={`pill-btn ${copiedLink ? 'pill-btn-heart' : 'pill-btn-secondary'}`}
              style={{ height: '40px', fontSize: '13px', gap: '6px' }}
              title="Salin URL link galeri klien saja"
            >
              {copiedLink ? <Check size={15} /> : <Share2 size={15} />}
              {copiedLink ? 'Link Tersalin!' : 'Salin Link'}
            </button>
            <button
              onClick={handleCopyWaText}
              className={`pill-btn ${copiedWaText ? 'pill-btn-heart' : 'pill-btn-primary'}`}
              style={{ height: '40px', fontSize: '13px', gap: '6px' }}
              title="Salin format chat WA santai siap kirim ke klien"
            >
              {copiedWaText ? <Check size={15} /> : <Copy size={15} />}
              {copiedWaText ? 'Pesan Tersalin!' : 'Salin Chat WA Santai'}
            </button>
            <a
              href={`https://wa.me/${project.clientWhatsapp || ''}?text=${encodeURIComponent(getCasualWaText())}`}
              target="_blank"
              rel="noopener noreferrer"
              className="pill-btn pill-btn-whatsapp"
              style={{ height: '40px', fontSize: '13px', padding: '0 15px', gap: '6px' }}
              title={
                project.clientWhatsapp
                  ? `Langsung kirim ke WhatsApp klien (${project.clientWhatsapp})`
                  : 'Buka WhatsApp dengan teks undangan terisi'
              }
            >
              <MessageCircle size={15} /> {project.clientWhatsapp ? 'Kirim ke WA Klien' : 'Buka WA'}
            </a>
          </div>
        </div>

        {/* Action Toolbar */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '10px',
            marginTop: '20px',
            paddingTop: '16px',
            borderTop: '1px solid var(--border-light)',
          }}
        >
          {/* Main Action: Ambil RAW dari Laptop */}
          <button
            data-tour="project-raw-btn"
            onClick={() => setIsRawModalOpen(true)}
            className="pill-btn pill-btn-blue"
            style={{ height: '40px', fontSize: '13px' }}
          >
            <HardDrive size={15} /> Ambil RAW dari Laptop
          </button>

          {/* Salin Nama File */}
          <button
            onClick={handleCopyRawFilenames}
            className={`pill-btn ${copiedNames ? 'pill-btn-heart' : 'pill-btn-secondary'}`}
            style={{ height: '40px', fontSize: '13px' }}
          >
            {copiedNames ? <Check size={15} /> : <Copy size={15} />}
            {copiedNames ? 'Nama File Tersalin!' : 'Salin Nama File'}
          </button>

          {/* Salin Filter Lightroom 1 Baris */}
          <button
            onClick={handleCopyLightroomFilter}
            className={`pill-btn ${copiedLrFilter ? 'pill-btn-heart' : 'pill-btn-secondary'}`}
            style={{ height: '40px', fontSize: '13px' }}
            title="Tempel langsung ke Lightroom Classic → Library Filter → Text → Filename → Contains"
          >
            {copiedLrFilter ? <Check size={15} /> : <Copy size={15} />}
            {copiedLrFilter ? 'Filter Lightroom Tersalin!' : 'Filter Lightroom (1 Baris)'}
          </button>

          {/* Export TXT */}
          <button
            onClick={handleExportTxt}
            className="pill-btn pill-btn-secondary"
            style={{ height: '40px', fontSize: '13px' }}
            title="Unduh daftar nama file format .txt"
          >
            <FileText size={15} /> Export TXT
          </button>

          {/* Subtle separator */}
          <div style={{ width: '1px', height: '22px', backgroundColor: 'var(--border-light)', margin: '0 2px' }} />

          {/* Unlock / Lock Toggle */}
          <button
            onClick={handleToggleLock}
            className={`pill-btn ${project.locked ? '' : 'pill-btn-ghost'}`}
            style={{
              height: '40px',
              fontSize: '13px',
              gap: '6px',
              backgroundColor: project.locked ? 'rgba(255, 149, 0, 0.12)' : undefined,
              borderColor: project.locked ? 'rgba(255, 149, 0, 0.35)' : undefined,
              color: project.locked ? '#D97706' : undefined,
              fontWeight: project.locked ? 700 : 500,
              boxShadow: project.locked ? '0 2px 8px rgba(255, 149, 0, 0.12)' : undefined,
            }}
            title={project.locked ? 'Klik untuk membuka kunci galeri agar klien dapat memilih atau merevisi kembali foto' : 'Kunci pilihan foto'}
          >
            {project.locked ? <Unlock size={15} /> : <Lock size={15} />}
            {project.locked ? 'Buka Kunci (Beri Revisi)' : 'Kunci Pilihan'}
          </button>
        </div>
      </div>

      {/* Selected Photos Grid Section */}
      <div>
        {duplicatePhotoNames.size > 0 && (
          <div
            style={{
              marginBottom: '16px',
              padding: '12px 14px',
              borderRadius: '14px',
              backgroundColor: '#FFFBEB',
              border: '1px solid #FDE68A',
              color: '#92400E',
              fontSize: '12.5px',
              lineHeight: 1.55,
            }}
          >
            ⚠️ <b>Catatan Nama File Kembar:</b> Ditemukan <b>{duplicatePhotoNames.size} nama file sama</b> di folder Drive proyek ini. Pastikan memeriksa preview foto sebelum menyalin RAW agar tidak salah edit.
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text)' }}>
            Daftar Foto yang Dipilih Klien ({selectedPhotos.length})
          </h3>
          <a
            href={buildCanonicalDriveFolderUrl(project.driveFolderId)}
            target="_blank"
            rel="noopener noreferrer"
            style={{ fontSize: '13px', color: '#007AFF', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '4px' }}
          >
            Buka Folder Drive Asli <ExternalLink size={14} />
          </a>
        </div>

        {selectedPhotos.length === 0 ? (
          <div className="card-ios" style={{ textAlign: 'center', padding: '48px 20px' }}>
            <p style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
              Klien belum memilih foto apapun.
            </p>
            <p style={{ fontSize: '14px', color: 'var(--text-tertiary)' }}>
              Bagikan link project ke WhatsApp klien agar mereka bisa mulai memilih.
            </p>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
              gap: '14px',
            }}
          >
            {selectedPhotos.map((photo, i) => (
              <div
                key={photo.id}
                className="card-ios"
                style={{
                  borderRadius: '14px',
                  overflow: 'hidden',
                  padding: '8px',
                  backgroundColor: '#FFFFFF',
                }}
              >
                <img
                  src={photo.url}
                  alt={photo.name}
                  loading="lazy"
                  decoding="async"
                  style={{
                    width: '100%',
                    height: '140px',
                    objectFit: 'cover',
                    borderRadius: '10px',
                    display: 'block',
                    marginBottom: '8px',
                  }}
                />
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                  <p style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }} title={photo.name}>
                    {photo.name}
                  </p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => downloadPhotoHd(photo)}
                      style={{
                        width: '26px',
                        height: '26px',
                        borderRadius: '6px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--text-secondary)',
                        backgroundColor: 'var(--border-light)',
                        border: 'none',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                      title="Unduh foto resolusi HD asli (Google Drive)"
                    >
                      <Download size={13} />
                    </button>
                    <span style={{ fontSize: '11px', color: 'var(--text-tertiary)' }}>
                      #{i + 1}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* RAW Matcher Modal */}
      <FgRawModal
        isOpen={isRawModalOpen}
        onClose={() => setIsRawModalOpen(false)}
        selectedFileNames={project.selectedFileNames}
        clientName={project.clientName}
      />

      {/* Real-time Toast Feedback */}
      {actionToast && (
        <div
          style={{
            position: 'fixed',
            bottom: 'calc(24px + env(safe-area-inset-bottom))',
            right: '20px',
            zIndex: 9999,
            backgroundColor: '#1D1D1F',
            color: '#FFFFFF',
            padding: '12px 18px',
            borderRadius: '14px',
            boxShadow: '0 12px 30px rgba(0, 0, 0, 0.28)',
            fontSize: '13px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            animation: 'fadeIn 0.2s ease-out',
          }}
        >
          <span>{actionToast}</span>
        </div>
      )}

      {/* Edit Project Modal (CRUD Update) */}
      <FgEditProjectModal
        isOpen={isEditModalOpen}
        project={project}
        onClose={() => setIsEditModalOpen(false)}
        onSaveProject={async (updated, options) => {
          const res = await onUpdateProject(updated, options);
          if (res.ok) {
            showActionToast('✅ Perubahan project berhasil disimpan!');
          }
          return res;
        }}
      />

      {/* Guide Modal */}
      <FgGuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
        onOpenRawTool={onOpenRawTool}
      />

      {/* Contextual 4-Step First-Project Tour */}
      <FgOnboardingTour
        isOpen={isProjectTourOpen}
        onComplete={markProjectTourSeen}
        onSkip={markProjectTourSeen}
        steps={PROJECT_TOUR_STEPS}
        ariaLabel="Tur Singkat Halaman Detail Project"
      />
    </div>
  );
};
