import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  FolderOpen,
  FolderOutput,
  FileArchive,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ClipboardPaste,
  Trash2,
  Copy,
  Check,
  FileText,
  Sparkles,
  HardDrive,
  SlidersHorizontal,
  ShieldCheck,
  Laptop,
  MessageCircle,
  WifiOff,
  Download,
  ArrowRight,
  Square,
  Play,
  Compass,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';
import { copyTextSafely } from '../../utils/clipboard';
import { FgOnboardingTour, type TourStep } from '../fg/FgOnboardingTour';
import {
  canInstallPwa,
  isPwaOfflineReady,
  isStandaloneInstalled,
  promptInstallPwa,
  subscribePwaState,
} from '../../services/pwa';
import {
  isFileSystemAccessSupported,
  parsePhotoListFromText,
  pickAndIndexSourceFolderChrome,
  indexSourceFilesFromList,
  matchFromSourceIndex,
  pickDestinationFolderChrome,
  checkIsSameDirectory,
  buildAutoSubfolderName,
  copyMatchedToHandleStream,
  downloadMatchedAsZip,
  CAMERA_EXT_BRAND_LABELS,
  type CopyFileEvent,
  type CopyProgress,
  type DestinationFolderChoice,
  type RawTargetTypes,
  type SourceFolderIndex,
} from '../../services/rawMatcher';
import { formatAsTxtList, formatAsLightroomFilter, downloadBlobFile } from '../../services/exportList';

export interface SmartRawUtilityProps {
  mode: 'wa' | 'project';
  /** Required in 'project' mode: exact filenames selected by client */
  presetFileNames?: string[];
  /** Client or session name (used for default subfolder & export filenames) */
  defaultFolderLabel?: string;
  /** Optional CTA in 'wa' mode after copying completes */
  onCreateGallery?: () => void;
  /** Optional close handler (used when navigating to create gallery) */
  onClose?: () => void;
}

interface ActivityLogItem {
  id: string;
  type: 'copied' | 'verified_mismatch' | 'error' | 'info' | 'aborted';
  text: string;
  meta?: string;
}

const formatBytes = (bytes: number): string => {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
};

const SAMPLE_WA_TEXT = `[14.20, 25/12/2026] Kak Rina: Kak ini pilihan foto buat diedit ya:
1. 6387
2. 6396
3. IMG_4821.JPG
4. 4830-4834 (candid)`;

const RAW_TOOL_TOUR_DESKTOP: TourStep[] = [
  {
    id: 'raw-source',
    targetSelector: '[data-tour="raw-source"]',
    badge: 'LANGKAH 1/4 · AUTO-DETEKSI KAMERA',
    title: 'Pilih Folder Asal (SD Card / SSD)',
    description:
      'Cukup klik kartu ini lalu pilih folder foto di laptopmu. Tandain otomatis mendeteksi semua merek & format kamera sekaligus (Canon CR3/CR2, Sony ARW, Nikon NEF, Fuji RAF, Lumix RW2, OM/Olympus ORF, Leica/DNG, dll.) tanpa perlu pilih merek manual.',
    proTip:
      'Boleh pilih folder induk yang punya banyak subfolder (mis. Cam A Sony + Cam B Canon) — semua otomatis terpindai sampai 10 tingkat subfolder.',
  },
  {
    id: 'raw-dest',
    targetSelector: '[data-tour="raw-dest"]',
    badge: 'LANGKAH 2/4 · TEMPAT SIMPAN AMAN',
    title: 'Pilih Folder Tujuan (Opsional)',
    description:
      'Tentukan folder tujuan hasil salinan di sini (atau lewati saja, nanti diminta otomatis saat klik Mulai Salin). Default-nya Tandain membuatkan subfolder baru biar file lama nggak kecampur.',
    proTip:
      'File asli di SD Card/SSD tidak pernah dihapus atau dipindah — 100% salin aman dan tetap jalan meski Wi-Fi mati (mode offline).',
  },
  {
    id: 'raw-input',
    targetSelector: '[data-tour="raw-input"]',
    badge: 'LANGKAH 3/4 · 1 KOTAK PINTAR',
    title: 'Tempel Chat WA Klien Apa Adanya',
    description:
      'Tempel langsung chat WA klien — mau 4 digit akhir (6387), nama lengkap (IMG_4821.JPG), prefix kamera (5D4_4821), atau rentang (4830-4835), semuanya langsung kebaca di 1 kotak ini.',
    proTip:
      'Begitu Folder Asal dipilih, nomor yang ketemu langsung menyala hijau (✓) dan yang belum ketemu menyala kuning (?) lengkap dengan tombol Tanya Klien di WA.',
  },
  {
    id: 'raw-start',
    targetSelector: '[data-tour="raw-start"]',
    badge: 'LANGKAH 4/4 · SALIN & VERIFIKASI UTUH',
    title: 'Klik Mulai Salin — Live Log & Filter Lightroom',
    description:
      'Saat berjalan, setiap file disalin hemat RAM dan langsung dicek ukurannya satu per satu agar dijamin utuh. Tersedia tombol Stop darurat, Salin Log, dan 1-klik Filter Lightroom.',
    proTip:
      'Kalau browser Chrome/Edge menanyakan izin "Lihat / Edit file" saat memilih folder, klik Izinkan — semua proses berjalan lokal di laptopmu.',
  },
];

const RAW_TOOL_TOUR_MOBILE: TourStep[] = [
  {
    id: 'raw-input-mobile',
    targetSelector: '[data-tour="raw-input"]',
    badge: 'LANGKAH 1/2 · MODE HP',
    title: 'Tempel Chat WA Klien di Sini',
    description:
      'Tempel daftar nomor foto berantakan dari WA klien. Tanggal, jam, dan tulisan obrolan otomatis dibersihkan jadi daftar nomor foto rapi.',
    proTip:
      'Bisa dipakai offline di HP untuk merapikan daftar lalu langsung salin ke Filter Lightroom atau kirim ke laptop.',
  },
  {
    id: 'raw-start-mobile',
    targetSelector: '[data-tour="raw-start"]',
    badge: 'LANGKAH 2/2 · FILTER LIGHTROOM / .TXT',
    title: 'Salin Filter Lightroom atau Unduh .TXT',
    description:
      'Langsung salin format 1 baris untuk ditempel di Lightroom Classic, atau kirim link alat ini ke Chrome laptop untuk menyalin file RAW langsung ke folder.',
    proTip:
      'Klik tombol "Salin Link untuk Laptop" di atas kalau ingin menyalin file RAW langsung dari harddisk.',
  },
];

const RAW_TOUR_STORAGE_KEY = 'tandain_raw_tool_tour_seen_v1';

