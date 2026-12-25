import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { AuthUser, Project, StudioProfile } from '../types';

// Default environment variables (if provided in .env or Vercel environment variables)
const DEFAULT_SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://iwkxcppbhxdkiuborexk.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_gIFstRxDA5Et-svM70T9Tg_jAAtNp95';

let supabaseInstance: SupabaseClient | null = null;

export const getSupabaseClient = (): SupabaseClient | null => {
  if (!DEFAULT_SUPABASE_URL || !DEFAULT_SUPABASE_ANON_KEY) return null;

  if (!supabaseInstance) {
    try {
      supabaseInstance = createClient(DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_ANON_KEY);
    } catch (err) {
      console.warn('Gagal inisialisasi Supabase client:', err);
      return null;
    }
  }

  return supabaseInstance;
};

export const isCloudEnabled = (): boolean => !!(DEFAULT_SUPABASE_URL && DEFAULT_SUPABASE_ANON_KEY);

/**
 * SQL Schema for Supabase (Paste into Supabase SQL Editor):
 *
 * create table public.projects (
 *   id text primary key,
 *   slug text unique not null,
 *   client_name text not null,
 *   session_date text,
 *   drive_folder_url text,
 *   drive_folder_id text,
 *   quota integer default 50,
 *   pin text,
 *   has_watermark boolean default false,
 *   status text default 'belum_dibuka',
 *   locked boolean default false,
 *   active_selector_device_id text,
 *   photos jsonb default '[]'::jsonb,
 *   selected_file_names jsonb default '[]'::jsonb,
 *   submission_history jsonb default '[]'::jsonb,
 *   revision_round integer default 1,
 *   created_at timestamp with time zone default timezone('utc'::text, now()) not null,
 *   last_opened_at timestamp with time zone,
 *   expires_at timestamp with time zone
 * );
 *
 * -- Enable Realtime
 * alter publication supabase_realtime add table public.projects;
 *
 * -- Per-vendor isolation (owner_id, studio_profiles, RLS, client RPC):
 * -- see supabase/migrations/001_vendor_isolation.sql
 */

// ---------------------------------------------------------------------------
// Row mapping
// ---------------------------------------------------------------------------

export interface CloudWriteResult {
  ok: boolean;
  error?: string;
  code?: string;
}

export type ClientProjectFetchStatus =
  | 'ok'
  | 'pin_required'
  | 'invalid_pin'
  | 'rate_limited'
  | 'expired'
  | 'not_found'
  | 'error';

export interface ClientProjectFetchResult {
  status: ClientProjectFetchStatus;
  project?: Project;
  studioName?: string;
  remainingAttempts?: number;
  retryAfterSeconds?: number;
  error?: string;
}

export interface ClientProjectUpdateResult extends CloudWriteResult {
  status?: Project['status'];
  locked?: boolean;
  selectedFileNames?: string[];
  submissionHistory?: Project['submissionHistory'];
  remainingAttempts?: number;
  retryAfterSeconds?: number;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ensureOwnerCloudSession = async (
  client: SupabaseClient,
  ownerId: string
): Promise<CloudWriteResult> => {
  if (!UUID_REGEX.test(ownerId)) {
    return {
      ok: false,
      code: 'INVALID_SESSION',
      error: 'Sesi lokal/demo tidak terhubung ke database cloud. Silakan masuk dengan akun Google atau email terverifikasi.',
    };
  }
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.user) {
    return {
      ok: false,
      code: 'NO_SESSION',
      error: 'Sesi login Anda sudah habis atau belum terverifikasi. Silakan login ulang sebelum menyimpan.',
    };
  }
  if (data.session.user.id !== ownerId) {
    return {
      ok: false,
      code: 'SESSION_MISMATCH',
      error: 'Sesi akun tidak cocok. Muat ulang halaman lalu login ulang.',
    };
  }
  return { ok: true };
};

