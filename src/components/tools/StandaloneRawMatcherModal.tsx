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
  Play,
  Pause,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  ShieldCheck,
  Laptop,
  MessageCircle,
  MousePointer2,
  WifiOff,
  Download,
} from 'lucide-react';
import { Modal } from '../Modal';
import { copyTextSafely } from '../../utils/clipboard';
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
  scanFolderChrome,
  matchLocalFilesFromList,
  copyMatchedToFolderStream,
  downloadMatchedAsZip,
  type CopyProgress,
  type MatchedFile,
  type RawTargetTypes,
} from '../../services/rawMatcher';
import { formatAsTxtList, formatAsLightroomFilter, downloadBlobFile } from '../../services/exportList';

interface StandaloneRawMatcherModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateGallery?: () => void;
}

type Step = 'input' | 'scanning' | 'scanned' | 'processing' | 'done' | 'error';

const formatBytes = (bytes: number): string => {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
};

const SAMPLE_WA_TEXT = `[14.20, 25/12/2026] Kak Rina: Kak ini pilihan foto buat diedit ya:
1. IMG_4821.JPG
2. IMG_4825 (yang senyum)
3. 4830-4834
4. DSC09122, DSC09125`;

const MINI_COURSE_STEPS = [
  {
    num: '1',
    title: 'Tempel Chat WA Apa Adanya',
    desc: 'Salin pesan berisi daftar nomor foto dari WhatsApp klien lalu tempel ke kotak di bawah. Tanggal, jam, dan tulisan biasa otomatis diabaikan — nomor seperti "4830-4834" juga langsung diurai.',
    tip: 'Tidak perlu merapikan teks WA satu per satu.',
    image: '/guide/raw-wa.webp',
    cursorX: 48,
    cursorY: 48,
  },
  {
    num: '2',
    title: 'Pilih Folder Kamera / Harddisk',
    desc: 'Klik "Pilih Folder Foto di Laptop" lalu pilih folder tempat file RAW tersimpan. Jika browser menampilkan kotak izin "View files / Lihat file", cukup klik Izinkan.',
    tip: 'Aman 100%: file hanya dibaca di laptop, tidak pernah diunggah ke internet.',
    image: '/guide/raw-wa.webp',
    cursorX: 50,
    cursorY: 92,
  },
  {
    num: '3',
    title: 'Klik Salin ke Folder Baru',
    desc: 'Setelah jumlah file yang cocok muncul, klik "Salin Langsung ke Folder Baru", pilih tempat simpan (mis. Desktop/Harddisk), lalu klik Izinkan. Folder baru siap diedit di Lightroom/Photoshop!',
    tip: 'File asli di SD Card/Harddisk tidak pernah dihapus atau dipindah.',
    image: '/guide/raw.webp',
    cursorX: 50,
    cursorY: 69,
  },
];

