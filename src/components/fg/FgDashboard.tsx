import { useState, useEffect } from 'react';
import {
  Plus,
  Search,
  Share2,
  Check,
  ChevronRight,
  FolderKanban,
  Sliders,
  Eye,
  LogIn,
  LogOut,
  MessageCircle,
  BookOpen,
  Sparkles,
  X,
  HardDrive,
  Pencil,
  Trash2,
  FolderPlus,
  Folder,
  FolderOpen,
  RefreshCw,
  LayoutGrid,
  List,
  ArrowUpDown,
  Compass,
} from 'lucide-react';
import { StatusBadge } from '../StatusBadge';
import { Modal } from '../Modal';
import { FgNewProjectModal } from './FgNewProjectModal';
import { FgEditProjectModal } from './FgEditProjectModal';
import { FgStudioSettings } from './FgStudioSettings';
import { FgGuideModal } from './FgGuideModal';
import { FgOnboardingTour } from './FgOnboardingTour';
import { copyTextSafely } from '../../utils/clipboard';
import { renderWaInviteMessage } from '../../utils/waTemplate';
import {
  loadWorkspaceState,
  saveWorkspaceState,
  createWorkspaceFolder,
  renameWorkspaceFolder,
  deleteWorkspaceFolder,
  assignProjectToFolder,
  setStudioRootDrive,
  FOLDER_EMOJI_PRESETS,
  FOLDER_COLOR_PRESETS,
  type WorkspaceState,
  type WorkspaceFolder,
  type StudioRootDrive,
} from '../../services/workspaceFolders';
import type { Project, StudioProfile, AuthUser } from '../../types';
import type { CloudWriteResult } from '../../services/supabase';

interface FgDashboardProps {
  projects: Project[];
  studio: StudioProfile;
  user?: AuthUser | null;
  defaultTab?: 'projects' | 'settings';
  onSelectProject: (project: Project) => void;
  onCreateProject: (newProject: Project) => Promise<CloudWriteResult>;
  onUpdateProject?: (updated: Project, options?: { syncPhotos?: boolean }) => Promise<CloudWriteResult>;
  onDeleteProject?: (id: string) => void;
  onUpdateStudio: (updated: StudioProfile) => void;
  onOpenClientView: (slug: string) => void;
  onOpenRawTool?: () => void;
  onOpenLanding?: () => void;
  onOpenLogin?: () => void;
  onLogout?: () => void;
  onRefreshProjects?: () => void;
  isRefreshing?: boolean;
  lastSyncedAt?: string | null;
}