const rowToProject = (data: any): Project => ({
  id: data.id,
  slug: data.slug,
  clientName: data.client_name,
  sessionDate: data.session_date || undefined,
  driveFolderUrl: data.drive_folder_url || '',
  driveFolderId: data.drive_folder_id || '',
  quota: data.quota,
  // Plaintext PIN tidak pernah dikembalikan dari database setelah migrasi 003
  pin: undefined,
  hasPin: Boolean(
    data.has_pin ||
      data.pin_hash ||
      (typeof data.pin === 'string' && data.pin.trim() !== '')
  ),
  hasWatermark: Boolean(data.has_watermark),
  status: data.status,
  locked: Boolean(data.locked),
  activeSelectorDeviceId: data.active_selector_device_id || undefined,
  photos: data.photos || [],
  selectedFileNames: data.selected_file_names || [],
  selectedPhotoIds: Array.isArray(data.selected_photo_ids) ? data.selected_photo_ids : undefined,
  submissionHistory: data.submission_history || [],
  revisionRound: data.revision_round || 1,
  createdAt: data.created_at,
  lastOpenedAt: data.last_opened_at || undefined,
  expiresAt: data.expires_at,
  ownerId: data.owner_id || undefined,
  studioName: data.studio_name || undefined,
  studioWhatsapp: data.studio_whatsapp || undefined,
  waTemplate: data.wa_template || undefined,
});

// ---------------------------------------------------------------------------
// Photographer (owner) operations — protected by RLS: owner_id = (select auth.uid())
// ---------------------------------------------------------------------------

/**
 * Insert or update a project owned by the logged-in photographer.
 * Gagal simpan ke cloud SELALU mengembalikan error eksplisit (tidak pernah diam-diam).
 */
export const saveProjectToCloud = async (
  project: Project,
  ownerId: string,
  preservePhotos = false,
): Promise<CloudWriteResult> => {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Koneksi ke server database belum terkonfigurasi.' };
  }

  const sessionCheck = await ensureOwnerCloudSession(client, ownerId);
  if (!sessionCheck.ok) return sessionCheck;

  try {
    if (preservePhotos) {
      // Metadata-only update — never touch the photos column or existing pin_hash unless pin is explicitly passed
      const updatePayload: Record<string, unknown> = {
        owner_id: ownerId,
        client_name: project.clientName,
        session_date: project.sessionDate || null,
        drive_folder_url: project.driveFolderUrl,
        drive_folder_id: project.driveFolderId,
        quota: project.quota,
        has_watermark: project.hasWatermark,
        status: project.status,
        locked: project.locked,
        active_selector_device_id: project.activeSelectorDeviceId || null,
        selected_file_names: project.selectedFileNames,
        submission_history: project.submissionHistory,
        revision_round: project.revisionRound,
        last_opened_at: project.lastOpenedAt || null,
        expires_at: project.expiresAt,
        studio_name: project.studioName || null,
        studio_whatsapp: project.studioWhatsapp || null,
        wa_template: project.waTemplate || null,
      };
      if (project.pin !== undefined) {
        updatePayload.pin = project.pin;
      }

      const { data, error } = await client
        .from('projects')
        .update(updatePayload)
        .eq('id', project.id)
        .eq('owner_id', ownerId)
        .select('id');

      if (error) {
        console.error('Supabase update (preservePhotos) error:', error);
        return { ok: false, code: error.code, error: `Gagal memperbarui di database: ${error.message}` };
      }
      if (!data || data.length === 0) {
        return { ok: false, code: 'NO_ROWS_UPDATED', error: 'Proyek tidak ditemukan di server atau akses ditolak.' };
      }
      return { ok: true };
    }

    // Full upsert including photos (used on initial project creation)
    const payload = {
      id: project.id,
      slug: project.slug,
      owner_id: ownerId,
      client_name: project.clientName,
      session_date: project.sessionDate || null,
      drive_folder_url: project.driveFolderUrl,
      drive_folder_id: project.driveFolderId,
      quota: project.quota,
      pin: project.pin === '' ? '' : project.pin && project.pin.trim() ? project.pin.trim() : null,
      has_watermark: project.hasWatermark,
      status: project.status,
      locked: project.locked,
      active_selector_device_id: project.activeSelectorDeviceId || null,
      photos: project.photos,
      selected_file_names: project.selectedFileNames,
      submission_history: project.submissionHistory,
      revision_round: project.revisionRound,
      last_opened_at: project.lastOpenedAt || null,
      expires_at: project.expiresAt,
      studio_name: project.studioName || null,
      studio_whatsapp: project.studioWhatsapp || null,
      wa_template: project.waTemplate || null,
    };

    const { error } = await client.from('projects').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('Supabase upsert error:', error);
      return { ok: false, code: error.code, error: `Gagal menyimpan galeri ke server: ${error.message}` };
    }
    return { ok: true };
  } catch (err: any) {
    console.error('Cloud save failed:', err);
    return { ok: false, error: err?.message || 'Koneksi ke server database gagal.' };
  }
};

