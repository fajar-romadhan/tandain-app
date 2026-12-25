const decodeHtmlEntities = (input: string): string => {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
};

const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,80}$/;

export function isValidDriveId(id: string): boolean {
  return DRIVE_ID_REGEX.test(id);
}

/**
 * Official Google Drive API v3 reader (recommended for production & Cloudflare Pages).
 * Supports public ("Anyone with the link") folders using a free Google Cloud API Key,
 * with pagination so folders with 100-3,000+ photos are read reliably with <2ms CPU.
 */
async function fetchFolderViaDriveApiV3(
  folderId: string,
  apiKey: string,
): Promise<{
  folderTitle: string;
  subfolders: Array<{ id: string; name: string }>;
  photos: Array<{
    id: string;
    name: string;
    url: string;
    thumbnailUrl: string;
    aspectRatio: number;
  }>;
} | null> {
  try {
    // 1. Fetch folder metadata (title) — pass API key via header (never URL query string)
    const metaUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType&supportsAllDrives=true&includeItemsFromAllDrives=true`;
    const metaRes = await fetch(metaUrl, {
      headers: { 'X-Goog-Api-Key': apiKey },
    });
    if (metaRes.status === 404) {
      throw new Error(
        'Folder Google Drive tidak ditemukan atau masih privat. Pastikan akses folder disetel ke "Siapa saja yang memiliki link bisa melihat".',
      );
    }
    if (!metaRes.ok) {
      console.warn(`Drive API v3 metadata status ${metaRes.status}, falling back`);
      return null;
    }
    const metaJson = (await metaRes.json()) as { name?: string };
    const folderTitle = (metaJson.name || '').trim();

    // 2. Paginate children up to 3,000 items (3 pages x 1000)
    const subfolders: Array<{ id: string; name: string }> = [];
    const photos: Array<{
      id: string;
      name: string;
      url: string;
      thumbnailUrl: string;
      aspectRatio: number;
    }> = [];

    let pageToken: string | undefined;
    for (let page = 0; page < 3; page++) {
      const q = `'${folderId}' in parents and trashed = false`;
      const params = new URLSearchParams({
        q,
        fields: 'nextPageToken,files(id,name,mimeType,imageMediaMetadata(width,height))',
        pageSize: '1000',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
      });
      if (pageToken) params.set('pageToken', pageToken);

      const listRes = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
        headers: { 'X-Goog-Api-Key': apiKey },
      });
      if (!listRes.ok) {
        console.warn(`Drive API v3 list status ${listRes.status}, falling back`);
        return null;
      }
      const listJson = (await listRes.json()) as {
        nextPageToken?: string;
        files?: Array<{
          id: string;
          name: string;
          mimeType?: string;
          imageMediaMetadata?: { width?: number; height?: number };
        }>;
      };

      for (const f of listJson.files || []) {
        const mime = f.mimeType || '';
        if (mime === 'application/vnd.google-apps.folder') {
          subfolders.push({ id: f.id, name: f.name });
        } else if (mime.startsWith('image/') || /\.(jpg|jpeg|png|webp|heic)$/i.test(f.name)) {
          const w = f.imageMediaMetadata?.width;
          const h = f.imageMediaMetadata?.height;
          const aspectRatio = w && h && h > 0 ? Number((w / h).toFixed(3)) : 1.5;
          photos.push({
            id: f.id,
            name: f.name,
            url: `https://lh3.googleusercontent.com/d/${f.id}=w1200`,
            thumbnailUrl: `https://lh3.googleusercontent.com/d/${f.id}=w400`,
            aspectRatio,
          });
        }
      }

      pageToken = listJson.nextPageToken;
      if (!pageToken) break;
    }

    photos.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
    );

    return { folderTitle, subfolders, photos };
  } catch (err: any) {
    if (err?.message?.includes('Folder Google Drive tidak ditemukan')) throw err;
    console.warn(`Drive API v3 error (${err?.name || 'unknown'}), falling back`);
    return null;
  }
}

export interface DriveScrapeResult {
  folderTitle: string;
  activeFolder: string;
  subfolders: Array<{ id: string; name: string }>;
  photos: Array<{
    id: string;
    name: string;
    url: string;
    thumbnailUrl: string;
    aspectRatio: number;
  }>;
}

