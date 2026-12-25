import React, { useState, useRef } from 'react';
import {
  CheckCircle2,
  FolderOpen,
  FolderOutput,
  Download,
  Loader2,
  AlertCircle,
  FileArchive,
  HardDrive,
  Info,
  Copy,
  Check,
  ShieldCheck,
} from 'lucide-react';
import { Modal } from '../Modal';
import { formatAsLightroomFilter, formatAsTxtList, downloadBlobFile } from '../../services/exportList';
import { copyTextSafely } from '../../utils/clipboard';
import {
  isFileSystemAccessSupported,
  scanFolderChrome,
  copyMatchedToFolderStream,
  downloadMatchedAsZip,
  matchLocalFilesFromList,
  type CopyProgress,
  type MatchedFile,
} from '../../services/rawMatcher';

interface FgRawModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedFileNames: string[];
  clientName: string;
}

type Step = 'idle' | 'scanning' | 'scanned' | 'zipping' | 'done' | 'error';

export const FgRawModal: React.FC<FgRawModalProps> = ({
  isOpen,
  onClose,
  selectedFileNames,
  clientName,
}) => {
  const [step, setStep] = useState<Step>('idle');
  const [progress, setProgress] = useState<CopyProgress | null>(null);
  const [matched, setMatched] = useState<MatchedFile[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [duplicateWarnings, setDuplicateWarnings] = useState<string[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [transferMode, setTransferMode] = useState<'direct' | 'zip'>('direct');
  const [destFolderName, setDestFolderName] = useState('');
  const [copiedCount, setCopiedCount] = useState(0);
  const [verifiedCount, setVerifiedCount] = useState(0);
  const [copyErrors, setCopyErrors] = useState<string[]>([]);
  const [unverifiedFiles, setUnverifiedFiles] = useState<string[]>([]);
  const [copiedLrFilter, setCopiedLrFilter] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const safariInputRef = useRef<HTMLInputElement | null>(null);

  const supported = isFileSystemAccessSupported();
  const isMobileDevice =
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  const resetState = () => {
    setStep('idle');
    setProgress(null);
    setMatched([]);
    setMissing([]);
    setDuplicateWarnings([]);
    setTotalBytes(0);
    setDestFolderName('');
    setCopiedCount(0);
    setVerifiedCount(0);
    setCopyErrors([]);
    setUnverifiedFiles([]);
    setErrorMsg(null);
  };

  // ─── CHROME/EDGE ───────────────────────────────────────────────────────────
  const handleScanChrome = async () => {
    setStep('scanning');
    setErrorMsg(null);
    try {
      const res = await scanFolderChrome(selectedFileNames, 'raw', setProgress, {
        allowNumberSuffixMatch: true,
        maxDepth: 10,
      });
      setMatched(res.matched);
      setMissing(res.missing);
      setDuplicateWarnings(res.duplicateWarnings);
      setTotalBytes(res.totalBytes);
      setStep('scanned');
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setStep('idle');
      } else {
        setErrorMsg(err?.message || 'Gagal membaca folder.');
        setStep('error');
      }
    }
  };

  // ─── SAFARI / macOS Finder ─────────────────────────────────────────────────
  const handleSafariFolderSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setStep('scanning');
    setErrorMsg(null);
    try {
      // Only match RAW files (ignore JPG even if uploaded together)
      const res = matchLocalFilesFromList(files, selectedFileNames, 'raw', {
        allowNumberSuffixMatch: true,
      });
      setMatched(res.matched);
      setMissing(res.missing);
      setDuplicateWarnings(res.duplicateWarnings);
      setTotalBytes(res.totalBytes);
      setStep('scanned');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal membaca folder.');
      setStep('error');
    } finally {
      e.target.value = '';
    }
  };

  // ─── DIRECT STREAM COPY (Chrome/Edge — anti-OOM for 60-500+ RAWs) ──────────
  const handleDirectCopyToFolder = async () => {
    if (matched.length === 0) return;
    setTransferMode('direct');
    setStep('zipping');
    try {
      const res = await copyMatchedToFolderStream(matched, clientName, undefined, setProgress);
      if (res.errors.length > 0 && res.copiedCount === 0) {
        setErrorMsg(res.errors[0]);
        setStep('error');
        return;
      }
      setDestFolderName(res.destFolderName);
      setCopiedCount(res.copiedCount);
      setVerifiedCount(res.verifiedCount);
      setCopyErrors(res.errors);
      setUnverifiedFiles(res.unverifiedFiles);
      setStep('done');
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setStep('scanned');
      } else {
        setErrorMsg(err?.message || 'Gagal menyalin file RAW ke folder tujuan.');
        setStep('error');
      }
    }
  };

  // ─── DOWNLOAD ZIP ──────────────────────────────────────────────────────────
  const handleDownloadZip = async () => {
    if (matched.length === 0) return;
    setTransferMode('zip');
    setStep('zipping');
    try {
      await downloadMatchedAsZip(matched, clientName, setProgress);
      setCopiedCount(matched.length);
      setVerifiedCount(0);
      setCopyErrors([]);
      setUnverifiedFiles([]);
      setStep('done');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal membuat file ZIP.');
      setStep('error');
    }
  };

  const handleCopyLightroomFilter = async () => {
    const names = matched.length > 0 ? matched.map((m) => m.name) : selectedFileNames;
    const ok = await copyTextSafely(formatAsLightroomFilter(names));
    if (ok) {
      setCopiedLrFilter(true);
      setTimeout(() => setCopiedLrFilter(false), 2400);
    }
  };

  const handleExportTxtList = () => {
    const names = matched.length > 0 ? matched.map((m) => m.name) : selectedFileNames;
    const safeClient = (clientName || 'klien').replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadBlobFile(formatAsTxtList(names), `daftar_pilihan_${safeClient}.txt`, 'text/plain;charset=utf-8');
  };

  const formatBytes = (b: number) => {
    if (b >= 1024 * 1024 * 1024) return (b / 1024 / 1024 / 1024).toFixed(1) + ' GB';
    return (b / 1024 / 1024).toFixed(0) + ' MB';
  };

  const progressPct = progress && progress.total > 0
    ? Math.round((progress.current / progress.total) * 100)
    : 0;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="📥 Download File RAW Pilihan Klien" maxWidth="520px">
      <div>

        {/* ─── STEP: IDLE ──────────────────────────────────────────────────── */}
        {step === 'idle' && (
          <div>
            {/* How it works card */}
            <div
              style={{
                background: 'linear-gradient(135deg, #EFF6FF 0%, #F0F9FF 100%)',
                border: '1.5px solid #BFDBFE',
                borderRadius: '16px',
                padding: '16px 18px',
                marginBottom: '20px',
              }}
            >
              <p style={{ fontSize: '13px', fontWeight: 800, color: '#1D4ED8', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Info size={15} /> Cara kerja — hanya 2 langkah:
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {[
                  { num: '1', text: <>Klik <b>"Pilih Folder RAW"</b> → arahkan ke folder RAW kamu di laptop / harddisk / SD card</> },
                  { num: '2', text: <>Web otomatis mencocokkan <b>{selectedFileNames.length} file pilihan klien</b> → muncul tombol <b>Download ZIP</b> 🎉</> },
                ].map(({ num, text }) => (
                  <div key={num} style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                    <div style={{
                      width: '24px', height: '24px', borderRadius: '50%',
                      backgroundColor: '#2563EB', color: '#FFFFFF',
                      fontSize: '12px', fontWeight: 800,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      flexShrink: 0, marginTop: '1px',
                    }}>{num}</div>
                    <p style={{ fontSize: '13px', color: '#374151', lineHeight: 1.6, margin: 0 }}>{text}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Tips for FG */}
            <div style={{
              backgroundColor: '#FFFBEB',
              border: '1px solid #FDE68A',
              borderRadius: '12px',
              padding: '11px 14px',
              marginBottom: '20px',
              fontSize: '12.5px',
              color: '#78350F',
              lineHeight: 1.6,
            }}>
              💡 <b>Tips FG:</b> Kalau kamu punya 2 folder terpisah (folder JPG + folder RAW), pilih folder <b>RAW</b>-nya aja. Web akan otomatis mencari nama file yang cocok dengan pilihan klien.
            </div>

            {/* Scan security note */}
            <p style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', textAlign: 'center', marginBottom: '14px' }}>
              🔒 File kamu <b>tidak dikirim ke server</b> — semua diproses 100% di browser lokal
            </p>

            {/* Notice for Mobile HP OR Safari / unsupported File System Access API */}
            {!supported && (
              <div
                style={{
                  backgroundColor: '#FEF3C7',
                  border: '1.5px solid #FCD34D',
                  borderRadius: '14px',
                  padding: '14px 16px',
                  marginBottom: '16px',
                  fontSize: '12.5px',
                  lineHeight: 1.55,
                  color: '#78350F',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontWeight: 800, color: '#B45309', marginBottom: '6px' }}>
                  <AlertCircle size={16} />{' '}
                  {isMobileDevice
                    ? 'Anda Membuka dari HP — Fitur Salin Folder RAW Khusus Laptop'
                    : 'Catatan untuk Pengguna Browser Safari / Firefox'}
                </div>
                <p style={{ margin: '0 0 8px 0', fontSize: '12px' }}>
                  {isMobileDevice
                    ? 'Salin otomatis file RAW dari harddisk dilakukan lewat Google Chrome / Edge di laptop/PC. Dari HP, Anda tetap bisa langsung menyalin Filter Lightroom (1 Baris) atau mengunduh daftar .TXT di bawah:'
                    : 'Browser ini belum mendukung salin folder otomatis langsung. Gunakan Google Chrome / Edge di laptop, atau pakai Filter Lightroom 1 Baris / daftar .TXT di bawah.'}
                </p>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                  <button
                    type="button"
                    onClick={handleCopyLightroomFilter}
                    className="pill-btn pill-btn-primary"
                    style={{ flex: '1 1 160px', height: '44px', fontSize: '13px', fontWeight: 700 }}
                  >
                    {copiedLrFilter ? <Check size={15} /> : <Copy size={15} />}
                    {copiedLrFilter ? 'Filter Lightroom Tersalin!' : 'Salin Filter Lightroom (1 Baris)'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportTxtList}
                    className="pill-btn pill-btn-secondary"
                    style={{ flex: '1 1 120px', height: '44px', fontSize: '13px', fontWeight: 700 }}
                  >
                    <Download size={15} /> Unduh .TXT
                  </button>
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>

              {/* Chrome/Edge primary button */}
              {supported && (
                <button
                  type="button"
                  onClick={handleScanChrome}
                  style={{
                    width: '100%',
                    height: '58px',
                    borderRadius: '16px',
                    background: 'linear-gradient(135deg, #1D4ED8 0%, #2563EB 100%)',
                    color: '#FFFFFF',
                    fontSize: '16px',
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '10px',
                    boxShadow: '0 6px 20px rgba(37, 99, 235, 0.35)',
                    border: 'none',
                    cursor: 'pointer',
                    letterSpacing: '0.2px',
                  }}
                >
                  <FolderOpen size={22} /> Pilih Folder RAW
                </button>
              )}

              {/* Safari / webkitdirectory fallback — disembunyikan di HP agar tidak memicu dialog rusak */}
              {!isMobileDevice && (
              <>
                <input
                  ref={safariInputRef}
                  type="file"
                  // @ts-expect-error webkitdirectory
                  webkitdirectory=""
                  directory=""
                  multiple
                  style={{ display: 'none' }}
                  onChange={handleSafariFolderSelect}
                />
                <button
                  type="button"
                  onClick={() => safariInputRef.current?.click()}
                  style={{
                    width: '100%',
                    height: supported ? '44px' : '52px',
                    borderRadius: '14px',
                    background: supported ? 'var(--surface)' : 'linear-gradient(135deg, #1D4ED8 0%, #2563EB 100%)',
                    backgroundColor: supported ? 'var(--surface)' : '#1D4ED8',
                    border: supported ? '1.5px solid var(--border)' : 'none',
                    color: supported ? 'var(--text-secondary)' : '#FFFFFF',
                    fontSize: supported ? '13px' : '15px',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    boxShadow: supported ? 'none' : '0 4px 16px rgba(37, 99, 235, 0.28)',
                  }}
                >
                  <HardDrive size={supported ? 15 : 20} />
                  {supported
                    ? 'Alternatif: pilih folder via dialog biasa (Safari / macOS)'
                    : 'Coba Pilih Folder RAW via Browser Ini'}
                </button>
              </>
              )}
            </div>

            <button
              onClick={onClose}
              className="pill-btn pill-btn-ghost"
              style={{ width: '100%', height: '40px', marginTop: '12px', fontSize: '13px' }}
            >
              Tutup
            </button>
          </div>
        )}

        {/* ─── STEP: SCANNING ────────────────────────────────────────────────── */}
        {step === 'scanning' && (
          <div style={{ textAlign: 'center', padding: '32px 20px' }}>
            <div style={{
              width: '64px', height: '64px', borderRadius: '50%',
              backgroundColor: '#EFF6FF', display: 'flex', alignItems: 'center',
              justifyContent: 'center', margin: '0 auto 16px',
            }}>
              <Loader2 size={36} color="#2563EB" className="animate-spin" />
            </div>
            <p style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text)', marginBottom: '6px' }}>
              {progress?.statusText || 'Membaca folder kamu...'}
            </p>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              Mencocokkan {selectedFileNames.length} nama file pilihan klien
            </p>
            {progress && progress.total > 0 && (
              <div style={{ marginTop: '18px' }}>
                <div style={{ width: '100%', height: '6px', borderRadius: '9999px', backgroundColor: 'var(--border)', overflow: 'hidden' }}>
                  <div style={{
                    width: `${progressPct}%`, height: '100%',
                    backgroundColor: '#2563EB', borderRadius: '9999px',
                    transition: 'width 0.2s ease',
                  }} />
                </div>
                <p style={{ fontSize: '12px', color: 'var(--text-tertiary)', marginTop: '6px' }}>
                  {progress.current} / {progress.total} file diproses
                </p>
              </div>
            )}
          </div>
        )}

        {/* ─── STEP: SCANNED ─────────────────────────────────────────────────── */}
        {step === 'scanned' && (
          <div>
            {/* Result summary */}
            <div style={{
              backgroundColor: matched.length > 0 ? '#F0FDF4' : '#FFFBEB',
              border: `2px solid ${matched.length > 0 ? '#86EFAC' : '#FCD34D'}`,
              borderRadius: '16px',
              padding: '20px',
              marginBottom: '20px',
            }}>
              {matched.length > 0 ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
                    <CheckCircle2 size={28} color="#16A34A" />
                    <div>
                      <p style={{ fontSize: '17px', fontWeight: 900, color: '#15803D' }}>
                        {matched.length} file RAW siap didownload!
                      </p>
                      <p style={{ fontSize: '13px', color: '#4B5563', marginTop: '2px' }}>
                        Total ukuran: <b>{formatBytes(totalBytes)}</b>
                      </p>
                    </div>
                  </div>

                  {/* File list preview (first 5) */}
                  <div style={{
                    backgroundColor: 'rgba(255,255,255,0.7)',
                    borderRadius: '10px',
                    padding: '10px 12px',
                    maxHeight: '120px',
                    overflowY: 'auto',
                  }}>
                    {matched.slice(0, 8).map((m) => (
                      <p key={m.relativePath} style={{ fontSize: '12px', color: '#374151', lineHeight: 1.7 }}>
                        📷 {m.name} <span style={{ color: '#6B7280' }}>({(m.size / 1024 / 1024).toFixed(1)} MB)</span>
                      </p>
                    ))}
                    {matched.length > 8 && (
                      <p style={{ fontSize: '12px', color: '#2563EB', fontWeight: 700 }}>
                        +{matched.length - 8} file lainnya...
                      </p>
                    )}
                  </div>

                  {missing.length > 0 && (
                    <div style={{
                      backgroundColor: '#FFFBEB',
                      border: '1px solid #FDE68A',
                      borderRadius: '10px',
                      padding: '10px 12px',
                      marginTop: '10px',
                    }}>
                      <p style={{ fontSize: '12px', color: '#92400E', fontWeight: 700, marginBottom: '4px' }}>
                        ⚠️ {missing.length} foto tidak ditemukan di folder ini:
                      </p>
                      <p style={{ fontSize: '11.5px', color: '#78350F' }}>
                        {missing.slice(0, 4).join(', ')}{missing.length > 4 ? ` ...+${missing.length - 4} lainnya` : ''}
                      </p>
                      <p style={{ fontSize: '11px', color: '#B45309', marginTop: '4px' }}>
                        Kemungkinan ada di subfolder lain. Coba pilih folder induk yang lebih luas.
                      </p>
                    </div>
                  )}
                  {duplicateWarnings.length > 0 && (
                    <div style={{
                      backgroundColor: '#EFF6FF',
                      border: '1px solid #BFDBFE',
                      borderRadius: '10px',
                      padding: '10px 12px',
                      marginTop: '10px',
                      fontSize: '11.5px',
                      color: '#1E40AF',
                      lineHeight: 1.5,
                    }}>
                      ⚠️ {duplicateWarnings.length} nomor cocok dengan file bernama sama di subfolder berbeda — semuanya tetap disalin dengan prefix nama folder agar tidak saling menimpa.
                    </div>
                  )}
                </>
              ) : (
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                  <AlertCircle size={24} color="#D97706" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <p style={{ fontSize: '15px', fontWeight: 800, color: '#92400E', marginBottom: '6px' }}>
                      File RAW tidak ditemukan di folder ini
                    </p>
                    <p style={{ fontSize: '13px', color: '#6B7280', lineHeight: 1.6 }}>
                      Pastikan kamu memilih folder yang berisi file <b>.CR3 / .CR2 / .ARW / .NEF / .DNG / .RAF</b> dll, bukan folder JPG.<br />
                      Kalau foto ada di subfolder kamera (<b>100CANON</b>, <b>DCIM</b>), coba pilih folder induknya.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* CTA Buttons */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {matched.length > 0 && supported && (
                <button
                  type="button"
                  onClick={handleDirectCopyToFolder}
                  style={{
                    width: '100%',
                    height: '58px',
                    borderRadius: '16px',
                    background: 'linear-gradient(135deg, #15803D 0%, #16A34A 100%)',
                    color: '#FFFFFF',
                    fontSize: '16px',
                    fontWeight: 900,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '10px',
                    boxShadow: '0 6px 20px rgba(22, 163, 74, 0.35)',
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  <FolderOutput size={22} /> Salin Langsung {matched.length} RAW ke Folder (Hemat RAM)
                </button>
              )}
              {matched.length > 0 && (
                <button
                  type="button"
                  onClick={handleDownloadZip}
                  style={{
                    width: '100%',
                    height: supported ? '46px' : '58px',
                    borderRadius: '14px',
                    background: supported ? 'var(--surface)' : 'linear-gradient(135deg, #15803D 0%, #16A34A 100%)',
                    color: supported ? 'var(--text)' : '#FFFFFF',
                    fontSize: supported ? '14px' : '16px',
                    fontWeight: supported ? 700 : 900,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '10px',
                    border: supported ? '1.5px solid var(--border)' : 'none',
                    cursor: 'pointer',
                  }}
                >
                  <FileArchive size={20} /> Unduh sebagai .ZIP ({formatBytes(totalBytes)})
                </button>
              )}
              {matched.length > 0 && (
                <button
                  type="button"
                  onClick={handleCopyLightroomFilter}
                  style={{
                    width: '100%',
                    height: '44px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--text)',
                    fontSize: '13.5px',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    border: '1.5px solid var(--border)',
                    cursor: 'pointer',
                  }}
                >
                  {copiedLrFilter ? <Check size={16} color="#16A34A" /> : <Copy size={16} />}
                  {copiedLrFilter ? 'Filter Lightroom Tersalin!' : 'Salin Filter Lightroom (1 Baris)'}
                </button>
              )}
              <button
                type="button"
                onClick={resetState}
                style={{
                  width: '100%',
                  height: '44px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--text-secondary)',
                  fontSize: '13.5px',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  border: '1.5px solid var(--border)',
                  cursor: 'pointer',
                }}
              >
                <FolderOpen size={16} /> Pilih Folder Lain
              </button>
            </div>
          </div>
        )}

        {/* ─── STEP: ZIPPING ─────────────────────────────────────────────────── */}
        {step === 'zipping' && (
          <div style={{ textAlign: 'center', padding: '24px 20px' }}>
            <div style={{
              width: '64px', height: '64px', borderRadius: '50%',
              backgroundColor: '#F0FDF4', display: 'flex', alignItems: 'center',
              justifyContent: 'center', margin: '0 auto 16px',
            }}>
              <Loader2 size={36} color="#16A34A" className="animate-spin" />
            </div>
            <p style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text)', marginBottom: '6px' }}>
              {transferMode === 'direct' ? 'Menyalin file RAW ke folder baru...' : 'Membuat file ZIP...'}
            </p>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '20px' }}>
              {progress?.statusText || 'Jangan tutup jendela ini ya!'}
            </p>
            {progress && progress.total > 0 && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Progres</span>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#16A34A' }}>
                    {progressPct}%
                  </span>
                </div>
                <div style={{ width: '100%', height: '10px', borderRadius: '9999px', backgroundColor: 'var(--border)', overflow: 'hidden' }}>
                  <div style={{
                    width: `${progressPct}%`, height: '100%',
                    background: 'linear-gradient(90deg, #16A34A, #22C55E)',
                    borderRadius: '9999px',
                    transition: 'width 0.3s ease',
                  }} />
                </div>
                <p style={{ fontSize: '12px', color: 'var(--text-tertiary)', marginTop: '8px' }}>
                  {progress.current} / {progress.total} {transferMode === 'direct' ? 'file disalin' : 'file dikemas'}
                </p>
              </>
            )}
          </div>
        )}

        {/* ─── STEP: DONE ────────────────────────────────────────────────────── */}
        {step === 'done' && (
          <div style={{ textAlign: 'center', padding: '24px 16px' }}>
            {(() => {
              const hasPartialIssue = copyErrors.length > 0 || unverifiedFiles.length > 0;
              return (
                <>
                  <div style={{
                    width: '76px', height: '76px', borderRadius: '50%',
                    background: hasPartialIssue
                      ? 'linear-gradient(135deg, #FEF3C7, #FDE68A)'
                      : 'linear-gradient(135deg, #DCFCE7, #BBF7D0)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    margin: '0 auto 16px',
                    boxShadow: hasPartialIssue
                      ? '0 8px 24px rgba(217, 119, 6, 0.2)'
                      : '0 8px 24px rgba(22, 163, 74, 0.25)',
                  }}>
                    {hasPartialIssue ? (
                      <AlertCircle size={38} color="#B45309" />
                    ) : transferMode === 'direct' ? (
                      <CheckCircle2 size={38} color="#16A34A" />
                    ) : (
                      <Download size={38} color="#16A34A" />
                    )}
                  </div>
                  <p style={{ fontSize: '19px', fontWeight: 900, color: hasPartialIssue ? '#92400E' : '#15803D', marginBottom: '8px' }}>
                    {hasPartialIssue
                      ? 'Salin Selesai dengan Peringatan'
                      : transferMode === 'direct'
                        ? 'Semua File RAW Tersalin!'
                        : 'ZIP berhasil didownload!'}
                  </p>
                  <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', marginBottom: '10px', lineHeight: 1.6 }}>
                    {transferMode === 'direct' ? (
                      <>
                        <b>{copiedCount} dari {matched.length} file RAW</b> disalin ke folder baru <b>{destFolderName}</b>. File asli Anda tetap utuh.
                      </>
                    ) : (
                      <>
                        File <b>RAW_Pilihan_{(clientName || 'Klien').replace(/[^a-zA-Z0-9_-]/g, '_')}</b> sudah tersimpan di folder <b>Downloads</b> kamu.
                      </>
                    )}
                  </p>
                  {transferMode === 'direct' && verifiedCount > 0 && !hasPartialIssue && (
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
                      <ShieldCheck size={14} /> {verifiedCount}/{matched.length} file terverifikasi utuh (ukuran cocok)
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
                      <p style={{ fontWeight: 700, margin: '0 0 6px' }}>File yang gagal / perlu dicek ulang:</p>
                      <ul style={{ margin: 0, paddingLeft: '18px' }}>
                        {[...copyErrors, ...unverifiedFiles].slice(0, 10).map((err, i) => (
                          <li key={i}>{err}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              );
            })()}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {matched.length > 0 && (
                <button
                  type="button"
                  onClick={handleCopyLightroomFilter}
                  style={{
                    width: '100%',
                    height: '44px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--text)',
                    fontSize: '13.5px',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    border: '1.5px solid var(--border)',
                    cursor: 'pointer',
                  }}
                >
                  {copiedLrFilter ? <Check size={16} color="#16A34A" /> : <Copy size={16} />}
                  {copiedLrFilter ? 'Filter Lightroom Tersalin!' : 'Salin Filter Lightroom (1 Baris)'}
                </button>
              )}
              <button
                type="button"
                onClick={resetState}
                className="pill-btn pill-btn-secondary"
                style={{ width: '100%', height: '46px', fontSize: '14px' }}
              >
                Proses Klien Lain
              </button>
              <button
                onClick={onClose}
                className="pill-btn pill-btn-ghost"
                style={{ width: '100%', height: '40px', fontSize: '13px' }}
              >
                Tutup
              </button>
            </div>
          </div>
        )}

        {/* ─── STEP: ERROR ───────────────────────────────────────────────────── */}
        {step === 'error' && errorMsg && (
          <div style={{ marginBottom: '16px' }}>
            <div style={{
              padding: '16px 18px',
              borderRadius: '14px',
              backgroundColor: '#FFF0F0',
              border: '1.5px solid #FECACA',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '12px',
              marginBottom: '16px',
            }}>
              <AlertCircle size={22} color="#DC2626" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <p style={{ fontSize: '14px', fontWeight: 700, color: '#991B1B', marginBottom: '4px' }}>
                  Terjadi Kesalahan
                </p>
                <p style={{ fontSize: '13px', color: '#991B1B', lineHeight: 1.5 }}>{errorMsg}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={resetState}
              style={{
                width: '100%', height: '48px', borderRadius: '12px',
                backgroundColor: '#2563EB', color: '#FFFFFF',
                fontSize: '14px', fontWeight: 700,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                gap: '8px', border: 'none', cursor: 'pointer',
              }}
            >
              <FolderOpen size={18} /> Coba Lagi
            </button>
          </div>
        )}

      </div>
    </Modal>
  );
};