/** Load ONLY the projects belonging to this photographer. */
export const fetchOwnerProjects = async (ownerId: string): Promise<{ projects: Project[] | null; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) return { projects: null, error: 'Koneksi ke server belum tersedia.' };

  const sessionCheck = await ensureOwnerCloudSession(client, ownerId);
  if (!sessionCheck.ok) return { projects: null, error: sessionCheck.error };

  const { data, error } = await client
    .from('projects')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Gagal memuat proyek vendor:', error);
    return { projects: null, error: error.message };
  }
  return { projects: (data || []).map(rowToProject) };
};

/** Fetch a single project belonging to the authenticated photographer (used for detail polling). */
export const fetchOwnerProjectById = async (projectId: string, ownerId: string): Promise<Project | null> => {
  const client = getSupabaseClient();
  if (!client || !UUID_REGEX.test(ownerId)) return null;

  const { data, error } = await client
    .from('projects')
    .select('*')
    .eq('id', projectId)
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (error || !data) return null;
  return rowToProject(data);
};

export const deleteProjectFromCloud = async (projectId: string, ownerId: string): Promise<CloudWriteResult> => {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Koneksi ke server belum tersedia.' };

  const sessionCheck = await ensureOwnerCloudSession(client, ownerId);
  if (!sessionCheck.ok) return sessionCheck;

  const { error } = await client.from('projects').delete().eq('id', projectId).eq('owner_id', ownerId);
  if (error) {
    console.error('Gagal menghapus proyek:', error);
    return { ok: false, code: error.code, error: `Gagal menghapus proyek di server: ${error.message}` };
  }
  return { ok: true };
};

