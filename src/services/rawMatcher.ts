import JSZip from 'jszip';
import type { MatchingResult } from '../types';

export const RAW_EXTENSIONS = [
  // Canon, Nikon, Sony, Fujifilm, Olympus/OM System, Panasonic/Lumix, Pentax, Leica
  'cr2', 'cr3', 'crw',
  'nef', 'nrw',
  'arw', 'srf', 'sr2',
  'raf',
  'orf', 'ori',
  'rw2', 'raw',
  'pef', 'dng',
  'rwl',
  // Medium format, Sigma, Samsung, GoPro, Apple ProRAW/DJI (.dng), legacy cinema/pro
  '3fr', 'fff', 'iiq', 'x3f', 'srw', 'gpr', 'ari',
  'mos', 'erf', 'kdc', 'dcr', 'mrw', 'mef', 'bay', 'cap', 'eip', 'mdc', 'mfw', 'rwz',
];

export const JPG_EXTENSIONS = ['jpg', 'jpeg', 'jpe', 'jfif', 'heic', 'heif', 'hif', 'png', 'tif', 'tiff', 'webp'];

export const CAMERA_EXT_BRAND_LABELS: Record<string, string> = {
  CR3: 'Canon',
  CR2: 'Canon',
  CRW: 'Canon',
  ARW: 'Sony',
  SRF: 'Sony',
  SR2: 'Sony',
  NEF: 'Nikon',
  NRW: 'Nikon',
  RAF: 'Fuji',
  RW2: 'Lumix',
  ORF: 'OM/Oly',
  ORI: 'OM/Oly',
  RWL: 'Leica',
  PEF: 'Pentax',
  DNG: 'DNG',
  '3FR': 'Hasselblad',
  FFF: 'Hasselblad',
  IIQ: 'PhaseOne',
  X3F: 'Sigma',
  SRW: 'Samsung',
  GPR: 'GoPro',
  HIF: 'HEIF',
  HEIC: 'HEIC',
  HEIF: 'HEIF',
};

export type RawTargetTypes = 'raw' | 'jpg' | 'both';

const SYSTEM_IGNORED_DIRS = new Set([
  '.trash',
  '.trashes',
  '.spotlight-v100',
  '.fseventsd',
  '__macosx',
  '$recycle.bin',
  'system volume information',
]);

const NON_PHOTO_PREFIX_WORDS = new Set([
  'jan', 'feb', 'mar', 'apr', 'mei', 'may', 'jun', 'jul', 'agu', 'ags', 'aug',
  'sep', 'sept', 'okt', 'oct', 'nov', 'des', 'dec',
  'iso', 'px', 'mb', 'gb', 'kb', 'mm', 'cm', 'km', 'rp', 'idr', 'wa', 'hp', 'no',
]);

export const isFileSystemAccessSupported = (): boolean => {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
};

// Extracts the base filename without extension: "IMG_4821.JPG" -> "img_4821"
export const getBaseName = (filename: string): string => {
  const trimmed = filename.trim();
  const dotIndex = trimmed.lastIndexOf('.');
  if (dotIndex <= 0) return trimmed.toLowerCase();
  const ext = trimmed.substring(dotIndex + 1).toLowerCase();
  if (/^[a-z0-9]{2,5}$/.test(ext)) {
    return trimmed.substring(0, dotIndex).toLowerCase();
  }
  return trimmed.toLowerCase();
};

// Normalize common copy/edit/export suffixes like "img_4821 (1)", "img_4821-edit",
// "IMG_4821-Enhanced-NR", "IMG_4821_preview", "IMG_4821_web", "IMG_4821_wm", "DSC04821-2"
const normalizeComparableBase = (base: string): string => {
  return base
    .toLowerCase()
    .replace(/\s*\(\d+\)\s*$/g, '')
    .replace(
      /(?:[_-](?:edit|edited|final|fix|copy|enhanced-nr|enhanced|denoised|denoise|nr|hdr|pano|preview|web|wm|watermark|small|lowres|proof))+$/gi,
      '',
    )
    // Lightroom/Capture One duplicate export suffix "-2" / "-3" after a 4+ digit photo number
    .replace(/(\d{4,})-(?:[1-9])$/, '$1')
    .trim();
};

