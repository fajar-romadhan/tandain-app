import { useState, useEffect, useRef } from 'react';
import { Mail } from 'lucide-react';
import { LandingPage } from './components/LandingPage';
import { FgDashboard } from './components/fg/FgDashboard';
import { FgProjectDetail } from './components/fg/FgProjectDetail';
import { ClientGallery } from './components/client/ClientGallery';
import { ClientPinModal } from './components/client/ClientPinModal';
import { FgNewProjectModal } from './components/fg/FgNewProjectModal';
import { FgAuthModal } from './components/fg/FgAuthModal';
import { StandaloneRawMatcherModal } from './components/tools/StandaloneRawMatcherModal';
import { LegalModal, type LegalTab } from './components/common/LegalModal';
import {
  getDeviceId,
  loadCachedProjects,
  saveCachedProjects,
  loadCachedStudio,
  saveCachedStudio,
  createDefaultStudio,
  studioFromProject,
  clearLegacyStorage,
  clearOwnerCache,
  subscribeRealtime,
  broadcastEvent,
  saveProjectClientWhatsapp,
  attachClientWhatsappToProjects,
} from './services/storage';
import {
  subscribeAuthChanges,
  signOutUser,
  saveProjectToCloud,
  deleteProjectFromCloud,
  fetchOwnerProjects,
  subscribeOwnerProjects,
  fetchStudioProfileFromCloud,
  saveStudioProfileToCloud,
  clientFetchProjectFromCloud,
  clientUpdateProjectInCloud,
  DEMO_TESTING_ACCOUNT,
  type CloudWriteResult,
} from './services/supabase';
import { INITIAL_PROJECTS } from './services/sampleData';
import type { Project, StudioProfile, AuthUser } from './types';

type View = 'landing' | 'dashboard' | 'project_detail' | 'client';
type PostLoginAction = 'dashboard' | 'create';

const POST_LOGIN_KEY = 'tandain_post_login_action';

const upsertInList = (list: Project[], project: Project): Project[] => {
  const idx = list.findIndex((p) => p.id === project.id);
  if (idx === -1) return [project, ...list];
  const next = [...list];
  const existing = next[idx];
  next[idx] = {
    ...project,
    // Preserve existing photos if incoming project has empty/null photos
    // (e.g. from Supabase Realtime updates where TOASTed JSONB photos is omitted)
    photos: project.photos && project.photos.length > 0 ? project.photos : existing.photos,
    clientWhatsapp: project.clientWhatsapp !== undefined ? project.clientWhatsapp : existing.clientWhatsapp,
  };
  return next;
};

const getInitialClientSlug = (): string | null =>
  typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('p');

