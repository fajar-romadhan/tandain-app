// Lightweight PWA & Offline status manager for Tandain (specifically powering Offline Sortir RAW WA)

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let swReady = false;
const listeners = new Set<() => void>();

const notify = () => {
  listeners.forEach((cb) => cb());
};

export const initPwaSupport = () => {
  if (typeof window === 'undefined') return;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e as BeforeInstallPromptEvent;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    notify();
  });

  if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
    const registerSw = () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then(() => {
          // Hanya tandai siap offline setelah SW benar-benar aktif & selesai pre-cache bundel JS/CSS
          swReady = true;
          notify();
        })
        .catch(() => {
          // Ignore SW registration failure on restricted browsers / Incognito
        });
    };

    if (document.readyState === 'complete') {
      registerSw();
    } else {
      window.addEventListener('load', registerSw, { once: true });
    }
  }
};

export const subscribePwaState = (cb: () => void): (() => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export const canInstallPwa = (): boolean => deferredInstallPrompt !== null;

export const isPwaOfflineReady = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  return swReady || Boolean(navigator.serviceWorker?.controller);
};

export const isStandaloneInstalled = (): boolean => {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean((navigator as any).standalone)
  );
};

export const promptInstallPwa = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
  if (!deferredInstallPrompt) return 'unavailable';
  try {
    await deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      deferredInstallPrompt = null;
      notify();
    }
    return outcome;
  } catch {
    return 'unavailable';
  }
};
