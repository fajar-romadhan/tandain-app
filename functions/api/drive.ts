import { smartResolveDriveFolder, browseDriveFolder, isValidDriveId } from '../../api/drive';

interface CloudflareEnv {
  GOOGLE_DRIVE_API_KEY?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

interface PagesContext {
  request: Request;
  env: CloudflareEnv;
}

const DEFAULT_SUPABASE_URL = 'https://iwkxcppbhxdkiuborexk.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_gIFstRxDA5Et-svM70T9Tg_jAAtNp95';

const isAllowedOrigin = (origin: string | null): boolean => {
  if (!origin) return false;
  if (
    origin === 'https://tandain-id.pages.dev' ||
    origin === 'https://tandain-app.vercel.app' ||
    origin === 'http://localhost:5173' ||
    origin === 'http://127.0.0.1:5173'
  ) {
    return true;
  }
  // Izinkan preview deployment resmi subdomain tandain-id.pages.dev
  return /^https:\/\/[a-z0-9-]+\.tandain-id\.pages\.dev$/i.test(origin);
};

const buildCorsHeaders = (request: Request): Record<string, string> => {
  const origin = request.headers.get('Origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
  if (isAllowedOrigin(origin) && origin) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
};

const verifyAuthenticatedPhotographer = async (
  request: Request,
  env: CloudflareEnv,
): Promise<boolean> => {
  const authHeader = request.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+([A-Za-z0-9._-]{20,})$/i);
  if (!match) return false;

  const token = match[1];
  const supabaseUrl = (env?.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
  const anonKey = env?.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;

  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => null)) as { id?: string } | null;
    return Boolean(data && typeof data.id === 'string' && data.id.length > 0);
  } catch {
    return false;
  }
};

const SAFE_ERROR_PREFIXES = [
  'ID folder Google Drive tidak valid',
  'Folder Google Drive tidak ditemukan',
  'Folder Google Drive ini masih privat',
  'Folder Google Drive ini kosong',
  'Format folder Google Drive tidak terbaca',
  'Subfolder tidak ditemukan',
  'Google Drive merespon dengan status',
];

const toSafeClientError = (err: unknown): string => {
  const msg = err instanceof Error ? err.message : '';
  if (SAFE_ERROR_PREFIXES.some((prefix) => msg.startsWith(prefix))) {
    return msg;
  }
  return 'Gagal memproses folder Google Drive. Pastikan link folder publik dan coba lagi.';
};

export const onRequestOptions = async (context: PagesContext): Promise<Response> => {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request) });
};

export const onRequestGet = async (context: PagesContext): Promise<Response> => {
  const corsHeaders = buildCorsHeaders(context.request);

  // Wajib login fotografer (anti open-proxy / quota exhaustion)
  const isAuthed = await verifyAuthenticatedPhotographer(context.request, context.env);
  if (!isAuthed) {
    return new Response(
      JSON.stringify({
        success: false,
        error: 'Akses ditolak. Silakan login sebagai fotografer terlebih dahulu untuk memindai folder Google Drive.',
      }),
      {
        status: 401,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders },
      },
    );
  }

  const url = new URL(context.request.url);
  const folderId = (url.searchParams.get('folderId') || '').trim();
  const subfolderId = (url.searchParams.get('subfolderId') || '').trim() || undefined;
  const mode = (url.searchParams.get('mode') || '').trim();

  if (!folderId || !isValidDriveId(folderId)) {
    return new Response(
      JSON.stringify({
        success: false,
        error: 'Parameter folderId wajib diisi dengan ID folder Google Drive yang valid.',
      }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders },
      },
    );
  }

  if (subfolderId && !isValidDriveId(subfolderId)) {
    return new Response(
      JSON.stringify({
        success: false,
        error: 'Parameter subfolderId tidak valid.',
      }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders },
      },
    );
  }

  try {
    const result =
      mode === 'browse'
        ? await browseDriveFolder(folderId, context.env?.GOOGLE_DRIVE_API_KEY)
        : await smartResolveDriveFolder(
            folderId,
            subfolderId,
            context.env?.GOOGLE_DRIVE_API_KEY,
          );
    return new Response(JSON.stringify({ success: true, ...result }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'private, max-age=60',
        ...corsHeaders,
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: toSafeClientError(err),
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders },
      },
    );
  }
};
