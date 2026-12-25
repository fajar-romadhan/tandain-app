import React, { useState, useMemo, useRef } from 'react';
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
} from 'lucide-react';
import { Modal } from '../Modal';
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
import { formatAsTxtList, downloadBlobFile } from '../../services/exportList';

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

  const [step, setStep] = useState<Step>('input');
  const [progress, setProgress] = useState<CopyProgress | null>(null);
  const [matched, setMatched] = useState<MatchedFile[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [duplicateWarnings, setDuplicateWarnings] = useState<string[]>([]);
  const [totalScannedFiles, setTotalScannedFiles] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [doneSummary, setDoneSummary] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedList, setCopiedList] = useState(false);
  const safariInputRef = useRef<HTMLInputElement | null>(null);

  const supported = isFileSystemAccessSupported();

  const parsed = useMemo(() => parsePhotoListFromText(rawText), [rawText]);

  const resetResults = () => {
    setStep('input');
    setProgress(null);
    setMatched([]);
    setMissing([]);
    setDuplicateWarnings([]);
    setTotalScannedFiles(0);
    setTotalBytes(0);
    setDoneSummary('');
    setErrorMsg(null);
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setRawText(text);
    } catch {
      // Clipboard blocked by browser; user can paste manually with Ctrl/Cmd+V
    }
  };

  const handleScanChrome = async () => {
    if (parsed.tokens.length === 0) return;
    setStep('scanning');
    setErrorMsg(null);
    try {
      const res = await scanFolderChrome(parsed.tokens, targetTypes, setProgress, {
        allowNumberSuffixMatch: allowSuffixMatch,
        maxDepth: 5,
      });
      setMatched(res.matched);
      setMissing(res.missing);
      setDuplicateWarnings(res.duplicateWarnings);
      setTotalScannedFiles(res.totalScannedFiles);
      setTotalBytes(res.totalBytes);
      setStep('scanned');
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setStep('input');
      } else {
        setErrorMsg(err?.message || 'Gagal memindai folder sumber.');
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
      setTotalScannedFiles(res.totalScannedFiles);
      setTotalBytes(res.totalBytes);
      setStep('scanned');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal membaca folder lokal.');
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
      const warnText = res.errors.length > 0 ? ` (${res.errors.length} file gagal disalin)` : '';
      setDoneSummary(`${res.copiedCount} file berhasil disalin langsung ke folder "${res.destFolderName}"${warnText}. File asli tetap aman.`);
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
      setDoneSummary(`${matched.length} file (${formatBytes(totalBytes)}) berhasil dikemas & diunduh sebagai file .ZIP.`);
      setStep('done');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal membuat arsip ZIP (kemungkinan RAM browser penuh untuk ukuran file besar).');
      setStep('error');
    }
  };

  const handleCopyMatchedNames = () => {
    const names = matched.length > 0 ? matched.map((m) => m.name) : parsed.tokens;
    navigator.clipboard.writeText(names.join('\n'));
    setCopiedList(true);
    setTimeout(() => setCopiedList(false), 2000);
  };

  const handleExportTxt = () => {
    const names = matched.length > 0 ? matched.map((m) => m.name) : parsed.tokens;
    const content = formatAsTxtList(names);
    const label = (folderLabel.trim() || 'pilihan_wa').replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadBlobFile(content, `daftar_foto_${label}.txt`, 'text/plain;charset=utf-8');
  };

  const isLargeBatchForZip = totalBytes > 500 * 1024 * 1024;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        resetResults();
        onClose();
      }}
      title="Sortir & Salin RAW dari Teks WA (Gratis · 0-Install)"
      maxWidth="640px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Top info banner */}
        <div
          style={{
            padding: '12px 14px',
            borderRadius: '14px',
            backgroundColor: '#F5F5F7',
            border: '1px solid var(--border-light)',
            fontSize: '12.5px',
            color: 'var(--text-secondary)',
            lineHeight: 1.55,
          }}
        >
          <strong style={{ color: 'var(--text)' }}>Tidak perlu login & tidak wajib pakai galeri Tandain.</strong>{' '}
          Tempel langsung daftar 60–100+ nomor foto dari chat WhatsApp klien, pilih folder RAW di laptop, lalu salin otomatis ke folder baru.{' '}
          <b>100% lokal di laptop</b> (file tidak pernah diunggah ke server).
        </div>

        {/* STEP 1: INPUT WA TEXT */}
        {step === 'input' && (
          <>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                <label style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text)' }}>
                  1. Tempel Daftar Nomor / Nama Foto dari WhatsApp
                </label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={handlePasteClipboard}
                    className="pill-btn pill-btn-ghost"
                    style={{ height: '36px', fontSize: '12px', padding: '0 12px', gap: '5px' }}
                  >
                    <ClipboardPaste size={13} /> Tempel
                  </button>
                  <button
                    type="button"
                    onClick={() => setRawText(SAMPLE_WA_TEXT)}
                    className="pill-btn pill-btn-ghost"
                    style={{ height: '36px', fontSize: '12px', padding: '0 12px' }}
                  >
                    Isi Contoh
                  </button>
                  {rawText && (
                    <button
                      type="button"
                      onClick={() => setRawText('')}
                      className="pill-btn pill-btn-ghost"
                      style={{ height: '36px', width: '36px', padding: 0, color: 'var(--heart)' }}
                      aria-label="Hapus teks"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                rows={5}
                placeholder={'Tempel langsung chat WA klien di sini...\nContoh:\n1. IMG_4821.JPG\n2. 4825, 4829, 4830-4835\n3. DSC09122 (yang candid)'}
                style={{
                  width: '100%',
                  padding: '12px 14px',
                  borderRadius: '14px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--bg)',
                  fontSize: '16px',
                  lineHeight: 1.5,
                  resize: 'vertical',
                  outline: 'none',
                  boxSizing: 'border-box',
                  fontFamily: 'inherit',
                }}
              />

              {/* Live Parsed Preview */}
              <div
                style={{
                  marginTop: '8px',
                  padding: '10px 12px',
                  borderRadius: '12px',
                  backgroundColor: parsed.tokens.length > 0 ? '#E8F5E9' : '#F9F9FB',
                  border: parsed.tokens.length > 0 ? '1px solid #C8E6C9' : '1px solid var(--border-light)',
                  fontSize: '12.5px',
                }}
              >
                {parsed.tokens.length > 0 ? (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', color: '#1B5E20', fontWeight: 700 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <CheckCircle2 size={15} /> {parsed.tokens.length} nomor/nama foto terdeteksi
                      </span>
                      <span style={{ fontSize: '11.5px', fontWeight: 500, color: '#2E7D32' }}>
                        {parsed.rangesExpanded > 0 ? `${parsed.rangesExpanded} rentang diurai · ` : ''}
                        {parsed.duplicatesRemoved > 0 ? `${parsed.duplicatesRemoved} duplikat dibuang` : 'Siap dipindai'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '8px' }}>
                      {parsed.tokens.slice(0, 14).map((tok) => (
                        <span
                          key={tok}
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            backgroundColor: '#FFFFFF',
                            color: '#1B5E20',
                            border: '1px solid #A5D6A7',
                            fontFamily: 'monospace',
                          }}
                        >
                          {tok}
                        </span>
                      ))}
                      {parsed.tokens.length > 14 && (
                        <span style={{ fontSize: '11px', color: '#2E7D32', fontWeight: 600, padding: '2px 6px' }}>
                          +{parsed.tokens.length - 14} lainnya
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <span style={{ color: 'var(--text-tertiary)' }}>
                    Mendukung nama file penuh (<code>IMG_4821.JPG</code>), 4 digit terakhir (<code>4821</code>), maupun rentang (<code>4821-4825</code>). Tanggal & jam chat WA diabaikan otomatis.
                  </span>
                )}
              </div>
            </div>

            {/* Options Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  2. Format File yang Diambil
                </label>
                <div style={{ display: 'flex', gap: '6px' }}>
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
                        height: '38px',
                        borderRadius: '10px',
                        fontSize: '12px',
                        fontWeight: 700,
                        border: targetTypes === opt.id ? '1.5px solid var(--accent)' : '1px solid var(--border)',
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

              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Nama Folder Hasil (Opsional)
                </label>
                <input
                  type="text"
                  value={folderLabel}
                  onChange={(e) => setFolderLabel(e.target.value)}
                  placeholder="Misal: Wedding_Rina"
                  style={{
                    width: '100%',
                    height: '38px',
                    padding: '0 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--bg)',
                    fontSize: '16px',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>

            {/* Smart Checkboxes */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={allowSuffixMatch}
                  onChange={(e) => setAllowSuffixMatch(e.target.checked)}
                  style={{ width: '16px', height: '16px' }}
                />
                <span>
                  Cocokkan <b>akhiran angka</b> (mis. teks <code>4821</code> otomatis cocok dengan <code>IMG_4821.CR3</code> / <code>DSC04821.ARW</code>)
                </span>
              </label>

              {targetTypes === 'both' && supported && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={splitByFormat}
                    onChange={(e) => setSplitByFormat(e.target.checked)}
                    style={{ width: '16px', height: '16px' }}
                  />
                  <span>
                    Pisahkan otomatis ke subfolder <code>RAW/</code> dan <code>JPG/</code> saat menyalin (Auto-Split)
                  </span>
                </label>
              )}
            </div>

            {/* Scan Trigger Button */}
            {supported ? (
              <button
                type="button"
                disabled={parsed.tokens.length === 0}
                onClick={handleScanChrome}
                className="pill-btn pill-btn-primary"
                style={{
                  width: '100%',
                  height: '48px',
                  fontSize: '15px',
                  fontWeight: 700,
                  justifyContent: 'center',
                  gap: '8px',
                  opacity: parsed.tokens.length === 0 ? 0.5 : 1,
                }}
              >
                <FolderOpen size={18} /> Pilih Folder Master di Laptop ({parsed.tokens.length} target)
              </button>
            ) : (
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
                  className="pill-btn pill-btn-primary"
                  style={{
                    width: '100%',
                    height: '48px',
                    fontSize: '15px',
                    fontWeight: 700,
                    justifyContent: 'center',
                    gap: '8px',
                    opacity: parsed.tokens.length === 0 ? 0.5 : 1,
                  }}
                >
                  <FolderOpen size={18} /> Pilih Folder Master ({parsed.tokens.length} target)
                </button>
                <p style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', marginTop: '6px', textAlign: 'center' }}>
                  Tip: Gunakan <b>Chrome atau Edge di laptop</b> untuk fitur salin langsung ke folder baru (lebih hemat RAM untuk 60–500+ RAW).
                </p>
              </div>
            )}
          </>
        )}

        {/* STEP 2: SCANNING / PROCESSING */}
        {(step === 'scanning' || step === 'processing') && (
          <div style={{ textAlign: 'center', padding: '28px 12px' }}>
            <Loader2 size={36} color="var(--accent)" className="animate-spin" style={{ margin: '0 auto 14px' }} />
            <h4 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '6px' }}>
              {step === 'scanning' ? 'Memindai & Mencocokkan File...' : 'Menyalin File Secara Lokal...'}
            </h4>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '12px' }}>
              {progress?.statusText || 'Mohon tunggu sebentar...'}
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

        {/* STEP 3: SCANNED RESULTS */}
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
                  Cocok: {matched.length} file ({formatBytes(totalBytes)}) dari {totalScannedFiles} file dipindai
                </span>
              </div>
              {missing.length > 0 && (
                <p style={{ fontSize: '12.5px', color: '#B25E00', marginTop: '8px', lineHeight: 1.5 }}>
                  <b>{missing.length} nomor tidak ditemukan:</b> {missing.slice(0, 12).join(', ')}
                  {missing.length > 12 ? `, +${missing.length - 12} lainnya` : ''}
                </p>
              )}
              {duplicateWarnings.length > 0 && (
                <p style={{ fontSize: '12px', color: '#8A4B08', marginTop: '8px', lineHeight: 1.5 }}>
                  ⚠️ Terdeteksi {duplicateWarnings.length} nomor dengan nama file kembar di subfolder berbeda — sistem akan menyalin semua dengan prefix nama subfolder agar tidak ada yang tertimpa.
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
                      height: '48px',
                      fontSize: '15px',
                      fontWeight: 700,
                      justifyContent: 'center',
                      gap: '8px',
                    }}
                  >
                    <FolderOutput size={18} /> Salin Langsung ke Folder Baru (Hemat RAM · Rekomendasi)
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
                  <FileArchive size={16} /> Unduh sebagai .ZIP ({formatBytes(totalBytes)})
                </button>

                {isLargeBatchForZip && (
                  <p style={{ fontSize: '12px', color: '#B25E00', margin: 0, lineHeight: 1.45 }}>
                    ⚠️ Total ukuran file melebihi 500 MB. Untuk 60–100+ RAW, sangat disarankan memakai tombol <b>Salin Langsung ke Folder Baru</b> di Chrome/Edge agar browser tidak kehabisan RAM.
                  </p>
                )}

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleCopyMatchedNames}
                    className="pill-btn pill-btn-ghost"
                    style={{ flex: 1, height: '38px', fontSize: '12.5px', justifyContent: 'center', gap: '6px' }}
                  >
                    {copiedList ? <Check size={14} color="#2E7D32" /> : <Copy size={14} />}
                    {copiedList ? 'Tersalin!' : 'Salin Nama File'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportTxt}
                    className="pill-btn pill-btn-ghost"
                    style={{ flex: 1, height: '38px', fontSize: '12.5px', justifyContent: 'center', gap: '6px' }}
                  >
                    <FileText size={14} /> Export .TXT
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
              ← Ubah Daftar / Pilih Folder Lain
            </button>
          </div>
        )}

        {/* STEP 4: DONE */}
        {step === 'done' && (
          <div style={{ textAlign: 'center', padding: '16px 8px' }}>
            <div
              style={{
                width: '60px',
                height: '60px',
                borderRadius: '50%',
                backgroundColor: '#E8F5E9',
                color: '#2E7D32',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 14px',
              }}
            >
              <CheckCircle2 size={32} />
            </div>
            <h4 style={{ fontSize: '18px', fontWeight: 800, marginBottom: '6px' }}>Sortir RAW Selesai!</h4>
            <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: '18px' }}>
              {doneSummary}
            </p>

            {/* Subtle PLG bridge to Tandain Gallery */}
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
                  <Sparkles size={15} /> Capek rekap chat WA manual begini?
                </p>
                <p style={{ fontSize: '12px', color: '#1E40AF', margin: '0 0 10px', lineHeight: 1.5 }}>
                  Untuk proyek berikutnya, buat link galeri Tandain dari folder Google Drive Anda — klien tinggal tap ❤️ di HP dan daftarnya langsung rapi!
                </p>
                <button
                  type="button"
                  onClick={() => {
                    resetResults();
                    onClose();
                    onCreateGallery();
                  }}
                  className="pill-btn pill-btn-primary"
                  style={{ height: '36px', fontSize: '12.5px', padding: '0 14px', gap: '6px' }}
                >
                  <HardDrive size={14} /> Buat Galeri Tandain Gratis
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={resetResults}
              className="pill-btn pill-btn-secondary"
              style={{ width: '100%', height: '42px', fontSize: '13.5px', justifyContent: 'center' }}
            >
              Sortir Daftar Lainnya
            </button>
          </div>
        )}

        {/* STEP 5: ERROR */}
        {step === 'error' && (
          <div style={{ textAlign: 'center', padding: '16px 8px' }}>
            <AlertCircle size={36} color="var(--heart)" style={{ margin: '0 auto 10px' }} />
            <h4 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '6px' }}>Proses Terhenti</h4>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px', lineHeight: 1.5 }}>
              {errorMsg || 'Terjadi kesalahan saat membaca atau menyalin file.'}
            </p>
            <button
              type="button"
              onClick={resetResults}
              className="pill-btn pill-btn-secondary"
              style={{ height: '40px', fontSize: '13px', padding: '0 18px' }}
            >
              Coba Lagi
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
};
