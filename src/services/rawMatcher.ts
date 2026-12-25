import JSZip from 'jszip';
import type { MatchingResult } from '../types';

export const RAW_EXTENSIONS = [
  'cr2', 'cr3', 'crw', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'raf', 'orf',
  'rw2', 'pef', 'dng', 'srw', 'x3f', '3fr', 'fff', 'iiq', 'mos', 'rwl',
  'erf', 'kdc', 'dcr', 'mrw', 'mef',
];

export const JPG_EXTENSIONS = ['jpg', 'jpeg'];

export type RawTargetTypes = 'raw' | 'jpg' | 'both';

export const isFileSystemAccessSupported = (): boolean => {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
};

// Extracts the base filename without extension: "IMG_4821.JPG" -> "img_4821"
export const getBaseName = (filename: string): string => {
  const dotIndex = filename.lastIndexOf('.');
  if (dotIndex <= 0) return filename.toLowerCase();
  return filename.substring(0, dotIndex).toLowerCase();
};

// Extract trailing numeric sequence from a filename base: "img_04821" -> "04821"
const extractTrailingDigits = (base: string): string => {
  const m = base.match(/(\d+)$/);
  return m ? m[1] : '';
};

const stripLeadingZeros = (digits: string): string => digits.replace(/^0+(?=\d)/, '');

export interface CopyProgress {
  current: number;
  total: number;
  currentFileName: string;
  statusText: string;
  phase: 'scan' | 'copy' | 'zip' | 'done';
}

export interface MatchedFile {
  file: File;
  name: string;
  relativePath: string;
  folderLabel: string;
  size: number;
  extension: string;
  isRaw: boolean;
  matchedByToken: string;
}

export interface ScanResult {
  matched: MatchedFile[];
  missing: string[];
  duplicateWarnings: string[];
  totalScannedFiles: number;
  totalBytes: number;
}

export interface ParsedPhotoList {
  tokens: string[];
  duplicatesRemoved: number;
  rangesExpanded: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// SMART WHATSAPP / CHAT TEXT PARSER
// Extracts photo names & numbers from messy WA chats, numbered lists, CSV, etc.
// ─────────────────────────────────────────────────────────────────────────────
export const parsePhotoListFromText = (rawText: string): ParsedPhotoList => {
  if (!rawText || !rawText.trim()) {
    return { tokens: [], duplicatesRemoved: 0, rangesExpanded: 0 };
  }

  let cleaned = rawText;

  // 1. Remove WhatsApp export timestamps like "[14.32, 25/12/2026] Nama:" or "25/12/26 14:32 -"
  cleaned = cleaned.replace(/\[[^\]]*\d{1,2}[.:]\d{2}[^\]]*\][^:\n]*:/g, '\n');
  cleaned = cleaned.replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, ' ');
  cleaned = cleaned.replace(/\b\d{4}[/-]\d{1,2}[/-]\d{1,2}\b/g, ' ');
  cleaned = cleaned.replace(/\b\d{1,2}[:.]\d{2}(?::\d{2})?\s*(?:am|pm|wib|wita|wit)?\b/gi, ' ');

  // 2. Remove phone numbers (08xxxx / +628xxxx / 628xxxx with 9+ digits)
  cleaned = cleaned.replace(/(?:\+?62|0)8\d[\d\s-]{7,14}\b/g, ' ');

  // 3. Remove numbered list prefixes at line starts ("1. ", "2) ", "15 - ")
  cleaned = cleaned.replace(/(^|\n)\s*\d{1,3}\s*[.)]\s+/g, '$1');

  const rawTokens: string[] = [];
  let rangesExpanded = 0;

  // 4. Expand numeric ranges like "IMG_4821-IMG_4825", "IMG_4821-4825", or "4821-4825"
  // Cap expansion to max 200 items per range to avoid freezing on accidental large ranges
  cleaned = cleaned.replace(
    /\b([A-Za-z_]*?)(\d{3,6})\s*(?:-|–|—|s\/d|sd|sampai|to)\s*(?:[A-Za-z_]*?)(\d{3,6})\b/gi,
    (fullMatch, prefix: string, startStr: string, endStr: string) => {
      const startNum = parseInt(startStr, 10);
      const endNum = parseInt(endStr, 10);
      if (isNaN(startNum) || isNaN(endNum) || endNum < startNum || endNum - startNum > 200) {
        return fullMatch;
      }
      const padLen = startStr.length;
      for (let n = startNum; n <= endNum; n++) {
        rawTokens.push(`${prefix}${String(n).padStart(padLen, '0')}`);
      }
      rangesExpanded++;
      return ' ';
    },
  );

  // 5. Extract explicit filenames with photo extensions (e.g., "IMG_4821.JPG", "DSC 0012.ARW")
  const allExts = [...RAW_EXTENSIONS, ...JPG_EXTENSIONS, 'png', 'webp', 'heic'].join('|');
  const fileWithExtRegex = new RegExp(`([A-Za-z0-9_][A-Za-z0-9_\\-]{1,60}\\.(?:${allExts}))\\b`, 'gi');
  cleaned = cleaned.replace(fileWithExtRegex, (m) => {
    rawTokens.push(m.trim());
    return ' ';
  });

  // 6. Extract camera-style prefixed IDs without extension (e.g., IMG_4821, _MG_0123, DSC09122, DSCF4410, R5A_1102)
  cleaned = cleaned.replace(/\b([A-Za-z_]{1,8}[_-]?\d{3,6})\b/g, (m) => {
    // Skip obvious non-photo tokens like "px100" or year "2026"
    if (/^(?:19|20)\d{2}$/.test(m)) return m;
    rawTokens.push(m.trim());
    return ' ';
  });

  // 7. Extract standalone 3–6 digit photo numbers (e.g., "4821", "0912") — skip years 2020-2035 unless padded
  cleaned.replace(/\b(\d{3,6})\b/g, (m) => {
    const num = parseInt(m, 10);
    if (m.length === 4 && num >= 2020 && num <= 2035) {
      return m; // likely a year in chat text
    }
    rawTokens.push(m.trim());
    return ' ';
  });

  // 8. Deduplicate preserving original order (case-insensitive)
  const seen = new Set<string>();
  const tokens: string[] = [];
  let duplicatesRemoved = 0;

  for (const t of rawTokens) {
    const norm = t.toLowerCase();
    if (seen.has(norm)) {
      duplicatesRemoved++;
    } else {
      seen.add(norm);
      tokens.push(t);
    }
  }

  return { tokens, duplicatesRemoved, rangesExpanded };
};