export const FgDashboard: React.FC<FgDashboardProps> = ({
  projects,
  studio,
  user,
  defaultTab,
  onSelectProject,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  onUpdateStudio,
  onOpenClientView,
  onOpenRawTool,
  onOpenLanding,
  onOpenLogin,
  onLogout,
  onRefreshProjects,
  isRefreshing = false,
  lastSyncedAt = null,
}) => {
  const [activeTab, setActiveTab] = useState<'projects' | 'settings'>(defaultTab || 'projects');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'name' | 'progress'>('newest');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

  // Finder-style Workspace Folder State (per-owner localStorage)
  const [workspace, setWorkspace] = useState<WorkspaceState>(() => loadWorkspaceState(user?.id));
  const [activeFolderId, setActiveFolderId] = useState<'all' | 'unfiled' | string>('all');
  const [draggedProjectId, setDraggedProjectId] = useState<string | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);

  // Create / Rename Folder Modal State
  const [folderModalMode, setFolderModalMode] = useState<'create' | 'rename' | null>(null);
  const [editingFolder, setEditingFolder] = useState<WorkspaceFolder | null>(null);
  const [folderNameInput, setFolderNameInput] = useState('');
  const [folderEmojiInput, setFolderEmojiInput] = useState('📁');
  const [folderColorInput, setFolderColorInput] = useState('#0071E3');

  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false);
  const [newProjectInitialTab, setNewProjectInitialTab] = useState<'explorer' | 'link' | undefined>(undefined);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [isGuideModalOpen, setIsGuideModalOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [showGuideBanner, setShowGuideBanner] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tandain_dismiss_guide_banner') !== 'true';
    } catch {
      return true;
    }
  });
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  // Reload workspace folders & auto-start Dicoding-style onboarding tour for first-time logged-in users
  useEffect(() => {
    setWorkspace(loadWorkspaceState(user?.id));
    setActiveFolderId('all');

    if (!user?.id) return;
    const tourKey = `tandain_onboarding_tour_done_v1:${user.id}`;
    try {
      const alreadyDone = localStorage.getItem(tourKey) === 'true';
      if (!alreadyDone) {
        const timer = setTimeout(() => {
          setActiveTab('projects');
          setIsTourOpen(true);
        }, 550);
        return () => clearTimeout(timer);
      }
    } catch {
      // ignore localStorage access errors
    }
  }, [user?.id]);

  const markTourFinished = () => {
    setIsTourOpen(false);
    if (!user?.id) return;
    try {
      localStorage.setItem(`tandain_onboarding_tour_done_v1:${user.id}`, 'true');
    } catch {
      // ignore
    }
  };

  const updateWorkspace = (updater: (prev: WorkspaceState) => WorkspaceState) => {
    setWorkspace((prev) => {
      const next = updater(prev);
      saveWorkspaceState(user?.id, next);
      return next;
    });
  };

  const handleSaveRootDrive = (root: StudioRootDrive | null) => {
    updateWorkspace((prev) => setStudioRootDrive(prev, root));
    showToast(root ? `Folder Induk "${root.folderName}" terhubung!` : 'Folder Induk dilepas.');
  };

  const openCreateFolderModal = () => {
    setFolderModalMode('create');
    setEditingFolder(null);
    setFolderNameInput('');
    setFolderEmojiInput('📁');
    setFolderColorInput('#0071E3');
  };

  const openRenameFolderModal = (fld: WorkspaceFolder) => {
    setFolderModalMode('rename');
    setEditingFolder(fld);
    setFolderNameInput(fld.name);
    setFolderEmojiInput(fld.emoji);
    setFolderColorInput(fld.color);
  };

  const handleSaveFolderModal = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = folderNameInput.trim();
    if (!clean) return;
    if (folderModalMode === 'create') {
      updateWorkspace((prev) => createWorkspaceFolder(prev, clean, folderEmojiInput, folderColorInput));
      showToast(`Folder "${clean}" dibuat!`);
    } else if (folderModalMode === 'rename' && editingFolder) {
      updateWorkspace((prev) =>
        renameWorkspaceFolder(prev, editingFolder.id, clean, folderEmojiInput, folderColorInput)
      );
      showToast(`Folder diubah menjadi "${clean}"!`);
    }
    setFolderModalMode(null);
    setEditingFolder(null);
  };

  const handleDeleteFolder = (fld: WorkspaceFolder) => {
    if (!confirm(`Hapus folder "${fld.name}"? Tenang, semua project di dalamnya TIDAK dihapus (hanya pindah ke "Semua Project").`)) {
      return;
    }
    updateWorkspace((prev) => deleteWorkspaceFolder(prev, fld.id));
    if (activeFolderId === fld.id) setActiveFolderId('all');
    showToast(`Folder "${fld.name}" dihapus.`);
  };

  const handleMoveProjectToFolder = (projectId: string, folderId: string | null) => {
    updateWorkspace((prev) => assignProjectToFolder(prev, projectId, folderId));
    const targetName = folderId
      ? workspace.folders.find((f) => f.id === folderId)?.name || 'Folder'
      : 'Tanpa Folder';
    showToast(`Project dipindahkan ke "${targetName}".`);
  };

  const handleDismissGuideBanner = () => {
    setShowGuideBanner(false);
    try {
      localStorage.setItem('tandain_dismiss_guide_banner', 'true');
    } catch {
      // ignore
    }
  };

  // Sync tab if defaultTab changes externally
  useEffect(() => {
    if (defaultTab) {
      setActiveTab(defaultTab);
    }
  }, [defaultTab]);

  // Count per folder for Finder badges
  const folderCounts = workspace.folders.reduce<Record<string, number>>((acc, fld) => {
    acc[fld.id] = projects.filter((p) => workspace.projectFolderMap[p.id] === fld.id).length;
    return acc;
  }, {});
  const unfiledCount = projects.filter((p) => !workspace.projectFolderMap[p.id]).length;
  const activeCustomFolder =
    activeFolderId !== 'all' && activeFolderId !== 'unfiled'
      ? workspace.folders.find((f) => f.id === activeFolderId) || null
      : null;

  const filteredProjects = projects
    .filter((p) => {
      if (activeFolderId === 'unfiled' && workspace.projectFolderMap[p.id]) return false;
      if (activeFolderId !== 'all' && activeFolderId !== 'unfiled') {
        if (workspace.projectFolderMap[p.id] !== activeFolderId) return false;
      }
      if (filterStatus !== 'all' && p.status !== filterStatus) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return p.clientName.toLowerCase().includes(q);
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'name') {
        return a.clientName.localeCompare(b.clientName, undefined, { numeric: true, sensitivity: 'base' });
      }
      if (sortBy === 'progress') {
        return b.selectedFileNames.length - a.selectedFileNames.length;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  const formattedLastSync = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : null;

  const handleCopyLink = async (p: Project, e: React.MouseEvent) => {
    e.stopPropagation();
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const url = `${origin}/?p=${p.slug}`;
    const ok = await copyTextSafely(url);
    if (ok) {
      setCopiedId(p.id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: 'var(--bg)', paddingBottom: '80px' }}>
      {/* Top Navbar */}
      <header
        style={{
          backgroundColor: 'var(--surface)',
          borderBottom: '1px solid var(--border-light)',
          padding: 'max(14px, env(safe-area-inset-top)) 16px 14px',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div
          style={{
            maxWidth: '1100px',
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          {/* Logo / Studio Name */}
          <div
            onClick={onOpenLanding}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              cursor: onOpenLanding ? 'pointer' : 'default',
            }}
            title="Kembali ke Beranda"
          >
            <span style={{ fontSize: '24px' }}>📸</span>
            <div>
              <span style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.3px' }}>
                Tandain
              </span>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 500 }}>
                {studio.studioName}
              </p>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              onClick={() => setActiveTab('projects')}
              className={`pill-btn ${activeTab === 'projects' ? 'pill-btn-primary' : 'pill-btn-ghost'}`}
              style={{ height: '38px', fontSize: '13px', gap: '6px' }}
            >
              <FolderKanban size={16} /> Project ({projects.length})
            </button>

            {onOpenRawTool && (
              <button
                data-tour="btn-raw-wa"
                onClick={onOpenRawTool}
                className="pill-btn pill-btn-ghost"
                style={{
                  height: '38px',
                  fontSize: '13px',
                  gap: '6px',
                  border: '1px solid rgba(52, 199, 89, 0.35)',
                  backgroundColor: 'rgba(52, 199, 89, 0.08)',
                  color: '#1F8A3B',
                  fontWeight: 600,
                }}
                title="Tempel daftar nomor foto dari chat WA dan salin RAW langsung ke folder"
              >
                <HardDrive size={16} /> Sortir RAW WA
              </button>
            )}

            <button
              data-tour="btn-settings"
              onClick={() => setActiveTab('settings')}
              className={`pill-btn ${activeTab === 'settings' ? 'pill-btn-primary' : 'pill-btn-ghost'}`}
              style={{ height: '38px', fontSize: '13px', gap: '6px' }}
            >
              <Sliders size={16} /> Pengaturan
            </button>

            <button
              onClick={() => setIsGuideModalOpen(true)}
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
              title="Buka panduan singkat & tutorial alur kerja sampai download RAW"
            >
              <BookOpen size={16} /> Panduan & Tutorial
            </button>

            {user ? (
              <button
                onClick={onLogout}
                className="pill-btn pill-btn-ghost"
                style={{ height: '38px', fontSize: '12.5px', gap: '5px', color: 'var(--text-secondary)' }}
                title={`Keluar (${user.email || user.name})`}
              >
                <LogOut size={15} /> Keluar
              </button>
            ) : (
              <button
                onClick={onOpenLogin}
                className="pill-btn pill-btn-ghost"
                style={{ height: '38px', fontSize: '12.5px', gap: '5px' }}
              >
                <LogIn size={15} /> Masuk Google
              </button>
            )}

            <button
              data-tour="btn-new-project"
              onClick={() => setIsNewProjectModalOpen(true)}
              className="pill-btn pill-btn-heart"
              style={{ height: '38px', fontSize: '13px', gap: '6px' }}
            >
              <Plus size={16} /> Project Baru
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main style={{ maxWidth: '1100px', margin: '0 auto', padding: '24px 16px' }}>
        {/* Quick-Start Workflow Banner */}
        {showGuideBanner && (
          <div
            style={{
              marginBottom: '20px',
              padding: '14px 18px',
              borderRadius: '16px',
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '16px',
              flexWrap: 'wrap',
              boxShadow: '0 2px 12px rgba(0, 0, 0, 0.03)',
              position: 'relative',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: '1 1 320px' }}>
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '11px',
                  backgroundColor: 'rgba(0, 122, 255, 0.08)',
                  border: '1px solid rgba(0, 122, 255, 0.18)',
                  color: 'var(--accent)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Sparkles size={18} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text)' }}>
                    Alur Kerja Fotografer
                  </span>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '9999px',
                      backgroundColor: 'rgba(0, 122, 255, 0.08)',
                      color: 'var(--accent)',
                      border: '1px solid rgba(0, 122, 255, 0.18)',
                      letterSpacing: '0.2px',
                    }}
                  >
                    Cara Pakai (5 Menit)
                  </span>
                </div>
                <p style={{ margin: '3px 0 0 0', fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                  Siapkan Drive ➔ Buat Proyek ➔ Klien Pilih di HP ➔ Ambil RAW Otomatis di Laptop!
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('projects');
                  setIsTourOpen(true);
                }}
                className="pill-btn pill-btn-blue"
                style={{
                  height: '36px',
                  fontSize: '12.5px',
                  padding: '0 14px',
                  gap: '6px',
                }}
              >
                <Compass size={14} /> Tur Singkat
              </button>
              <button
                onClick={() => setIsGuideModalOpen(true)}
                className="pill-btn pill-btn-primary"
                style={{
                  height: '36px',
                  fontSize: '12.5px',
                  padding: '0 14px',
                  gap: '6px',
                  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)',
                }}
              >
                <BookOpen size={14} /> Pelajari Panduan Lengkap
              </button>
              <button
                onClick={handleDismissGuideBanner}
                className="pill-btn pill-btn-ghost"
                style={{
                  width: '30px',
                  height: '30px',
                  padding: 0,
                  borderRadius: '50%',
                  color: 'var(--text-tertiary)',
                  backgroundColor: 'var(--bg)',
                  border: '1px solid var(--border-light)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.15s ease',
                  cursor: 'pointer',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.color = 'var(--text)';
                  e.currentTarget.style.borderColor = 'var(--border)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.color = 'var(--text-tertiary)';
                  e.currentTarget.style.borderColor = 'var(--border-light)';
                }}
                title="Sembunyikan panduan cepat ini"
                aria-label="Sembunyikan panduan cepat ini"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}
        {activeTab === 'settings' ? (
          <FgStudioSettings
            studio={studio}
            onSave={(updated) => {
              onUpdateStudio(updated);
              setActiveTab('projects');
              setToastMessage('Pengaturan studio berhasil disimpan! ✨');
              setTimeout(() => setToastMessage(null), 3000);
            }}
            onBack={() => setActiveTab('projects')}
          />
        ) : (
          <div>
            {/* ─── FINDER / FILE EXPLORER FOLDER BAR + LIVE SYNC STATUS ──────────── */}
            <div
              data-tour="finder-folders"
              className="card-ios"
              style={{
                padding: '14px 16px',
                marginBottom: '18px',
                backgroundColor: '#FFFFFF',
              }}
            >
              {/* Top row: Finder title + Live Sync indicator + Drive Induk + New Folder */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px',
                  marginBottom: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <FolderOpen size={16} color="#0071E3" /> Folder Job &amp; Kategori
                  </span>
                  <span
                    data-tour="live-sync-badge"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      color: '#1F8A3B',
                      backgroundColor: '#E6F6EA',
                      padding: '3px 9px',
                      borderRadius: '9999px',
                    }}
                    title="Pilihan love & status klien diperbarui otomatis tiap 15 detik + instan saat kembali ke tab ini"
                  >
                    <span className="status-dot-pulse" style={{ backgroundColor: '#22C55E' }} />
                    Live Sync{formattedLastSync ? ` · ${formattedLastSync}` : ''}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {onRefreshProjects && (
                    <button
                      type="button"
                      onClick={onRefreshProjects}
                      disabled={isRefreshing}
                      className="pill-btn pill-btn-secondary"
                      style={{ height: '34px', fontSize: '12px', padding: '0 12px', gap: '5px' }}
                      title="Perbarui jumlah love & status klien sekarang"
                    >
                      <RefreshCw size={13} className={isRefreshing ? 'animate-spin' : ''} />
                      {isRefreshing ? 'Menyegarkan...' : 'Segarkan'}
                    </button>
                  )}

                  <button
                    data-tour="btn-drive-root"
                    type="button"
                    onClick={() => {
                      setNewProjectInitialTab('explorer');
                      setIsNewProjectModalOpen(true);
                    }}
                    className="pill-btn pill-btn-secondary"
                    style={{
                      height: '34px',
                      fontSize: '12px',
                      padding: '0 12px',
                      gap: '5px',
                      borderColor: workspace.rootDrive ? 'rgba(0, 113, 227, 0.35)' : undefined,
                      color: workspace.rootDrive ? '#0071E3' : 'var(--text)',
                    }}
                    title="Jelajah 1 Folder Induk Google Drive Studio tanpa salin-tempel link"
                  >
                    <Folder size={13} />
                    {workspace.rootDrive ? `Drive: ${workspace.rootDrive.folderName}` : 'Hubungkan Drive Induk'}
                  </button>

                  <button
                    type="button"
                    onClick={openCreateFolderModal}
                    className="pill-btn pill-btn-blue"
                    style={{ height: '34px', fontSize: '12px', padding: '0 12px', gap: '5px' }}
                  >
                    <FolderPlus size={14} /> Folder Baru
                  </button>
                </div>
              </div>

              {/* Finder Folder Shelf (Drag & Drop target on desktop + Tap on mobile) */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  overflowX: 'auto',
                  paddingBottom: '4px',
                }}
              >
                <button
                  type="button"
                  onClick={() => setActiveFolderId('all')}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverFolderId('all');
                  }}
                  onDragLeave={() => setDragOverFolderId(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverFolderId(null);
                    if (draggedProjectId) {
                      handleMoveProjectToFolder(draggedProjectId, null);
                      setDraggedProjectId(null);
                    }
                  }}
                  style={{
                    height: '38px',
                    padding: '0 13px',
                    borderRadius: '11px',
                    fontSize: '12.5px',
                    fontWeight: activeFolderId === 'all' ? 700 : 600,
                    backgroundColor: activeFolderId === 'all' ? '#1D1D1F' : '#F5F5F7',
                    color: activeFolderId === 'all' ? '#FFFFFF' : '#1D1D1F',
                    border: dragOverFolderId === 'all' ? '2px dashed #0071E3' : '1px solid transparent',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    flexShrink: 0,
                  }}
                >
                  <span>🗂️ Semua</span>
                  <span style={{ opacity: 0.72, fontSize: '11.5px' }}>({projects.length})</span>
                </button>

                {workspace.folders.map((fld) => {
                  const isActive = activeFolderId === fld.id;
                  const isDropTarget = dragOverFolderId === fld.id;
                  return (
                    <button
                      key={fld.id}
                      type="button"
                      onClick={() => setActiveFolderId(fld.id)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOverFolderId(fld.id);
                      }}
                      onDragLeave={() => setDragOverFolderId(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverFolderId(null);
                        if (draggedProjectId) {
                          handleMoveProjectToFolder(draggedProjectId, fld.id);
                          setDraggedProjectId(null);
                        }
                      }}
                      style={{
                        height: '38px',
                        padding: '0 13px',
                        borderRadius: '11px',
                        fontSize: '12.5px',
                        fontWeight: isActive ? 700 : 600,
                        backgroundColor: isActive ? fld.color : '#F5F5F7',
                        color: isActive ? '#FFFFFF' : '#1D1D1F',
                        border: isDropTarget
                          ? `2px dashed ${fld.color}`
                          : isActive
                          ? `1px solid ${fld.color}`
                          : '1px solid rgba(0,0,0,0.06)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        flexShrink: 0,
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <span>{fld.emoji}</span>
                      <span>{fld.name}</span>
                      <span style={{ opacity: isActive ? 0.85 : 0.6, fontSize: '11.5px' }}>
                        ({folderCounts[fld.id] || 0})
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setActiveFolderId('unfiled')}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverFolderId('unfiled');
                  }}
                  onDragLeave={() => setDragOverFolderId(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverFolderId(null);
                    if (draggedProjectId) {
                      handleMoveProjectToFolder(draggedProjectId, null);
                      setDraggedProjectId(null);
                    }
                  }}
                  style={{
                    height: '38px',
                    padding: '0 13px',
                    borderRadius: '11px',
                    fontSize: '12.5px',
                    fontWeight: activeFolderId === 'unfiled' ? 700 : 500,
                    backgroundColor: activeFolderId === 'unfiled' ? '#1D1D1F' : '#FAFAFC',
                    color: activeFolderId === 'unfiled' ? '#FFFFFF' : '#6E6E73',
                    border: dragOverFolderId === 'unfiled' ? '2px dashed #0071E3' : '1px dashed rgba(0,0,0,0.14)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    flexShrink: 0,
                  }}
                >
                  <span>Tanpa Folder</span>
                  <span style={{ opacity: 0.7, fontSize: '11.5px' }}>({unfiledCount})</span>
                </button>
              </div>

              {/* Active Folder Actions (Rename / Delete folder cleanly like Finder) */}
              {activeCustomFolder && (
                <div
                  style={{
                    marginTop: '10px',
                    paddingTop: '10px',
                    borderTop: '1px solid var(--border-light)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '8px',
                  }}
                >
                  <span style={{ fontSize: '12.5px', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    Isi Folder: <b style={{ color: 'var(--text)' }}>{activeCustomFolder.emoji} {activeCustomFolder.name}</b>
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => openRenameFolderModal(activeCustomFolder)}
                      className="pill-btn pill-btn-secondary"
                      style={{ height: '32px', fontSize: '12px', padding: '0 12px', gap: '5px' }}
                    >
                      <Pencil size={12} /> Ganti Nama Folder
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteFolder(activeCustomFolder)}
                      className="pill-btn pill-btn-ghost"
                      style={{ height: '32px', fontSize: '12px', padding: '0 12px', gap: '5px', color: 'var(--heart)' }}
                    >
                      <Trash2 size={12} /> Hapus Folder
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Search, Status Filter, Sort & Grid/List Bar */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
                marginBottom: '16px',
              }}
            >
              {/* Search */}
              <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: '340px' }}>
                <Search
                  size={16}
                  style={{
                    position: 'absolute',
                    left: '14px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-tertiary)',
                  }}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama client atau sesi..."
                  style={{
                    width: '100%',
                    height: '42px',
                    paddingLeft: '38px',
                    paddingRight: '14px',
                    borderRadius: '9999px',
                    backgroundColor: 'var(--surface)',
                    border: '1px solid var(--border)',
                    outline: 'none',
                    fontSize: '16px',
                  }}
                />
              </div>

              {/* Status Chips + Sort + View Mode */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  { id: 'all', label: 'Semua' },
                  { id: 'belum_dibuka', label: 'Belum dibuka' },
                  { id: 'lagi_milih', label: 'Lagi milih' },
                  { id: 'udah_kirim', label: 'Udah kirim' },
                  { id: 'selesai', label: 'Selesai' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setFilterStatus(tab.id)}
                    style={{
                      padding: '6px 13px',
                      borderRadius: '9999px',
                      fontSize: '12.5px',
                      fontWeight: filterStatus === tab.id ? 600 : 500,
                      backgroundColor: filterStatus === tab.id ? 'var(--text)' : 'var(--surface)',
                      color: filterStatus === tab.id ? '#FFFFFF' : 'var(--text-secondary)',
                      border: '1px solid var(--border)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {tab.label}
                  </button>
                ))}

                {/* Sort Select */}
                <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                  <ArrowUpDown size={13} style={{ position: 'absolute', left: '10px', color: 'var(--text-tertiary)', pointerEvents: 'none' }} />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as 'newest' | 'name' | 'progress')}
                    aria-label="Urutkan project"
                    style={{
                      height: '34px',
                      paddingLeft: '28px',
                      paddingRight: '10px',
                      borderRadius: '9999px',
                      border: '1px solid var(--border)',
                      backgroundColor: 'var(--surface)',
                      color: 'var(--text-secondary)',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <option value="newest">Terbaru</option>
                    <option value="name">Nama A–Z</option>
                    <option value="progress">Pilihan Terbanyak</option>
                  </select>
                </div>

                {/* View Mode Toggle (List vs Grid Finder) */}
                <div
                  style={{
                    display: 'inline-flex',
                    backgroundColor: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: '9999px',
                    padding: '2px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    style={{
                      width: '30px',
                      height: '28px',
                      borderRadius: '9999px',
                      backgroundColor: viewMode === 'list' ? 'var(--text)' : 'transparent',
                      color: viewMode === 'list' ? '#FFFFFF' : 'var(--text-secondary)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    title="Tampilan Baris (List)"
                    aria-label="Tampilan List"
                  >
                    <List size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    style={{
                      width: '30px',
                      height: '28px',
                      borderRadius: '9999px',
                      backgroundColor: viewMode === 'grid' ? 'var(--text)' : 'transparent',
                      color: viewMode === 'grid' ? '#FFFFFF' : 'var(--text-secondary)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    title="Tampilan Kotak Folder (Grid)"
                    aria-label="Tampilan Grid"
                  >
                    <LayoutGrid size={14} />
                  </button>
                </div>
              </div>
            </div>

            {/* Project List / Grid */}
            {filteredProjects.length === 0 ? (
              <div className="card-ios" style={{ textAlign: 'center', padding: '56px 20px' }}>
                <p style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                  Belum ada project di {activeCustomFolder ? `folder "${activeCustomFolder.name}"` : 'kategori ini'}.
                </p>
                <p style={{ fontSize: '14px', color: 'var(--text-tertiary)', marginBottom: '20px' }}>
                  Buat project baru di sini atau pindahkan project lain ke folder ini (bisa drag-and-drop di laptop atau pilih dari menu folder di kartu).
                </p>
                <button
                  onClick={() => setIsNewProjectModalOpen(true)}
                  className="pill-btn pill-btn-primary"
                >
                  <Plus size={16} /> Buat Project Baru
                </button>
              </div>
            ) : (
              <div
                style={
                  viewMode === 'grid'
                    ? {
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))',
                        gap: '14px',
                      }
                    : { display: 'flex', flexDirection: 'column', gap: '12px' }
                }
              >
                {filteredProjects.map((project) => {
                  const coverPhoto = project.photos[0];
                  const progressPercent = Math.min(100, (project.selectedFileNames.length / project.quota) * 100);
                  const currentFolderId = workspace.projectFolderMap[project.id] || '';
                  const currentFolder = workspace.folders.find((f) => f.id === currentFolderId);

                  return (
                    <div
                      key={project.id}
                      draggable
                      onDragStart={() => setDraggedProjectId(project.id)}
                      onDragEnd={() => {
                        setDraggedProjectId(null);
                        setDragOverFolderId(null);
                      }}
                      onClick={() => onSelectProject(project)}
                      className="card-ios"
                      style={{
                        padding: '16px 18px',
                        display: 'flex',
                        flexDirection: viewMode === 'grid' ? 'column' : 'row',
                        alignItems: viewMode === 'grid' ? 'stretch' : 'center',
                        justifyContent: 'space-between',
                        flexWrap: viewMode === 'grid' ? 'nowrap' : 'wrap',
                        gap: '14px',
                        cursor: 'pointer',
                        opacity: draggedProjectId === project.id ? 0.6 : 1,
                      }}
                    >
                      {/* Left: Thumbnail & Title */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: viewMode === 'grid' ? 0 : '240px' }}>
                        {coverPhoto ? (
                          <img
                            src={coverPhoto.thumbnailUrl || coverPhoto.url}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            style={{
                              width: '56px',
                              height: '56px',
                              borderRadius: '12px',
                              objectFit: 'cover',
                              flexShrink: 0,
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: '56px',
                              height: '56px',
                              borderRadius: '12px',
                              backgroundColor: 'var(--surface-subtle)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '20px',
                              flexShrink: 0,
                            }}
                          >
                            📁
                          </div>
                        )}

                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px', flexWrap: 'wrap' }}>
                            <h3
                              style={{
                                fontSize: '16px',
                                fontWeight: 700,
                                color: 'var(--text)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {project.clientName}
                            </h3>
                            <StatusBadge status={project.status} />
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                              {project.photos.length} foto di Drive
                            </p>
                            {/* Quick Move Folder Selector (1-Klik Pindah Folder di HP & Laptop) */}
                            <select
                              value={currentFolderId}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                e.stopPropagation();
                                handleMoveProjectToFolder(project.id, e.target.value || null);
                              }}
                              aria-label={`Folder kategori untuk ${project.clientName}`}
                              style={{
                                height: '26px',
                                padding: '0 8px',
                                borderRadius: '8px',
                                border: currentFolder
                                  ? `1px solid ${currentFolder.color}40`
                                  : '1px solid var(--border)',
                                backgroundColor: currentFolder ? `${currentFolder.color}12` : '#F5F5F7',
                                color: currentFolder ? currentFolder.color : 'var(--text-secondary)',
                                fontSize: '11.5px',
                                fontWeight: 600,
                                cursor: 'pointer',
                                maxWidth: '150px',
                              }}
                            >
                              <option value="">📁 Tanpa Folder</option>
                              {workspace.folders.map((fld) => (
                                <option key={fld.id} value={fld.id}>
                                  {fld.emoji} {fld.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>

                      {/* Middle: Selection Progress Bar */}
                      <div style={{ flex: '1 1 200px', maxWidth: '300px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text)' }}>
                            {project.selectedFileNames.length}/{project.quota} foto dipilih
                          </span>
                          <span style={{ fontSize: '12px', color: 'var(--text-tertiary)' }}>
                            {Math.round(progressPercent)}%
                          </span>
                        </div>
                        <div
                          style={{
                            width: '100%',
                            height: '5px',
                            borderRadius: '9999px',
                            backgroundColor: 'var(--border-light)',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: `${progressPercent}%`,
                              height: '100%',
                              backgroundColor: project.status === 'udah_kirim' || project.status === 'selesai' ? 'var(--status-green-text)' : 'var(--heart)',
                              transition: 'width 0.25s ease',
                            }}
                          />
                        </div>
                      </div>

                      {/* Right: Actions */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          onClick={(e) => handleCopyLink(project, e)}
                          className={`pill-btn ${copiedId === project.id ? 'pill-btn-heart' : 'pill-btn-secondary'}`}
                          style={{ height: '36px', fontSize: '13px', padding: '0 14px' }}
                          title="Salin link galeri klien"
                        >
                          {copiedId === project.id ? <Check size={14} /> : <Share2 size={14} />}
                          {copiedId === project.id ? 'Tersalin' : 'Salin Link'}
                        </button>

                        <a
                          href={`https://wa.me/${project.clientWhatsapp || ''}?text=${encodeURIComponent(
                            renderWaInviteMessage({
                              template: project.waTemplate || studio.waTemplate,
                              clientName: project.clientName,
                              galleryLink: `${typeof window !== 'undefined' ? window.location.origin : ''}/?p=${project.slug}`,
                              quota: project.quota,
                              expiresAt: project.expiresAt,
                              studioName: project.studioName || studio.studioName,
                            })
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="pill-btn pill-btn-whatsapp"
                          style={{ height: '36px', width: '36px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                          title={
                            project.clientWhatsapp
                              ? `Langsung buka chat WhatsApp klien (${project.clientWhatsapp})`
                              : 'Buka WhatsApp dengan teks santai terisi'
                          }
                        >
                          <MessageCircle size={15} />
                        </a>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenClientView(project.slug);
                          }}
                          className="pill-btn pill-btn-secondary"
                          style={{ height: '36px', width: '36px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                          title="Preview galeri klien"
                        >
                          <Eye size={15} />
                        </button>

                        {onUpdateProject && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingProject(project);
                            }}
                            className="pill-btn pill-btn-secondary"
                            style={{ height: '36px', width: '36px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                            title="Edit project (nama, kuota, PIN, masa aktif)"
                            aria-label="Edit project"
                          >
                            <Pencil size={15} />
                          </button>
                        )}

                        {onDeleteProject && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (confirm(`Yakin ingin menghapus project "${project.clientName}"?`)) {
                                onDeleteProject(project.id);
                                showToast(`Project "${project.clientName}" dihapus.`);
                              }
                            }}
                            className="pill-btn pill-btn-ghost"
                            style={{ height: '36px', width: '36px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--heart)' }}
                            title="Hapus project"
                            aria-label="Hapus project"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectProject(project);
                          }}
                          className="pill-btn pill-btn-ghost"
                          style={{
                            height: '36px',
                            width: '36px',
                            padding: 0,
                            borderRadius: '50%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: 'var(--text)',
                            backgroundColor: 'rgba(0, 0, 0, 0.05)',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                          }}
                          title="Buka detail project"
                          aria-label="Buka detail project"
                        >
                          <ChevronRight size={20} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* New Project Modal (Terintegrasi Drive Studio Explorer + Folder Kategori) */}
      <FgNewProjectModal
        isOpen={isNewProjectModalOpen}
        onClose={() => {
          setIsNewProjectModalOpen(false);
          setNewProjectInitialTab(undefined);
        }}
        onProjectCreated={async (project, assignedFolderId) => {
          const res = await onCreateProject(project);
          if (res.ok && assignedFolderId) {
            updateWorkspace((prev) => assignProjectToFolder(prev, project.id, assignedFolderId));
          }
          return res;
        }}
        studio={studio}
        rootDrive={workspace.rootDrive}
        onSaveRootDrive={handleSaveRootDrive}
        workspaceFolders={workspace.folders}
        defaultWorkspaceFolderId={activeCustomFolder ? activeCustomFolder.id : null}
        initialSourceTab={newProjectInitialTab}
        onQuickCreateWorkspaceFolder={(name) => {
          const next = createWorkspaceFolder(workspace, name, '📁', '#0071E3');
          const newest = next.folders[next.folders.length - 1];
          setWorkspace(next);
          saveWorkspaceState(user?.id, next);
          showToast(`Folder kategori "${name}" dibuat!`);
          return newest?.id || '';
        }}
      />

      {/* Create / Rename Folder Modal (Finder Workspace) */}
      <Modal
        isOpen={folderModalMode !== null}
        onClose={() => {
          setFolderModalMode(null);
          setEditingFolder(null);
        }}
        title={folderModalMode === 'rename' ? 'Ganti Nama Folder' : 'Buat Folder Kategori Baru'}
        maxWidth="440px"
      >
        <form onSubmit={handleSaveFolderModal}>
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
              Nama Folder*
            </label>
            <input
              type="text"
              required
              autoFocus
              maxLength={40}
              value={folderNameInput}
              onChange={(e) => setFolderNameInput(e.target.value)}
              placeholder="Misal: Wedding 2026, Wisuda Kampus, Klien VIP"
              style={{
                width: '100%',
                height: '46px',
                padding: '0 14px',
                borderRadius: '12px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg)',
                fontSize: '16px',
                outline: 'none',
              }}
            />
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
              Pilih Ikon
            </label>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {FOLDER_EMOJI_PRESETS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setFolderEmojiInput(em)}
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '10px',
                    fontSize: '18px',
                    border: folderEmojiInput === em ? '2px solid var(--primary)' : '1px solid var(--border)',
                    backgroundColor: folderEmojiInput === em ? 'rgba(0, 113, 227, 0.1)' : '#FFFFFF',
                  }}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
              Warna Label Folder
            </label>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {FOLDER_COLOR_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setFolderColorInput(hex)}
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    backgroundColor: hex,
                    border: folderColorInput === hex ? '3px solid #FFFFFF' : 'none',
                    boxShadow: folderColorInput === hex ? `0 0 0 2px ${hex}` : 'none',
                  }}
                  aria-label={`Pilih warna ${hex}`}
                />
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              type="button"
              onClick={() => {
                setFolderModalMode(null);
                setEditingFolder(null);
              }}
              className="pill-btn pill-btn-secondary"
              style={{ flex: 1, height: '46px' }}
            >
              Batal
            </button>
            <button
              type="submit"
              className="pill-btn pill-btn-primary"
              style={{ flex: 1.4, height: '46px', fontWeight: 700 }}
            >
              {folderModalMode === 'rename' ? 'Simpan Nama' : 'Buat Folder'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Project Modal (CRUD Update) */}
      {onUpdateProject && (
        <FgEditProjectModal
          isOpen={!!editingProject}
          project={editingProject}
          onClose={() => setEditingProject(null)}
          onSaveProject={async (updated, options) => {
            const res = await onUpdateProject(updated, options);
            if (res.ok) {
              showToast(`Perubahan "${updated.clientName}" tersimpan!`);
            }
            return res;
          }}
        />
      )}

      {/* Workflow & Dashboard Course Guide Modal */}
      <FgGuideModal
        isOpen={isGuideModalOpen}
        onClose={() => setIsGuideModalOpen(false)}
        onOpenNewProject={() => setIsNewProjectModalOpen(true)}
        onOpenRawTool={onOpenRawTool}
      />

      {/* Interactive First-Time Onboarding Spotlight Tour (Dicoding-style) */}
      <FgOnboardingTour
        isOpen={isTourOpen}
        onComplete={() => {
          markTourFinished();
          showToast('Tur selesai! Selamat menggunakan Tandain ✨');
        }}
        onSkip={markTourFinished}
        onOpenSettings={() => setActiveTab('settings')}
        onOpenNewProject={() => setIsNewProjectModalOpen(true)}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            bottom: 'calc(24px + env(safe-area-inset-bottom))',
            left: '50%',
            transform: 'translateX(-50%)',
            backgroundColor: 'var(--text)',
            color: '#FFFFFF',
            padding: '10px 22px',
            borderRadius: '9999px',
            fontSize: '13.5px',
            fontWeight: 600,
            boxShadow: '0 8px 30px rgba(0, 0, 0, 0.25)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            zIndex: 9999,
            animation: 'scaleUp 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards',
            pointerEvents: 'none',
          }}
        >
          <Check size={16} style={{ color: '#34C759' }} />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
