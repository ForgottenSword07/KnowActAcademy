import { useEffect, useState } from 'preact/hooks';
import { appBaseURL } from './app-base';
import { ensurePwaServiceWorker } from './offline-client';

export type InstallPlatform = 'ios' | 'android' | 'macos' | 'windows' | 'linux' | 'other';
export type InstallBrowser = 'safari' | 'chrome' | 'edge' | 'firefox' | 'samsung' | 'other';
export type InstallPromptOutcome = 'accepted' | 'dismissed';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{ outcome: InstallPromptOutcome; platform: string }>;
  prompt(): Promise<void>;
}

export interface PwaSnapshot {
  standalone: boolean;
  canPrompt: boolean;
  platform: InstallPlatform;
  browser: InstallBrowser;
  installed: boolean;
  promptOutcome: InstallPromptOutcome | '';
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedInSession = false;
let promptOutcome: InstallPromptOutcome | '' = '';
let listenersAttached = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function attachPwaListeners(): void {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    installedInSession = false;
    promptOutcome = '';
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedInSession = true;
    promptOutcome = 'accepted';
    notify();
  });
  if (typeof window.matchMedia === 'function') {
    for (const mode of ['standalone', 'fullscreen', 'window-controls-overlay']) {
      try {
        const query = window.matchMedia(`(display-mode: ${mode})`);
        query.addEventListener?.('change', () => notify());
      } catch {
        /* display-mode queries are optional */
      }
    }
  }
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    for (const mode of ['standalone', 'fullscreen', 'window-controls-overlay']) {
      try {
        if (window.matchMedia(`(display-mode: ${mode})`).matches) return true;
      } catch {
        /* ignore unsupported media queries */
      }
    }
  }
  return typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function detectInstallPlatform(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0,
  platform = typeof navigator !== 'undefined' ? navigator.platform || '' : '',
): InstallPlatform {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/macintosh/.test(ua) && maxTouchPoints > 1) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (/windows|win32|win64/.test(ua)) return 'windows';
  if (/macintosh|mac os x/.test(ua) || platform.toLowerCase().includes('mac')) return 'macos';
  if (/linux|x11|cros/.test(ua) || platform.toLowerCase().includes('linux')) return 'linux';
  return 'other';
}

export function detectInstallBrowser(userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : ''): InstallBrowser {
  const ua = userAgent.toLowerCase();
  if (/edg\//.test(ua) || /edga\//.test(ua) || /edgios\//.test(ua)) return 'edge';
  if (/firefox\/|fxios\//.test(ua)) return 'firefox';
  if (/samsungbrowser\//.test(ua)) return 'samsung';
  if (/crios\//.test(ua)) return 'chrome';
  if (/chrome\//.test(ua) || /chromium\//.test(ua)) return 'chrome';
  if (/safari\//.test(ua)) return 'safari';
  return 'other';
}

export function getPwaSnapshot(): PwaSnapshot {
  attachPwaListeners();
  return {
    standalone: isStandaloneMode(),
    canPrompt: Boolean(deferredPrompt),
    platform: detectInstallPlatform(),
    browser: detectInstallBrowser(),
    installed: installedInSession,
    promptOutcome,
  };
}

export function usePwaStatus(): PwaSnapshot {
  const [snapshot, setSnapshot] = useState<PwaSnapshot>(() => getPwaSnapshot());
  useEffect(() => {
    attachPwaListeners();
    const refresh = () => setSnapshot(getPwaSnapshot());
    refresh();
    listeners.add(refresh);
    return () => {
      listeners.delete(refresh);
    };
  }, []);
  return snapshot;
}

export async function promptPwaInstall(): Promise<{ outcome: InstallPromptOutcome | 'unavailable' }> {
  attachPwaListeners();
  const event = deferredPrompt;
  if (!event) return { outcome: 'unavailable' };
  try {
    await event.prompt();
    const choice = await event.userChoice;
    deferredPrompt = null;
    promptOutcome = choice.outcome;
    if (choice.outcome === 'accepted') installedInSession = true;
    notify();
    return { outcome: choice.outcome };
  } catch {
    deferredPrompt = null;
    notify();
    return { outcome: 'unavailable' };
  }
}

export function getInstallPromptDismissedKey(): string {
  return 'zhixing-install-prompt-dismissed:' + appBaseURL().pathname;
}

export function isInstallPromptDismissed(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(getInstallPromptDismissedKey()) === '1';
  } catch {
    return false;
  }
}

export function setInstallPromptDismissed(dismissed: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (dismissed) localStorage.setItem(getInstallPromptDismissedKey(), '1');
    else localStorage.removeItem(getInstallPromptDismissedKey());
  } catch {
    /* ignore storage errors */
  }
}

export function initPwa(): void {
  attachPwaListeners();
  void ensurePwaServiceWorker().catch(() => {
    /* PWA service worker registration is best-effort. */
  });
}