export function App() {
  // --- Auth (Google is the only photographer login) ---
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // --- Photographer data: ONLY the logged-in vendor's projects ---
  const [projects, setProjects] = useState<Project[]>([]);
  const [studio, setStudio] = useState<StudioProfile>(() => createDefaultStudio());

  // --- Client gallery (opened via ?p=slug, no login, strictly via RPC) ---
  const [clientSlug] = useState<string | null>(getInitialClientSlug);
  const [clientProject, setClientProject] = useState<Project | null>(null);
  const [clientPin, setClientPin] = useState<string>('');
  const [clientAccessState, setClientAccessState] = useState<
    'loading' | 'ready' | 'pin_required' | 'expired' | 'not_found' | 'error'
  >('loading');
  const [clientPinStudioName, setClientPinStudioName] = useState<string>('');
  const [clientLoadError, setClientLoadError] = useState<string>('');

  // --- UI ---
  const [currentView, setCurrentView] = useState<View>(() => (getInitialClientSlug() ? 'client' : 'landing'));
  const [previewReturnView, setPreviewReturnView] = useState<'project_detail' | 'dashboard' | null>(null);
  const [dashboardTab, setDashboardTab] = useState<'projects' | 'settings'>('projects');
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isRawToolOpen, setIsRawToolOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('tool') === 'raw';
  });
  const [syncError, setSyncError] = useState('');
  const [legalModalTab, setLegalModalTab] = useState<LegalTab | null>(null);

  const ownerId = user?.id;

  // 1. Auth subscription (fires immediately with the current session)
  useEffect(() => {
    clearLegacyStorage();
    return subscribeAuthChanges((authUser) => {
      setUser(authUser);
      setAuthReady(true);
    });
  }, []);

  // 2. Load this vendor's data whenever the logged-in account changes
  useEffect(() => {
    if (!ownerId) {
      setProjects([]);
      setStudio(createDefaultStudio());
      return;
    }

    const cached = loadCachedProjects(ownerId);
    if (cached.length === 0 && ownerId === DEMO_TESTING_ACCOUNT.id) {
      const seeded = INITIAL_PROJECTS.map((p) => ({
        ...p,
        ownerId,
        studioName: DEMO_TESTING_ACCOUNT.studioName,
        studioWhatsapp: DEMO_TESTING_ACCOUNT.whatsapp,
      }));
      setProjects(seeded);
      saveCachedProjects(ownerId, seeded);
    } else {
      setProjects(cached);
    }
    setStudio(loadCachedStudio(ownerId, user?.name));

    let cancelled = false;

    fetchOwnerProjects(ownerId).then(({ projects: list, error }) => {
      if (cancelled) return;
      if (list) {
        const hydrated = attachClientWhatsappToProjects(ownerId, list);
        setProjects(hydrated);
        saveCachedProjects(ownerId, hydrated);
      } else {
        setSyncError(error || 'Gagal memuat galeri dari server. Periksa koneksi internet kamu.');
      }
    });

    fetchStudioProfileFromCloud(ownerId).then((profile) => {
      if (cancelled || !profile) return;
      setStudio((prev) => {
        const merged = { ...prev, ...profile };
        saveCachedStudio(ownerId, merged);
        return merged;
      });
    });

    const unsubscribe = subscribeOwnerProjects(ownerId, (event, payload) => {
      setProjects((prev) => {
        const incoming =
          event === 'DELETE'
            ? null
            : attachClientWhatsappToProjects(ownerId, [payload as Project])[0];
        const next =
          event === 'DELETE' ? prev.filter((p) => p.id !== payload.id) : upsertInList(prev, incoming!);
        saveCachedProjects(ownerId, next);
        return next;
      });
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownerId]);

  // 2a. Auto-sync Dashboard realtime fallback (polling 15 detik + refresh instan saat balik ke tab browser)
  // Menjamin jumlah love klien (mis. 5/30) & status ('Lagi milih' / 'Udah kirim') otomatis ter-update di Dashboard
  // meski Supabase Realtime Publication belum diaktifkan.
  const [lastDashboardSyncAt, setLastDashboardSyncAt] = useState<string | null>(null);
  const [isSyncingDashboard, setIsSyncingDashboard] = useState(false);

  const refreshOwnerProjectsNow = async (silent = true) => {
    if (!ownerId) return;
    if (!silent) setIsSyncingDashboard(true);
    try {
      const { projects: list } = await fetchOwnerProjects(ownerId);
      if (list) {
        const hydrated = attachClientWhatsappToProjects(ownerId, list);
        setProjects(hydrated);
        saveCachedProjects(ownerId, hydrated);
        setLastDashboardSyncAt(new Date().toISOString());
      }
    } catch {
      // ignore transient network error
    } finally {
      if (!silent) setIsSyncingDashboard(false);
    }
  };

  useEffect(() => {
    if (!ownerId || currentView !== 'dashboard') return;
    let cancelled = false;

    const syncIfVisible = () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      refreshOwnerProjectsNow(true);
    };

    const interval = setInterval(syncIfVisible, 15000);
    window.addEventListener('focus', syncIfVisible);
    document.addEventListener('visibilitychange', syncIfVisible);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener('focus', syncIfVisible);
      document.removeEventListener('visibilitychange', syncIfVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownerId, currentView]);

  // 2b. Cross-tab real-time event bus (instant sync for multiple tabs on this device)
  useEffect(() => {
    return subscribeRealtime((event) => {
      if (event.type === 'PROJECT_UPDATED') {
        const updated = event.project;
        setProjects((prev) => upsertInList(prev, updated));
        setClientProject((prev) => {
          if (prev && (prev.id === updated.id || prev.slug === updated.slug)) {
            return {
              ...updated,
              photos: updated.photos && updated.photos.length > 0 ? updated.photos : prev.photos,
            };
          }
          return prev;
        });
      } else if (event.type === 'PROJECT_LOCKED_CHANGE') {
        setProjects((prev) =>
          prev.map((p) =>
            p.id === event.projectId
              ? { ...p, locked: event.locked, status: event.locked ? 'udah_kirim' : 'lagi_milih' }
              : p
          )
        );
        setClientProject((prev) =>
          prev && prev.id === event.projectId
            ? { ...prev, locked: event.locked, status: event.locked ? 'udah_kirim' : 'lagi_milih' }
            : prev
        );
      } else if (event.type === 'PROJECT_WATERMARK_CHANGE') {
        setProjects((prev) =>
          prev.map((p) => (p.id === event.projectId ? { ...p, hasWatermark: event.hasWatermark } : p))
        );
        setClientProject((prev) =>
          prev && prev.id === event.projectId ? { ...prev, hasWatermark: event.hasWatermark } : prev
        );
      } else if (event.type === 'PROJECT_SUBMITTED') {
        setProjects((prev) =>
          prev.map((p) =>
            p.id === event.projectId
              ? { ...p, status: 'udah_kirim', locked: true, selectedFileNames: event.selectedFileNames }
              : p
          )
        );
        setClientProject((prev) =>
          prev && prev.id === event.projectId
            ? { ...prev, status: 'udah_kirim', locked: true, selectedFileNames: event.selectedFileNames }
            : prev
        );
      }
    });
  }, []);

  // 3. Post-login routing (?view=fg after Google redirect, or a pending action)
  useEffect(() => {
    if (!authReady) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('p')) return;

    const pending = sessionStorage.getItem(POST_LOGIN_KEY) as PostLoginAction | null;
    const wantsDashboard = params.get('view') === 'fg' || pending !== null;

    if (wantsDashboard) {
      if (user) {
        sessionStorage.removeItem(POST_LOGIN_KEY);
        setDashboardTab('projects');
        setCurrentView('dashboard');
        if (pending === 'create') setIsCreateModalOpen(true);
      } else {
        setIsAuthModalOpen(true);
      }
      window.history.replaceState({}, '', window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady]);

  // 4. Kick logged-out users out of photographer screens
  useEffect(() => {
    if (authReady && !user && (currentView === 'dashboard' || currentView === 'project_detail')) {
      setCurrentView('landing');
    }
  }, [authReady, user, currentView]);

  // 4b. Sync browser/HP native Back button (popstate) so Preview returns cleanly
  useEffect(() => {
    const handlePopState = () => {
      const slugNow = new URLSearchParams(window.location.search).get('p');
      if (!slugNow && currentView === 'client') {
        if (user && previewReturnView === 'project_detail' && activeProjectId) {
          setCurrentView('project_detail');
        } else if (user) {
          setCurrentView('dashboard');
        } else {
          setCurrentView('landing');
        }
        setPreviewReturnView(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentView, user, previewReturnView, activeProjectId]);

  // 5. Client gallery: load project by slug via server RPC (client_get_project)
  useEffect(() => {
    if (!clientSlug) return;
    let cancelled = false;
    setClientAccessState('loading');
    setClientLoadError('');

    clientFetchProjectFromCloud(clientSlug, undefined, getDeviceId()).then((res) => {
      if (cancelled) return;

      if (res.status === 'pin_required') {
        setClientPinStudioName(res.studioName || '');
        setClientAccessState('pin_required');
        return;
      }

      if (res.status === 'expired') {
        setClientLoadError(res.error || 'Masa aktif galeri ini sudah berakhir.');
        setClientAccessState('expired');
        return;
      }

      if (res.status === 'not_found') {
        setClientAccessState('not_found');
        return;
      }

      if (res.status !== 'ok' || !res.project) {
        setClientLoadError(res.error || 'Gagal memuat galeri dari server.');
        setClientAccessState('error');
        return;
      }

      let opened = res.project;
      if (opened.status === 'belum_dibuka' && !opened.locked) {
        opened = { ...opened, status: 'lagi_milih', lastOpenedAt: new Date().toISOString() };
        clientUpdateProjectInCloud(opened, undefined, getDeviceId()).then((updateRes) => {
          if (!updateRes.ok && !cancelled) {
            setSyncError(updateRes.error || 'Gagal mencatat status buka galeri.');
          }
        });
      }
      setClientProject(opened);
      setClientAccessState('ready');
    });

    return () => {
      cancelled = true;
    };
  }, [clientSlug]);

  // 6. Active polling for client gallery via secured RPC client_get_project
  // Interval 20 detik (hemat kuota HP & CPU bcrypt Postgres) + jangan timpa pilihan saat autosave in-flight
  const clientSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clientSaveSeqRef = useRef(0);
  const clientInFlightRef = useRef(false);
  const clientProjectSlug = clientProject?.slug;
  useEffect(() => {
    if (!clientProjectSlug || clientAccessState !== 'ready') return;
    let isCancelled = false;
    const poll = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (clientInFlightRef.current || clientSaveTimerRef.current) return;
      try {
        const res = await clientFetchProjectFromCloud(clientProjectSlug, clientPin || undefined, getDeviceId());
        if (isCancelled || clientInFlightRef.current || clientSaveTimerRef.current) return;
        if (res.status === 'expired') {
          setClientProject(null);
          setClientLoadError(res.error || 'Masa aktif galeri ini sudah berakhir.');
          setClientAccessState('expired');
          return;
        }
        if (res.status !== 'ok' || !res.project) return;
        const remote = res.project;
        setClientProject((prev) => {
          if (!prev) return remote;
          if (
            prev.locked !== remote.locked ||
            prev.hasWatermark !== remote.hasWatermark ||
            prev.status !== remote.status ||
            prev.quota !== remote.quota ||
            prev.revisionRound !== remote.revisionRound ||
            prev.activeSelectorDeviceId !== remote.activeSelectorDeviceId
          ) {
            return {
              ...remote,
              photos: remote.photos && remote.photos.length > 0 ? remote.photos : prev.photos,
            };
          }
          return prev;
        });
      } catch {
        // ignore transient network error
      }
    };

    const interval = setInterval(poll, 20000);
    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }, [clientProjectSlug, clientAccessState, clientPin]);

  useEffect(() => {
    return () => {
      if (clientSaveTimerRef.current) clearTimeout(clientSaveTimerRef.current);
    };
  }, []);

  const handleVerifyClientPin = async (pinInput: string) => {
    if (!clientSlug) return { ok: false, error: 'Link galeri tidak valid.' };
    const res = await clientFetchProjectFromCloud(clientSlug, pinInput, getDeviceId());
    if (res.status === 'ok' && res.project) {
      let opened = res.project;
      setClientPin(pinInput);
      if (opened.status === 'belum_dibuka' && !opened.locked) {
        opened = { ...opened, status: 'lagi_milih', lastOpenedAt: new Date().toISOString() };
        clientUpdateProjectInCloud(opened, pinInput, getDeviceId()).then((updateRes) => {
          if (!updateRes.ok) {
            setSyncError(updateRes.error || 'Gagal mencatat status buka galeri.');
          }
        });
      }
      setClientProject(opened);
      setClientAccessState('ready');
      return { ok: true };
    }
    if (res.status === 'expired') {
      setClientLoadError(res.error || 'Masa aktif galeri ini sudah berakhir.');
      setClientAccessState('expired');
      return { ok: false, error: res.error };
    }
    if (res.status === 'not_found') {
      setClientAccessState('not_found');
      return { ok: false, error: 'Galeri tidak ditemukan.' };
    }
    return {
      ok: false,
      error: res.error,
      remainingAttempts: res.remainingAttempts,
      retryAfterSeconds: res.retryAfterSeconds,
    };
  };

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  const commitProjects = (next: Project[]) => {
    setProjects(next);
    if (ownerId) saveCachedProjects(ownerId, next);
  };

  const reportSyncResult = (res: CloudWriteResult, action: string) => {
    if (!res.ok) {
      setSyncError(res.error || `Gagal ${action} ke server. Perubahan belum tersimpan permanen.`);
    }
  };

  /** Run an action only when logged in; otherwise open Google login and resume after redirect. */
  const requireLogin = (action: PostLoginAction, run: () => void) => {
    if (user) {
      run();
      return;
    }
    sessionStorage.setItem(POST_LOGIN_KEY, action);
    setIsAuthModalOpen(true);
  };

  // ---------------------------------------------------------------------------
  // Photographer handlers
  // ---------------------------------------------------------------------------

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;

  const handleSelectProject = (project: Project) => {
    setActiveProjectId(project.id);
    setCurrentView('project_detail');
  };

  const handleCreateProject = async (newProject: Project): Promise<CloudWriteResult> => {
    if (!ownerId) {
      return { ok: false, error: 'Anda belum login. Silakan login terlebih dahulu.' };
    }
    const finalWa = newProject.studioWhatsapp || studio.whatsapp;
    const finalStudioName = newProject.studioName || studio.studioName;
    const stamped: Project = {
      ...newProject,
      ownerId,
      studioName: finalStudioName,
      studioWhatsapp: finalWa,
      waTemplate: newProject.waTemplate || studio.waTemplate,
      accentColor: newProject.accentColor || studio.accentColor,
    };

    // Wajib tunggu penyimpanan ke cloud berhasil — JANGAN fallback diam-diam ke localStorage!
    const cloudResult = await saveProjectToCloud(stamped, ownerId);
    if (!cloudResult.ok) {
      reportSyncResult(cloudResult, 'menyimpan galeri');
      return cloudResult;
    }

    // Hapus plaintext PIN dari state/cache lokal setelah tersimpan sebagai hash di server
    const sanitizedForLocal: Project = {
      ...stamped,
      pin: undefined,
      hasPin: Boolean(stamped.pin || stamped.hasPin),
    };

    commitProjects([sanitizedForLocal, ...projects]);
    saveProjectClientWhatsapp(ownerId, sanitizedForLocal.id, sanitizedForLocal.clientWhatsapp);
    setActiveProjectId(sanitizedForLocal.id);
    setCurrentView('project_detail');

    if ((finalWa && finalWa !== studio.whatsapp) || (finalStudioName && finalStudioName !== studio.studioName)) {
      handleUpdateStudio({
        ...studio,
        whatsapp: finalWa,
        studioName: finalStudioName,
      });
    }

    return { ok: true };
  };

  const handleSyncProjectFromServer = (synced: Project) => {
    commitProjects(upsertInList(projects, synced));
  };

  const handleUpdateProject = async (
    updated: Project,
    options?: { syncPhotos?: boolean },
  ): Promise<CloudWriteResult> => {
    if (!ownerId) {
      return { ok: false, error: 'Anda belum login.' };
    }
    const previous = projects;
    const sanitizedLocal: Project = {
      ...updated,
      pin: undefined,
      hasPin: Boolean(updated.hasPin),
    };
    commitProjects(upsertInList(projects, sanitizedLocal));
    if (typeof updated.clientWhatsapp === 'string') {
      saveProjectClientWhatsapp(ownerId, updated.id, updated.clientWhatsapp);
    }
    broadcastEvent({ type: 'PROJECT_UPDATED', project: sanitizedLocal });

    const res = await saveProjectToCloud(updated, ownerId, !options?.syncPhotos);
    if (!res.ok) {
      commitProjects(previous);
      reportSyncResult(res, 'memperbarui galeri');
    }
    return res;
  };

  const handleDeleteProject = (id: string) => {
    if (!ownerId) return;
    const previous = projects;
    commitProjects(projects.filter((p) => p.id !== id));
    saveProjectClientWhatsapp(ownerId, id, '');
    setActiveProjectId(null);
    setCurrentView('dashboard');
    deleteProjectFromCloud(id, ownerId).then((res) => {
      if (!res.ok) {
        commitProjects(previous);
        reportSyncResult(res, 'menghapus galeri');
      }
    });
  };

  const handleUpdateStudio = (updated: StudioProfile) => {
    if (!ownerId) return;
    const prevStudio = studio;
    const prevProjects = projects;
    setStudio(updated);
    saveCachedStudio(ownerId, updated);
    const nextProjects = projects.map((p) => ({
      ...p,
      studioName: updated.studioName,
      studioWhatsapp: updated.whatsapp,
      waTemplate: updated.waTemplate,
      accentColor: updated.accentColor,
    }));
    commitProjects(nextProjects);

    if (clientProject) {
      setClientProject((prev) =>
        prev
          ? {
              ...prev,
              studioName: updated.studioName,
              studioWhatsapp: updated.whatsapp,
              waTemplate: updated.waTemplate,
              accentColor: updated.accentColor,
            }
          : prev
      );
    }
    saveStudioProfileToCloud(ownerId, updated).then((res) => {
      if (!res.ok) {
        setStudio(prevStudio);
        saveCachedStudio(ownerId, prevStudio);
        commitProjects(prevProjects);
        reportSyncResult(res, 'menyimpan profil studio');
      }
    });
  };

  const handleLogout = async () => {
    clearOwnerCache(ownerId);
    await signOutUser();
    setUser(null);
    setProjects([]);
    setActiveProjectId(null);
    setCurrentView('landing');
  };

  const handleOpenDashboard = () => {
    requireLogin('dashboard', () => {
      setDashboardTab('projects');
      setCurrentView('dashboard');
      window.history.pushState({}, '', window.location.pathname);
    });
  };

  const handleCreateGallery = () => {
    requireLogin('create', () => setIsCreateModalOpen(true));
  };

  const handleOpenLanding = () => {
    setCurrentView('landing');
    window.history.pushState({}, '', window.location.pathname);
  };

  /** Photographer previews their own gallery as the client sees it. */
  const handleOpenClientView = (slug: string, returnTo?: 'project_detail' | 'dashboard') => {
    const match = projects.find((p) => p.slug === slug || p.id === slug);
    if (!match) return;
    setActiveProjectId(match.id);
    setPreviewReturnView(returnTo || (currentView === 'project_detail' ? 'project_detail' : 'dashboard'));
    setClientProject(match);
    setClientAccessState('ready');
    setCurrentView('client');
    window.history.pushState({}, '', `${window.location.pathname}?p=${match.slug}`);
  };

  const handleBackFromPreview = () => {
    window.history.pushState({}, '', window.location.pathname);
    if (previewReturnView === 'project_detail' && (activeProjectId || clientProject?.id)) {
      if (!activeProjectId && clientProject?.id) {
        setActiveProjectId(clientProject.id);
      }
      setCurrentView('project_detail');
      setPreviewReturnView(null);
      return;
    }
    setDashboardTab('projects');
    setCurrentView('dashboard');
    setPreviewReturnView(null);
  };

  // ---------------------------------------------------------------------------
  // Client handlers (go through the restricted RPC — server enforces PIN & quota)
  // ---------------------------------------------------------------------------

  const flushClientUpdateNow = async (
    updated: Project,
    previous: Project | null,
    seq: number,
  ): Promise<CloudWriteResult> => {
    clientInFlightRef.current = true;
    try {
      const res = await clientUpdateProjectInCloud(updated, clientPin || undefined, getDeviceId());
      // Abaikan respons basi jika sudah ada perubahan lebih baru dari user
      if (seq !== clientSaveSeqRef.current) {
        return { ok: true };
      }
      if (!res.ok) {
        if (previous) setClientProject(previous);
        reportSyncResult(res, 'menyimpan pilihan');
        return { ok: false, code: res.code, error: res.error };
      }
      setClientProject((curr) =>
        curr
          ? {
              ...curr,
              status: res.status || curr.status,
              locked: typeof res.locked === 'boolean' ? res.locked : curr.locked,
              selectedFileNames: res.selectedFileNames || curr.selectedFileNames,
              submissionHistory: res.submissionHistory || curr.submissionHistory,
            }
          : curr
      );
      return { ok: true };
    } finally {
      if (seq === clientSaveSeqRef.current) {
        clientInFlightRef.current = false;
      }
    }
  };

  const applyClientUpdate = (updated: Project, options?: { immediate?: boolean }): Promise<CloudWriteResult> => {
    const previous = clientProject;
    const seq = ++clientSaveSeqRef.current;

    if (clientSaveTimerRef.current) {
      clearTimeout(clientSaveTimerRef.current);
      clientSaveTimerRef.current = null;
    }

    setClientProject(updated);
    broadcastEvent({ type: 'PROJECT_UPDATED', project: updated });
    if (ownerId && updated.ownerId === ownerId) commitProjects(upsertInList(projects, updated));

    if (options?.immediate) {
      return flushClientUpdateNow(updated, previous, seq);
    }

    // Debounce 450ms saat klien tap cepat di HP agar tidak bentrok race-condition & hemat bcrypt
    return new Promise((resolve) => {
      clientSaveTimerRef.current = setTimeout(() => {
        clientSaveTimerRef.current = null;
        flushClientUpdateNow(updated, previous, seq).then(resolve);
      }, 450);
    });
  };

  const handleClientUpdateSelections = (fileNames: string[]) => {
    if (!clientProject) return;
    const deviceId = getDeviceId();
    applyClientUpdate({
      ...clientProject,
      selectedFileNames: fileNames,
      status: clientProject.status === 'belum_dibuka' ? 'lagi_milih' : clientProject.status,
      activeSelectorDeviceId: clientProject.activeSelectorDeviceId || deviceId,
    });
  };

  const handleClientSubmitFinal = async (): Promise<CloudWriteResult> => {
    if (!clientProject) {
      return { ok: false, error: 'Galeri tidak aktif.' };
    }
    const now = new Date().toISOString();
    return applyClientUpdate(
      {
        ...clientProject,
        locked: true,
        status: 'udah_kirim',
        submittedAt: now,
        submissionHistory: [
          ...clientProject.submissionHistory,
          { round: clientProject.revisionRound, fileNames: clientProject.selectedFileNames, submittedAt: now },
        ],
      },
      { immediate: true },
    );
  };

  const handleClientTakeover = () => {
    if (!clientProject) return;
    applyClientUpdate({ ...clientProject, activeSelectorDeviceId: getDeviceId() }, { immediate: true });
  };

  const isOwnerPreview = !!(clientProject && ownerId && clientProject.ownerId === ownerId);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div style={{ position: 'relative', minHeight: '100vh' }}>
      {currentView === 'landing' && (
        <LandingPage
          onCreateGallery={handleCreateGallery}
          onOpenDashboard={handleOpenDashboard}
          onOpenRawTool={() => setIsRawToolOpen(true)}
          onOpenLogin={() => setIsAuthModalOpen(true)}
          user={user}
        />
      )}

      {currentView === 'dashboard' && user && (
        <FgDashboard
          projects={projects}
          studio={studio}
          user={user}
          defaultTab={dashboardTab}
          onSelectProject={handleSelectProject}
          onCreateProject={handleCreateProject}
          onUpdateProject={handleUpdateProject}
          onDeleteProject={handleDeleteProject}
          onUpdateStudio={handleUpdateStudio}
          onOpenClientView={(slug) => handleOpenClientView(slug, 'dashboard')}
          onOpenRawTool={() => setIsRawToolOpen(true)}
          onOpenLanding={handleOpenLanding}
          onOpenLogin={() => setIsAuthModalOpen(true)}
          onLogout={handleLogout}
          onRefreshProjects={() => refreshOwnerProjectsNow(false)}
          isRefreshing={isSyncingDashboard}
          lastSyncedAt={lastDashboardSyncAt}
        />
      )}

      {currentView === 'project_detail' && user && activeProject && (
        <FgProjectDetail
          project={activeProject}
          studio={studio}
          onBack={handleOpenDashboard}
          onUpdateProject={handleUpdateProject}
          onSyncProjectFromServer={handleSyncProjectFromServer}
          onOpenClientView={(slug) => handleOpenClientView(slug, 'project_detail')}
          onOpenRawTool={() => setIsRawToolOpen(true)}
          onDeleteProject={handleDeleteProject}
        />
      )}

      {currentView === 'client' && clientAccessState === 'pin_required' && !clientProject && (
        <ClientPinModal
          studioName={clientPinStudioName}
          onVerifyPin={handleVerifyClientPin}
          onBack={user ? handleOpenDashboard : handleOpenLanding}
          backLabel={user ? 'Kembali ke Dashboard' : 'Kembali ke Beranda'}
        />
      )}

      {currentView === 'client' && clientProject && (
        <ClientGallery
          project={clientProject}
          studio={studioFromProject(clientProject)}
          onUpdateSelections={handleClientUpdateSelections}
          onSubmitFinal={handleClientSubmitFinal}
          onTakeover={handleClientTakeover}
          isOwnerPreview={isOwnerPreview}
          onBackFromPreview={isOwnerPreview ? handleBackFromPreview : undefined}
          backFromPreviewLabel={
            previewReturnView === 'project_detail' ? 'Kembali ke Detail Project' : 'Kembali ke Dashboard'
          }
          onBackToDashboard={isOwnerPreview ? handleOpenDashboard : undefined}
        />
      )}

      {currentView === 'client' && !clientProject && clientAccessState !== 'pin_required' && (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '10px',
            padding: '24px',
            textAlign: 'center',
            backgroundColor: 'var(--bg)',
          }}
        >
          <span style={{ fontSize: '40px' }}>
            {clientAccessState === 'not_found'
              ? '🔍'
              : clientAccessState === 'expired'
                ? '⏳'
                : clientAccessState === 'error'
                  ? '⚠️'
                  : '📸'}
          </span>
          <h1 style={{ fontSize: '19px', fontWeight: 700, color: 'var(--text)' }}>
            {clientAccessState === 'not_found'
              ? 'Galeri nggak ketemu nih'
              : clientAccessState === 'expired'
                ? 'Masa aktif galeri udah habis'
                : clientAccessState === 'error'
                  ? 'Gagal buka galeri'
                  : 'Lagi buka galeri...'}
          </h1>
          {clientAccessState === 'not_found' && (
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)', maxWidth: '340px', lineHeight: 1.5 }}>
              Link galeri mungkin salah ketik atau udah dihapus. Coba chat fotografermu buat minta link terbaru ya.
            </p>
          )}
          {(clientAccessState === 'expired' || clientAccessState === 'error') && (
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)', maxWidth: '360px', lineHeight: 1.5 }}>
              {clientLoadError || 'Coba hubungi fotografermu untuk info lebih lanjut ya.'}
            </p>
          )}
          {clientAccessState !== 'loading' && (
            <button
              type="button"
              onClick={user ? handleOpenDashboard : handleOpenLanding}
              className="pill-btn pill-btn-secondary"
              style={{ marginTop: '10px', height: '42px', padding: '0 18px', fontSize: '13.5px', fontWeight: 700 }}
            >
              ← {user ? 'Kembali ke Dashboard' : 'Kembali ke Beranda'}
            </button>
          )}
        </div>
      )}

      <FgNewProjectModal
        isOpen={isCreateModalOpen && !!user}
        onClose={() => setIsCreateModalOpen(false)}
        onProjectCreated={handleCreateProject}
        studio={studio}
      />

      <StandaloneRawMatcherModal
        isOpen={isRawToolOpen}
        onClose={() => {
          setIsRawToolOpen(false);
          if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tool') === 'raw') {
            const url = new URL(window.location.href);
            url.searchParams.delete('tool');
            window.history.replaceState({}, '', url.pathname + (url.search ? url.search : '') + url.hash);
          }
        }}
        onCreateGallery={handleCreateGallery}
      />

      <FgAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => {
          setIsAuthModalOpen(false);
          sessionStorage.removeItem(POST_LOGIN_KEY);
        }}
        onSuccess={(loggedUser) => {
          setUser(loggedUser);
          setIsAuthModalOpen(false);
          const pending = sessionStorage.getItem(POST_LOGIN_KEY) as PostLoginAction | null;
          sessionStorage.removeItem(POST_LOGIN_KEY);
          setDashboardTab('projects');
          setCurrentView('dashboard');
          if (pending === 'create') {
            setIsCreateModalOpen(true);
          }
        }}
      />

      {/* Global Developer Feedback, Privacy & Terms Footer */}
      <footer
        style={{
          borderTop: '1px solid rgba(0, 0, 0, 0.08)',
          backgroundColor: '#FBFBFD',
          padding: '18px 20px',
          paddingBottom:
            currentView === 'client'
              ? 'calc(96px + env(safe-area-inset-bottom))'
              : 'calc(20px + env(safe-area-inset-bottom))',
          fontSize: '12.5px',
          color: '#6E6E73',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            maxWidth: '1080px',
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: '8px 12px',
            lineHeight: 1.5,
          }}
        >
          <span>Ada kendala, saran, atau pengaduan? Hubungi developer via email:</span>
          <a
            href="mailto:officialtandain@gmail.com?subject=Saran%20%2F%20Pengaduan%20Tandain"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              color: '#0071E3',
              fontWeight: 600,
              textDecoration: 'none',
              padding: '4px 10px',
              borderRadius: '999px',
              backgroundColor: 'rgba(0, 113, 227, 0.08)',
            }}
          >
            <Mail size={13} />
            officialtandain@gmail.com
          </a>
          <span aria-hidden="true" style={{ opacity: 0.4 }}>•</span>
          <button
            type="button"
            onClick={() => setLegalModalTab('privacy')}
            style={{
              color: '#1D1D1F',
              fontWeight: 600,
              fontSize: '12.5px',
              textDecoration: 'underline',
              textUnderlineOffset: '3px',
              cursor: 'pointer',
              padding: '4px 2px',
            }}
          >
            Kebijakan Privasi
          </button>
          <span aria-hidden="true" style={{ opacity: 0.4 }}>·</span>
          <button
            type="button"
            onClick={() => setLegalModalTab('terms')}
            style={{
              color: '#1D1D1F',
              fontWeight: 600,
              fontSize: '12.5px',
              textDecoration: 'underline',
              textUnderlineOffset: '3px',
              cursor: 'pointer',
              padding: '4px 2px',
            }}
          >
            Syarat Layanan
          </button>
        </div>
      </footer>

      <LegalModal
        isOpen={legalModalTab !== null}
        initialTab={legalModalTab || 'privacy'}
        onClose={() => setLegalModalTab(null)}
      />

      {syncError && (
        <div
          role="alert"
          onClick={() => setSyncError('')}
          style={{
            position: 'fixed',
            left: '50%',
            bottom: currentView === 'client'
              ? 'calc(92px + env(safe-area-inset-bottom))'
              : 'calc(24px + env(safe-area-inset-bottom))',
            transform: 'translateX(-50%)',
            zIndex: 2000,
            maxWidth: 'calc(100% - 32px)',
            padding: '12px 16px',
            borderRadius: '14px',
            backgroundColor: '#1D1D1F',
            color: '#FFFFFF',
            fontSize: '13px',
            fontWeight: 500,
            boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
            cursor: 'pointer',
          }}
        >
          ⚠️ {syncError} <span style={{ opacity: 0.6, marginLeft: '6px' }}>Tutup</span>
        </div>
      )}
    </div>
  );
}

export default App;