// Canonicalize camera prefix variants across ALL major brands (sRGB <-> AdobeRGB & separator differences):
// - Canon: "_MG_" <-> "IMG_"
// - Sony & Nikon: "_DSC" <-> "DSC_" <-> "DSC0"
// - Fujifilm: "_DSF" <-> "DSCF" <-> "DSCF0"
// - Panasonic/Olympus/Leica AdobeRGB: "_1010123" <-> "P1010123" / "L1010123"
const canonicalizeCameraPrefix = (base: string): string[] => {
  const variants = new Set<string>([base]);
  const cleaned = normalizeComparableBase(base);
  variants.add(cleaned);

  // Canon sRGB <-> AdobeRGB
  if (cleaned.startsWith('_mg_')) variants.add('img_' + cleaned.slice(4));
  if (cleaned.startsWith('img_')) variants.add('_mg_' + cleaned.slice(4));

  // Sony & Nikon sRGB <-> AdobeRGB (DSC04821 <-> _DSC4821 <-> DSC_4821)
  if (/^_dsc\d+$/.test(cleaned)) {
    const num = cleaned.slice(4);
    variants.add('dsc_' + num);
    variants.add('dsc0' + num);
    variants.add('dsc' + num);
  }
  if (/^dsc_\d+$/.test(cleaned)) {
    const num = cleaned.slice(4);
    variants.add('dsc0' + num);
    variants.add('_dsc' + num);
  }
  if (/^dsc0\d+$/.test(cleaned)) {
    const num = cleaned.slice(4);
    variants.add('dsc_' + num);
    variants.add('_dsc' + num);
  }

  // Fujifilm sRGB <-> AdobeRGB (DSCF4821 <-> _DSF4821)
  if (/^_dsf\d+$/.test(cleaned)) {
    const num = cleaned.slice(4);
    variants.add('dscf' + num);
    variants.add('dscf0' + num);
  }
  if (/^dscf0\d+$/.test(cleaned)) {
    const num = cleaned.slice(5);
    variants.add('dscf' + num);
    variants.add('_dsf' + num);
  }
  if (/^dscf\d+$/.test(cleaned)) {
    const num = cleaned.slice(4);
    variants.add('dscf0' + num);
    variants.add('_dsf' + num);
  }

  // Panasonic Lumix / Olympus / Leica AdobeRGB ("_1010123" <-> "p1010123" / "l1010123")
  if (/^_[a-c0-9]\d{5,7}$/.test(cleaned)) {
    variants.add('p' + cleaned.slice(1));
    variants.add('l' + cleaned.slice(1));
  }
  if (/^[pl][a-c0-9]\d{5,7}$/.test(cleaned)) {
    variants.add('_' + cleaned.slice(1));
  }

  return Array.from(variants);
};