/** Live updates for every project owned by this photographer (e.g. client picks photos). */
export const subscribeOwnerProjects = (
  ownerId: string,
  onChange: (event: 'UPSERT' | 'DELETE', project: Project | { id: string }) => void
): (() => void) => {
  const client = getSupabaseClient();
  if (!client) return () => {};

  const channel = client
    .channel(`owner_projects_${ownerId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'projects', filter: `owner_id=eq.${ownerId}` },
      (payload) => {
        if (payload.eventType === 'DELETE') {
          const old = payload.old as { id?: string };
          if (old?.id) onChange('DELETE', { id: old.id });
        } else if (payload.new) {
          onChange('UPSERT', rowToProject(payload.new));
        }
      }
    )
    .subscribe();

  return () => {
    client.removeChannel(channel);
  };
};

// ---------------------------------------------------------------------------
// Studio profile per Google account
// ---------------------------------------------------------------------------

export const fetchStudioProfileFromCloud = async (ownerId: string): Promise<Partial<StudioProfile> | null> => {
  const client = getSupabaseClient();
  if (!client) return null;

  const { data, error } = await client
    .from('studio_profiles')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (error || !data) return null;

  return {
    studioName: data.studio_name || '',
    whatsapp: data.whatsapp || '',
    logoUrl: data.logo_url || '',
    accentColor: data.accent_color || undefined,
    waTemplate: data.wa_template || undefined,
    googleApiKey: data.google_api_key || undefined,
  };
};

/** Save profile and refresh the branding snapshot on all of this vendor's projects. */
export const saveStudioProfileToCloud = async (
  ownerId: string,
  profile: StudioProfile
): Promise<CloudWriteResult> => {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Koneksi ke server database belum tersedia.' };

  const sessionCheck = await ensureOwnerCloudSession(client, ownerId);
  if (!sessionCheck.ok) return sessionCheck;

  const { error } = await client.from('studio_profiles').upsert(
    {
      owner_id: ownerId,
      studio_name: profile.studioName,
      whatsapp: profile.whatsapp,
      logo_url: profile.logoUrl || null,
      accent_color: profile.accentColor,
      wa_template: profile.waTemplate,
      google_api_key: profile.googleApiKey || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'owner_id' }
  );

  if (error) {
    console.error('Gagal menyimpan profil studio:', error);
    return { ok: false, code: error.code, error: `Gagal menyimpan profil studio: ${error.message}` };
  }

  const { error: syncError } = await client
    .from('projects')
    .update({
      studio_name: profile.studioName,
      studio_whatsapp: profile.whatsapp,
      wa_template: profile.waTemplate,
    })
    .eq('owner_id', ownerId);

  if (syncError) {
    console.warn('Gagal sinkron branding ke proyek:', syncError);
    return {
      ok: false,
      code: syncError.code,
      error: `Profil tersimpan, tetapi gagal menyinkronkan ke proyek: ${syncError.message}`,
    };
  }
  return { ok: true };
};

// ---------------------------------------------------------------------------
// Client (no login) operations — strictly via SECURITY DEFINER RPCs (003)
// ---------------------------------------------------------------------------

/**
 * Fetch a gallery for the client via `client_get_project(slug, pin, device_id)`.
 * Server enforces PIN verification, rate limiting, expiration, and returns only
 * the restricted gallery columns (never PIN, pin_hash, owner_id, or Drive URL).
 */
export const clientFetchProjectFromCloud = async (
  slug: string,
  pin?: string,
  deviceId?: string
): Promise<ClientProjectFetchResult> => {
  const client = getSupabaseClient();
  if (!client) {
    return { status: 'error', error: 'Koneksi ke server belum tersedia.' };
  }

  try {
    const { data, error } = await client.rpc('client_get_project', {
      p_slug: slug,
      p_pin: pin?.trim() || null,
      p_device_id: deviceId || null,
    });

    if (error) {
      console.error('RPC client_get_project error:', error);
      return { status: 'error', error: error.message || 'Gagal membuka galeri dari server.' };
    }

    const res = data as Record<string, any> | null;
    if (!res) {
      return { status: 'not_found' };
    }

    if (res.ok === true && res.project) {
      return {
        status: 'ok',
        project: rowToProject(res.project),
      };
    }

    switch (res.code) {
      case 'PIN_REQUIRED':
        return {
          status: 'pin_required',
          studioName: typeof res.studio_name === 'string' ? res.studio_name : undefined,
        };
      case 'INVALID_PIN':
        return {
          status: 'invalid_pin',
          remainingAttempts: typeof res.remaining_attempts === 'number' ? res.remaining_attempts : undefined,
          error: 'PIN salah. Silakan periksa kembali PIN dari fotografermu.',
        };
      case 'RATE_LIMITED':
        return {
          status: 'rate_limited',
          retryAfterSeconds: typeof res.retry_after_seconds === 'number' ? res.retry_after_seconds : 900,
          error: 'Terlalu banyak percobaan PIN salah. Tunggu beberapa menit sebelum mencoba lagi.',
        };
      case 'EXPIRED':
        return {
          status: 'expired',
          error: 'Masa aktif galeri ini sudah berakhir. Hubungi fotografer untuk memperpanjang akses.',
        };
      case 'NOT_FOUND':
        return { status: 'not_found' };
      default:
        return { status: 'error', error: res.error || 'Gagal memuat galeri.' };
    }
  } catch (err: any) {
    console.error('Cloud client fetch failed:', err);
    return { status: 'error', error: err?.message || 'Tidak dapat menghubungi server galeri.' };
  }
};

/**
 * Client-side update via restricted RPC `client_update_project`:
 * validates slug + PIN on server, enforces quota & photo membership on server,
 * rejects locked/expired projects, and only updates selection columns.
 */
export const clientUpdateProjectInCloud = async (
  project: Project,
  pin?: string,
  deviceId?: string
): Promise<ClientProjectUpdateResult> => {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Koneksi ke server belum tersedia.' };

  const { data, error } = await client.rpc('client_update_project', {
    p_slug: project.slug,
    p_pin: pin?.trim() || null,
    p_device_id: deviceId || null,
    p_selected_file_names: project.selectedFileNames,
    p_status: project.status,
    p_locked: project.locked,
    p_active_selector_device_id: project.activeSelectorDeviceId || null,
    p_last_opened_at: project.lastOpenedAt || null,
  });

  if (error) {
    console.error('Gagal menyimpan pilihan klien:', error);
    return { ok: false, code: error.code, error: `Gagal menyimpan pilihan ke server: ${error.message}` };
  }

  const res = data as Record<string, any> | null;
  if (!res || res.ok !== true) {
    return {
      ok: false,
      code: res?.code || 'UPDATE_REJECTED',
      error: res?.error || 'Perubahan ditolak oleh server.',
      remainingAttempts: typeof res?.remaining_attempts === 'number' ? res.remaining_attempts : undefined,
      retryAfterSeconds: typeof res?.retry_after_seconds === 'number' ? res.retry_after_seconds : undefined,
    };
  }

  return {
    ok: true,
    code: 'OK',
    status: res.status as Project['status'],
    locked: Boolean(res.locked),
    selectedFileNames: Array.isArray(res.selected_file_names) ? res.selected_file_names : undefined,
    submissionHistory: Array.isArray(res.submission_history) ? res.submission_history : undefined,
  };
};

// ---------------------------------------------------------------------------
// Authentication — Google is the ONLY login path for photographers
// ---------------------------------------------------------------------------

/**
 * Check whether the Google provider is enabled in Supabase before redirecting.
 * Without this, a disabled provider sends the user to a raw JSON error page.
 */
export const isGoogleProviderEnabled = async (): Promise<boolean> => {
  const res = await fetch(`${DEFAULT_SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: DEFAULT_SUPABASE_ANON_KEY },
  });
  if (!res.ok) {
    throw new Error('Server autentikasi sedang bermasalah. Coba beberapa saat lagi.');
  }
  const json = await res.json();
  return !!json?.external?.google;
};

