export const formatAsTxtList = (fileNames: string[]): string => {
  return fileNames.join('\n');
};

/**
 * Format daftar foto menjadi 1 baris siap tempel ke Lightroom Classic
 * (Library Filter -> Text -> Filename -> Contains).
 * Menghapus ekstensi & duplikat agar langsung cocok dengan file RAW (.CR3/.ARW/.NEF/dll).
 */
export const formatAsLightroomFilter = (fileNames: string[]): string => {
  const seen = new Set<string>();
  const bases: string[] = [];
  for (const raw of fileNames) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const dotIdx = trimmed.lastIndexOf('.');
    const base = dotIdx > 0 ? trimmed.substring(0, dotIdx) : trimmed;
    const key = base.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      bases.push(base);
    }
  }
  return bases.join(', ');
};

export const downloadBlobFile = (content: string, filename: string, mimeType: string) => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};
