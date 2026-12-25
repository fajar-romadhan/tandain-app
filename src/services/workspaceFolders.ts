/**
 * Workspace Folder Organizer & Studio Root Drive Folder store (per-owner localStorage).
 * Memungkinkan fotografer menata, mengganti nama, membuat kategori folder job ala macOS Finder / Explorer
 * serta menyimpan 1 link Folder Induk Google Drive tanpa mengubah skema database live.
 */

export interface WorkspaceFolder {
  id: string;
  name: string;
  emoji: string;
  color: string;
  createdAt: string;
}

export interface StudioRootDrive {
  folderId: string;
  folderUrl: string;
  folderName: string;
  savedAt: string;
}

export interface WorkspaceState {
  folders: WorkspaceFolder[];
  /** Mapping projectId -> workspaceFolderId */
  projectFolderMap: Record<string, string>;
  /** 1 Folder Induk Google Drive Studio untuk jelajah subfolder 1-klik */
  rootDrive: StudioRootDrive | null;
}

export const FOLDER_EMOJI_PRESETS = ['📁', '💍', '🎓', '✨', '👨‍👩‍👧', '📸', '🏢', '🎉', '⭐'];
export const FOLDER_COLOR_PRESETS = [
  '#0071E3',
  '#FF2D55',
  '#34C759',
  '#AF52DE',
  '#FF9500',
  '#1D1D1F',
];

const DEFAULT_FOLDERS: WorkspaceFolder[] = [
  { id: 'cat_wedding', name: 'Wedding', emoji: '💍', color: '#FF2D55', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'cat_wisuda', name: 'Wisuda', emoji: '🎓', color: '#0071E3', createdAt: '2026-01-01T00:00:01.000Z' },
  { id: 'cat_prewed', name: 'Prewedding', emoji: '✨', color: '#AF52DE', createdAt: '2026-01-01T00:00:02.000Z' },
  { id: 'cat_keluarga', name: 'Keluarga & Event', emoji: '👨‍👩‍👧', color: '#34C759', createdAt: '2026-01-01T00:00:03.000Z' },
];

const workspaceKey = (ownerId: string) => `tandain_workspace_v1:${ownerId}`;

export function loadWorkspaceState(ownerId?: string | null): WorkspaceState {
  const fallback: WorkspaceState = {
    folders: DEFAULT_FOLDERS,
    projectFolderMap: {},
    rootDrive: null,
  };
  if (typeof window === 'undefined' || !ownerId) return fallback;
  try {
    const raw = localStorage.getItem(workspaceKey(ownerId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    return {
      folders: Array.isArray(parsed.folders) ? parsed.folders : DEFAULT_FOLDERS,
      projectFolderMap:
        parsed.projectFolderMap && typeof parsed.projectFolderMap === 'object'
          ? parsed.projectFolderMap
          : {},
      rootDrive: parsed.rootDrive && parsed.rootDrive.folderId ? parsed.rootDrive : null,
    };
  } catch {
    return fallback;
  }
}

export function saveWorkspaceState(ownerId: string | null | undefined, state: WorkspaceState): void {
  if (typeof window === 'undefined' || !ownerId) return;
  try {
    localStorage.setItem(workspaceKey(ownerId), JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function createWorkspaceFolder(
  state: WorkspaceState,
  name: string,
  emoji = '📁',
  color = '#0071E3',
): WorkspaceState {
  const cleanName = name.trim();
  if (!cleanName) return state;
  const id = `fld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const nextFolder: WorkspaceFolder = {
    id,
    name: cleanName,
    emoji: emoji || '📁',
    color: color || '#0071E3',
    createdAt: new Date().toISOString(),
  };
  return {
    ...state,
    folders: [...state.folders, nextFolder],
  };
}

export function renameWorkspaceFolder(
  state: WorkspaceState,
  folderId: string,
  nextName: string,
  nextEmoji?: string,
  nextColor?: string,
): WorkspaceState {
  const cleanName = nextName.trim();
  if (!cleanName) return state;
  return {
    ...state,
    folders: state.folders.map((f) =>
      f.id === folderId
        ? {
            ...f,
            name: cleanName,
            emoji: nextEmoji || f.emoji,
            color: nextColor || f.color,
          }
        : f,
    ),
  };
}

export function deleteWorkspaceFolder(state: WorkspaceState, folderId: string): WorkspaceState {
  const nextMap: Record<string, string> = {};
  for (const [projId, fId] of Object.entries(state.projectFolderMap)) {
    if (fId !== folderId) nextMap[projId] = fId;
  }
  return {
    ...state,
    folders: state.folders.filter((f) => f.id !== folderId),
    projectFolderMap: nextMap,
  };
}

export function assignProjectToFolder(
  state: WorkspaceState,
  projectId: string,
  folderId: string | null,
): WorkspaceState {
  const nextMap = { ...state.projectFolderMap };
  if (!folderId) {
    delete nextMap[projectId];
  } else {
    nextMap[projectId] = folderId;
  }
  return {
    ...state,
    projectFolderMap: nextMap,
  };
}

export function setStudioRootDrive(
  state: WorkspaceState,
  rootDrive: StudioRootDrive | null,
): WorkspaceState {
  return {
    ...state,
    rootDrive,
  };
}
