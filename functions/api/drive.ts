import { smartResolveDriveFolder, isValidDriveId } from '../../api/drive';

interface CloudflareEnv {
  GOOGLE_DRIVE_API_KEY?: string;
}

interface PagesContext {
  request: Request;
  env: CloudflareEnv;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export const onRequestOptions = async (): Promise<Response> => {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
};

export const onRequestGet = async (context: PagesContext): Promise<Response> => {
  const url = new URL(context.request.url);
  const folderId = (url.searchParams.get('folderId') || '').trim();
  const subfolderId = (url.searchParams.get('subfolderId') || '').trim() || undefined;

  if (!folderId || !isValidDriveId(folderId)) {
    return new Response(
      JSON.stringify({
        success: false,
        error: 'Parameter folderId wajib diisi dengan ID folder Google Drive yang valid.',
      }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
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
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
      },
    );
  }

  try {
    const result = await smartResolveDriveFolder(
      folderId,
      subfolderId,
      context.env?.GOOGLE_DRIVE_API_KEY,
    );
    return new Response(JSON.stringify({ success: true, ...result }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
        ...CORS_HEADERS,
      },
    });
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        success: false,
        error: err?.message || 'Gagal memproses folder Google Drive.',
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
      },
    );
  }
};