export const signInWithGoogle = async (redirectTo?: string): Promise<void> => {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Koneksi ke server belum tersedia. Coba muat ulang halaman.');
  }

  const redirectUrl = redirectTo || (typeof window !== 'undefined' ? `${window.location.origin}/?view=fg` : '');
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: redirectUrl,
      // Always show the account chooser so studios sharing a laptop don't get mixed up
      queryParams: { prompt: 'select_account' },
    },
  });

  if (error) throw error;
};

const WEB_USER_STORAGE_KEY = 'tandain_web_user_v1';

export const getLocalWebUser = (): AuthUser | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(WEB_USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
};

export const setLocalWebUser = (user: AuthUser | null): void => {
  if (typeof window === 'undefined') return;
  if (user) {
    localStorage.setItem(WEB_USER_STORAGE_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(WEB_USER_STORAGE_KEY);
  }
};

/**
 * Akun Pengujian Resmi (Testing / Demo Account)
 * Siap pakai 0-detik tanpa perlu registrasi, untuk mempermudah testing di laptop maupun smartphone.
 */
export const DEMO_TESTING_ACCOUNT = {
  email: 'testing@tandain.id',
  password: 'demo123456',
  studioName: 'Lensa Cerita Photography',
  whatsapp: '081234567890',
  id: 'studio_demo_testing_account',
};

export const loginTestingAccount = (): AuthUser => {
  const user: AuthUser = {
    id: DEMO_TESTING_ACCOUNT.id,
    email: DEMO_TESTING_ACCOUNT.email,
    name: DEMO_TESTING_ACCOUNT.studioName,
  };
  setLocalWebUser(user);

  // Initialize cached studio profile
  saveStudioProfileToCloud(user.id, {
    studioName: DEMO_TESTING_ACCOUNT.studioName,
    whatsapp: DEMO_TESTING_ACCOUNT.whatsapp,
    accentColor: '#1D1D1F',
    waTemplate: '',
  }).catch(console.warn);

  return user;
};

/**
 * Jalur Masuk 1: Masuk dengan Email & Password Studio
 */
export const signInWithEmail = async (email: string, pass: string): Promise<AuthUser> => {
  const cleanEmail = email.trim().toLowerCase();

  // 1. Cek instan jika user memasukkan kredensial akun testing
  if (
    (cleanEmail === DEMO_TESTING_ACCOUNT.email.toLowerCase() ||
      cleanEmail === 'demo@tandain.id' ||
      cleanEmail === 'demo@tandain.com' ||
      cleanEmail === 'testing@tandain.com') &&
    pass.trim() === DEMO_TESTING_ACCOUNT.password
  ) {
    return loginTestingAccount();
  }

  const client = getSupabaseClient();

  if (!client) {
    const local = getLocalWebUser();
    if (local && local.email?.toLowerCase() === cleanEmail) {
      return local;
    }
    throw new Error('Koneksi ke server belum tersedia. Coba beberapa saat lagi.');
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: cleanEmail,
    password: pass,
  });

  if (error) {
    if (error.message.includes('Invalid login credentials')) {
      throw new Error('Email atau password salah. Silakan periksa kembali.');
    }
    if (error.message.includes('Email not confirmed')) {
      throw new Error('Email belum dikonfirmasi. Periksa inbox atau spam email Anda untuk verifikasi.');
    }
    throw new Error(error.message);
  }

  if (!data.user) {
    throw new Error('Gagal masuk ke akun studio.');
  }

  const user: AuthUser = {
    id: data.user.id,
    email: data.user.email,
    name: data.user.user_metadata?.studio_name || data.user.user_metadata?.full_name || data.user.email?.split('@')[0],
    avatarUrl: data.user.user_metadata?.avatar_url,
  };

  setLocalWebUser(user);
  return user;
};