/**
 * Scrapes Google Drive embeddedfolderview (#grid).
 * This endpoint delivers the COMPLETE list of all photos (hundreds/thousands of photos)
 * unlike the regular folder web app which artificially caps initial SSR at 50 items.
 */
async function scrapeEmbeddedView(folderId: string): Promise<{
  folderTitle: string;
  subfolders: Array<{ id: string; name: string }>;
  photos: Array<{
    id: string;
    name: string;
    url: string;
    thumbnailUrl: string;
    aspectRatio: number;
  }>;
} | null> {
  try {
    const url = `https://drive.google.com/embeddedfolderview?id=${folderId}#grid`;
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });

    if (!res.ok) return null;
    const html = await res.text();

    const titleMatch = html.match(/<title>(.*?)<\/title>/);
    const folderTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(' - Google Drive', '').trim() : '';

    const entryRegex = /id="entry-([a-zA-Z0-9_-]+)"([\s\S]*?)<div class="flip-entry-title">([^<]+)<\/div>/g;
    const subfolders: Array<{ id: string; name: string }> = [];
    const photos: Array<{
      id: string;
      name: string;
      url: string;
      thumbnailUrl: string;
      aspectRatio: number;
    }> = [];
    let match;

    while ((match = entryRegex.exec(html)) !== null) {
      const id = match[1];
      const block = match[2];
      const name = decodeHtmlEntities(match[3]).trim();

      const isFolder =
        block.includes('drive/folders/') ||
        block.includes('drive-sprite-folder') ||
        block.includes('aria-label="Folder"');
      const isImage =
        /\.(jpg|jpeg|png|webp|heic)$/i.test(name) || block.includes('image/');

      if (isFolder && !isImage) {
        subfolders.push({ id, name });
      } else if (isImage) {
        photos.push({
          id,
          name,
          url: `https://lh3.googleusercontent.com/d/${id}=w1200`,
          thumbnailUrl: `https://lh3.googleusercontent.com/d/${id}=w400`,
          aspectRatio: 1.5,
        });
      }
    }

    if (subfolders.length === 0 && photos.length === 0) {
      return null;
    }

    // Sort photos naturally by filename (e.g. JII_0341, JII_0342... JII_0987)
    photos.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );

    return { folderTitle, subfolders, photos };
  } catch (err) {
    console.warn('Scrape embedded view error, falling back:', err);
    return null;
  }
}

/**
 * Main folder reader:
 * 1. Official Google Drive API v3 (when GOOGLE_DRIVE_API_KEY is configured — fast, reliable, fair-use safe)
 * 2. Fallback to embeddedfolderview / regular web UI parser when API key is not yet set
 */