// Extract trailing numeric sequence from a filename base: "img_04821 (1)" -> "04821"
const extractTrailingDigits = (base: string): string => {
  const cleaned = normalizeComparableBase(base);
  const m = cleaned.match(/(\d+)$/);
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
  sameFileMergedTokens: Array<{ token: string; matchedFile: string }>;
  skippedDeepFolders: string[];
  unreadableFileCount: number;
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

  let cleaned = rawText.replace(/\r\n/g, '\n');

  // 1. Remove WhatsApp export timestamps like "[14.32, 25/12/2026] Nama:" or "25/12/26, 14:32 - Nama:"
  cleaned = cleaned.replace(/\[[^\]]*\d{1,2}[.:]\d{2}[^\]]*\][^:\n]*:/g, '\n');
  cleaned = cleaned.replace(/(^|\n)\d{1,2}[/-]\d{1,2}[/-]\d{2,4},?\s+\d{1,2}[.:]\d{2}(?:\s*(?:am|pm))?\s*-\s*[^:\n]*:/gi, '$1');

  // Remove standalone dates & times ONLY when not glued to a filename (avoid stripping 2026.05.12_IMG_4821.JPG)
  cleaned = cleaned.replace(/(^|[\s,(])(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})(?=[\s,).;]|$)/g, '$1 ');
  cleaned = cleaned.replace(/(^|[\s,(])(\d{4}[/-]\d{1,2}[/-]\d{1,2})(?=[\s,).;]|$)/g, '$1 ');
  cleaned = cleaned.replace(/(^|[\s,(])(\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm|wib|wita|wit)?)(?=[\s,).;]|$)/gi, '$1 ');
  cleaned = cleaned.replace(/(^|[\s,(])(\d{1,2}\.\d{2}\s*(?:am|pm|wib|wita|wit))(?=[\s,).;]|$)/gi, '$1 ');

  // Remove explicit date-context years ("25 Des 2026", "Januari 2025", "tahun 2026")
  // WITHOUT dropping real 4-digit photo numbers like 2024 or 2025 in a photo list!
  const monthPattern = '(?:jan(?:uari)?|feb(?:ruari)?|mar(?:et)?|apr(?:il)?|mei|may|jun(?:i)?|jul(?:i)?|agu(?:stus)?|ags|aug|sep(?:tember)?|okt(?:ober)?|oct|nov(?:ember)?|des(?:ember)?|dec)';
  cleaned = cleaned.replace(new RegExp(`\\b\\d{1,2}[ \\t]+${monthPattern}[ \\t]+(?:19|20)\\d{2}\\b`, 'gi'), ' ');
  cleaned = cleaned.replace(new RegExp(`\\b${monthPattern}[ \\t]+(?:19|20)\\d{2}\\b`, 'gi'), ' ');
  cleaned = cleaned.replace(/\b(?:tahun|thn|th\.?)[ \t]+(?:19|20)\d{2}\b/gi, ' ');

  // 2. Remove Indonesian phone numbers ONLY on the same line (never across \n!) and strictly 10-15 digits
  // Prevents destroying photo lists like "0812\n0815\n0820" or ranges like "0812 - 0815"
  cleaned = cleaned.replace(/(?:\+?62|0)8\d(?:[ \t-]?\d){8,13}\b/g, (match) => {
    const digitsOnly = match.replace(/\D/g, '');
    // Reject 8-digit range like "0812 - 0815" (only 8 digits total)
    if (digitsOnly.length < 10) return match;
    return ' ';
  });

  // 3. Remove numbered list prefixes at line starts carefully:
  //    - 1-2 digits ("1. ", "25) ") always treated as list index ONLY when followed by more content on the same line
  //    - 3 digits ("101. ") ONLY stripped when another photo token (letters+digits or >=3 digits) follows on the same line
  //    Prevents stripping photo numbers like "421. yang ini edit halus ya"
  cleaned = cleaned.replace(/(^|\n)[ \t]*(\d{1,3})[ \t]*[.)][ \t]+([^\n]+)/g, (full, prefix: string, numStr: string, rest: string) => {
    const hasPhotoTokenInRest = /[A-Za-z_][A-Za-z0-9_-]*\d{2,}|\b\d{3,8}\b/.test(rest);
    if (numStr.length <= 2 && hasPhotoTokenInRest) {
      return `${prefix}${rest}`;
    }
    if (numStr.length === 3 && hasPhotoTokenInRest) {
      return `${prefix}${rest}`;
    }
    return full;
  });

  const rawTokens: string[] = [];
  let rangesExpanded = 0;

  const allExts = [...RAW_EXTENSIONS, ...JPG_EXTENSIONS].join('|');

  // 4. Expand numeric ranges:
  //    Supports:
  //    - "IMG_4821-IMG_4825", "IMG_4821.JPG - IMG_4825.JPG"
  //    - "R5_001 - R5_005", "A7IV_0120-0125", "5D4_001 - 5D4_005", "1DX_100-105"
  //    - "IMG_4821-25" (shorthand end digits -> IMG_4821..IMG_4825)
  //    - "4821-4825", "4821-25", "0812 - 0815", "4821 s/d 4825"
  const rangeRegex = new RegExp(
    `\\b((?:[A-Za-z0-9_][A-Za-z0-9_\\-.]{0,30}?[_\\-.])|[A-Za-z_][A-Za-z0-9_]{0,11}?)?(\\d{2,8})(?:\\.(?:${allExts}))?[ \\t]*(?:-|–|—|s\\/d|sd|sampai|to)[ \\t]*(?:(?:[A-Za-z0-9_][A-Za-z0-9_\\-.]{0,30}?[_\\-.])|[A-Za-z_][A-Za-z0-9_]{0,11}?)?(\\d{1,8})(?:\\.(?:${allExts}))?\\b`,
    'gi',
  );

  cleaned = cleaned.replace(
    rangeRegex,
    (fullMatch, prefix: string | undefined, startStr: string, endStr: string) => {
      const safePrefix = prefix || '';
      // Avoid accidental tiny non-photo ranges like "1-2" or "10-12" without a prefix
      if (!safePrefix && startStr.length < 3) return fullMatch;

      let resolvedEndStr = endStr;
      // Shorthand expansion: e.g. "4821-25" -> "4825", "IMG_4821-25" -> "IMG_4825"
      if (endStr.length < startStr.length) {
        const head = startStr.slice(0, startStr.length - endStr.length);
        resolvedEndStr = `${head}${endStr}`;
      }

      const startNum = parseInt(startStr, 10);
      const endNum = parseInt(resolvedEndStr, 10);
      if (isNaN(startNum) || isNaN(endNum) || endNum < startNum || endNum - startNum > 250) {
        return fullMatch;
      }

      const padLen = startStr.length;
      for (let n = startNum; n <= endNum; n++) {
        rawTokens.push(`${safePrefix}${String(n).padStart(padLen, '0')}`);
      }
      rangesExpanded++;
      return ' ';
    },
  );

  // 5. Extract explicit filenames with photo extensions
  //    Supports spaces ("DSC 0012.ARW"), parens ("IMG_4821 (1).JPG"), and dots ("2026.05.12_IMG_4821.JPG")
  const fileWithExtRegex = new RegExp(
    `([A-Za-z0-9_](?:[A-Za-z0-9_.\\-()]|[ \\t](?=[A-Za-z0-9_(])){0,80}?\\.(?:${allExts}))(?![A-Za-z0-9_])`,
    'gi',
  );
  cleaned = cleaned.replace(fileWithExtRegex, (m) => {
    const trimmed = m.trim();
    // Avoid capturing leading chat sentence words before the actual filename when separated by space
    // e.g. "pilih DSC 0012.ARW" -> keep "DSC 0012.ARW" or "IMG_4821 (1).JPG"
    const cleanFile = trimmed.replace(/^(?:pilih|foto|file|no|nomor|yang|dan|ini|kak|mas|mba|mbak|buat|edit|untuk|di|ke)\s+/gi, '');
    rawTokens.push(cleanFile.trim());
    return ' ';
  });

  // 6. Extract camera/project-style prefixed IDs without extension:
  //    Supports:
  //    - Letter prefixes ("R5_0456", "R5A_1102", "A7IV_0123", "Z6_0789", "CAM1_0999", "_DSC4821", "_DSF4821")
  //    - Digit-leading camera model prefixes popular in Indonesia ("5D4_4821", "6D2_0123", "1DX_0045", "80D_1234", "0A2B4821")
  //    - Long prefixes ("PREWEDDING_0123", "WISUDA_RINA_045") and 7-8 digit IDs ("P1010123", "PA150123", "IMG_20260410_0123")
  cleaned = cleaned.replace(/\b([A-Za-z0-9_][A-Za-z0-9_-]{0,36}?\d{2,8})\b/g, (m) => {
    // Must contain at least one letter or underscore so pure numbers fall through cleanly to step 7
    if (!/[A-Za-z_]/.test(m)) return m;
    const lower = m.toLowerCase();
    // Skip common units / resolutions / camera settings / month+year like "1080p", "iso800", "f28", "50mm", "des2026"
    if (/^(?:\d+[pk]|iso\d+|f\d{1,2}|v\d{1,2}|mp\d+)$/i.test(lower)) return m;
    if (/^\d+(?:px|kb|mb|gb|tb|mm|cm|fps|hz|bit)$/i.test(lower)) return m;
    const prefixPart = lower.replace(/[_-]?\d+$/, '');
    if (NON_PHOTO_PREFIX_WORDS.has(prefixPart)) return m;
    // Require at least 3 trailing digits OR a separator (_/-) before 2+ digits so words like "h1"/"a4"/"2x" are skipped
    const hasSep = /[_-]\d{2,8}$/.test(m);
    const hasThreeDigits = /\d{3,8}$/.test(m);
    if (!hasSep && !hasThreeDigits) return m;
    rawTokens.push(m.trim());
    return ' ';
  });

  // 7. Extract standalone 3–8 digit photo numbers (e.g. "4821", "0912", "2024", "0812", "1010123")
  cleaned.replace(/\b(\d{3,8})\b/g, (m) => {
    // Skip obvious currency / pure 8-digit YYYYMMDD date standalone like 20261225
    if (m.length === 8 && /^(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/.test(m)) {
      return m;
    }
    rawTokens.push(m.trim());
    return ' ';
  });

  // 8. Deduplicate intelligently: treat "IMG_4821.JPG" and "IMG_4821" as the SAME target
  //    while keeping the more specific form (with extension/prefix) first.
  const seenKey = new Set<string>();
  const tokens: string[] = [];
  let duplicatesRemoved = 0;

  for (const t of rawTokens) {
    const normBase = normalizeComparableBase(getBaseName(t));
    if (!normBase) continue;
    if (seenKey.has(normBase)) {
      duplicatesRemoved++;
    } else {
      seenKey.add(normBase);
      tokens.push(t);
    }
  }

  return { tokens, duplicatesRemoved, rangesExpanded };
};