// ─────────────────────────────────────────────────────────────────────────────
// DUPLICATE-SAFE FILE INDEXING (preserves relative paths across subfolders)
// ─────────────────────────────────────────────────────────────────────────────

interface IndexedFile {
  file: File;
  name: string;
  lowerName: string;
  baseName: string;
  trailingDigits: string;
  trimmedDigits: string;
  extension: string;
  isRaw: boolean;
  isJpg: boolean;
  relativePath: string;
  folderLabel: string;
}

const buildIndexedFile = (file: File, relativePath: string): IndexedFile => {
  const lowerName = file.name.toLowerCase();
  const ext = (lowerName.split('.').pop() || '').toLowerCase();
  const baseName = getBaseName(lowerName);
  const trailingDigits = extractTrailingDigits(baseName);
  const parts = relativePath.split('/').filter(Boolean);
  const folderLabel = parts.length > 1 ? parts[parts.length - 2] : '';

  return {
    file,
    name: file.name,
    lowerName,
    baseName,
    trailingDigits,
    trimmedDigits: trailingDigits ? stripLeadingZeros(trailingDigits) : '',
    extension: ext,
    isRaw: RAW_EXTENSIONS.includes(ext),
    isJpg: JPG_EXTENSIONS.includes(ext),
    relativePath,
    folderLabel,
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// CHROME / EDGE: File System Access API (recursive up to 5 subfolder levels)
// ─────────────────────────────────────────────────────────────────────────────

export const scanFolderChrome = async (
  selectedTokens: string[],
  targetTypes: RawTargetTypes,
  onProgress?: (p: CopyProgress) => void,
  options?: { allowNumberSuffixMatch?: boolean; maxDepth?: number },
): Promise<ScanResult> => {
  if (!isFileSystemAccessSupported()) {
    throw new Error('Browser belum mendukung. Buka di Google Chrome atau Microsoft Edge di laptop ya!');
  }

  // @ts-expect-error showDirectoryPicker is available in Chrome/Edge
  const dirHandle = await window.showDirectoryPicker({ mode: 'read', id: 'tandain_raw_scan' });

  onProgress?.({
    current: 0,
    total: selectedTokens.length,
    currentFileName: '',
    statusText: 'Memindai isi folder & subfolder...',
    phase: 'scan',
  });

  const indexed: IndexedFile[] = [];
  const maxDepth = options?.maxDepth ?? 5;

  async function indexDir(handle: FileSystemDirectoryHandle, prefix: string, depth: number) {
    for await (const [, entry] of (handle as any).entries()) {
      if (entry.kind === 'file') {
        const f: File = await entry.getFile();
        const rel = prefix ? `${prefix}/${f.name}` : f.name;
        indexed.push(buildIndexedFile(f, rel));
      } else if (entry.kind === 'directory' && depth < maxDepth) {
        const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
        await indexDir(entry, nextPrefix, depth + 1);
      }
    }
  }

  await indexDir(dirHandle, '', 0);

  onProgress?.({
    current: 0,
    total: selectedTokens.length,
    currentFileName: '',
    statusText: `Ditemukan ${indexed.length} file. Mencocokkan ${selectedTokens.length} target...`,
    phase: 'scan',
  });

  return matchFilesFromIndex(indexed, selectedTokens, targetTypes, onProgress, options?.allowNumberSuffixMatch ?? false);
};

// ─────────────────────────────────────────────────────────────────────────────
// SAFARI / FIREFOX: <input webkitdirectory>
// ─────────────────────────────────────────────────────────────────────────────

export interface SafariMatchingResult extends ScanResult {
  totalTarget: number;
  matchedNames: string[];
}

export const matchLocalFilesFromList = (
  fileList: FileList | File[],
  selectedTokens: string[],
  targetTypes: RawTargetTypes,
  options?: { allowNumberSuffixMatch?: boolean },
): SafariMatchingResult => {
  const indexed: IndexedFile[] = Array.from(fileList).map((f) => {
    const rel = (f as any).webkitRelativePath || f.name;
    return buildIndexedFile(f, rel);
  });

  const result = matchFilesFromIndex(
    indexed,
    selectedTokens,
    targetTypes,
    undefined,
    options?.allowNumberSuffixMatch ?? false,
  );

  return {
    ...result,
    totalTarget: selectedTokens.length,
    matchedNames: result.matched.map((m) => m.name),
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// SHARED CORE MATCHER (exact base match + optional smart numeric suffix match)
// ─────────────────────────────────────────────────────────────────────────────

function matchFilesFromIndex(
  indexed: IndexedFile[],
  selectedTokens: string[],
  targetTypes: RawTargetTypes,
  onProgress?: (p: CopyProgress) => void,
  allowNumberSuffixMatch = false,
): ScanResult {
  // Filter eligible files once up front for speed on 5,000+ file folders
  const eligible = indexed.filter((item) => {
    if (targetTypes === 'raw') return item.isRaw;
    if (targetTypes === 'jpg') return item.isJpg;
    return item.isRaw || item.isJpg;
  });

  // Build fast lookup maps (baseName -> IndexedFile[], trailingDigits -> IndexedFile[])
  const byBase = new Map<string, IndexedFile[]>();
  const byExactDigits = new Map<string, IndexedFile[]>();
  const byTrimmedDigits = new Map<string, IndexedFile[]>();

  for (const item of eligible) {
    const arr = byBase.get(item.baseName);
    if (arr) arr.push(item);
    else byBase.set(item.baseName, [item]);

    if (item.trailingDigits) {
      const dArr = byExactDigits.get(item.trailingDigits);
      if (dArr) dArr.push(item);
      else byExactDigits.set(item.trailingDigits, [item]);

      const tArr = byTrimmedDigits.get(item.trimmedDigits);
      if (tArr) tArr.push(item);
      else byTrimmedDigits.set(item.trimmedDigits, [item]);
    }
  }

  const matched: MatchedFile[] = [];
  const missing: string[] = [];
  const duplicateWarnings: string[] = [];
  const addedPaths = new Set<string>();
  let totalBytes = 0;

  const total = selectedTokens.length;

  for (let i = 0; i < total; i++) {
    const token = selectedTokens[i].trim();
    if (!token) continue;

    const base = getBaseName(token);
    let hits: IndexedFile[] = byBase.get(base) || [];

    // Fallback: smart number suffix match (e.g. "4821" matches "IMG_4821.CR3" or "DSC04821.ARW")
    if (hits.length === 0 && allowNumberSuffixMatch && /^\d{3,6}$/.test(base)) {
      hits = byExactDigits.get(base) || [];
      if (hits.length === 0) {
        const trimmed = stripLeadingZeros(base);
        hits = byTrimmedDigits.get(trimmed) || [];
      }
      if (hits.length === 0) {
        // Check suffix of trailing digits (e.g., "4821" matching "1004821" if length >= 4)
        if (base.length >= 4) {
          hits = eligible.filter((item) => item.trailingDigits.endsWith(base));
        }
      }
    }

    if (hits.length === 0) {
      missing.push(token);
      continue;
    }

    // Warn if multiple files with the SAME filename exist across different subfolders
    const uniqueNames = new Set(hits.map((h) => h.lowerName));
    if (hits.length > uniqueNames.size) {
      duplicateWarnings.push(
        `"${token}" cocok dengan ${hits.length} file bernama sama di subfolder berbeda (${hits.map((h) => h.relativePath).join(', ')}). Semua disalin dengan prefix folder agar tidak tertimpa.`,
      );
    }

    for (const h of hits) {
      if (addedPaths.has(h.relativePath)) continue;
      addedPaths.add(h.relativePath);
      matched.push({
        file: h.file,
        name: h.name,
        relativePath: h.relativePath,
        folderLabel: h.folderLabel,
        size: h.file.size,
        extension: h.extension,
        isRaw: h.isRaw,
        matchedByToken: token,
      });
      totalBytes += h.file.size;
    }

    onProgress?.({
      current: i + 1,
      total,
      currentFileName: hits[0].name,
      statusText: `Mencocokkan ${i + 1}/${total}...`,
      phase: 'scan',
    });
  }

  return {
    matched,
    missing,
    duplicateWarnings,
    totalScannedFiles: indexed.length,
    totalBytes,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// STREAMING COPY DIRECTLY TO FOLDER (Chrome / Edge — Anti-OOM for 60-500+ RAWs!)
// Uses file.stream().pipeTo(writable) so RAM stays flat even for 10+ GB batches.
// ─────────────────────────────────────────────────────────────────────────────

export interface DirectCopyResult {
  destFolderName: string;
  copiedCount: number;
  errors: string[];
}

const buildSafeTargetFileName = (item: MatchedFile, usedNamesInDir: Set<string>): string => {
  const lower = item.name.toLowerCase();
  if (!usedNamesInDir.has(lower)) {
    usedNamesInDir.add(lower);
    return item.name;
  }
  const safeFolder = (item.folderLabel || 'sub').replace(/[^a-zA-Z0-9_-]/g, '_');
  let candidate = `${safeFolder}__${item.name}`;
  let idx = 2;
  while (usedNamesInDir.has(candidate.toLowerCase())) {
    candidate = `${safeFolder}_${idx}__${item.name}`;
    idx++;
  }
  usedNamesInDir.add(candidate.toLowerCase());
  return candidate;
};

export const copyMatchedToFolderStream = async (
  matched: MatchedFile[],
  folderLabel: string,
  options?: { splitByFormat?: boolean },
  onProgress?: (progress: CopyProgress) => void,
): Promise<DirectCopyResult> => {
  if (!isFileSystemAccessSupported()) {
    throw new Error('Salin langsung ke folder hanya didukung di Google Chrome atau Microsoft Edge desktop.');
  }

  // @ts-expect-error showDirectoryPicker available in Chrome/Edge
  const destRootHandle = await window.showDirectoryPicker({ mode: 'readwrite', id: 'tandain_dest_folder' });

  const cleanLabel = (folderLabel || 'Pilihan').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  const nowStr = new Date().toISOString().split('T')[0];
  const destFolderName = `TANDAIN_${cleanLabel}_${nowStr}`;
  const destDirHandle = await (destRootHandle as any).getDirectoryHandle(destFolderName, { create: true });

  let rawSubDir: any = null;
  let jpgSubDir: any = null;
  if (options?.splitByFormat) {
    const hasRaw = matched.some((m) => m.isRaw);
    const hasJpg = matched.some((m) => !m.isRaw);
    if (hasRaw) rawSubDir = await destDirHandle.getDirectoryHandle('RAW', { create: true });
    if (hasJpg) jpgSubDir = await destDirHandle.getDirectoryHandle('JPG', { create: true });
  }

  const usedRoot = new Set<string>();
  const usedRaw = new Set<string>();
  const usedJpg = new Set<string>();
  const errors: string[] = [];
  let copiedCount = 0;

  for (let i = 0; i < matched.length; i++) {
    const item = matched[i];
    onProgress?.({
      current: i + 1,
      total: matched.length,
      currentFileName: item.name,
      statusText: `Menyalin ${i + 1}/${matched.length}: ${item.name}`,
      phase: 'copy',
    });

    try {
      const targetDir = options?.splitByFormat
        ? item.isRaw
          ? rawSubDir
          : jpgSubDir
        : destDirHandle;
      const usedSet = options?.splitByFormat ? (item.isRaw ? usedRaw : usedJpg) : usedRoot;
      const outName = buildSafeTargetFileName(item, usedSet);

      const newHandle = await targetDir.getFileHandle(outName, { create: true });
      const writable = await newHandle.createWritable();

      if (typeof item.file.stream === 'function') {
        await item.file.stream().pipeTo(writable);
      } else {
        await writable.write(await item.file.arrayBuffer());
        await writable.close();
      }
      copiedCount++;
    } catch (err: any) {
      errors.push(`Gagal menyalin ${item.relativePath}: ${err?.message || err}`);
    }
  }

  onProgress?.({
    current: matched.length,
    total: matched.length,
    currentFileName: destFolderName,
    statusText: `Selesai! ${copiedCount} file disalin ke folder ${destFolderName}.`,
    phase: 'done',
  });

  return { destFolderName, copiedCount, errors };
};

// ─────────────────────────────────────────────────────────────────────────────
// DOWNLOAD AS ZIP (recommended for small batches < 500 MB or Safari fallback)
// ─────────────────────────────────────────────────────────────────────────────

export const downloadMatchedAsZip = async (
  matched: MatchedFile[],
  clientName: string,
  onProgress?: (p: CopyProgress) => void,
): Promise<void> => {
  const zip = new JSZip();
  const total = matched.length;
  const usedNames = new Set<string>();

  for (let i = 0; i < total; i++) {
    const item = matched[i];
    onProgress?.({
      current: i + 1,
      total,
      currentFileName: item.name,
      statusText: `Menyiapkan file ${i + 1}/${total}...`,
      phase: 'zip',
    });
    const outName = buildSafeTargetFileName(item, usedNames);
    const arrayBuf = await item.file.arrayBuffer();
    zip.file(outName, arrayBuf);
  }

  onProgress?.({ current: total, total, currentFileName: '', statusText: 'Membuat file ZIP...', phase: 'zip' });

  const content = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  const cleanClient = (clientName || 'Klien').replace(/[^a-zA-Z0-9_-]/g, '_');
  const nowStr = new Date().toISOString().split('T')[0];
  const filename = `RAW_Pilihan_${cleanClient}_${nowStr}.zip`;

  const url = URL.createObjectURL(content);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);

  onProgress?.({ current: total, total, currentFileName: filename, statusText: 'ZIP berhasil diunduh!', phase: 'done' });
};

// ─────────────────────────────────────────────────────────────────────────────
// Legacy Chrome copy-to-disk wrapper (kept for backward compatibility)
// ─────────────────────────────────────────────────────────────────────────────

export const matchAndCopyLocalFiles = async (
  selectedFileNames: string[],
  targetTypes: RawTargetTypes,
  clientFolderName: string,
  onProgress?: (progress: CopyProgress) => void,
): Promise<MatchingResult> => {
  const scan = await scanFolderChrome(selectedFileNames, targetTypes, onProgress);

  if (scan.matched.length === 0) {
    return { totalTarget: selectedFileNames.length, matched: [], missing: scan.missing, copiedCount: 0, errors: [] };
  }

  const copyRes = await copyMatchedToFolderStream(scan.matched, clientFolderName, undefined, onProgress);

  return {
    totalTarget: selectedFileNames.length,
    matched: scan.matched.map((m) => m.name),
    missing: scan.missing,
    copiedCount: copyRes.copiedCount,
    errors: copyRes.errors,
  };
};