export const SmartRawUtility: React.FC<SmartRawUtilityProps> = ({
  mode,
  presetFileNames = [],
  defaultFolderLabel = '',
  onCreateGallery,
  onClose,
}) => {
  const [rawText, setRawText] = useState('');
  const [folderLabel, setFolderLabel] = useState(defaultFolderLabel);
  const [targetTypes, setTargetTypes] = useState<RawTargetTypes>('raw');
  const [createSubfolder, setCreateSubfolder] = useState(true);
  const [allowSuffixMatch, setAllowSuffixMatch] = useState(true);
  const [splitByFormat, setSplitByFormat] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isRawTourOpen, setIsRawTourOpen] = useState(false);
  const [isTextFocused, setIsTextFocused] = useState(false);

  // Source & destination folder state (kept live in 1 workspace!)
  const [sourceIndex, setSourceIndex] = useState<SourceFolderIndex | null>(null);
  const [isScanningSource, setIsScanningSource] = useState(false);
  const [scanTickText, setScanTickText] = useState('');
  const [destChoice, setDestChoice] = useState<DestinationFolderChoice | null>(null);
  const [isSameDirWarning, setIsSameDirWarning] = useState(false);

  // Copy / ZIP live run state
  const [runPhase, setRunPhase] = useState<'idle' | 'copying' | 'zipping' | 'done' | 'aborted' | 'error'>('idle');
  const [progress, setProgress] = useState<CopyProgress | null>(null);
  const [copiedCount, setCopiedCount] = useState(0);
  const [verifiedCount, setVerifiedCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [doneBanner, setDoneBanner] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);

  // Micro-feedback copy states
  const [copiedLrFilter, setCopiedLrFilter] = useState(false);
  const [copiedList, setCopiedList] = useState(false);
  const [copiedLog, setCopiedLog] = useState(false);
  const [copiedMissing, setCopiedMissing] = useState(false);
  const [copiedLaptopLink, setCopiedLaptopLink] = useState(false);

  // Offline / PWA state
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [installable, setInstallable] = useState(() => canInstallPwa());
  const [offlineReady, setOfflineReady] = useState(() => isPwaOfflineReady());
  const [installedApp, setInstalledApp] = useState(() => isStandaloneInstalled());

  const safariInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const logBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setFolderLabel(defaultFolderLabel);
  }, [defaultFolderLabel]);

  useEffect(() => {
    const syncNetwork = () => setIsOffline(!navigator.onLine);
    window.addEventListener('online', syncNetwork);
    window.addEventListener('offline', syncNetwork);
    const unsubPwa = subscribePwaState(() => {
      setInstallable(canInstallPwa());
      setOfflineReady(isPwaOfflineReady());
      setInstalledApp(isStandaloneInstalled());
    });
    return () => {
      window.removeEventListener('online', syncNetwork);
      window.removeEventListener('offline', syncNetwork);
      unsubPwa();
      abortControllerRef.current?.abort();
    };
  }, []);

  // Auto-scroll live log console smoothly to latest line
  useEffect(() => {
    if (logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [logs.length]);

  // Poka-Yoke: detect when user picked Source === Destination
  useEffect(() => {
    let active = true;
    const verify = async () => {
      if (!sourceIndex?.dirHandle || !destChoice?.dirHandle) {
        if (active) setIsSameDirWarning(false);
        return;
      }
      const same = await checkIsSameDirectory(sourceIndex.dirHandle, destChoice.dirHandle);
      if (active) setIsSameDirWarning(same);
    };
    verify();
    return () => {
      active = false;
    };
  }, [sourceIndex?.dirHandle, destChoice?.dirHandle]);

  const supported = isFileSystemAccessSupported();
  const isMobileDevice =
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  // Auto-start 1-time contextual spotlight tour when user opens the RAW tool for the first time
  useEffect(() => {
    try {
      if (!localStorage.getItem(RAW_TOUR_STORAGE_KEY)) {
        const timer = setTimeout(() => setIsRawTourOpen(true), 420);
        return () => clearTimeout(timer);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const markRawTourSeen = () => {
    setIsRawTourOpen(false);
    try {
      localStorage.setItem(RAW_TOUR_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
  };

  // Active list of target photo tokens
  const parsed = useMemo(() => {
    if (mode === 'project') {
      const unique = Array.from(new Set(presetFileNames.map((n) => n.trim()).filter(Boolean)));
      return { tokens: unique, duplicatesRemoved: 0, rangesExpanded: 0 };
    }
    return parsePhotoListFromText(rawText);
  }, [mode, presetFileNames, rawText]);

  // INSTANT LIVE MATCHING whenever Source Folder OR tokens OR format changes (<5ms, zero disk re-scan!)
  const liveMatch = useMemo(() => {
    if (!sourceIndex || parsed.tokens.length === 0) return null;
    return matchFromSourceIndex(sourceIndex, parsed.tokens, targetTypes, {
      allowNumberSuffixMatch: allowSuffixMatch,
    });
  }, [sourceIndex, parsed.tokens, targetTypes, allowSuffixMatch]);

  const missingSet = useMemo(() => {
    return new Set((liveMatch?.missing || []).map((m) => m.toLowerCase()));
  }, [liveMatch]);

  const effectiveSubfolderPreview = useMemo(() => {
    const label = folderLabel.trim() || (mode === 'project' ? 'Pilihan_Klien' : 'Pilihan_WA');
    return buildAutoSubfolderName(label);
  }, [folderLabel, mode]);

  const isBusy = isScanningSource || runPhase === 'copying' || runPhase === 'zipping';
  const matchedList = liveMatch?.matched || [];
  const missingList = liveMatch?.missing || [];
  const totalBytes = liveMatch?.totalBytes || 0;
  const isLargeBatchForZip = totalBytes > 500 * 1024 * 1024;

  // ─── HANDLERS ──────────────────────────────────────────────────────────────

  const handlePickSourceFolder = async () => {
    if (isBusy) return;
    setErrorMsg(null);

    if (!supported) {
      safariInputRef.current?.click();
      return;
    }

    setIsScanningSource(true);
    setScanTickText('Membuka dialog folder...');
    try {
      const idx = await pickAndIndexSourceFolderChrome(
        (seen, eligible) => {
          setScanTickText(`Memindai ${seen} file (${eligible} foto)...`);
        },
        { maxDepth: 10 },
      );
      setSourceIndex(idx);

      // Smart auto-switch format if folder only contains JPG (and no RAW)
      if (idx.rawCount === 0 && idx.jpgCount > 0 && targetTypes === 'raw') {
        setTargetTypes('jpg');
      } else if (idx.rawCount > 0 && idx.jpgCount === 0 && targetTypes === 'jpg') {
        setTargetTypes('raw');
      }

      if (runPhase === 'done' || runPhase === 'error' || runPhase === 'aborted') {
        setRunPhase('idle');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setErrorMsg(err?.message || 'Gagal membaca folder foto di laptop.');
      }
    } finally {
      setIsScanningSource(false);
      setScanTickText('');
    }
  };

  const handleSafariSourceSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    setIsScanningSource(true);
    try {
      const idx = indexSourceFilesFromList(files);
      setSourceIndex(idx);
      if (idx.rawCount === 0 && idx.jpgCount > 0 && targetTypes === 'raw') {
        setTargetTypes('jpg');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal membaca folder foto.');
    } finally {
      setIsScanningSource(false);
      e.target.value = '';
    }
  };

  const handlePickDestFolder = async (): Promise<DestinationFolderChoice | null> => {
    if (isBusy || !supported) return null;
    setErrorMsg(null);
    try {
      const chosen = await pickDestinationFolderChrome();
      setDestChoice(chosen);
      return chosen;
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setErrorMsg(err?.message || 'Gagal memilih folder tujuan.');
      }
      return null;
    }
  };

  const handleStartDirectCopy = async () => {
    if (isBusy || matchedList.length === 0) return;
    setErrorMsg(null);

    let activeDest = destChoice;
    if (!activeDest) {
      activeDest = await handlePickDestFolder();
      if (!activeDest) return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setRunPhase('copying');
    setCopiedCount(0);
    setVerifiedCount(0);
    setFailedCount(0);
    setDoneBanner('');
    setLogs([
      {
        id: `start-${Date.now()}`,
        type: 'info',
        text: `Memulai salin aman ${matchedList.length} file (${formatBytes(totalBytes)}) ke ${activeDest.folderName}...`,
      },
    ]);

    try {
      const label = folderLabel.trim() || (mode === 'project' ? 'Pilihan_Klien' : 'Pilihan_WA');
      const res = await copyMatchedToHandleStream(
        matchedList,
        activeDest.dirHandle,
        {
          createSubfolder,
          folderLabel: label,
          splitByFormat: targetTypes === 'both' && splitByFormat,
          sourceHandle: sourceIndex?.dirHandle,
          signal: controller.signal,
        },
        setProgress,
        (ev: CopyFileEvent) => {
          if (ev.type === 'copied') {
            setCopiedCount((c) => c + 1);
            setVerifiedCount((v) => v + 1);
            setLogs((prev) => [
              ...prev,
              {
                id: `${ev.index}-${ev.outName}`,
                type: 'copied',
                text: `Disalin & utuh: ${ev.outName}`,
                meta: formatBytes(ev.size),
              },
            ]);
          } else if (ev.type === 'verified_mismatch') {
            setCopiedCount((c) => c + 1);
            setFailedCount((f) => f + 1);
            setLogs((prev) => [
              ...prev,
              {
                id: `warn-${ev.index}-${ev.outName}`,
                type: 'verified_mismatch',
                text: `Ukuran beda: ${ev.outName}`,
                meta: ev.detail,
              },
            ]);
          } else if (ev.type === 'error') {
            setFailedCount((f) => f + 1);
            setLogs((prev) => [
              ...prev,
              {
                id: `err-${ev.index}-${ev.fileName}`,
                type: 'error',
                text: `Gagal: ${ev.fileName}`,
                meta: ev.detail,
              },
            ]);
          } else if (ev.type === 'aborted') {
            setLogs((prev) => [
              ...prev,
              {
                id: `abort-${Date.now()}`,
                type: 'aborted',
                text: ev.detail || 'Proses dihentikan oleh pengguna.',
              },
            ]);
          }
        },
      );

      if (res.aborted) {
        setRunPhase('aborted');
        setDoneBanner(
          `Proses dihentikan — ${res.copiedCount} dari ${matchedList.length} file sempat tersalin ke "${res.destFolderName}". File asli tetap utuh.`,
        );
        return;
      }

      if (res.errors.length > 0 && res.copiedCount === 0) {
        setErrorMsg(res.errors[0]);
        setRunPhase('error');
        return;
      }

      const safeNote = res.forcedSafeSubfolder
        ? ' (Otomatis dibuatkan subfolder aman karena folder tujuan sama dengan folder asal.)'
        : '';
      const issueCount = res.errors.length + res.unverifiedFiles.length;
      setDoneBanner(
        issueCount === 0
          ? `Selesai! ${res.copiedCount}/${matchedList.length} file tersalin & terverifikasi utuh ke "${res.destFolderName}".${safeNote}`
          : `Selesai dengan ${issueCount} catatan: ${res.copiedCount}/${matchedList.length} file disalin ke "${res.destFolderName}".${safeNote}`,
      );
      setRunPhase('done');
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setRunPhase('idle');
      } else {
        setErrorMsg(err?.message || 'Gagal menyalin file ke folder tujuan.');
        setRunPhase('error');
      }
    } finally {
      abortControllerRef.current = null;
    }
  };

  const handleStopCopy = () => {
    abortControllerRef.current?.abort();
  };

  const handleDownloadZip = async () => {
    if (isBusy || matchedList.length === 0) return;
    setErrorMsg(null);
    setRunPhase('zipping');
    setCopiedCount(0);
    setVerifiedCount(0);
    setFailedCount(0);
    setDoneBanner('');
    setLogs([
      {
        id: `zip-start-${Date.now()}`,
        type: 'info',
        text: `Mengemas ${matchedList.length} file (${formatBytes(totalBytes)}) ke arsip .ZIP lokal...`,
      },
    ]);
    try {
      const label = folderLabel.trim() || (mode === 'project' ? 'Pilihan_Klien' : 'Pilihan_WA');
      await downloadMatchedAsZip(matchedList, label, (p) => {
        setProgress(p);
        if (p.phase === 'zip' && p.currentFileName) {
          setCopiedCount(p.current);
        }
      });
      setCopiedCount(matchedList.length);
      setVerifiedCount(matchedList.length);
      setLogs((prev) => [
        ...prev,
        {
          id: `zip-done-${Date.now()}`,
          type: 'copied',
          text: `${matchedList.length} file selesai dikemas & diunduh sebagai .ZIP.`,
          meta: formatBytes(totalBytes),
        },
      ]);
      setDoneBanner(`ZIP berisi ${matchedList.length} foto (${formatBytes(totalBytes)}) sudah diunduh ke folder Downloads.`);
      setRunPhase('done');
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          'Ukuran total terlalu besar untuk dikemas ke ZIP di RAM browser. Gunakan tombol "Mulai Salin ke Folder" di Chrome/Edge.',
      );
      setRunPhase('error');
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setRawText(text);
    } catch {
      // Browser blocked clipboard read; user can Ctrl+V / Cmd+V manually
    }
  };

  const handleCopyLightroomFilter = async () => {
    const names = matchedList.length > 0 ? matchedList.map((m) => m.name) : parsed.tokens;
    if (names.length === 0) return;
    const ok = await copyTextSafely(formatAsLightroomFilter(names));
    if (ok) {
      setCopiedLrFilter(true);
      setTimeout(() => setCopiedLrFilter(false), 2400);
    }
  };

  const handleCopyNamesList = async () => {
    const names = matchedList.length > 0 ? matchedList.map((m) => m.name) : parsed.tokens;
    if (names.length === 0) return;
    const ok = await copyTextSafely(names.join('\n'));
    if (ok) {
      setCopiedList(true);
      setTimeout(() => setCopiedList(false), 2000);
    }
  };

  const handleExportTxt = () => {
    const names = matchedList.length > 0 ? matchedList.map((m) => m.name) : parsed.tokens;
    if (names.length === 0) return;
    const safeLabel = (folderLabel.trim() || (mode === 'project' ? 'pilihan_klien' : 'pilihan_wa')).replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadBlobFile(formatAsTxtList(names), `daftar_foto_${safeLabel}.txt`, 'text/plain;charset=utf-8');
  };

  const handleCopyLog = async () => {
    if (logs.length === 0) return;
    const text = logs
      .map((l) => {
        const icon =
          l.type === 'copied'
            ? '[OK]'
            : l.type === 'verified_mismatch'
              ? '[WARN]'
              : l.type === 'error'
                ? '[ERR]'
                : '[INFO]';
        return `${icon} ${l.text}${l.meta ? ` (${l.meta})` : ''}`;
      })
      .join('\n');
    const ok = await copyTextSafely(text);
    if (ok) {
      setCopiedLog(true);
      setTimeout(() => setCopiedLog(false), 2000);
    }
  };

  const handleClearLog = () => {
    if (isBusy) return;
    setLogs([]);
    setRunPhase('idle');
    setProgress(null);
    setCopiedCount(0);
    setVerifiedCount(0);
    setFailedCount(0);
    setDoneBanner('');
    setErrorMsg(null);
  };

  const handleCopyMissingWa = async () => {
    if (missingList.length === 0) return;
    const msg = `Halo kak, mohon dicek kembali ya — nomor foto berikut belum ketemu di folder kamera kami:\n${missingList
      .map((m, i) => `${i + 1}. ${m}`)
      .join('\n')}\nBoleh dibantu cek lagi nomornya ya kak 🙏`;
    const ok = await copyTextSafely(msg);
    if (ok) {
      setCopiedMissing(true);
      setTimeout(() => setCopiedMissing(false), 2500);
    }
  };

  const handleCopyLaptopLink = async () => {
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/?tool=raw`
        : 'https://tandain-id.pages.dev/?tool=raw';
    const ok = await copyTextSafely(url);
    if (ok) {
      setCopiedLaptopLink(true);
      setTimeout(() => setCopiedLaptopLink(false), 2500);
    }
  };

  const progressPct =
    progress && progress.total > 0 ? Math.min(100, Math.round((progress.current / progress.total) * 100)) : 0;

  const showConsole = logs.length > 0 || runPhase !== 'idle';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Hidden Safari/Firefox folder picker input (desktop only) */}
      {!isMobileDevice && (
        <input
          ref={safariInputRef}
          type="file"
          // @ts-expect-error webkitdirectory supported on desktop browsers
          webkitdirectory=""
          directory=""
          multiple
          onChange={handleSafariSourceSelect}
          style={{ display: 'none' }}
        />
      )}

      {/* ─── TOP COMPACT STATUS BAR ────────────────────────────────────────── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '4px 10px',
              borderRadius: '999px',
              backgroundColor: '#F0FDF4',
              border: '1px solid #BBF7D0',
              color: '#166534',
              fontSize: '11.5px',
              fontWeight: 700,
            }}
          >
            <ShieldCheck size={13} />
            100% Lokal · File Asli Utuh
          </span>

          {(isOffline || offlineReady) && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '4px 10px',
                borderRadius: '999px',
                backgroundColor: isOffline ? '#FEF3C7' : '#EFF6FF',
                border: isOffline ? '1px solid #FCD34D' : '1px solid #BFDBFE',
                color: isOffline ? '#92400E' : '#1D4ED8',
                fontSize: '11.5px',
                fontWeight: 700,
              }}
            >
              <WifiOff size={12} />
              {isOffline ? 'Mode Offline Aktif' : 'Offline Siap'}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {installable && !installedApp && !isMobileDevice && (
            <button
              type="button"
              onClick={() => promptInstallPwa()}
              style={{
                height: '30px',
                padding: '0 10px',
                borderRadius: '999px',
                backgroundColor: '#0071E3',
                color: '#FFFFFF',
                fontSize: '11.5px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <Download size={12} /> Pasang App
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsRawTourOpen(true)}
            style={{
              height: '30px',
              padding: '0 10px',
              borderRadius: '999px',
              backgroundColor: '#EFF6FF',
              border: '1px solid #BFDBFE',
              color: '#0071E3',
              fontSize: '11.5px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
            title="Jalankan tur interaktif cara pakai alat sortir RAW"
          >
            <Compass size={12.5} />
            Tur Singkat
          </button>
        </div>
      </div>

      {/* ─── MOBILE HELPER BANNER (ONLY ON PHONE) ──────────────────────────── */}
      {isMobileDevice && (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: '14px',
            backgroundColor: '#EFF6FF',
            border: '1px solid #BFDBFE',
            fontSize: '12.5px',
            color: '#1E3A8A',
            lineHeight: 1.5,
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 800 }}>
            <Laptop size={15} /> Mode HP (Perapi Daftar &amp; Filter Lightroom)
          </div>
          <span>
            Untuk menyalin otomatis file RAW langsung dari harddisk/SD Card, buka di <b>Chrome/Edge Laptop</b>. Dari HP Anda tetap bisa langsung rapikan daftar untuk <b>Filter Lightroom</b> atau <b>.TXT</b>.
          </span>
          <button
            type="button"
            onClick={handleCopyLaptopLink}
            className="pill-btn"
            style={{
              alignSelf: 'flex-start',
              height: '38px',
              padding: '0 13px',
              fontSize: '12px',
              fontWeight: 700,
              backgroundColor: '#0071E3',
              color: '#FFFFFF',
              borderRadius: '999px',
              gap: '6px',
            }}
          >
            {copiedLaptopLink ? <Check size={14} /> : <Copy size={14} />}
            {copiedLaptopLink ? 'Link Tersalin! Buka di Chrome Laptop' : 'Salin Link untuk Laptop'}
          </button>
        </div>
      )}

      {/* ─── DUAL FOLDER SLOTS (DESKTOP / LAPTOP SINGLE-SCREEN WORKSPACE) ──── */}
      {!isMobileDevice && (
        <div className="raw-util-folder-grid">
          {/* SLOT 1: FOLDER ASAL */}
          <button
            data-tour="raw-source"
            type="button"
            disabled={isBusy}
            onClick={handlePickSourceFolder}
            className={`raw-util-card ${sourceIndex ? 'is-ready' : ''}`}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '6px' }}>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  color: sourceIndex ? '#15803D' : '#64748B',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                {isScanningSource ? (
                  <Loader2 size={13} className="animate-spin" color="#0071E3" />
                ) : (
                  <FolderOpen size={13} />
                )}
                1. Folder Asal
              </span>
              {sourceIndex && (
                <span
                  style={{
                    fontSize: '10.5px',
                    fontWeight: 700,
                    color: '#15803D',
                    backgroundColor: '#DCFCE7',
                    padding: '2px 7px',
                    borderRadius: '999px',
                  }}
                >
                  Ganti
                </span>
              )}
            </div>

            {isScanningSource ? (
              <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#0071E3' }}>
                {scanTickText || 'Memindai folder...'}
              </div>
            ) : sourceIndex ? (
              <>
                <div
                  style={{
                    fontSize: '14px',
                    fontWeight: 800,
                    color: '#1D1D1F',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    marginBottom: '6px',
                  }}
                  title={sourceIndex.folderName}
                >
                  📁 {sourceIndex.folderName}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                  {sourceIndex.extensionCounts.slice(0, 4).map((ext) => {
                    const brand = CAMERA_EXT_BRAND_LABELS[ext.ext];
                    return (
                      <span
                        key={ext.ext}
                        style={{
                          fontSize: '10.5px',
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: '6px',
                          backgroundColor: ext.isRaw ? '#DBEAFE' : '#F1F5F9',
                          color: ext.isRaw ? '#1E40AF' : '#475569',
                        }}
                      >
                        {ext.count} {brand && brand !== ext.ext ? `${brand} ` : ''}{ext.ext}
                      </span>
                    );
                  })}
                  {sourceIndex.extensionCounts.length === 0 && (
                    <span style={{ fontSize: '11px', color: '#B45309', fontWeight: 600 }}>
                      Tidak ada file RAW/JPG terdeteksi
                    </span>
                  )}
                </div>
              </>
            ) : (
              <>
                <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#1D1D1F', marginBottom: '2px' }}>
                  Pilih Folder Kamera / SSD
                </div>
                <div style={{ fontSize: '11.5px', color: '#6E6E73', lineHeight: 1.4 }}>
                  Otomatis paham semua kamera (Canon, Sony, Nikon, Fuji, Lumix, OM, Leica, DNG)
                </div>
              </>
            )}
          </button>

          {/* CENTER DIRECTIONAL ARROW */}
          <div
            className="raw-util-folder-arrow"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94A3B8' }}
            aria-hidden="true"
          >
            <ArrowRight size={16} />
          </div>

          {/* SLOT 2: FOLDER TUJUAN */}
          {supported ? (
            <button
              data-tour="raw-dest"
              type="button"
              disabled={isBusy}
              onClick={handlePickDestFolder}
              className={`raw-util-card ${destChoice ? 'is-dest-ready' : ''}`}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '6px' }}>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: destChoice ? '#0071E3' : '#64748B',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <FolderOutput size={13} />
                  2. Folder Tujuan
                </span>
                {destChoice && (
                  <span
                    style={{
                      fontSize: '10.5px',
                      fontWeight: 700,
                      color: '#0071E3',
                      backgroundColor: '#DBEAFE',
                      padding: '2px 7px',
                      borderRadius: '999px',
                    }}
                  >
                    Ganti
                  </span>
                )}
              </div>

              {destChoice ? (
                <>
                  <div
                    style={{
                      fontSize: '14px',
                      fontWeight: 800,
                      color: '#1D1D1F',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      marginBottom: '4px',
                    }}
                    title={destChoice.folderName}
                  >
                    📂 {destChoice.folderName}
                  </div>
                  <div
                    style={{
                      fontSize: '11px',
                      color: !createSubfolder && isSameDirWarning ? '#B45309' : '#475569',
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                    title={
                      createSubfolder || isSameDirWarning
                        ? `Subfolder otomatis: ${effectiveSubfolderPreview}`
                        : 'Salin langsung ke dalam folder ini'
                    }
                  >
                    {!createSubfolder && isSameDirWarning
                      ? `🛡️ Folder sama → /${effectiveSubfolderPreview}`
                      : createSubfolder
                        ? `↳ /${effectiveSubfolderPreview}`
                        : 'Langsung di dalam folder ini'}
                  </div>
                </>
              ) : (
                <>
                  <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#1D1D1F', marginBottom: '2px' }}>
                    Pilih Tempat Simpan
                  </div>
                  <div style={{ fontSize: '11.5px', color: '#6E6E73', lineHeight: 1.4 }}>
                    Opsional — bisa juga dipilih saat klik Mulai
                  </div>
                </>
              )}
            </button>
          ) : (
            <div
              className="raw-util-card"
              style={{ cursor: 'default', borderStyle: 'solid', borderColor: '#E2E8F0', background: '#F8FAFC' }}
            >
              <div style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: '#64748B', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                <FileArchive size={13} /> 2. Mode Browser Ini
              </div>
              <div style={{ fontSize: '13px', fontWeight: 700, color: '#1D1D1F', marginBottom: '2px' }}>
                Unduh .ZIP / Lightroom
              </div>
              <div style={{ fontSize: '11px', color: '#64748B', lineHeight: 1.4 }}>
                Buka di Chrome/Edge untuk salin langsung ke folder (hemat RAM).
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── FORMAT SEGMENTED PILLS + SUBFOLDER OPTION BAR (DESKTOP) ───────── */}
      {!isMobileDevice && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            padding: '8px 10px',
            borderRadius: '13px',
            backgroundColor: '#F5F5F7',
            border: '1px solid rgba(0, 0, 0, 0.06)',
          }}
        >
          {/* Apple-style Segmented Control */}
          <div
            style={{
              display: 'inline-flex',
              padding: '2.5px',
              borderRadius: '10px',
              backgroundColor: 'rgba(0, 0, 0, 0.06)',
              gap: '2px',
            }}
          >
            {(
              [
                { id: 'raw', label: 'RAW Saja' },
                { id: 'jpg', label: 'JPG Saja' },
                { id: 'both', label: 'RAW + JPG' },
              ] as const
            ).map((opt) => {
              const active = targetTypes === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isBusy}
                  onClick={() => setTargetTypes(opt.id)}
                  style={{
                    height: '30px',
                    padding: '0 11px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: active ? 700 : 600,
                    backgroundColor: active ? '#FFFFFF' : 'transparent',
                    color: active ? '#1D1D1F' : '#6E6E73',
                    boxShadow: active ? '0 1px 3px rgba(0, 0, 0, 0.1)' : 'none',
                    transition: 'all 0.16s ease',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Right side: Subfolder checkbox (Choice B!) + Opsi toggle */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {supported && (
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#334155',
                  cursor: isBusy ? 'not-allowed' : 'pointer',
                  userSelect: 'none',
                }}
              >
                <input
                  type="checkbox"
                  checked={createSubfolder}
                  disabled={isBusy}
                  onChange={(e) => setCreateSubfolder(e.target.checked)}
                  style={{ width: '15px', height: '15px', accentColor: '#0071E3' }}
                />
                <span>Buat subfolder baru</span>
              </label>
            )}

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              style={{
                height: '30px',
                padding: '0 9px',
                borderRadius: '8px',
                backgroundColor: showAdvanced ? '#E2E8F0' : '#FFFFFF',
                border: '1px solid rgba(0, 0, 0, 0.09)',
                fontSize: '11.5px',
                fontWeight: 600,
                color: '#334155',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <SlidersHorizontal size={12} />
              Opsi
              {showAdvanced ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Advanced Options */}
      {!isMobileDevice && showAdvanced && (
        <div
          className="raw-util-reveal"
          style={{
            padding: '11px 13px',
            borderRadius: '13px',
            backgroundColor: '#FAFAFC',
            border: '1px solid #E2E8F0',
            display: 'flex',
            flexDirection: 'column',
            gap: '9px',
          }}
        >
          {supported && createSubfolder && (
            <div>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                Nama Subfolder Hasil (Otomatis: {effectiveSubfolderPreview})
              </label>
              <input
                type="text"
                value={folderLabel}
                disabled={isBusy}
                onChange={(e) => setFolderLabel(e.target.value)}
                placeholder="Misal: Wisuda_Rina"
                style={{
                  width: '100%',
                  height: '38px',
                  padding: '0 12px',
                  borderRadius: '9px',
                  border: '1px solid var(--border)',
                  backgroundColor: '#FFFFFF',
                  fontSize: '16px',
                  outline: 'none',
                }}
              />
            </div>
          )}

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12px', color: '#475569' }}>
            <input
              type="checkbox"
              checked={allowSuffixMatch}
              disabled={isBusy}
              onChange={(e) => setAllowSuffixMatch(e.target.checked)}
              style={{ width: '15px', height: '15px', accentColor: '#0071E3' }}
            />
            <span>
              Cocokkan <b>4 digit terakhir</b> (mis. <code>6387</code> cocok ke <code>RYN06387.ARW</code> / <code>IMG_6387.CR3</code>)
            </span>
          </label>

          {targetTypes === 'both' && supported && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12px', color: '#475569' }}>
              <input
                type="checkbox"
                checked={splitByFormat}
                disabled={isBusy}
                onChange={(e) => setSplitByFormat(e.target.checked)}
                style={{ width: '15px', height: '15px', accentColor: '#0071E3' }}
              />
              <span>
                Pisahkan otomatis ke subfolder <code>RAW/</code> dan <code>JPG/</code>
              </span>
            </label>
          )}
        </div>
      )}

      {/* ─── SMART INPUT / PRESET LIST CARD (1 BOX FOR EVERYTHING) ─────────── */}
      <div
        data-tour="raw-input"
        style={{
          borderRadius: '15px',
          backgroundColor: '#FFFFFF',
          border: isTextFocused ? '1.5px solid #0071E3' : '1px solid rgba(0, 0, 0, 0.13)',
          boxShadow: isTextFocused
            ? '0 0 0 3.5px rgba(0, 113, 227, 0.16), 0 8px 20px rgba(0, 0, 0, 0.05)'
            : '0 2px 10px rgba(0, 0, 0, 0.04)',
          overflow: 'hidden',
          transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
        }}
      >
        {/* macOS Window Titlebar */}
        <div
          style={{
            minHeight: '36px',
            padding: '6px 12px',
            background: 'linear-gradient(180deg, #FBFBFD 0%, #EFEFF4 100%)',
            borderBottom: '1px solid rgba(0, 0, 0, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5.5px' }} aria-hidden="true">
              <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#FF5F56' }} />
              <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#FFBD2E' }} />
              <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#27C93F' }} />
            </div>
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#3A3A3C' }}>
              {mode === 'wa'
                ? 'Daftar Foto / Chat WA (1 Kotak Pintar)'
                : `Pilihan Klien (${parsed.tokens.length} Foto)`}
            </span>
          </div>

          {mode === 'wa' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              <button
                type="button"
                disabled={isBusy}
                onClick={handlePasteClipboard}
                style={{
                  height: '26px',
                  padding: '0 9px',
                  borderRadius: '7px',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid rgba(0, 0, 0, 0.11)',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  color: '#1D1D1F',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <ClipboardPaste size={12} /> Tempel
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setRawText(SAMPLE_WA_TEXT)}
                style={{
                  height: '26px',
                  padding: '0 9px',
                  borderRadius: '7px',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid rgba(0, 0, 0, 0.11)',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  color: '#1D1D1F',
                }}
              >
                Contoh
              </button>
              {rawText && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setRawText('')}
                  aria-label="Hapus teks"
                  style={{
                    height: '26px',
                    width: '26px',
                    borderRadius: '7px',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid rgba(255, 59, 48, 0.25)',
                    color: '#FF3B30',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Textarea for 'wa' mode OR compact locked info for 'project' mode */}
        {mode === 'wa' && (
          <textarea
            id="tandain-wa-raw-input"
            value={rawText}
            disabled={isBusy}
            onFocus={() => setIsTextFocused(true)}
            onBlur={() => setIsTextFocused(false)}
            onChange={(e) => setRawText(e.target.value)}
            rows={4}
            placeholder={'Tempel chat WA apa adanya — 4 digit akhir (6387), nama file (IMG_4821), atau rentang (4830-4835) semua langsung kebaca di 1 kotak ini...'}
            style={{
              width: '100%',
              display: 'block',
              padding: '11px 14px',
              border: 'none',
              backgroundColor: '#FFFFFF',
              color: '#1D1D1F',
              fontSize: '16px',
              lineHeight: 1.5,
              resize: 'vertical',
              minHeight: '96px',
              maxHeight: '220px',
              outline: 'none',
              boxSizing: 'border-box',
              fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif',
            }}
          />
        )}

        {/* LIVE INSTANT MATCH STATUS STRIP */}
        <div
          style={{
            padding: '10px 13px',
            borderTop: mode === 'wa' ? '1px solid rgba(0, 0, 0, 0.07)' : 'none',
            backgroundColor:
              liveMatch && matchedList.length > 0
                ? '#F2FBF5'
                : liveMatch && matchedList.length === 0
                  ? '#FFFBEB'
                  : parsed.tokens.length > 0
                    ? '#F8FAFC'
                    : '#F8F8FA',
            transition: 'background-color 0.2s ease',
          }}
        >
          {parsed.tokens.length === 0 ? (
            <div style={{ fontSize: '12px', color: '#86868B', lineHeight: 1.45 }}>
              {mode === 'wa'
                ? 'Otomatis mengabaikan tanggal, jam, nomor urut (19. 6387), dan teks obrolan WA.'
                : 'Belum ada foto yang dipilih klien di project ini.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {/* Live summary headline */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                {liveMatch ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '12.5px', fontWeight: 800 }}>
                    <span style={{ color: matchedList.length > 0 ? '#15803D' : '#B45309', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      {matchedList.length > 0 ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                      {matchedList.length} Cocok {matchedList.length > 0 ? `(${formatBytes(totalBytes)})` : ''}
                    </span>
                    {missingList.length > 0 && (
                      <span style={{ color: '#B45309', fontSize: '12px', fontWeight: 700 }}>
                        · {missingList.length} Belum Ketemu
                      </span>
                    )}
                  </div>
                ) : (
                  <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#1E293B', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <CheckCircle2 size={14} color="#0071E3" />
                    {parsed.tokens.length} nomor terdeteksi
                    {!isMobileDevice && (
                      <span style={{ fontWeight: 500, color: '#64748B' }}>— pilih Folder Asal di atas untuk cek cocok instan</span>
                    )}
                  </span>
                )}

                {(parsed.rangesExpanded > 0 || parsed.duplicatesRemoved > 0) && (
                  <span style={{ fontSize: '11px', fontWeight: 600, color: '#64748B' }}>
                    {parsed.rangesExpanded > 0 ? `${parsed.rangesExpanded} rentang diurai` : ''}
                    {parsed.rangesExpanded > 0 && parsed.duplicatesRemoved > 0 ? ' · ' : ''}
                    {parsed.duplicatesRemoved > 0 ? `${parsed.duplicatesRemoved} dobel dibuang` : ''}
                  </span>
                )}
              </div>

              {/* Live color-coded photo chips (Green = matched in source, Amber = missing, Neutral = waiting source) */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', maxHeight: '78px', overflowY: 'auto' }}>
                {parsed.tokens.slice(0, 24).map((tok) => {
                  const isMissing = liveMatch ? missingSet.has(tok.toLowerCase()) : false;
                  const isMatched = liveMatch ? !isMissing : false;
                  return (
                    <span
                      key={tok}
                      className="raw-util-chip"
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '2px 7px',
                        borderRadius: '6px',
                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                        backgroundColor: isMatched ? '#DCFCE7' : isMissing ? '#FEF3C7' : '#FFFFFF',
                        border: isMatched
                          ? '1px solid #86EFAC'
                          : isMissing
                            ? '1px solid #FCD34D'
                            : '1px solid #CBD5E1',
                        color: isMatched ? '#166534' : isMissing ? '#92400E' : '#334155',
                      }}
                    >
                      {isMatched ? '✓ ' : isMissing ? '? ' : ''}
                      {tok}
                    </span>
                  );
                })}
                {parsed.tokens.length > 24 && (
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', padding: '2px 6px' }}>
                    +{parsed.tokens.length - 24} lainnya
                  </span>
                )}
              </div>

              {/* Instant WA missing-number helper */}
              {liveMatch && missingList.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '8px',
                    padding: '8px 10px',
                    borderRadius: '10px',
                    backgroundColor: '#FFFBEB',
                    border: '1px solid #FDE68A',
                  }}
                >
                  <span style={{ fontSize: '11.5px', color: '#92400E', lineHeight: 1.4, flex: '1 1 200px' }}>
                    <b>Belum ketemu ({missingList.length}):</b> {missingList.slice(0, 8).join(', ')}
                    {missingList.length > 8 ? ` +${missingList.length - 8} lagi` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyMissingWa}
                    style={{
                      height: '30px',
                      padding: '0 10px',
                      borderRadius: '999px',
                      backgroundColor: '#25D366',
                      color: '#FFFFFF',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                    }}
                  >
                    {copiedMissing ? <Check size={12} /> : <MessageCircle size={12} />}
                    {copiedMissing ? 'Pesan WA Tersalin!' : 'Tanya Klien di WA'}
                  </button>
                </div>
              )}

              {/* Duplicate or merged-token notes */}
              {liveMatch && liveMatch.duplicateWarnings.length > 0 && (
                <div style={{ fontSize: '11.5px', color: '#1E40AF', lineHeight: 1.45 }}>
                  ℹ️ {liveMatch.duplicateWarnings.length} nomor cocok dengan nama file sama di subfolder berbeda — otomatis diberi prefix nama folder agar tidak tertimpa.
                </div>
              )}
              {liveMatch && liveMatch.sameFileMergedTokens.length > 0 && (
                <div style={{ fontSize: '11.5px', color: '#475569', lineHeight: 1.45 }}>
                  ℹ️ {liveMatch.sameFileMergedTokens.length} nomor merujuk ke file yang sama sehingga disalin 1 kali.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ─── PRIMARY ACTION BAR ────────────────────────────────────────────── */}
      {isMobileDevice ? (
        /* Mobile Thumb-Zone Controls */
        <div data-tour="raw-start" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <button
            type="button"
            disabled={parsed.tokens.length === 0}
            onClick={handleCopyLightroomFilter}
            className="pill-btn pill-btn-blue"
            style={{
              width: '100%',
              height: '48px',
              fontSize: '14px',
              fontWeight: 700,
              opacity: parsed.tokens.length === 0 ? 0.45 : 1,
            }}
          >
            {copiedLrFilter ? <Check size={16} /> : <Copy size={16} />}
            {copiedLrFilter
              ? 'Filter Lightroom Tersalin!'
              : parsed.tokens.length > 0
                ? `Salin Filter Lightroom (${parsed.tokens.length} foto)`
                : 'Tempel Daftar WA Dulu di Atas'}
          </button>

          {parsed.tokens.length > 0 && (
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={handleCopyNamesList}
                className="pill-btn pill-btn-secondary"
                style={{ flex: 1, height: '44px', fontSize: '13px', fontWeight: 700 }}
              >
                {copiedList ? <Check size={14} /> : <Copy size={14} />}
                {copiedList ? 'Tersalin!' : 'Salin Daftar'}
              </button>
              <button
                type="button"
                onClick={handleExportTxt}
                className="pill-btn pill-btn-secondary"
                style={{ flex: 1, height: '44px', fontSize: '13px', fontWeight: 700 }}
              >
                <FileText size={14} /> Unduh .TXT
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Desktop Single-Row Tactical Action Bar */
        <div data-tour="raw-start" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {runPhase === 'copying' ? (
              <button
                type="button"
                onClick={handleStopCopy}
                className="pill-btn pill-btn-heart"
                style={{ flex: '1 1 220px', height: '48px', fontSize: '14px', fontWeight: 800 }}
              >
                <Square size={15} fill="currentColor" /> Hentikan Salin ({copiedCount}/{matchedList.length})
              </button>
            ) : supported ? (
              <button
                type="button"
                disabled={isBusy || matchedList.length === 0}
                onClick={handleStartDirectCopy}
                className="pill-btn pill-btn-blue"
                style={{
                  flex: '1 1 240px',
                  height: '48px',
                  fontSize: '14.5px',
                  fontWeight: 800,
                  opacity: isBusy || matchedList.length === 0 ? 0.48 : 1,
                }}
              >
                <Play size={15} fill="currentColor" />
                {!sourceIndex
                  ? 'Pilih Folder Asal Dulu di Atas'
                  : parsed.tokens.length === 0
                    ? 'Masukkan Daftar Foto Dulu'
                    : matchedList.length === 0
                      ? 'Belum Ada File Cocok'
                      : destChoice
                        ? `Mulai Salin ${matchedList.length} File (${formatBytes(totalBytes)})`
                        : `Pilih Tujuan & Mulai Salin (${matchedList.length} File)`}
              </button>
            ) : (
              <button
                type="button"
                disabled={isBusy || matchedList.length === 0}
                onClick={handleDownloadZip}
                className="pill-btn pill-btn-blue"
                style={{
                  flex: '1 1 240px',
                  height: '48px',
                  fontSize: '14.5px',
                  fontWeight: 800,
                  opacity: isBusy || matchedList.length === 0 ? 0.48 : 1,
                }}
              >
                <FileArchive size={16} />
                {matchedList.length > 0
                  ? `Unduh .ZIP (${matchedList.length} File · ${formatBytes(totalBytes)})`
                  : 'Pilih Folder Asal Dulu'}
              </button>
            )}

            {/* Quick ZIP option on Chrome/Edge (secondary) */}
            {supported && matchedList.length > 0 && runPhase !== 'copying' && (
              <button
                type="button"
                disabled={isBusy}
                onClick={handleDownloadZip}
                className="pill-btn pill-btn-secondary"
                style={{ height: '48px', padding: '0 14px', fontSize: '12.5px', fontWeight: 700 }}
                title={
                  isLargeBatchForZip
                    ? 'Ukuran >500 MB — disarankan pakai tombol Mulai Salin agar hemat RAM'
                    : 'Unduh semua file cocok sebagai arsip .ZIP'
                }
              >
                <FileArchive size={15} /> .ZIP
              </button>
            )}

            {/* Quick Lightroom 1-Line Filter */}
            {parsed.tokens.length > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={handleCopyLightroomFilter}
                className="pill-btn pill-btn-secondary"
                style={{ height: '48px', padding: '0 14px', fontSize: '12.5px', fontWeight: 700 }}
                title="Tempel langsung ke Lightroom Classic → Library Filter → Text → Filename → Contains"
              >
                {copiedLrFilter ? <Check size={15} color="#16A34A" /> : <Copy size={15} />}
                {copiedLrFilter ? 'Tersalin!' : 'Filter LR'}
              </button>
            )}
          </div>

          {supported && isLargeBatchForZip && matchedList.length > 0 && runPhase === 'idle' && (
            <div style={{ fontSize: '11.5px', color: '#64748B', textAlign: 'center' }}>
              💡 Total {formatBytes(totalBytes)} — tombol <b>Mulai Salin</b> memakai streaming langsung ke harddisk sehingga RAM laptop tetap ringan.
            </div>
          )}
        </div>
      )}

      {/* ─── ERROR BANNER ──────────────────────────────────────────────────── */}
      {errorMsg && (
        <div
          className="raw-util-reveal"
          style={{
            padding: '11px 13px',
            borderRadius: '13px',
            backgroundColor: '#FEF2F2',
            border: '1px solid #FECACA',
            color: '#991B1B',
            fontSize: '12.5px',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '8px',
            lineHeight: 1.5,
          }}
        >
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* ─── LIVE PROGRESS & STREAMING CONSOLE LOG (SAME SCREEN!) ──────────── */}
      {showConsole && (
        <div
          className="raw-util-reveal"
          style={{
            borderRadius: '15px',
            border: '1px solid rgba(0, 0, 0, 0.1)',
            backgroundColor: '#FFFFFF',
            overflow: 'hidden',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.04)',
          }}
        >
          {/* Progress bar + live stats header */}
          <div style={{ padding: '12px 14px', borderBottom: '1px solid #F1F5F9', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {/* Bar */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ flex: 1, height: '8px', borderRadius: '999px', backgroundColor: '#E2E8F0', overflow: 'hidden' }}>
                <div
                  className={`raw-util-progress-bar ${
                    runPhase === 'done' && failedCount === 0
                      ? 'is-done'
                      : runPhase === 'aborted' || failedCount > 0
                        ? 'is-warn'
                        : ''
                  }`}
                  style={{ width: `${runPhase === 'done' ? 100 : progressPct}%`, height: '100%', borderRadius: '999px' }}
                />
              </div>
              <span style={{ fontSize: '12px', fontWeight: 800, color: '#1E293B', minWidth: '38px', textAlign: 'right' }}>
                {runPhase === 'done' ? '100%' : `${progressPct}%`}
              </span>
            </div>

            {/* Live Counters (Berhasil / Terverifikasi / Gagal) */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 800,
                    color: '#15803D',
                    backgroundColor: '#DCFCE7',
                    padding: '3px 9px',
                    borderRadius: '999px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <CheckCircle2 size={13} /> Berhasil: {copiedCount}
                </span>
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: '#0369A1',
                    backgroundColor: '#E0F2FE',
                    padding: '3px 9px',
                    borderRadius: '999px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <ShieldCheck size={13} /> Utuh: {verifiedCount}
                </span>
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: failedCount > 0 ? '#B91C1C' : '#64748B',
                    backgroundColor: failedCount > 0 ? '#FEE2E2' : '#F1F5F9',
                    padding: '3px 9px',
                    borderRadius: '999px',
                  }}
                >
                  Gagal: {failedCount}
                </span>
              </div>

              {runPhase === 'copying' && progress?.currentFileName && (
                <span style={{ fontSize: '11.5px', color: '#0071E3', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <Loader2 size={12} className="animate-spin" /> {progress.currentFileName}
                </span>
              )}
            </div>

            {doneBanner && (
              <div
                style={{
                  padding: '8px 11px',
                  borderRadius: '10px',
                  backgroundColor:
                    runPhase === 'aborted' || failedCount > 0 ? '#FFFBEB' : '#F0FDF4',
                  border:
                    runPhase === 'aborted' || failedCount > 0
                      ? '1px solid #FDE68A'
                      : '1px solid #BBF7D0',
                  color: runPhase === 'aborted' || failedCount > 0 ? '#92400E' : '#166534',
                  fontSize: '12px',
                  fontWeight: 700,
                  lineHeight: 1.45,
                }}
              >
                {doneBanner}
              </div>
            )}
          </div>

          {/* Scrollable Live Log Feed */}
          <div
            ref={logBoxRef}
            style={{
              maxHeight: '150px',
              overflowY: 'auto',
              padding: '8px 12px',
              backgroundColor: '#FAFAFC',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: '11.5px',
            }}
          >
            {logs.map((entry) => (
              <div
                key={entry.id}
                className="raw-util-log-row"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  color:
                    entry.type === 'copied'
                      ? '#166534'
                      : entry.type === 'error'
                        ? '#B91C1C'
                        : entry.type === 'verified_mismatch' || entry.type === 'aborted'
                          ? '#B45309'
                          : '#475569',
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {entry.type === 'copied'
                    ? '✓ '
                    : entry.type === 'error'
                      ? '✕ '
                      : entry.type === 'verified_mismatch' || entry.type === 'aborted'
                        ? '⚠ '
                        : '• '}
                  {entry.text}
                </span>
                {entry.meta && (
                  <span style={{ flexShrink: 0, color: '#94A3B8', fontSize: '10.5px' }}>
                    {entry.meta}
                  </span>
                )}
              </div>
            ))}
          </div>

          {/* Bottom Utility Toolbar (Hapus Log · Salin Log · .TXT · Filter Lightroom) */}
          <div
            style={{
              padding: '8px 12px',
              borderTop: '1px solid #F1F5F9',
              backgroundColor: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '6px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleClearLog}
                style={{
                  height: '30px',
                  padding: '0 10px',
                  borderRadius: '8px',
                  border: '1px solid #E2E8F0',
                  backgroundColor: '#FFFFFF',
                  color: '#475569',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <RotateCcw size={12} /> Hapus Log
              </button>
              <button
                type="button"
                onClick={handleCopyLog}
                style={{
                  height: '30px',
                  padding: '0 10px',
                  borderRadius: '8px',
                  border: '1px solid #E2E8F0',
                  backgroundColor: '#FFFFFF',
                  color: '#1E293B',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                {copiedLog ? <Check size={12} color="#16A34A" /> : <Copy size={12} />}
                {copiedLog ? 'Log Tersalin!' : 'Salin Log'}
              </button>
              <button
                type="button"
                onClick={handleExportTxt}
                style={{
                  height: '30px',
                  padding: '0 10px',
                  borderRadius: '8px',
                  border: '1px solid #E2E8F0',
                  backgroundColor: '#FFFFFF',
                  color: '#1E293B',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <FileText size={12} /> .TXT
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopyLightroomFilter}
              style={{
                height: '30px',
                padding: '0 10px',
                borderRadius: '8px',
                border: '1px solid rgba(0, 113, 227, 0.25)',
                backgroundColor: '#EFF6FF',
                color: '#0071E3',
                fontSize: '11.5px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              {copiedLrFilter ? <Check size={12} /> : <Copy size={12} />}
              {copiedLrFilter ? 'Filter LR Tersalin!' : 'Salin Filter Lightroom'}
            </button>
          </div>
        </div>
      )}

      {/* Subtle post-done CTA for standalone WA mode */}
      {mode === 'wa' && runPhase === 'done' && onCreateGallery && (
        <div
          className="raw-util-reveal"
          style={{
            padding: '12px 14px',
            borderRadius: '14px',
            backgroundColor: '#F0F6FF',
            border: '1px solid #BFDBFE',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div style={{ flex: '1 1 220px' }}>
            <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#1E3A8A', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <Sparkles size={14} /> Biar klien nggak perlu ketik nomor lagi di WA?
            </div>
            <div style={{ fontSize: '11.5px', color: '#1E40AF', marginTop: '2px', lineHeight: 1.45 }}>
              Pakai Galeri Tandain dari Google Drive — klien tinggal tap ❤️ di HP, daftar otomatis masuk ke sini.
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose?.();
              onCreateGallery();
            }}
            className="pill-btn pill-btn-blue"
            style={{ height: '36px', padding: '0 14px', fontSize: '12px', fontWeight: 700 }}
          >
            <HardDrive size={13} /> Buat Galeri
          </button>
        </div>
      )}

      {/* Contextual Spotlight Tour for Smart RAW Utility */}
      <FgOnboardingTour
        isOpen={isRawTourOpen}
        onComplete={markRawTourSeen}
        onSkip={markRawTourSeen}
        steps={isMobileDevice ? RAW_TOOL_TOUR_MOBILE : RAW_TOOL_TOUR_DESKTOP}
        ariaLabel="Tur Singkat Alat Sortir & Salin RAW Tandain"
      />
    </div>
  );
};