// ─────────────────────────────────────────────────────────────────────────────
// DUPLICATE-SAFE FILE INDEXING (preserves relative paths across subfolders)
// ─────────────────────────────────────────────────────────────────────────────

export interface IndexedFile {
  file: File;
  name: string;
  lowerName: string;
  baseName: string;
  comparableBase: string;
  trailingDigits: string;
  trimmedDigits: string;
  extension: string;
  isRaw: boolean;
  isJpg: boolean;
  relativePath: string;
  folderLabel: string;
}

export interface SourceFolderIndex {
  folderName: string;
  dirHandle?: FileSystemDirectoryHandle;
  files: IndexedFile[];
  totalSeenFiles: number;
  rawCount: number;
  jpgCount: number;
  extensionCounts: Array<{ ext: string; count: number; isRaw: boolean }>;
  skippedDeepFolders: string[];
  unreadableFileCount: number;
}

export interface DestinationFolderChoice {
  dirHandle: FileSystemDirectoryHandle;
  folderName: string;
}

export interface CopyFileEvent {
  type: 'copied' | 'verified_mismatch' | 'error' | 'aborted';
  fileName: string;
  relativePath: string;
  outName: string;
  size: number;
  index: number;
  total: number;
  detail?: string;
}

const summarizeSourceIndex = (
  folderName: string,
  files: IndexedFile[],
  totalSeenFiles: number,
  skippedDeepFolders: string[],
  unreadableFileCount: number,
  dirHandle?: FileSystemDirectoryHandle,
): SourceFolderIndex => {
  const extMap = new Map<string, { count: number; isRaw: boolean }>();
  let rawCount = 0;
  let jpgCount = 0;

  for (const item of files) {
    if (item.isRaw) rawCount++;
    if (item.isJpg) jpgCount++;
    const upperExt = item.extension.toUpperCase();
    const cur = extMap.get(upperExt);
    if (cur) cur.count++;
    else extMap.set(upperExt, { count: 1, isRaw: item.isRaw });
  }

  const extensionCounts = Array.from(extMap.entries())
    .map(([ext, meta]) => ({ ext, count: meta.count, isRaw: meta.isRaw }))
    .sort((a, b) => {
      if (a.isRaw !== b.isRaw) return a.isRaw ? -1 : 1;
      return b.count - a.count;
    });

  return {
    folderName,
    dirHandle,
    files,
    totalSeenFiles,
    rawCount,
    jpgCount,
    extensionCounts,
    skippedDeepFolders,
    unreadableFileCount,
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// ONE-SHOT SOURCE FOLDER INDEXING (instant live matching without re-scanning)
// ─────────────────────────────────────────────────────────────────────────────

export const pickAndIndexSourceFolderChrome = async (
  onScanTick?: (seenFiles: number, eligibleFiles: number) => void,
  options?: { maxDepth?: number },
): Promise<SourceFolderIndex> => {
  if (!isFileSystemAccessSupported()) {
    throw new Error('Browser belum mendukung. Buka di Google Chrome atau Microsoft Edge di laptop ya!');
  }

  // @ts-expect-error showDirectoryPicker is available in Chrome/Edge
  const dirHandle: FileSystemDirectoryHandle = await window.showDirectoryPicker({
    mode: 'read',
    id: 'tandain_raw_source',
  });

  const indexed: IndexedFile[] = [];
  const skippedDeepFolders: string[] = [];
  let unreadableFileCount = 0;
  let totalSeenFiles = 0;
  const maxDepth = options?.maxDepth ?? 10;

  async function walk(handle: FileSystemDirectoryHandle, prefix: string, depth: number) {
    try {
      for await (const [, entry] of (handle as any).entries()) {
        if (entry.kind === 'file') {
          if (isHiddenOrSystemFile(entry.name)) continue;
          totalSeenFiles++;
          if (!isEligibleExtension(entry.name, 'both')) continue;
          try {
            const f: File = await entry.getFile();
            const rel = prefix ? `${prefix}/${f.name}` : f.name;
            indexed.push(buildIndexedFile(f, rel));
            if (indexed.length % 40 === 0) {
              onScanTick?.(totalSeenFiles, indexed.length);
            }
          } catch {
            unreadableFileCount++;
          }
        } else if (entry.kind === 'directory') {
          const dirLower = String(entry.name || '').toLowerCase();
          if (dirLower.startsWith('.') || SYSTEM_IGNORED_DIRS.has(dirLower)) continue;
          const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
          if (depth < maxDepth) {
            await walk(entry, nextPrefix, depth + 1);
          } else {
            skippedDeepFolders.push(nextPrefix);
          }
        }
      }
    } catch {
      unreadableFileCount++;
    }
  }

  await walk(dirHandle, '', 0);
  onScanTick?.(totalSeenFiles, indexed.length);

  return summarizeSourceIndex(
    dirHandle.name || 'Folder Sumber',
    indexed,
    totalSeenFiles,
    skippedDeepFolders,
    unreadableFileCount,
    dirHandle,
  );
};

export const indexSourceFilesFromList = (fileList: FileList | File[]): SourceFolderIndex => {
  const allFiles = Array.from(fileList);
  const indexed: IndexedFile[] = [];
  let totalSeenFiles = 0;
  let rootName = 'Folder Sumber';

  for (const f of allFiles) {
    if (isHiddenOrSystemFile(f.name)) continue;
    const rel: string = (f as any).webkitRelativePath || f.name;
    const segments = rel.split('/').filter(Boolean);
    if (segments.length > 1 && rootName === 'Folder Sumber') {
      rootName = segments[0];
    }
    if (segments.some((seg) => seg.startsWith('.') || SYSTEM_IGNORED_DIRS.has(seg.toLowerCase()))) {
      continue;
    }
    totalSeenFiles++;
    if (!isEligibleExtension(f.name, 'both')) continue;
    indexed.push(buildIndexedFile(f, rel));
  }

  return summarizeSourceIndex(rootName, indexed, totalSeenFiles, [], 0);
};

export const matchFromSourceIndex = (
  source: SourceFolderIndex,
  selectedTokens: string[],
  targetTypes: RawTargetTypes,
  options?: { allowNumberSuffixMatch?: boolean },
): ScanResult => {
  return matchFilesFromIndex(
    source.files,
    selectedTokens,
    targetTypes,
    undefined,
    options?.allowNumberSuffixMatch ?? true,
    {
      totalScannedOverride: source.totalSeenFiles,
      skippedDeepFolders: source.skippedDeepFolders,
      unreadableFileCount: source.unreadableFileCount,
    },
  );
};

export const pickDestinationFolderChrome = async (): Promise<DestinationFolderChoice> => {
  if (!isFileSystemAccessSupported()) {
    throw new Error('Salin langsung ke folder hanya didukung di Google Chrome atau Microsoft Edge desktop.');
  }
  // @ts-expect-error showDirectoryPicker is available in Chrome/Edge
  const dirHandle: FileSystemDirectoryHandle = await window.showDirectoryPicker({
    mode: 'readwrite',
    id: 'tandain_raw_dest',
  });
  return {
    dirHandle,
    folderName: dirHandle.name || 'Folder Tujuan',
  };
};

export const checkIsSameDirectory = async (
  sourceHandle?: FileSystemDirectoryHandle,
  destHandle?: FileSystemDirectoryHandle,
): Promise<boolean> => {
  if (!sourceHandle || !destHandle) return false;
  try {
    return await sourceHandle.isSameEntry(destHandle);
  } catch {
    return false;
  }
};

const isHiddenOrSystemFile = (fileName: string): boolean => {
  const lower = fileName.toLowerCase();
  if (lower.startsWith('.') || lower.startsWith('._')) return true;
  if (lower === 'thumbs.db' || lower === 'desktop.ini') return true;
  return false;
};

const isEligibleExtension = (fileName: string, targetTypes: RawTargetTypes): boolean => {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) return false;
  const ext = fileName.slice(dot + 1).toLowerCase();
  if (targetTypes === 'raw') return RAW_EXTENSIONS.includes(ext);
  if (targetTypes === 'jpg') return JPG_EXTENSIONS.includes(ext);
  return RAW_EXTENSIONS.includes(ext) || JPG_EXTENSIONS.includes(ext);
};

const buildIndexedFile = (file: File, relativePath: string): IndexedFile => {
  const lowerName = file.name.toLowerCase();
  const ext = (lowerName.split('.').pop() || '').toLowerCase();
  const baseName = getBaseName(lowerName);
  const comparableBase = normalizeComparableBase(baseName);
  const trailingDigits = extractTrailingDigits(comparableBase);
  const parts = relativePath.split('/').filter(Boolean);
  const folderLabel = parts.length > 1 ? parts[parts.length - 2] : '';

  return {
    file,
    name: file.name,
    lowerName,
    baseName,
    comparableBase,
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
// CHROME / EDGE: File System Access API (recursive up to 10 subfolder levels)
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
  const skippedDeepFolders: string[] = [];
  let unreadableFileCount = 0;
  let totalSeenFiles = 0;
  const maxDepth = options?.maxDepth ?? 10;

  async function indexDir(handle: FileSystemDirectoryHandle, prefix: string, depth: number) {
    try {
      for await (const [, entry] of (handle as any).entries()) {
        if (entry.kind === 'file') {
          if (isHiddenOrSystemFile(entry.name)) continue;
          totalSeenFiles++;
          // Filter extension BEFORE calling getFile() to stay fast & skip locked videos/catalogs
          if (!isEligibleExtension(entry.name, targetTypes)) continue;
          try {
            const f: File = await entry.getFile();
            const rel = prefix ? `${prefix}/${f.name}` : f.name;
            indexed.push(buildIndexedFile(f, rel));
          } catch {
            unreadableFileCount++;
          }
        } else if (entry.kind === 'directory') {
          const dirLower = String(entry.name || '').toLowerCase();
          if (dirLower.startsWith('.') || SYSTEM_IGNORED_DIRS.has(dirLower)) continue;
          const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
          if (depth < maxDepth) {
            await indexDir(entry, nextPrefix, depth + 1);
          } else {
            skippedDeepFolders.push(nextPrefix);
          }
        }
      }
    } catch {
      unreadableFileCount++;
    }
  }

  await indexDir(dirHandle, '', 0);

  onProgress?.({
    current: 0,
    total: selectedTokens.length,
    currentFileName: '',
    statusText: `Ditemukan ${totalSeenFiles} file (${indexed.length} sesuai format). Mencocokkan ${selectedTokens.length} target...`,
    phase: 'scan',
  });

  return matchFilesFromIndex(
    indexed,
    selectedTokens,
    targetTypes,
    onProgress,
    options?.allowNumberSuffixMatch ?? false,
    { totalScannedOverride: totalSeenFiles, skippedDeepFolders, unreadableFileCount },
  );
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
  const allFiles = Array.from(fileList);
  const indexed: IndexedFile[] = [];
  let totalSeenFiles = 0;

  for (const f of allFiles) {
    if (isHiddenOrSystemFile(f.name)) continue;
    const rel = (f as any).webkitRelativePath || f.name;
    if (rel.split('/').some((seg: string) => seg.startsWith('.') || SYSTEM_IGNORED_DIRS.has(seg.toLowerCase()))) {
      continue;
    }
    totalSeenFiles++;
    if (!isEligibleExtension(f.name, targetTypes)) continue;
    indexed.push(buildIndexedFile(f, rel));
  }

  const result = matchFilesFromIndex(
    indexed,
    selectedTokens,
    targetTypes,
    undefined,
    options?.allowNumberSuffixMatch ?? false,
    { totalScannedOverride: totalSeenFiles },
  );

  return {
    ...result,
    totalTarget: selectedTokens.length,
    matchedNames: result.matched.map((m) => m.name),
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// SHARED CORE MATCHER (exact base match + camera prefix canonical + smart digits)
// ─────────────────────────────────────────────────────────────────────────────

function matchFilesFromIndex(
  indexed: IndexedFile[],
  selectedTokens: string[],
  targetTypes: RawTargetTypes,
  onProgress?: (p: CopyProgress) => void,
  allowNumberSuffixMatch = false,
  meta?: { totalScannedOverride?: number; skippedDeepFolders?: string[]; unreadableFileCount?: number },
): ScanResult {
  // Filter eligible files once up front for speed on 5,000+ file folders
  const eligible = indexed.filter((item) => {
    if (targetTypes === 'raw') return item.isRaw;
    if (targetTypes === 'jpg') return item.isJpg;
    return item.isRaw || item.isJpg;
  });

  // Build fast lookup maps (baseName -> IndexedFile[], comparableBase -> IndexedFile[], digits -> IndexedFile[])
  const byBase = new Map<string, IndexedFile[]>();
  const byComparable = new Map<string, IndexedFile[]>();
  const byExactDigits = new Map<string, IndexedFile[]>();
  const byTrimmedDigits = new Map<string, IndexedFile[]>();

  const pushMap = (map: Map<string, IndexedFile[]>, key: string, item: IndexedFile) => {
    if (!key) return;
    const arr = map.get(key);
    if (arr) arr.push(item);
    else map.set(key, [item]);
  };

  for (const item of eligible) {
    pushMap(byBase, item.baseName, item);
    pushMap(byComparable, item.comparableBase, item);
    if (item.trailingDigits) {
      pushMap(byExactDigits, item.trailingDigits, item);
      pushMap(byTrimmedDigits, item.trimmedDigits, item);
    }
  }

  const matched: MatchedFile[] = [];
  const missing: string[] = [];
  const duplicateWarnings: string[] = [];
  const sameFileMergedTokens: Array<{ token: string; matchedFile: string }> = [];
  const addedPaths = new Set<string>();
  let totalBytes = 0;

  const total = selectedTokens.length;

  for (let i = 0; i < total; i++) {
    const token = selectedTokens[i].trim();
    if (!token) continue;

    const base = getBaseName(token);
    let hits: IndexedFile[] = byBase.get(base) || [];

    // Step 2: Normalized base + camera prefix equivalents (_MG_ <-> IMG_, DSC_ <-> DSC0, strip "(1)"/"-edit")
    if (hits.length === 0) {
      const variants = canonicalizeCameraPrefix(base);
      for (const v of variants) {
        const found = byComparable.get(v) || byBase.get(v);
        if (found && found.length > 0) {
          hits = found;
          break;
        }
      }
    }

    // Step 3: Smart trailing digits match (works BOTH for pure digits "4821" AND prefixed tokens "Wedding_4821" / "IMG_001")
    if (hits.length === 0 && allowNumberSuffixMatch) {
      const digits = extractTrailingDigits(base);
      if (digits.length >= 3) {
        hits = byExactDigits.get(digits) || [];
        if (hits.length === 0) {
          const trimmed = stripLeadingZeros(digits);
          hits = byTrimmedDigits.get(trimmed) || [];
        }
        if (hits.length === 0 && digits.length >= 4) {
          hits = eligible.filter((item) => item.trailingDigits.endsWith(digits));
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

    let addedForThisToken = 0;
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
      addedForThisToken++;
    }

    // Track if a token resolved to a file already matched by an earlier token (explains 25 tokens -> 23 unique files)
    if (addedForThisToken === 0 && hits.length > 0) {
      sameFileMergedTokens.push({ token, matchedFile: hits[0].name });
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
    sameFileMergedTokens,
    skippedDeepFolders: meta?.skippedDeepFolders || [],
    unreadableFileCount: meta?.unreadableFileCount || 0,
    totalScannedFiles: meta?.totalScannedOverride ?? indexed.length,
    totalBytes,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// STREAMING COPY DIRECTLY TO FOLDER (Chrome / Edge — Anti-OOM + Post-Copy Size Check)
// Uses file.stream().pipeTo(writable) so RAM stays flat even for 10+ GB batches,
// and verifies written file size matches source.size for every file.
// ─────────────────────────────────────────────────────────────────────────────

export interface DirectCopyResult {
  destFolderName: string;
  copiedCount: number;
  verifiedCount: number;
  unverifiedFiles: string[];
  errors: string[];
  aborted?: boolean;
  forcedSafeSubfolder?: boolean;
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

export const buildAutoSubfolderName = (folderLabel: string): string => {
  const cleanLabel = (folderLabel || 'Pilihan').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'Pilihan';
  const nowStr = new Date().toISOString().split('T')[0];
  return `TANDAIN_${cleanLabel}_${nowStr}`;
};

export const copyMatchedToHandleStream = async (
  matched: MatchedFile[],
  destRootHandle: FileSystemDirectoryHandle,
  options?: {
    createSubfolder?: boolean;
    folderLabel?: string;
    splitByFormat?: boolean;
    sourceHandle?: FileSystemDirectoryHandle;
    signal?: AbortSignal;
  },
  onProgress?: (progress: CopyProgress) => void,
  onFileEvent?: (event: CopyFileEvent) => void,
): Promise<DirectCopyResult> => {
  const wantsSubfolder = options?.createSubfolder !== false;
  const sameDir = await checkIsSameDirectory(options?.sourceHandle, destRootHandle);
  // Poka-Yoke: never overwrite files in-place if user chose Source === Destination without subfolder
  const forcedSafeSubfolder = !wantsSubfolder && sameDir;
  const useSubfolder = wantsSubfolder || forcedSafeSubfolder;

  const autoSubfolder = buildAutoSubfolderName(options?.folderLabel || 'Pilihan');
  const destFolderName = useSubfolder
    ? `${destRootHandle.name}/${autoSubfolder}`
    : destRootHandle.name;

  const destDirHandle = useSubfolder
    ? await (destRootHandle as any).getDirectoryHandle(autoSubfolder, { create: true })
    : destRootHandle;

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
  const unverifiedFiles: string[] = [];
  let copiedCount = 0;
  let verifiedCount = 0;
  let aborted = false;

  for (let i = 0; i < matched.length; i++) {
    if (options?.signal?.aborted) {
      aborted = true;
      onFileEvent?.({
        type: 'aborted',
        fileName: matched[i].name,
        relativePath: matched[i].relativePath,
        outName: matched[i].name,
        size: 0,
        index: i,
        total: matched.length,
        detail: `Dihentikan pengguna setelah ${copiedCount} file tersalin.`,
      });
      break;
    }

    const item = matched[i];
    onProgress?.({
      current: i + 1,
      total: matched.length,
      currentFileName: item.name,
      statusText: `Menyalin & cek ukuran ${i + 1}/${matched.length}: ${item.name}`,
      phase: 'copy',
    });

    let writable: any = null;
    try {
      const targetDir = options?.splitByFormat
        ? item.isRaw
          ? rawSubDir
          : jpgSubDir
        : destDirHandle;
      const usedSet = options?.splitByFormat ? (item.isRaw ? usedRaw : usedJpg) : usedRoot;
      const outName = buildSafeTargetFileName(item, usedSet);

      const newHandle = await targetDir.getFileHandle(outName, { create: true });
      writable = await newHandle.createWritable();

      if (typeof item.file.stream === 'function') {
        await item.file.stream().pipeTo(writable);
      } else {
        await writable.write(await item.file.arrayBuffer());
        await writable.close();
      }
      writable = null;

      // Post-copy integrity check: verify destination file size matches source.size
      const writtenFile: File = await newHandle.getFile();
      copiedCount++;
      if (writtenFile.size === item.size) {
        verifiedCount++;
        onFileEvent?.({
          type: 'copied',
          fileName: item.name,
          relativePath: item.relativePath,
          outName,
          size: item.size,
          index: i + 1,
          total: matched.length,
        });
      } else {
        const detail = `ukuran asli ${item.size} B vs hasil ${writtenFile.size} B`;
        unverifiedFiles.push(`${outName} (${detail})`);
        onFileEvent?.({
          type: 'verified_mismatch',
          fileName: item.name,
          relativePath: item.relativePath,
          outName,
          size: writtenFile.size,
          index: i + 1,
          total: matched.length,
          detail,
        });
      }
    } catch (err: any) {
      if (writable && typeof writable.abort === 'function') {
        await writable.abort().catch(() => {});
      }
      const errDetail = String(err?.message || err);
      errors.push(`Gagal menyalin ${item.relativePath}: ${errDetail}`);
      onFileEvent?.({
        type: 'error',
        fileName: item.name,
        relativePath: item.relativePath,
        outName: item.name,
        size: item.size,
        index: i + 1,
        total: matched.length,
        detail: errDetail,
      });
    }
  }

  onProgress?.({
    current: aborted ? copiedCount : matched.length,
    total: matched.length,
    currentFileName: destFolderName,
    statusText: aborted
      ? `Dihentikan: ${copiedCount} dari ${matched.length} file sempat tersalin ke ${destFolderName}.`
      : errors.length === 0 && unverifiedFiles.length === 0
        ? `Selesai! ${copiedCount} file disalin & terverifikasi utuh ke ${destFolderName}.`
        : `Selesai dengan catatan: ${copiedCount}/${matched.length} disalin (${errors.length} gagal, ${unverifiedFiles.length} ukuran beda).`,
    phase: 'done',
  });

  return {
    destFolderName,
    copiedCount,
    verifiedCount,
    unverifiedFiles,
    errors,
    aborted,
    forcedSafeSubfolder,
  };
};

export const copyMatchedToFolderStream = async (
  matched: MatchedFile[],
  folderLabel: string,
  options?: { splitByFormat?: boolean; createSubfolder?: boolean },
  onProgress?: (progress: CopyProgress) => void,
): Promise<DirectCopyResult> => {
  const dest = await pickDestinationFolderChrome();
  return copyMatchedToHandleStream(
    matched,
    dest.dirHandle,
    {
      createSubfolder: options?.createSubfolder !== false,
      folderLabel,
      splitByFormat: options?.splitByFormat,
    },
    onProgress,
  );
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