export async function scrapeFolder(
  folderId: string,
  apiKey?: string,
): Promise<{
  folderTitle: string;
  subfolders: Array<{ id: string; name: string }>;
  photos: Array<{
    id: string;
    name: string;
    url: string;
    thumbnailUrl: string;
    aspectRatio: number;
  }>;
}> {
  if (!isValidDriveId(folderId)) {
    throw new Error('ID folder Google Drive tidak valid. Pastikan menyalin link folder yang benar.');
  }

  // 0. Prefer official Google Drive API v3 when API key is configured
  const resolvedApiKey =
    apiKey ||
    (typeof process !== 'undefined' && process.env ? process.env.GOOGLE_DRIVE_API_KEY : undefined);
  if (resolvedApiKey && resolvedApiKey.trim()) {
    const viaApi = await fetchFolderViaDriveApiV3(folderId, resolvedApiKey.trim());
    if (viaApi) {
      return viaApi;
    }
  }

  // 1. Try embeddedfolderview to extract ALL photos (bypasses 50-photo limit)
  const embedded = await scrapeEmbeddedView(folderId);
  if (embedded && (embedded.photos.length > 0 || embedded.subfolders.length > 0)) {
    return embedded;
  }

  // 2. Fallback to regular web UI parser
  const url = `https://drive.google.com/drive/folders/${folderId}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    },
  });

  if (res.status === 404) {
    throw new Error(
      'Folder Google Drive tidak ditemukan (404). Periksa kembali link: pastikan seluruh link tercopy lengkap dan tidak ada huruf/angka terakhir yang tertinggal.'
    );
  }

  if (!res.ok) {
    throw new Error(`Google Drive merespon dengan status ${res.status}. Pastikan link benar.`);
  }

  const html = await res.text();

  const titleMatch = html.match(/<title>(.*?)<\/title>/);
  const folderTitle = titleMatch ? titleMatch[1].replace(' - Google Drive', '').trim() : '';

  if (html.includes('accounts.google.com/ServiceLogin') && !html.includes('_DRIVE_ivd')) {
    throw new Error(
      'Folder Google Drive ini masih privat. Mohon ubah akses folder menjadi "Siapa saja yang memiliki link" di Google Drive.'
    );
  }

  const match = html.match(/window\[\x27_DRIVE_ivd\x27\]\s*=\s*\x27(.*?)\x27;/);
  if (!match) {
    throw new Error(
      'Format folder Google Drive tidak terbaca. Pastikan folder disetel ke "Siapa saja yang memiliki link".'
    );
  }

  const raw = match[1].replace(/\\x([0-9A-Fa-f]{2})/g, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16))
  );
  const unescaped = raw.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  const json = JSON.parse(unescaped);
  const items = json[0] || [];

  const subfolders: Array<{ id: string; name: string }> = [];
  const photos: Array<{
    id: string;
    name: string;
    url: string;
    thumbnailUrl: string;
    aspectRatio: number;
  }> = [];

  for (const it of items) {
    const id = it[0];
    const name = it[2];
    const mime = it[3] || '';
    if (mime === 'application/vnd.google-apps.folder') {
      subfolders.push({ id, name });
    } else if (
      mime.startsWith('image/') ||
      /\.(jpg|jpeg|png|webp|heic)$/i.test(name)
    ) {
      photos.push({
        id,
        name,
        url: `https://lh3.googleusercontent.com/d/${id}=w1200`,
        thumbnailUrl: `https://lh3.googleusercontent.com/d/${id}=w400`,
        aspectRatio: 1.5,
      });
    }
  }

  photos.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );

  return { folderTitle, subfolders, photos };
}

/**
 * Browse a Google Drive folder directly (Finder / Explorer mode):
 * returns folderTitle, subfolders (sorted naturally), and direct photos WITHOUT throwing if photos === 0.
 */
export async function browseDriveFolder(
  folderId: string,
  apiKey?: string,
): Promise<DriveScrapeResult> {
  const res = await scrapeFolder(folderId, apiKey);
  const sortedSubfolders = [...res.subfolders].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );
  return {
    folderTitle: res.folderTitle,
    activeFolder: res.folderTitle,
    subfolders: sortedSubfolders,
    photos: res.photos,
  };
}

export async function smartResolveDriveFolder(
  folderId: string,
  preferredSubfolderId?: string,
  apiKey?: string,
): Promise<DriveScrapeResult> {
  const root = await scrapeFolder(folderId, apiKey);

  // If user requested a specific subfolder, verify it actually belongs to root.subfolders
  if (preferredSubfolderId) {
    const subMeta = root.subfolders.find((s) => s.id === preferredSubfolderId);
    if (!subMeta) {
      throw new Error('Subfolder tidak ditemukan di dalam folder Google Drive utama.');
    }
    const sub = await scrapeFolder(preferredSubfolderId, apiKey);
    return {
      folderTitle: root.folderTitle,
      activeFolder: subMeta.name || sub.folderTitle,
      subfolders: root.subfolders,
      photos: sub.photos,
    };
  }

  // If root folder already contains direct photos, use them!
  if (root.photos.length > 0) {
    return {
      folderTitle: root.folderTitle,
      activeFolder: root.folderTitle,
      subfolders: root.subfolders,
      photos: root.photos,
    };
  }

  // If root has subfolders, pick the most appropriate one (supports 2 levels deep e.g. Klien/Preview/JPG)
  if (root.subfolders.length > 0) {
    const score = (name: string) => {
      const n = name.toLowerCase();
      if (n.includes('original')) return 10;
      if (n.includes('preview')) return 9;
      if (n.includes('jpg') || n.includes('jpeg')) return 8;
      if (n.includes('seleksi') || n.includes('pilih')) return 7;
      if (n.includes('mentahan')) return 6;
      if (n.includes('edit')) return 4;
      return 1;
    };

    const sorted = [...root.subfolders].sort((a, b) => score(b.name) - score(a.name));
    const chosen = sorted[0];
    const subResult = await scrapeFolder(chosen.id, apiKey);

    if (subResult.photos.length > 0) {
      return {
        folderTitle: root.folderTitle,
        activeFolder: chosen.name,
        subfolders: root.subfolders,
        photos: subResult.photos,
      };
    }

    // Level 2 fallback: jika subfolder pertama berisi subfolder teknis lagi (mis. Wisuda -> Rani -> JPG)
    if (subResult.subfolders.length > 0) {
      const sortedL2 = [...subResult.subfolders].sort((a, b) => score(b.name) - score(a.name));
      const chosenL2 = sortedL2[0];
      const l2Result = await scrapeFolder(chosenL2.id, apiKey);
      if (l2Result.photos.length > 0) {
        return {
          folderTitle: root.folderTitle,
          activeFolder: `${chosen.name} › ${chosenL2.name}`,
          subfolders: root.subfolders,
          photos: l2Result.photos,
        };
      }
    }

    return {
      folderTitle: root.folderTitle,
      activeFolder: chosen.name,
      subfolders: root.subfolders,
      photos: subResult.photos,
    };
  }

  throw new Error('Folder Google Drive ini kosong, tidak ditemukan file foto JPG/PNG.');
}