/**
 * Jalur Masuk 1: Daftar Akun Studio Baru di Web Tandain
 */
export const signUpWithEmail = async (
  email: string,
  pass: string,
  studioName: string,
  whatsapp?: string
): Promise<{ user: AuthUser; requiresEmailConfirmation: boolean }> => {
  const client = getSupabaseClient();
  const cleanEmail = email.trim().toLowerCase();
  const cleanStudio = studioName.trim();

  if (!client) {
    throw new Error('Koneksi ke database belum tersedia. Coba beberapa saat lagi.');
  }

  const { data, error } = await client.auth.signUp({
    email: cleanEmail,
    password: pass,
    options: {
      data: {
        studio_name: cleanStudio,
        full_name: cleanStudio,
        whatsapp: whatsapp ? whatsapp.trim() : '',
      },
    },
  });

  if (error) {
    if (error.message.includes('User already registered')) {
      throw new Error('Email ini sudah terdaftar. Silakan pilih tab "Masuk Akun".');
    }
    if (error.message.includes('Password should be at least')) {
      throw new Error('Password minimal harus 6 karakter.');
    }
    throw new Error(error.message);
  }

  // Jika Supabase langsung membuat session (tanpa perlu konfirmasi email)
  if (data.session && data.user) {
    const user: AuthUser = {
      id: data.user.id,
      email: data.user.email,
      name: cleanStudio || data.user.email?.split('@')[0],
    };
    setLocalWebUser(user);

    if (cleanStudio || whatsapp) {
      saveStudioProfileToCloud(data.user.id, {
        studioName: cleanStudio,
        whatsapp: whatsapp ? whatsapp.trim() : '',
        accentColor: '#1D1D1F',
        waTemplate: '',
      }).catch(console.warn);
    }

    return { user, requiresEmailConfirmation: false };
  }

  // Jika user terbuat di Supabase namun menunggu email konfirmasi
  const user: AuthUser = {
    id: data.user?.id || 'studio_' + Math.random().toString(36).substring(2, 9),
    email: cleanEmail,
    name: cleanStudio,
  };

  return {
    user,
    requiresEmailConfirmation: true,
  };
};

export const getCurrentAccessToken = async (): Promise<string | null> => {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data } = await client.auth.getSession();
    return data.session?.access_token || null;
  } catch {
    return null;
  }
};

export const signOutUser = async (): Promise<void> => {
  setLocalWebUser(null);
  const client = getSupabaseClient();
  if (client) {
    await client.auth.signOut();
  }
};

/**
 * Subscribe to auth state.
 * Supports both Google OAuth sessions and direct Web Studio sessions.
 */
export const subscribeAuthChanges = (callback: (user: AuthUser | null) => void): (() => void) => {
  const client = getSupabaseClient();
  const initialLocal = getLocalWebUser();

  if (!client) {
    callback(initialLocal);
    return () => {};
  }

  const { data } = client.auth.onAuthStateChange((_event, session) => {
    if (session?.user) {
      const u: AuthUser = {
        id: session.user.id,
        email: session.user.email,
        name: session.user.user_metadata?.studio_name || session.user.user_metadata?.full_name || session.user.email?.split('@')[0],
        avatarUrl: session.user.user_metadata?.avatar_url,
      };
      setLocalWebUser(u);
      callback(u);
    } else {
      const currentLocal = getLocalWebUser();
      // Hanya izinkan sesi lokal tanpa token Supabase untuk akun demo bawaan.
      // Untuk akun nyata (UUID) yang tokennya kedaluwarsa/logout, bersihkan agar tidak jadi zombie session.
      if (currentLocal && currentLocal.id === DEMO_TESTING_ACCOUNT.id) {
        callback(currentLocal);
      } else {
        setLocalWebUser(null);
        callback(null);
      }
    }
  });

  return () => {
    data.subscription.unsubscribe();
  };
};