export const StandaloneRawMatcherModal: React.FC<StandaloneRawMatcherModalProps> = ({
  isOpen,
  onClose,
  onCreateGallery,
}) => {
  const [rawText, setRawText] = useState('');
  const [folderLabel, setFolderLabel] = useState('');
  const [targetTypes, setTargetTypes] = useState<RawTargetTypes>('raw');
  const [allowSuffixMatch, setAllowSuffixMatch] = useState(true);
  const [splitByFormat, setSplitByFormat] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isTextFocused, setIsTextFocused] = useState(false);

  // Built-in interactive 30-second mini course
  const [showCourse, setShowCourse] = useState(false);
  const [courseStep, setCourseStep] = useState(0);
  const [coursePlaying, setCoursePlaying] = useState(true);

  const [step, setStep] = useState<Step>('input');
  const [progress, setProgress] = useState<CopyProgress | null>(null);
  const [matched, setMatched] = useState<MatchedFile[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [duplicateWarnings, setDuplicateWarnings] = useState<string[]>([]);
  const [sameFileMergedTokens, setSameFileMergedTokens] = useState<Array<{ token: string; matchedFile: string }>>([]);
  const [skippedDeepFolders, setSkippedDeepFolders] = useState<string[]>([]);
  const [unreadableFileCount, setUnreadableFileCount] = useState(0);
  const [totalScannedFiles, setTotalScannedFiles] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [doneSummary, setDoneSummary] = useState<string>('');
  const [copyErrors, setCopyErrors] = useState<string[]>([]);
  const [unverifiedFiles, setUnverifiedFiles] = useState<string[]>([]);
  const [verifiedCount, setVerifiedCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedList, setCopiedList] = useState(false);
  const [copiedLrFilter, setCopiedLrFilter] = useState(false);
  const [copiedMissing, setCopiedMissing] = useState(false);
  const [copiedLaptopLink, setCopiedLaptopLink] = useState(false);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [installable, setInstallable] = useState(() => canInstallPwa());
  const [offlineReady, setOfflineReady] = useState(() => isPwaOfflineReady());
  const [installedApp, setInstalledApp] = useState(() => isStandaloneInstalled());
  const safariInputRef = useRef<HTMLInputElement | null>(null);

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
    };
  }, []);

  const supported = isFileSystemAccessSupported();
  const isMobileDevice =
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  const parsed = useMemo(() => parsePhotoListFromText(rawText), [rawText]);

  useEffect(() => {
    if (!showCourse || !coursePlaying) return;
    const t = setInterval(() => {
      setCourseStep((prev) => (prev + 1) % MINI_COURSE_STEPS.length);
    }, 3200);
    return () => clearInterval(t);
  }, [showCourse, coursePlaying]);

  const resetResults = () => {
    setStep('input');
    setProgress(null);
    setMatched([]);
    setMissing([]);
    setDuplicateWarnings([]);
    setSameFileMergedTokens([]);
    setSkippedDeepFolders([]);
    setUnreadableFileCount(0);
    setTotalScannedFiles(0);
    setTotalBytes(0);
    setDoneSummary('');
    setCopyErrors([]);
    setUnverifiedFiles([]);
    setVerifiedCount(0);
    setErrorMsg(null);
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setRawText(text);
    } catch {
      // Clipboard diblokir browser; pengguna bisa tempel manual dengan Ctrl+V / Cmd+V
    }
  };

  const handleScanChrome = async () => {
    if (parsed.tokens.length === 0) return;
    setStep('scanning');
    setErrorMsg(null);
    try {
      const res = await scanFolderChrome(parsed.tokens, targetTypes, setProgress, {
        allowNumberSuffixMatch: allowSuffixMatch,
        maxDepth: 10,
      });
      setMatched(res.matched);
      setMissing(res.missing);
      setDuplicateWarnings(res.duplicateWarnings);
      setSameFileMergedTokens(res.sameFileMergedTokens);
      setSkippedDeepFolders(res.skippedDeepFolders);
      setUnreadableFileCount(res.unreadableFileCount);
      setTotalScannedFiles(res.totalScannedFiles);
      setTotalBytes(res.totalBytes);
      setStep('scanned');
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setStep('input');
      } else {
        setErrorMsg(err?.message || 'Gagal membaca folder foto di laptop.');
        setStep('error');
      }
    }
  };

  const handleSafariSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || parsed.tokens.length === 0) return;
    setStep('scanning');
    setErrorMsg(null);
    try {
      const res = matchLocalFilesFromList(files, parsed.tokens, targetTypes, {
        allowNumberSuffixMatch: allowSuffixMatch,
      });
      setMatched(res.matched);
      setMissing(res.missing);
      setDuplicateWarnings(res.duplicateWarnings);
      setSameFileMergedTokens(res.sameFileMergedTokens);
      setSkippedDeepFolders(res.skippedDeepFolders);
      setUnreadableFileCount(res.unreadableFileCount);
      setTotalScannedFiles(res.totalScannedFiles);
      setTotalBytes(res.totalBytes);
      setStep('scanned');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal membaca folder foto.');
      setStep('error');
    } finally {
      e.target.value = '';
    }
  };

  const handleDirectCopy = async () => {
    if (matched.length === 0) return;
    setStep('processing');
    setErrorMsg(null);
    try {
      const res = await copyMatchedToFolderStream(
        matched,
        folderLabel.trim() || 'Pilihan_WA',
        { splitByFormat: targetTypes === 'both' && splitByFormat },
        setProgress,
      );
      if (res.errors.length > 0 && res.copiedCount === 0) {
        setErrorMsg(res.errors[0]);
        setStep('error');
        return;
      }
      setCopyErrors(res.errors);
      setUnverifiedFiles(res.unverifiedFiles);
      setVerifiedCount(res.verifiedCount);
      const warnParts: string[] = [];
      if (res.errors.length > 0) warnParts.push(`${res.errors.length} gagal disalin`);
      if (res.unverifiedFiles.length > 0) warnParts.push(`${res.unverifiedFiles.length} ukuran tidak cocok`);
      const warnText = warnParts.length > 0 ? ` (${warnParts.join(', ')})` : '';
      setDoneSummary(
        `${res.copiedCount} dari ${matched.length} foto disalin ke folder baru "${res.destFolderName}"${warnText}. File asli di harddisk/SD Card Anda tetap utuh.`
      );
      setStep('done');
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setStep('scanned');
      } else {
        setErrorMsg(err?.message || 'Gagal menyalin file ke folder tujuan.');
        setStep('error');
      }
    }
  };

  const handleDownloadZip = async () => {
    if (matched.length === 0) return;
    setStep('processing');
    setErrorMsg(null);
    try {
      await downloadMatchedAsZip(matched, folderLabel.trim() || 'Pilihan_WA', setProgress);
      setDoneSummary(`${matched.length} foto (${formatBytes(totalBytes)}) berhasil dikemas & diunduh sebagai file .ZIP.`);
      setStep('done');
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          'Ukuran total foto terlalu besar untuk dijadikan file ZIP sekaligus. Gunakan tombol "Salin Langsung ke Folder Baru" di Google Chrome/Edge agar tetap lancar.'
      );
      setStep('error');
    }
  };

  const handleCopyMatchedNames = async () => {
    const names = matched.length > 0 ? matched.map((m) => m.name) : parsed.tokens;
    const ok = await copyTextSafely(names.join('\n'));
    if (ok) {
      setCopiedList(true);
      setTimeout(() => setCopiedList(false), 2000);
    }
  };

  const handleCopyLightroomFilter = async () => {
    const names = matched.length > 0 ? matched.map((m) => m.name) : parsed.tokens;
    const ok = await copyTextSafely(formatAsLightroomFilter(names));
    if (ok) {
      setCopiedLrFilter(true);
      setTimeout(() => setCopiedLrFilter(false), 2400);
    }
  };

  const handleCopyMissingWa = async () => {
    const msg = `Halo kak, mohon dicek kembali ya — nomor foto berikut belum ketemu di folder kamera kami:\n${missing
      .map((m, i) => `${i + 1}. ${m}`)
      .join('\n')}\nBoleh dibantu cek lagi nomornya ya kak 🙏`;
    const ok = await copyTextSafely(msg);
    if (ok) {
      setCopiedMissing(true);
      setTimeout(() => setCopiedMissing(false), 2500);
    }
  };

  const handleCopyLaptopLink = async () => {
    const url = typeof window !== 'undefined' ? `${window.location.origin}/?tool=raw` : 'https://tandain-id.pages.dev/?tool=raw';
    const ok = await copyTextSafely(url);
    if (ok) {
      setCopiedLaptopLink(true);
      setTimeout(() => setCopiedLaptopLink(false), 2500);
    }
  };

  const handleExportTxt = () => {
    const names = matched.length > 0 ? matched.map((m) => m.name) : parsed.tokens;
    const content = formatAsTxtList(names);
    const label = (folderLabel.trim() || 'pilihan_wa').replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadBlobFile(content, `daftar_foto_${label}.txt`, 'text/plain;charset=utf-8');
  };

  const isLargeBatchForZip = totalBytes > 500 * 1024 * 1024;
  const activeStepNum = step === 'input' ? 1 : step === 'scanning' || step === 'scanned' ? 2 : 3;
  const activeCourse = MINI_COURSE_STEPS[courseStep];

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        resetResults();
        onClose();
      }}
      title="Sortir & Salin RAW dari Chat WA (Gratis)"
      maxWidth="650px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {/* ─── 3-STEP VISUAL ROADMAP + MINI COURSE TOGGLE ────────────────── */}
        <div
          style={{
            padding: '12px 14px',
            borderRadius: '16px',
            backgroundColor: '#F5F7FA',
            border: '1px solid #E2E8F0',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A' }}>
              Cukup 3 Langkah Mudah (Tanpa Login)
            </span>
            <button
              type="button"
              onClick={() => {
                setShowCourse((v) => !v);
                setCourseStep(0);
                setCoursePlaying(true);
              }}
              className="pill-btn"
              style={{
                height: '32px',
                padding: '0 12px',
                fontSize: '12px',
                fontWeight: 700,
                gap: '5px',
                backgroundColor: showCourse ? '#0F172A' : '#E0F2FE',
                color: showCourse ? '#FFFFFF' : '#0369A1',
                borderRadius: '999px',
              }}
            >
              <Play size={12} fill="currentColor" />
              {showCourse ? 'Tutup Cara Pakai' : 'Lihat Cara Pakai (30 Detik)'}
            </button>
          </div>

          {/* 3-Step Indicator Pills */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
            {[
              { n: 1, text: 'Tempel Chat WA' },
              { n: 2, text: 'Pilih Folder RAW' },
              { n: 3, text: 'Salin Otomatis' },
            ].map((s) => {
              const isCurrent = activeStepNum === s.n;
              const isPassed = activeStepNum > s.n;
              return (
                <div
                  key={s.n}
                  style={{
                    padding: '7px 8px',
                    borderRadius: '10px',
                    backgroundColor: isCurrent ? '#FFFFFF' : isPassed ? '#DCFCE7' : 'rgba(255,255,255,0.55)',
                    border: isCurrent ? '1.5px solid #0071E3' : isPassed ? '1px solid #86EFAC' : '1px solid #E2E8F0',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '11.5px',
                    fontWeight: isCurrent || isPassed ? 700 : 500,
                    color: isPassed ? '#166534' : isCurrent ? '#0071E3' : '#64748B',
                  }}
                >
                  <span
                    style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      flexShrink: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '11px',
                      fontWeight: 800,
                      backgroundColor: isPassed ? '#16A34A' : isCurrent ? '#0071E3' : '#CBD5E1',
                      color: '#FFFFFF',
                    }}
                  >
                    {isPassed ? '✓' : s.n}
                  </span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.text}</span>
                </div>
              );
            })}
          </div>

          {/* ─── BUILT-IN 30-SECOND INTERACTIVE MINI COURSE ───────────────── */}
          {showCourse && (
            <div
              style={{
                marginTop: '2px',
                borderRadius: '14px',
                overflow: 'hidden',
                border: '1px solid #CBD5E1',
                backgroundColor: '#0F172A',
              }}
            >
              <div style={{ position: 'relative', width: '100%', aspectRatio: '16 / 9', overflow: 'hidden', backgroundColor: '#F5F5F7' }}>
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    position: 'relative',
                    transform: 'scale(1.06)',
                    transformOrigin: `${Math.max(15, Math.min(85, activeCourse.cursorX))}% ${Math.max(15, Math.min(85, activeCourse.cursorY))}%`,
                    transition: 'transform 0.65s ease, transform-origin 0.65s ease',
                  }}
                >
                  <img
                    src={activeCourse.image}
                    alt={activeCourse.title}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      left: `${activeCourse.cursorX}%`,
                      top: `${activeCourse.cursorY}%`,
                      transform: 'translate(-3px, -3px)',
                      transition: 'left 0.6s ease, top 0.6s ease',
                      pointerEvents: 'none',
                    }}
                  >
                    <span
                      key={courseStep}
                      style={{
                        position: 'absolute',
                        left: '-13px',
                        top: '-13px',
                        width: '30px',
                        height: '30px',
                        borderRadius: '50%',
                        border: '2.5px solid #0071E3',
                        backgroundColor: 'rgba(0, 113, 227, 0.25)',
                        animation: 'scaleUp 0.45s ease-out forwards',
                      }}
                    />
                    <div style={{ filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.45))' }}>
                      <MousePointer2 size={22} fill="#FFFFFF" stroke="#0F172A" strokeWidth={2.2} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Clean caption below visual */}
              <div style={{ padding: '12px 14px', color: '#F8FAFC', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 800, color: '#38BDF8' }}>
                    Langkah {activeCourse.num}/3 · {activeCourse.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCoursePlaying((p) => !p)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '999px',
                      backgroundColor: 'rgba(255,255,255,0.12)',
                      color: '#F8FAFC',
                      fontSize: '11px',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    {coursePlaying ? <Pause size={11} /> : <Play size={11} />}
                    {coursePlaying ? 'Jeda' : 'Putar'}
                  </button>
                </div>
                <p style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.5, color: '#E2E8F0' }}>{activeCourse.desc}</p>
                <div style={{ fontSize: '11.5px', color: '#86EFAC', fontWeight: 600 }}>💡 {activeCourse.tip}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', paddingTop: '2px' }}>
                  {MINI_COURSE_STEPS.map((cs, idx) => (
                    <button
                      key={cs.num}
                      type="button"
                      onClick={() => {
                        setCourseStep(idx);
                        setCoursePlaying(false);
                      }}
                      style={{
                        padding: '6px 8px',
                        borderRadius: '8px',
                        fontSize: '11px',
                        fontWeight: idx === courseStep ? 800 : 500,
                        backgroundColor: idx === courseStep ? '#0071E3' : 'rgba(255,255,255,0.08)',
                        color: '#FFFFFF',
                        cursor: 'pointer',
                      }}
                    >
                      {cs.num}. {cs.title.split(' ').slice(0, 2).join(' ')}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Real-World Mobile Helper Card (when photographer opens from HP/IG/WA) */}
        {isMobileDevice && step === 'input' && (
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
              <Laptop size={15} /> Membuka dari HP?
            </div>
            <span>
              Untuk menyalin file RAW langsung dari SD Card / harddisk, buka halaman ini di <b>Google Chrome atau Edge di Laptop/PC</b>. Anda tetap bisa tes tempel daftar chat WA di sini dulu.
            </span>
            <button
              type="button"
              onClick={handleCopyLaptopLink}
              className="pill-btn"
              style={{
                alignSelf: 'flex-start',
                height: '36px',
                padding: '0 12px',
                fontSize: '12px',
                fontWeight: 700,
                backgroundColor: '#2563EB',
                color: '#FFFFFF',
                gap: '6px',
                borderRadius: '999px',
              }}
            >
              {copiedLaptopLink ? <Check size={14} /> : <Copy size={14} />}
              {copiedLaptopLink ? 'Link Tersalin! Kirim ke WA Anda untuk buka di Laptop' : 'Salin Link untuk Dibuka di Laptop'}
            </button>
          </div>
        )}

        {/* ─── STEP 1: INPUT WA TEXT ─────────────────────────────────────── */}
        {step === 'input' && (
          <>
            <div>
              <label
                htmlFor="tandain-wa-raw-input"
                style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: 'var(--text)', marginBottom: '8px' }}
              >
                1. Tempel Isi Chat WhatsApp dari Klien
              </label>

              {/* macOS Sonoma / Apple Notes Window Box */}
              <div
                style={{
                  borderRadius: '14px',
                  backgroundColor: '#FFFFFF',
                  border: isTextFocused ? '1px solid #007AFF' : '1px solid rgba(0, 0, 0, 0.14)',
                  boxShadow: isTextFocused
                    ? '0 0 0 3.5px rgba(0, 122, 255, 0.22), 0 8px 20px rgba(0, 0, 0, 0.06)'
                    : '0 2px 10px rgba(0, 0, 0, 0.05)',
                  overflow: 'hidden',
                  transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
                }}
              >
                {/* macOS Window Titlebar */}
                <div
                  style={{
                    minHeight: '38px',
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
                  {/* Traffic-Light Dots + Document Name */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }} aria-hidden="true">
                      <span
                        style={{
                          width: '11px',
                          height: '11px',
                          borderRadius: '50%',
                          backgroundColor: '#FF5F56',
                          boxShadow: 'inset 0 0 0 0.5px rgba(0, 0, 0, 0.18)',
                        }}
                      />
                      <span
                        style={{
                          width: '11px',
                          height: '11px',
                          borderRadius: '50%',
                          backgroundColor: '#FFBD2E',
                          boxShadow: 'inset 0 0 0 0.5px rgba(0, 0, 0, 0.18)',
                        }}
                      />
                      <span
                        style={{
                          width: '11px',
                          height: '11px',
                          borderRadius: '50%',
                          backgroundColor: '#27C93F',
                          boxShadow: 'inset 0 0 0 0.5px rgba(0, 0, 0, 0.18)',
                        }}
                      />
                    </div>
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 600,
                        color: '#6E6E73',
                        letterSpacing: '-0.1px',
                      }}
                    >
                      Catatan_Pilihan_WA.txt
                    </span>
                  </div>

                  {/* macOS Native Toolbar Actions */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={handlePasteClipboard}
                      style={{
                        height: '28px',
                        padding: '0 10px',
                        borderRadius: '7px',
                        backgroundColor: '#FFFFFF',
                        border: '1px solid rgba(0, 0, 0, 0.11)',
                        boxShadow: '0 1px 1px rgba(0, 0, 0, 0.04)',
                        fontSize: '11.5px',
                        fontWeight: 600,
                        color: '#1D1D1F',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        cursor: 'pointer',
                      }}
                    >
                      <ClipboardPaste size={12} /> Tempel
                    </button>
                    <button
                      type="button"
                      onClick={() => setRawText(SAMPLE_WA_TEXT)}
                      style={{
                        height: '28px',
                        padding: '0 10px',
                        borderRadius: '7px',
                        backgroundColor: '#FFFFFF',
                        border: '1px solid rgba(0, 0, 0, 0.11)',
                        boxShadow: '0 1px 1px rgba(0, 0, 0, 0.04)',
                        fontSize: '11.5px',
                        fontWeight: 600,
                        color: '#1D1D1F',
                        cursor: 'pointer',
                      }}
                    >
                      Coba Contoh
                    </button>
                    {rawText && (
                      <button
                        type="button"
                        onClick={() => setRawText('')}
                        aria-label="Hapus teks"
                        title="Bersihkan catatan"
                        style={{
                          height: '28px',
                          width: '28px',
                          borderRadius: '7px',
                          backgroundColor: '#FFFFFF',
                          border: '1px solid rgba(255, 59, 48, 0.25)',
                          boxShadow: '0 1px 1px rgba(0, 0, 0, 0.04)',
                          color: '#FF3B30',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={12.5} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Clean macOS Editor Surface */}
                <textarea
                  id="tandain-wa-raw-input"
                  value={rawText}
                  onFocus={() => setIsTextFocused(true)}
                  onBlur={() => setIsTextFocused(false)}
                  onChange={(e) => setRawText(e.target.value)}
                  rows={5}
                  placeholder={'Tempel langsung pesan WA klien apa adanya di sini...\n\nContoh:\n1. IMG_4821.JPG\n2. 4825, 4830-4835 (yang candid)'}
                  style={{
                    width: '100%',
                    display: 'block',
                    padding: '13px 16px',
                    border: 'none',
                    backgroundColor: '#FFFFFF',
                    color: '#1D1D1F',
                    fontSize: '16px',
                    lineHeight: 1.55,
                    resize: 'none',
                    outline: 'none',
                    boxSizing: 'border-box',
                    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif',
                  }}
                />

                {/* macOS Window Bottom Status Bar */}
                <div
                  style={{
                    padding: '9px 14px',
                    borderTop: '1px solid rgba(0, 0, 0, 0.07)',
                    backgroundColor: parsed.tokens.length > 0 ? '#F2FBF4' : '#F8F8FA',
                    fontSize: '12px',
                    transition: 'background-color 0.2s ease',
                  }}
                >
                  {parsed.tokens.length > 0 ? (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', color: '#1B5E20', fontWeight: 700 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <CheckCircle2 size={14} /> {parsed.tokens.length} foto siap dicari
                        </span>
                        <span style={{ fontSize: '11.5px', fontWeight: 500, color: '#2E7D32' }}>
                          {parsed.rangesExpanded > 0 ? `${parsed.rangesExpanded} rentang diurai · ` : ''}
                          {parsed.duplicatesRemoved > 0 ? `${parsed.duplicatesRemoved} dobel dibuang` : 'Langsung pilih folder di bawah'}
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '7px' }}>
                        {parsed.tokens.slice(0, 12).map((tok) => (
                          <span
                            key={tok}
                            style={{
                              fontSize: '11px',
                              fontWeight: 600,
                              padding: '2px 8px',
                              borderRadius: '6px',
                              backgroundColor: '#FFFFFF',
                              border: '1px solid rgba(46, 125, 50, 0.25)',
                              color: '#1B5E20',
                              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                            }}
                          >
                            {tok}
                          </span>
                        ))}
                        {parsed.tokens.length > 12 && (
                          <span style={{ fontSize: '11px', fontWeight: 700, color: '#2E7D32', padding: '2px 6px' }}>
                            +{parsed.tokens.length - 12} lainnya
                          </span>
                        )}
                      </div>
                    </>
                  ) : (
                    <span style={{ color: '#86868B', lineHeight: 1.45, display: 'block' }}>
                      Otomatis membaca nama foto penuh (<code style={{ color: '#1D1D1F' }}>IMG_4821.JPG</code>), 4 angka terakhir (<code style={{ color: '#1D1D1F' }}>4821</code>), maupun rentang (<code style={{ color: '#1D1D1F' }}>4821-4825</code>). Tanggal & jam WA diabaikan.
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* STEP 2: SIMPLE FORMAT CHOICE — hanya tampil di Laptop/PC (di HP fokus rapikan chat WA -> Filter Lightroom / TXT) */}
            {!isMobileDevice && (
              <>
                <div>
                  <label style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, marginBottom: '6px', color: 'var(--text)' }}>
                    2. Jenis File yang Mau Diambil
                  </label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    {(
                      [
                        { id: 'raw', label: 'RAW Saja' },
                        { id: 'jpg', label: 'JPG Saja' },
                        { id: 'both', label: 'RAW + JPG' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTargetTypes(opt.id)}
                        style={{
                          flex: 1,
                          height: '42px',
                          borderRadius: '12px',
                          fontSize: '13px',
                          fontWeight: 700,
                          border: targetTypes === opt.id ? '2px solid var(--accent)' : '1px solid var(--border)',
                          backgroundColor: targetTypes === opt.id ? 'rgba(0, 122, 255, 0.1)' : 'var(--surface)',
                          color: targetTypes === opt.id ? 'var(--accent)' : 'var(--text-secondary)',
                          cursor: 'pointer',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* OPTIONAL ADVANCED SETTINGS (Collapsed by default for simplicity) */}
                <div style={{ borderRadius: '12px', border: '1px solid var(--border-light)', backgroundColor: '#FAFAFC', overflow: 'hidden' }}>
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <SlidersHorizontal size={14} style={{ flexShrink: 0 }} /> Pengaturan Tambahan (Nama Folder &amp; Opsi)
                    </span>
                    {showAdvanced ? <ChevronUp size={15} style={{ flexShrink: 0 }} /> : <ChevronDown size={15} style={{ flexShrink: 0 }} />}
                  </button>

                  {showAdvanced && (
                    <div style={{ padding: '0 12px 12px', display: 'flex', flexDirection: 'column', gap: '10px', borderTop: '1px solid var(--border-light)', paddingTop: '10px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '5px', color: 'var(--text)' }}>
                          Nama Folder Hasil (Default: Pilihan_WA)
                        </label>
                        <input
                          type="text"
                          value={folderLabel}
                          onChange={(e) => setFolderLabel(e.target.value)}
                          placeholder="Misal: Wedding_Rina"
                          style={{
                            width: '100%',
                            height: '40px',
                            padding: '0 12px',
                            borderRadius: '10px',
                            border: '1px solid var(--border)',
                            backgroundColor: '#FFFFFF',
                            fontSize: '16px',
                            outline: 'none',
                            boxSizing: 'border-box',
                          }}
                        />
                      </div>

                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                        <input
                          type="checkbox"
                          checked={allowSuffixMatch}
                          onChange={(e) => setAllowSuffixMatch(e.target.checked)}
                          style={{ width: '16px', height: '16px' }}
                        />
                        <span>
                          Cocokkan <b>4 angka terakhir</b> (mis. teks <code>4821</code> otomatis cocok dengan <code>IMG_4821.CR3</code>)
                        </span>
                      </label>

                      {targetTypes === 'both' && supported && (
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                          <input
                            type="checkbox"
                            checked={splitByFormat}
                            onChange={(e) => setSplitByFormat(e.target.checked)}
                            style={{ width: '16px', height: '16px' }}
                          />
                          <span>
                            Pisahkan otomatis ke folder <code>RAW/</code> dan <code>JPG/</code> saat menyalin
                          </span>
                        </label>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* STEP 3: PRIMARY ACTION BUTTON + SAFETY REASSURANCE */}
            <div>
              {supported ? (
                <button
                  type="button"
                  disabled={parsed.tokens.length === 0}
                  onClick={handleScanChrome}
                  className="pill-btn pill-btn-primary"
                  style={{
                    width: '100%',
                    height: '50px',
                    fontSize: '15px',
                    fontWeight: 700,
                    justifyContent: 'center',
                    gap: '8px',
                    opacity: parsed.tokens.length === 0 ? 0.5 : 1,
                  }}
                >
                  <FolderOpen size={18} />
                  {parsed.tokens.length > 0
                    ? `Pilih Folder Foto di Laptop (${parsed.tokens.length} foto)`
                    : 'Tempel Daftar Foto Dulu di Atas'}
                </button>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {parsed.tokens.length > 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={handleCopyLightroomFilter}
                        className="pill-btn pill-btn-primary"
                        style={{ width: '100%', height: '48px', fontSize: '14px', fontWeight: 700 }}
                      >
                        {copiedLrFilter ? <Check size={16} /> : <Copy size={16} />}
                        {copiedLrFilter ? 'Filter Lightroom Tersalin!' : `Salin Filter Lightroom (${parsed.tokens.length} foto)`}
                      </button>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={handleCopyMatchedNames}
                          className="pill-btn pill-btn-secondary"
                          style={{ flex: '1 1 130px', height: '44px', fontSize: '13px', fontWeight: 700 }}
                        >
                          {copiedList ? <Check size={15} /> : <Copy size={15} />}
                          {copiedList ? 'Daftar Tersalin!' : 'Salin Daftar'}
                        </button>
                        <button
                          type="button"
                          onClick={handleExportTxt}
                          className="pill-btn pill-btn-secondary"
                          style={{ flex: '1 1 120px', height: '44px', fontSize: '13px', fontWeight: 700 }}
                        >
                          <FileText size={15} /> Unduh .TXT
                        </button>
                      </div>
                    </>
                  ) : isMobileDevice ? (
                    <button
                      type="button"
                      disabled
                      className="pill-btn pill-btn-primary"
                      style={{
                        width: '100%',
                        height: '48px',
                        fontSize: '14px',
                        fontWeight: 700,
                        opacity: 0.45,
                        cursor: 'not-allowed',
                      }}
                    >
                      <Copy size={16} /> Tempel Daftar WA Dulu di Atas
                    </button>
                  ) : null}

                  {!isMobileDevice && (
                    <div>
                      <input
                        ref={safariInputRef}
                        type="file"
                        // @ts-expect-error webkitdirectory supported on Safari/Firefox
                        webkitdirectory=""
                        directory=""
                        multiple
                        onChange={handleSafariSelect}
                        style={{ display: 'none' }}
                      />
                      <button
                        type="button"
                        disabled={parsed.tokens.length === 0}
                        onClick={() => safariInputRef.current?.click()}
                        className="pill-btn pill-btn-secondary"
                        style={{
                          width: '100%',
                          height: '48px',
                          fontSize: '14px',
                          fontWeight: 700,
                          justifyContent: 'center',
                          gap: '8px',
                          opacity: parsed.tokens.length === 0 ? 0.5 : 1,
                        }}
                      >
                        <FolderOpen size={18} />
                        {parsed.tokens.length > 0
                          ? `Pilih Folder Foto (${parsed.tokens.length} foto)`
                          : 'Tempel Daftar Foto Dulu di Atas'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div
                style={{
                  marginTop: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  fontSize: '12px',
                  color: 'var(--text-secondary)',
                  textAlign: 'center',
                  lineHeight: 1.45,
                }}
              >
                <ShieldCheck size={15} color="#16A34A" style={{ flexShrink: 0 }} />
                <span>
                  {isMobileDevice ? (
                    <>
                      <b>Mode HP (100% Lokal &amp; Offline):</b> Rapikan chat WA jadi Filter Lightroom &amp; daftar .TXT. Untuk salin otomatis file RAW ke folder baru, buka link ini di Chrome/Edge laptop.
                    </>
                  ) : (
                    <>
                      <b>100% Aman &amp; Bisa Offline:</b> File asli tidak dihapus &amp; tidak diunggah. Bila browser menanyakan izin akses folder, klik <b>Izinkan</b>.
                    </>
                  )}
                </span>
              </div>

              {(isOffline || installable || (offlineReady && !installedApp)) && (
                <div
                  style={{
                    marginTop: '10px',
                    padding: '10px 12px',
                    borderRadius: '12px',
                    backgroundColor: isOffline ? '#FEF3C7' : '#F0F9FF',
                    border: isOffline ? '1px solid #FCD34D' : '1px solid #BAE6FD',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '8px',
                    fontSize: '12px',
                    color: isOffline ? '#92400E' : '#0369A1',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600, flex: '1 1 220px', lineHeight: 1.45 }}>
                    <WifiOff size={14} style={{ flexShrink: 0 }} />
                    {isOffline
                      ? 'Mode Offline Aktif — Sortir & salin RAW tetap berjalan normal tanpa internet.'
                      : installable
                        ? 'Mode Offline Siap — Pasang ke laptop atau simpan bookmark agar tetap bisa dibuka walau sinyal/Wi-Fi mati.'
                        : 'Mode Offline Siap di browser ini — cukup buka bookmark halaman ini walau Wi-Fi mati (bukan mode Incognito).'}
                  </span>
                  {installable && !installedApp && (
                    <button
                      type="button"
                      onClick={() => {
                        promptInstallPwa();
                      }}
                      className="pill-btn"
                      style={{
                        height: '38px',
                        padding: '0 14px',
                        fontSize: '12px',
                        fontWeight: 700,
                        backgroundColor: '#0071E3',
                        color: '#FFFFFF',
                        borderRadius: '999px',
                        gap: '5px',
                      }}
                    >
                      <Download size={13} /> Pasang ke Laptop
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {/* ─── STEP 2: SCANNING / PROCESSING ─────────────────────────────── */}
        {(step === 'scanning' || step === 'processing') && (
          <div style={{ textAlign: 'center', padding: '28px 12px' }}>
            <Loader2 size={36} color="var(--accent)" className="animate-spin" style={{ margin: '0 auto 14px' }} />
            <h4 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '6px' }}>
              {step === 'scanning' ? 'Mencari Foto yang Cocok di Folder Anda...' : 'Sedang Menyalin Foto ke Folder Baru...'}
            </h4>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '12px' }}>
              {progress?.statusText || 'Mohon tunggu sebentar, jangan tutup halaman ini...'}
            </p>
            {progress && progress.total > 0 && (
              <div style={{ maxWidth: '340px', margin: '0 auto' }}>
                <div style={{ height: '8px', borderRadius: '999px', backgroundColor: '#E5E5EA', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${Math.min(100, Math.round((progress.current / progress.total) * 100))}%`,
                      height: '100%',
                      backgroundColor: 'var(--accent)',
                      transition: 'width 0.15s ease',
                    }}
                  />
                </div>
                <p style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', marginTop: '6px' }}>
                  {progress.current} / {progress.total}
                </p>
              </div>
            )}
          </div>
        )}

        {/* ─── STEP 3: SCANNED RESULTS ───────────────────────────────────── */}
        {step === 'scanned' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div
              style={{
                padding: '16px',
                borderRadius: '14px',
                backgroundColor: matched.length > 0 ? '#E8F5E9' : '#FFF4E5',
                border: matched.length > 0 ? '1px solid #C8E6C9' : '1px solid #FFE0B2',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '15px', color: matched.length > 0 ? '#1B5E20' : '#B25E00' }}>
                {matched.length > 0 ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
                <span>
                  Ketemu: {matched.length} foto ({formatBytes(totalBytes)}) dari {totalScannedFiles} file di folder
                </span>
              </div>
              {missing.length > 0 && (
                <div style={{ marginTop: '10px', padding: '10px 12px', borderRadius: '10px', backgroundColor: 'rgba(255,255,255,0.75)', border: '1px solid #FDE68A' }}>
                  <p style={{ fontSize: '12.5px', color: '#92400E', margin: '0 0 8px', lineHeight: 1.5 }}>
                    <b>{missing.length} nomor belum ketemu</b> (bisa jadi klien salah ketik): {missing.slice(0, 12).join(', ')}
                    {missing.length > 12 ? `, +${missing.length - 12} lainnya` : ''}
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyMissingWa}
                    className="pill-btn"
                    style={{
                      height: '34px',
                      padding: '0 12px',
                      fontSize: '12px',
                      fontWeight: 700,
                      gap: '6px',
                      backgroundColor: '#25D366',
                      color: '#FFFFFF',
                      borderRadius: '999px',
                    }}
                  >
                    {copiedMissing ? <Check size={13} /> : <MessageCircle size={13} />}
                    {copiedMissing ? 'Pesan Tersalin! Tinggal Tempel ke WA Klien' : 'Salin Pesan Konfirmasi ke WA Klien'}
                  </button>
                </div>
              )}
              {duplicateWarnings.length > 0 && (
                <p style={{ fontSize: '12px', color: '#8A4B08', marginTop: '8px', lineHeight: 1.5 }}>
                  ⚠️ Ditemukan {duplicateWarnings.length} nomor foto dengan nama sama di folder berbeda — semuanya tetap disalin dan otomatis diberi nama folder di depannya agar tidak saling menimpa.
                </p>
              )}
              {sameFileMergedTokens.length > 0 && (
                <p style={{ fontSize: '12px', color: '#1E40AF', marginTop: '8px', lineHeight: 1.5 }}>
                  ℹ️ {sameFileMergedTokens.length} nomor di chat WA merujuk ke file yang sama ({sameFileMergedTokens.slice(0, 4).map((x) => `${x.token} → ${x.matchedFile}`).join(', ')}{sameFileMergedTokens.length > 4 ? ', ...' : ''}), jadi disalin 1 kali saja.
                </p>
              )}
              {(skippedDeepFolders.length > 0 || unreadableFileCount > 0) && (
                <p style={{ fontSize: '12px', color: '#92400E', marginTop: '8px', lineHeight: 1.5 }}>
                  ⚠️ Catatan scan: {skippedDeepFolders.length > 0 ? `${skippedDeepFolders.length} subfolder terlalu dalam dilewati. ` : ''}
                  {unreadableFileCount > 0 ? `${unreadableFileCount} file tidak bisa dibaca sistem dilewati.` : ''}
                </p>
              )}
            </div>

            {matched.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {supported && (
                  <button
                    type="button"
                    onClick={handleDirectCopy}
                    className="pill-btn pill-btn-primary"
                    style={{
                      width: '100%',
                      height: '50px',
                      fontSize: '15px',
                      fontWeight: 700,
                      justifyContent: 'center',
                      gap: '8px',
                    }}
                  >
                    <FolderOutput size={18} /> Salin Langsung ke Folder Baru (Paling Cepat · Disarankan)
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleDownloadZip}
                  className={`pill-btn ${supported ? 'pill-btn-secondary' : 'pill-btn-primary'}`}
                  style={{
                    width: '100%',
                    height: '44px',
                    fontSize: '13.5px',
                    fontWeight: 600,
                    justifyContent: 'center',
                    gap: '8px',
                  }}
                >
                  <FileArchive size={16} /> Unduh sebagai File .ZIP ({formatBytes(totalBytes)})
                </button>

                {isLargeBatchForZip && (
                  <p style={{ fontSize: '12px', color: '#B25E00', margin: 0, lineHeight: 1.45 }}>
                    ⚠️ Total ukuran foto di atas 500 MB. Untuk 60–100+ RAW, sebaiknya pakai tombol <b>Salin Langsung ke Folder Baru</b> di Chrome/Edge agar laptop tetap lancar dan tidak lemot.
                  </p>
                )}

                <button
                  type="button"
                  onClick={handleCopyLightroomFilter}
                  className="pill-btn pill-btn-secondary"
                  style={{
                    width: '100%',
                    height: '42px',
                    fontSize: '13px',
                    fontWeight: 700,
                    justifyContent: 'center',
                    gap: '6px',
                  }}
                  title="Tempel langsung ke Lightroom Classic → Library Filter → Text → Filename → Contains"
                >
                  {copiedLrFilter ? <Check size={15} color="#16A34A" /> : <Copy size={15} />}
                  {copiedLrFilter ? 'Filter Lightroom Tersalin! (Paste di Library Filter)' : 'Salin Filter Lightroom (1 Baris)'}
                </button>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleCopyMatchedNames}
                    className="pill-btn pill-btn-ghost"
                    style={{ flex: 1, height: '38px', fontSize: '12.5px', justifyContent: 'center', gap: '6px' }}
                  >
                    {copiedList ? <Check size={14} color="#2E7D32" /> : <Copy size={14} />}
                    {copiedList ? 'Tersalin!' : 'Salin Daftar Nama File'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportTxt}
                    className="pill-btn pill-btn-ghost"
                    style={{ flex: 1, height: '38px', fontSize: '12.5px', justifyContent: 'center', gap: '6px' }}
                  >
                    <FileText size={14} /> Simpan Daftar .TXT
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={resetResults}
              className="pill-btn pill-btn-ghost"
              style={{ height: '38px', fontSize: '13px', justifyContent: 'center' }}
            >
              ← Kembali & Ubah Daftar
            </button>
          </div>
        )}

        {/* ─── STEP 4: DONE ──────────────────────────────────────────────── */}
        {step === 'done' && (
          <div style={{ textAlign: 'center', padding: '16px 8px' }}>
            {(() => {
              const hasPartialIssue = copyErrors.length > 0 || unverifiedFiles.length > 0;
              return (
                <>
                  <div
                    style={{
                      width: '60px',
                      height: '60px',
                      borderRadius: '50%',
                      backgroundColor: hasPartialIssue ? '#FEF3C7' : '#E8F5E9',
                      color: hasPartialIssue ? '#B45309' : '#2E7D32',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 14px',
                    }}
                  >
                    {hasPartialIssue ? <AlertCircle size={32} /> : <CheckCircle2 size={32} />}
                  </div>
                  <h4 style={{ fontSize: '18px', fontWeight: 800, marginBottom: '6px', color: hasPartialIssue ? '#92400E' : 'var(--text)' }}>
                    {hasPartialIssue ? 'Salin Selesai dengan Peringatan' : 'Semua Foto Sudah Tersalin!'}
                  </h4>
                  <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: '12px' }}>
                    {doneSummary}
                  </p>
                  {verifiedCount > 0 && !hasPartialIssue && (
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '6px 12px',
                        borderRadius: '999px',
                        backgroundColor: '#DCFCE7',
                        color: '#166534',
                        fontSize: '12px',
                        fontWeight: 700,
                        marginBottom: '16px',
                      }}
                    >
                      <ShieldCheck size={14} /> {verifiedCount}/{matched.length} file terverifikasi utuh (ukuran 100% cocok)
                    </div>
                  )}
                  {hasPartialIssue && (
                    <div
                      style={{
                        textAlign: 'left',
                        padding: '12px 14px',
                        borderRadius: '12px',
                        backgroundColor: '#FFFBEB',
                        border: '1px solid #FDE68A',
                        marginBottom: '16px',
                        fontSize: '12px',
                        color: '#92400E',
                        lineHeight: 1.5,
                      }}
                    >
                      <p style={{ fontWeight: 700, margin: '0 0 6px' }}>Daftar file yang perlu dicek ulang:</p>
                      <ul style={{ margin: 0, paddingLeft: '18px' }}>
                        {[...copyErrors, ...unverifiedFiles].slice(0, 10).map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                      {copyErrors.length + unverifiedFiles.length > 10 && (
                        <p style={{ margin: '6px 0 0', fontWeight: 600 }}>
                          +{copyErrors.length + unverifiedFiles.length - 10} file lainnya
                        </p>
                      )}
                    </div>
                  )}
                </>
              );
            })()}

            {onCreateGallery && (
              <div
                style={{
                  padding: '14px',
                  borderRadius: '14px',
                  backgroundColor: '#F0F6FF',
                  border: '1px solid #BFDBFE',
                  marginBottom: '16px',
                  textAlign: 'left',
                }}
              >
                <p style={{ fontSize: '13px', fontWeight: 700, color: '#1E3A8A', margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Sparkles size={15} /> Mau lebih praktis tanpa rekap chat WA lagi?
                </p>
                <p style={{ fontSize: '12px', color: '#1E40AF', margin: '0 0 10px', lineHeight: 1.5 }}>
                  Untuk klien berikutnya, cukup kirim link galeri Tandain dari Google Drive Anda — klien tinggal tap ❤️ di HP dan daftarnya langsung rapi!
                </p>
                <button
                  type="button"
                  onClick={() => {
                    resetResults();
                    onClose();
                    onCreateGallery();
                  }}
                  className="pill-btn pill-btn-primary"
                  style={{ height: '38px', fontSize: '12.5px', padding: '0 14px', gap: '6px' }}
                >
                  <HardDrive size={14} /> Buat Galeri Tandain Gratis
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={resetResults}
              className="pill-btn pill-btn-secondary"
              style={{ width: '100%', height: '44px', fontSize: '13.5px', justifyContent: 'center' }}
            >
              Sortir Daftar Foto Lainnya
            </button>
          </div>
        )}

        {/* ─── STEP 5: ERROR ─────────────────────────────────────────────── */}
        {step === 'error' && (
          <div style={{ textAlign: 'center', padding: '16px 8px' }}>
            <AlertCircle size={36} color="var(--heart)" style={{ margin: '0 auto 10px' }} />
            <h4 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '6px' }}>Proses Terhenti</h4>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px', lineHeight: 1.5 }}>
              {errorMsg || 'Terjadi kendala saat membaca atau menyalin file.'}
            </p>
            <button
              type="button"
              onClick={resetResults}
              className="pill-btn pill-btn-secondary"
              style={{ height: '42px', fontSize: '13.5px', padding: '0 20px' }}
            >
              Coba Lagi
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
};