const VERCEL_DEFAULT_SUPABASE_URL = 'https://iwkxcppbhxdkiuborexk.supabase.co';
const VERCEL_DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_gIFstRxDA5Et-svM70T9Tg_jAAtNp95';

const isVercelAllowedOrigin = (origin: string | undefined): boolean => {
  if (!origin) return false;
  if (
    origin === 'https://tandain-id.pages.dev' ||
    origin === 'https://tandain-app.vercel.app' ||
    origin === 'http://localhost:5173' ||
    origin === 'http://127.0.0.1:5173'
  ) {
    return true;
  }
  return /^https:\/\/[a-z0-9-]+\.tandain-id\.pages\.dev$/i.test(origin);
};

// Vercel Serverless Handler (Hardened — mirrors functions/api/drive.ts)
export default async function handler(req: any, res: any) {
  const origin = typeof req.headers?.origin === 'string' ? req.headers.origin : undefined;
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (isVercelAllowedOrigin(origin) && origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const authHeader = typeof req.headers?.authorization === 'string' ? req.headers.authorization : '';
  const match = authHeader.match(/^Bearer\s+([A-Za-z0-9._-]{20,})$/i);
  if (!match) {
    return res.status(401).json({
      success: false,
      error: 'Akses ditolak. Silakan login sebagai fotografer terlebih dahulu.',
    });
  }

  try {
    const supabaseUrl = (process.env.VITE_SUPABASE_URL || VERCEL_DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY || VERCEL_DEFAULT_SUPABASE_ANON_KEY;
    const authRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${match[1]}`,
      },
    });
    if (!authRes.ok) {
      return res.status(401).json({
        success: false,
        error: 'Sesi login tidak valid. Silakan masuk ulang.',
      });
    }
  } catch {
    return res.status(401).json({
      success: false,
      error: 'Gagal memverifikasi sesi login.',
    });
  }

  try {
    const { folderId, subfolderId, mode } = req.query || {};
    if (!folderId || typeof folderId !== 'string' || !isValidDriveId(folderId)) {
      return res.status(400).json({
        success: false,
        error: 'Parameter folderId wajib diisi dengan ID folder Google Drive yang valid.',
      });
    }
    if (subfolderId && (typeof subfolderId !== 'string' || !isValidDriveId(subfolderId))) {
      return res.status(400).json({
        success: false,
        error: 'Parameter subfolderId tidak valid.',
      });
    }

    const result =
      mode === 'browse'
        ? await browseDriveFolder(folderId, process.env.GOOGLE_DRIVE_API_KEY)
        : await smartResolveDriveFolder(
            folderId,
            typeof subfolderId === 'string' ? subfolderId : undefined,
            process.env.GOOGLE_DRIVE_API_KEY
          );
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    console.error('Drive resolver error:', err);
    return res.status(500).json({
      success: false,
      error: 'Gagal memproses folder Google Drive. Pastikan link folder publik dan coba lagi.',
    });
  }
}
