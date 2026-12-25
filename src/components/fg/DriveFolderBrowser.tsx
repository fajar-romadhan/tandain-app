import React, { useState, useEffect, useCallback } from 'react';
import {
  Folder,
  FolderOpen,
  ChevronRight,
  ArrowLeft,
  RefreshCw,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Search,
  Link2,
  Home,
} from 'lucide-react';
import {
  browseDriveFolderClient,
  buildCanonicalDriveFolderUrl,
  extractDriveFolderId,
  type SmartDriveFolderInfo,
} from '../../services/drive';
import type { StudioRootDrive } from '../../services/workspaceFolders';

interface BreadcrumbItem {
  id: string;
  name: string;
}

/** Folder teknis yang biasa ditaruh fotografer di dalam folder klien (bukan nama klien!) */
const TECHNICAL_LEAF_PATTERN =
  /^(jpg|jpeg|raw|cr2|cr3|nef|arw|dng|raf|original|ori|originals|preview|previews|seleksi|pilih|pilihan|mentah|mentahan|edit|edited|hasil|foto|photos|photo|export|web|lowres|hires|cetak|print|all|semua|fix|final)(\s+\d+)?$/i;

/**
 * Menebak Nama Klien & Nama Kategori secara cerdas dari jejak breadcrumb bertingkat.
 * Contoh nyata di lapangan:
 * - `FILE FAJRI / WISUDA / Rani_Aditya / JPG` -> client: "Rani Aditya", category: "WISUDA"
 * - `FILE FAJRI / WISUDA / Rani_Aditya`       -> client: "Rani Aditya", category: "WISUDA"
 * - `FILE FAJRI / Rani_Aditya`                -> client: "Rani Aditya", category: undefined
 */
function inferClientAndCategory(crumbs: BreadcrumbItem[]): {
  suggestedClientName: string;
  suggestedCategoryName?: string;
} {
  if (crumbs.length === 0) return { suggestedClientName: '' };
  if (crumbs.length === 1) return { suggestedClientName: crumbs[0].name };

  // Abaikan crumb[0] (Folder Induk Studio, mis. FILE FAJRI)
  const inner = crumbs.slice(1);
  if (inner.length === 1) {
    return { suggestedClientName: inner[0].name };
  }

  const last = inner[inner.length - 1];
  const parent = inner[inner.length - 2];

  // Jika folder paling dalam hanyalah folder teknis (JPG / ORIGINAL / PREVIEW),
  // naik 1 tingkat agar nama klien tidak jadi "Jpg"!
  if (TECHNICAL_LEAF_PATTERN.test(last.name.trim())) {
    const grandParent = inner.length >= 3 ? inner[inner.length - 3] : undefined;
    return {
      suggestedClientName: parent.name,
      suggestedCategoryName: grandParent?.name,
    };
  }

  return {
    suggestedClientName: last.name,
    suggestedCategoryName: parent.name,
  };
}

interface DriveFolderBrowserProps {
  rootDrive: StudioRootDrive | null;
  onSaveRootDrive: (root: StudioRootDrive | null) => void;
  onSelectFolderForProject: (payload: {
    folderId: string;
    folderUrl: string;
    folderName: string;
    suggestedCategoryName?: string;
    folderPathLabel: string;
    info: SmartDriveFolderInfo;
  }) => void;
}

