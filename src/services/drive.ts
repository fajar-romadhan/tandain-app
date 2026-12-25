import type { Photo } from '../types';
import { getCurrentAccessToken } from './supabase';

const DRIVE_ID_STRICT = /^[a-zA-Z0-9_-]{10,80}$/;

export const buildCanonicalDriveFolderUrl = (folderId: string): string => {
  const clean = folderId.trim();
  if (!DRIVE_ID_STRICT.test(clean)) return 'https://drive.google.com/';
  return `https://drive.google.com/drive/folders/${encodeURIComponent(clean)}`;
};

export const extractDriveFolderId = (url: string): string | null => {
  if (!url) return null;

  // Clean trailing spaces, commas, quotes
  const cleaned = url.trim().replace(/^["']|["',;\s]+$/g, '');

  // If input looks like a URL, enforce HTTPS Google Drive host only (anti open-redirect / javascript: URI)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned)) {
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
      const host = parsed.hostname.toLowerCase();
      if (host !== 'drive.google.com' && !host.endsWith('.google.com')) return null;
    } catch {
      return null;
    }
  }

  // Pattern 1: /folders/FOLDER_ID (handles /u/0/folders/ etc)
  const folderMatch = cleaned.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch && folderMatch[1] && DRIVE_ID_STRICT.test(folderMatch[1])) return folderMatch[1];

  // Pattern 2: ?id=FOLDER_ID or &id=FOLDER_ID
  const idMatch = cleaned.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idMatch && idMatch[1] && DRIVE_ID_STRICT.test(idMatch[1])) return idMatch[1];

  // Pattern 3: /d/FOLDER_ID
  const dMatch = cleaned.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (dMatch && dMatch[1] && DRIVE_ID_STRICT.test(dMatch[1])) return dMatch[1];

  // Pattern 4: If user pasted just the raw ID string
  if (/^[a-zA-Z0-9_-]{20,80}$/.test(cleaned)) {
    return cleaned;
  }

  return null;
};

export interface DriveFetchResult {
  photos: Photo[];
  isLive: boolean;
  totalFound: number;
  error?: string;
}

export interface SmartDriveFolderInfo {
  folderTitle: string;
  activeFolder: string;
  subfolders: Array<{ id: string; name: string }>;
  photos: Photo[];
  totalFound: number;
}

/**
 * Smart automatic detector for Google Drive folders.
 * Calls /api/drive with authenticated photographer Bearer token (backed by Google Drive API v3 on Cloudflare Pages).
 */
export const detectDriveFolder = async (
  folderId: string,
  subfolderId?: string
): Promise<SmartDriveFolderInfo> => {
  const query = new URLSearchParams({ folderId });
  if (subfolderId) query.set('subfolderId', subfolderId);

  const accessToken = await getCurrentAccessToken();
  const headers: Record<string, string> = {};
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch(`/api/drive?${query.toString()}`, { headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok || !data.success) {
    throw new Error(data.error || `Gagal membaca folder Google Drive (${res.status})`);
  }

  return {
    folderTitle: data.folderTitle || '',
    activeFolder: data.activeFolder || '',
    subfolders: data.subfolders || [],
    photos: data.photos || [],
    totalFound: data.photos?.length || 0,
  };
};

/**
 * Finder/Explorer mode: list subfolders and direct photos inside ANY public Google Drive folder
 * without failing when a parent folder only contains nested subfolders.
 */
export const browseDriveFolderClient = async (folderId: string): Promise<SmartDriveFolderInfo> => {
  const query = new URLSearchParams({ folderId, mode: 'browse' });
  const accessToken = await getCurrentAccessToken();
  const headers: Record<string, string> = {};
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch(`/api/drive?${query.toString()}`, { headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok || !data.success) {
    throw new Error(data.error || `Gagal membuka folder Google Drive (${res.status})`);
  }

  return {
    folderTitle: data.folderTitle || 'Folder Drive',
    activeFolder: data.activeFolder || data.folderTitle || 'Folder Drive',
    subfolders: data.subfolders || [],
    photos: data.photos || [],
    totalFound: data.photos?.length || 0,
  };
};

/**
 * Main photo loader for Drive folder.
 */
export const getPhotosForDriveFolder = async (
  folderId: string,
  _clientName: string,
  _apiKey?: string,
  subfolderId?: string
): Promise<DriveFetchResult> => {
  try {
    const live = await detectDriveFolder(folderId, subfolderId);
    if (live.photos.length > 0) {
      return {
        photos: live.photos,
        isLive: true,
        totalFound: live.photos.length,
      };
    }
  } catch (err: any) {
    console.warn('Smart Google Drive fetch error:', err.message);
    throw err;
  }

  throw new Error('Folder Google Drive tidak berisi foto JPG/PNG yang dapat dibaca. Pastikan folder publik dan berisi foto.');
};