export const DriveFolderBrowser: React.FC<DriveFolderBrowserProps> = ({
  rootDrive,
  onSaveRootDrive,
  onSelectFolderForProject,
}) => {
  const [rootInput, setRootInput] = useState(rootDrive?.folderUrl || '');
  const [isEditingRoot, setIsEditingRoot] = useState(!rootDrive);
  const [isConnectingRoot, setIsConnectingRoot] = useState(false);

  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>(() =>
    rootDrive ? [{ id: rootDrive.folderId, name: rootDrive.folderName || 'Folder Induk' }] : []
  );
  const [currentInfo, setCurrentInfo] = useState<SmartDriveFolderInfo | null>(null);
  const [isLoadingFolder, setIsLoadingFolder] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [searchFolder, setSearchFolder] = useState('');

  const loadFolder = useCallback(async (folderId: string, updateCrumbAt?: number) => {
    setIsLoadingFolder(true);
    setErrorMsg('');
    setSearchFolder('');
    try {
      const info = await browseDriveFolderClient(folderId);
      setCurrentInfo(info);
      if (typeof updateCrumbAt === 'number' && info.folderTitle) {
        setBreadcrumbs((prev) =>
          prev.map((b, idx) => (idx === updateCrumbAt ? { ...b, name: info.folderTitle } : b))
        );
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal membuka folder Google Drive.');
      setCurrentInfo(null);
    } finally {
      setIsLoadingFolder(false);
    }
  }, []);

  // Load root folder when mounted or rootDrive changes
  useEffect(() => {
    if (rootDrive && !isEditingRoot) {
      setBreadcrumbs([{ id: rootDrive.folderId, name: rootDrive.folderName || 'Folder Induk' }]);
      loadFolder(rootDrive.folderId, 0);
    }
  }, [rootDrive?.folderId, isEditingRoot, loadFolder]);

  const handleConnectRoot = async () => {
    const fId = extractDriveFolderId(rootInput);
    if (!fId || fId.length < 20) {
      setErrorMsg('Link Folder Induk Google Drive tidak valid. Salin seluruh link folder dari Google Drive.');
      return;
    }
    setIsConnectingRoot(true);
    setErrorMsg('');
    try {
      const info = await browseDriveFolderClient(fId);
      const saved: StudioRootDrive = {
        folderId: fId,
        folderUrl: buildCanonicalDriveFolderUrl(fId),
        folderName: info.folderTitle || 'Folder Induk Studio',
        savedAt: new Date().toISOString(),
      };
      onSaveRootDrive(saved);
      setIsEditingRoot(false);
      setBreadcrumbs([{ id: saved.folderId, name: saved.folderName }]);
      setCurrentInfo(info);
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          'Gagal membuka Folder Induk. Pastikan akses folder disetel ke "Siapa saja yang memiliki link".'
      );
    } finally {
      setIsConnectingRoot(false);
    }
  };

  const handleEnterSubfolder = (sub: { id: string; name: string }) => {
    setBreadcrumbs((prev) => [...prev, { id: sub.id, name: sub.name }]);
    loadFolder(sub.id);
  };

  const handleBreadcrumbClick = (idx: number) => {
    const target = breadcrumbs[idx];
    if (!target) return;
    setBreadcrumbs((prev) => prev.slice(0, idx + 1));
    loadFolder(target.id);
  };

  const handleGoUp = () => {
    if (breadcrumbs.length <= 1) return;
    const nextIdx = breadcrumbs.length - 2;
    handleBreadcrumbClick(nextIdx);
  };

  const activeCrumb = breadcrumbs[breadcrumbs.length - 1];

  const handleUseActiveFolder = () => {
    if (!activeCrumb || !currentInfo || currentInfo.photos.length === 0) return;
    const { suggestedClientName, suggestedCategoryName } = inferClientAndCategory(breadcrumbs);
    onSelectFolderForProject({
      folderId: activeCrumb.id,
      folderUrl: buildCanonicalDriveFolderUrl(activeCrumb.id),
      folderName: suggestedClientName || activeCrumb.name || currentInfo.folderTitle,
      suggestedCategoryName,
      folderPathLabel: breadcrumbs.map((b) => b.name).join(' › '),
      info: currentInfo,
    });
  };

  const filteredSubfolders = (currentInfo?.subfolders || []).filter((s) =>
    searchFolder.trim()
      ? s.name.toLowerCase().includes(searchFolder.trim().toLowerCase())
      : true
  );

  // ─── SETUP / EDIT ROOT DRIVE FOLDER ────────────────────────────────────────
  if (isEditingRoot || !rootDrive) {
    return (
      <div
        style={{
          borderRadius: '16px',
          border: '1px solid var(--border)',
          backgroundColor: '#FBFBFD',
          padding: '16px',
          marginBottom: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
          <FolderOpen size={18} color="#0071E3" />
          <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text)' }}>
            Hubungkan 1 Folder Induk Google Drive Studio
          </span>
        </div>
        <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '12px' }}>
          Tempel link <b>1 folder induk</b> saja (mis. folder <code>TANDAIN_KLIEN</code> berisi folder tiap klien). Selanjutnya saat upload klien baru di Drive, tinggal <b>1 klik pilih</b> di sini tanpa salin-tempel link lagi.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <input
            type="text"
            value={rootInput}
            onChange={(e) => setRootInput(e.target.value)}
            placeholder="https://drive.google.com/drive/folders/..."
            style={{
              width: '100%',
              height: '44px',
              padding: '0 12px',
              borderRadius: '10px',
              border: '1px solid var(--border)',
              backgroundColor: '#FFFFFF',
              fontSize: '16px',
              outline: 'none',
            }}
          />

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleConnectRoot}
              disabled={isConnectingRoot || !rootInput.trim()}
              className="pill-btn pill-btn-blue"
              style={{
                flex: '1 1 180px',
                height: '44px',
                fontSize: '13.5px',
                fontWeight: 700,
                opacity: isConnectingRoot || !rootInput.trim() ? 0.6 : 1,
              }}
            >
              {isConnectingRoot ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Menghubungkan...
                </>
              ) : (
                <>
                  <Link2 size={16} /> Hubungkan Folder Induk
                </>
              )}
            </button>

            {rootDrive && (
              <button
                type="button"
                onClick={() => {
                  setRootInput(rootDrive.folderUrl);
                  setIsEditingRoot(false);
                  setErrorMsg('');
                }}
                className="pill-btn pill-btn-secondary"
                style={{ height: '44px', fontSize: '13px' }}
              >
                Batal
              </button>
            )}
          </div>
        </div>

        {errorMsg && (
          <div
            style={{
              marginTop: '10px',
              padding: '8px 10px',
              borderRadius: '10px',
              backgroundColor: '#FEF2F2',
              border: '1px solid #FECACA',
              color: '#991B1B',
              fontSize: '12px',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '6px',
            }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: '1px' }} />
            <span>{errorMsg}</span>
          </div>
        )}

        <p style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', marginTop: '10px', lineHeight: 1.45 }}>
          Pastikan akses folder induk disetel <b>&quot;Siapa saja yang memiliki link&quot;</b>. Link induk hanya tersimpan di perangkat akun Anda dan tidak pernah dibagikan ke klien.
        </p>
      </div>
    );
  }

  // ─── FINDER-STYLE FOLDER BROWSER ───────────────────────────────────────────
  return (
    <div
      style={{
        borderRadius: '16px',
        border: '1px solid rgba(0, 0, 0, 0.12)',
        backgroundColor: '#FFFFFF',
        overflow: 'hidden',
        marginBottom: '16px',
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.05)',
      }}
    >
      {/* macOS Finder Window Titlebar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          padding: '9px 12px',
          background: 'linear-gradient(180deg, #F6F6F8 0%, #ECECEF 100%)',
          borderBottom: '1px solid rgba(0, 0, 0, 0.08)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          <div style={{ display: 'flex', gap: '5px', flexShrink: 0 }} aria-hidden="true">
            <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: '#FF5F56' }} />
            <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: '#FFBD2E' }} />
            <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: '#27C93F' }} />
          </div>
          <span
            style={{
              fontSize: '12px',
              fontWeight: 700,
              color: '#1D1D1F',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            Drive Studio Explorer
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => activeCrumb && loadFolder(activeCrumb.id)}
            disabled={isLoadingFolder}
            style={{
              height: '28px',
              padding: '0 9px',
              borderRadius: '8px',
              backgroundColor: '#FFFFFF',
              border: '1px solid rgba(0,0,0,0.1)',
              fontSize: '11.5px',
              fontWeight: 600,
              color: '#1D1D1F',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
            title="Segarkan isi folder dari Google Drive"
          >
            <RefreshCw size={12} className={isLoadingFolder ? 'animate-spin' : ''} /> Segarkan
          </button>
          <button
            type="button"
            onClick={() => {
              setRootInput(rootDrive.folderUrl);
              setIsEditingRoot(true);
            }}
            style={{
              height: '28px',
              padding: '0 9px',
              borderRadius: '8px',
              backgroundColor: 'transparent',
              fontSize: '11.5px',
              fontWeight: 600,
              color: '#0071E3',
            }}
          >
            Ganti Induk
          </button>
        </div>
      </div>

      {/* Breadcrumbs Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          padding: '8px 12px',
          backgroundColor: '#FAFAFC',
          borderBottom: '1px solid var(--border-light)',
          overflowX: 'auto',
          whiteSpace: 'nowrap',
        }}
      >
        {breadcrumbs.length > 1 && (
          <button
            type="button"
            onClick={handleGoUp}
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '8px',
              backgroundColor: '#FFFFFF',
              border: '1px solid var(--border)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text)',
              flexShrink: 0,
              marginRight: '4px',
            }}
            aria-label="Naik satu tingkat folder"
          >
            <ArrowLeft size={14} />
          </button>
        )}

        {breadcrumbs.map((crumb, idx) => {
          const isLast = idx === breadcrumbs.length - 1;
          return (
            <React.Fragment key={`${crumb.id}-${idx}`}>
              {idx > 0 && <ChevronRight size={13} color="#86868B" style={{ flexShrink: 0 }} />}
              <button
                type="button"
                onClick={() => handleBreadcrumbClick(idx)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '4px 8px',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontWeight: isLast ? 700 : 500,
                  color: isLast ? '#1D1D1F' : '#6E6E73',
                  backgroundColor: isLast ? 'rgba(0, 113, 227, 0.08)' : 'transparent',
                }}
              >
                {idx === 0 && <Home size={12} />}
                <span>{crumb.name}</span>
              </button>
            </React.Fragment>
          );
        })}
      </div>

      {/* Search Bar inside Folder */}
      {currentInfo && currentInfo.subfolders.length > 4 && (
        <div style={{ padding: '8px 12px 0' }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#86868B',
              }}
            />
            <input
              type="text"
              value={searchFolder}
              onChange={(e) => setSearchFolder(e.target.value)}
              placeholder="Cari nama subfolder klien..."
              style={{
                width: '100%',
                height: '38px',
                paddingLeft: '32px',
                paddingRight: '10px',
                borderRadius: '10px',
                border: '1px solid var(--border)',
                backgroundColor: '#F5F5F7',
                fontSize: '16px',
                outline: 'none',
              }}
            />
          </div>
        </div>
      )}

      {/* Folder Content Body */}
      <div style={{ padding: '10px 12px 12px' }}>
        {isLoadingFolder ? (
          <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '13px' }}>
            <Loader2 size={20} className="animate-spin" style={{ margin: '0 auto 8px', display: 'block', color: '#0071E3' }} />
            Membaca isi folder Google Drive...
          </div>
        ) : errorMsg ? (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: '10px',
              backgroundColor: '#FEF2F2',
              border: '1px solid #FECACA',
              color: '#991B1B',
              fontSize: '12.5px',
            }}
          >
            {errorMsg}
          </div>
        ) : currentInfo ? (
          <>
            {/* Direct Photos Banner + 1-Click Use CTA */}
            {currentInfo.photos.length > 0 && (
              <div
                style={{
                  padding: '12px',
                  borderRadius: '12px',
                  backgroundColor: '#EFF8F0',
                  border: '1px solid #B7E4C7',
                  marginBottom: filteredSubfolders.length > 0 ? '10px' : '0',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#1B5E20', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <CheckCircle2 size={16} color="#2E7D32" />
                    Ditemukan {currentInfo.photos.length} foto di folder ini
                  </span>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    {currentInfo.photos.slice(0, 4).map((p) => (
                      <img
                        key={p.id}
                        src={p.thumbnailUrl || p.url}
                        alt=""
                        loading="lazy"
                        style={{ width: '28px', height: '28px', borderRadius: '6px', objectFit: 'cover', backgroundColor: '#D8F3DC' }}
                      />
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleUseActiveFolder}
                  className="pill-btn pill-btn-blue"
                  style={{ width: '100%', height: '44px', fontSize: '13.5px', fontWeight: 700 }}
                >
                  ✓ Pakai Folder &quot;{activeCrumb?.name}&quot; ({currentInfo.photos.length} foto)
                </button>
              </div>
            )}

            {/* Helper banner saat folder hanya berisi subfolder bertingkat (mis. Induk -> WISUDA -> Klien) */}
            {currentInfo.photos.length === 0 && filteredSubfolders.length > 0 && (
              <div
                style={{
                  padding: '9px 11px',
                  borderRadius: '10px',
                  backgroundColor: '#F0F7FF',
                  border: '1px solid #BFDBFE',
                  color: '#1E40AF',
                  fontSize: '12px',
                  lineHeight: 1.45,
                  marginBottom: '8px',
                }}
              >
                📂 Ditemukan <b>{filteredSubfolders.length} subfolder</b> di dalam <b>{activeCrumb?.name}</b>. Bebas klik masuk sedalam apa pun (mis. <i>Wisuda › Nama Klien › JPG</i>) sampai foto muncul.
              </div>
            )}

            {/* Subfolders List (Finder Rows) */}
            {filteredSubfolders.length > 0 ? (
              <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {filteredSubfolders.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => handleEnterSubfolder(sub)}
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      padding: '8px 10px',
                      borderRadius: '10px',
                      backgroundColor: '#F8F9FB',
                      border: '1px solid rgba(0, 0, 0, 0.05)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      textAlign: 'left',
                      transition: 'background-color 0.15s ease',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <Folder size={18} color="#0071E3" fill="rgba(0, 113, 227, 0.16)" style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          fontSize: '13.5px',
                          fontWeight: 600,
                          color: '#1D1D1F',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {sub.name}
                      </span>
                    </div>
                    <ChevronRight size={16} color="#86868B" style={{ flexShrink: 0 }} />
                  </button>
                ))}
              </div>
            ) : currentInfo.photos.length === 0 ? (
              <p style={{ textAlign: 'center', fontSize: '12.5px', color: 'var(--text-tertiary)', padding: '16px 8px' }}>
                Folder ini masih kosong (belum ada foto JPG/PNG atau subfolder). Upload folder klien di Google Drive lalu klik <b>Segarkan</b>.
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
};
