import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { StatusBar, Style } from '@capacitor/status-bar';
import { isNativeAndroidRuntime } from '../config/api';
import { sanitizeExternalHttpsUrl } from '../services/mediaPlayer';
import type { ModuleId } from '../types/modules';
import { resolveAndroidDeepLink } from './androidGlanceBridge';

export type AndroidBackAction =
  | { type: 'close-overlay' }
  | { type: 'navigate-home' }
  | { type: 'minimize-app' };

/**
 * Deterministic Android physical Back button priority:
 * 1. Close open menus/sheets/overlays first.
 * 2. Return to "inicio" when currently on any other module.
 * 3. Minimize the app when already on "inicio" with no overlays open.
 */
export function resolveAndroidBackAction(state: {
  hasOpenOverlay: boolean;
  activeModule: ModuleId;
}): AndroidBackAction {
  if (state.hasOpenOverlay) {
    return { type: 'close-overlay' };
  }
  if (state.activeModule !== 'inicio') {
    return { type: 'navigate-home' };
  }
  return { type: 'minimize-app' };
}

/**
 * Opens external HTTPS links (news articles, YouTube, official streams) in the native
 * Android browser / Custom Tabs when running inside Capacitor, preserving SPA navigation state.
 */
export async function openExternalHttpsUrl(rawUrl: string): Promise<boolean> {
  const safeUrl = sanitizeExternalHttpsUrl(rawUrl);
  if (!safeUrl) {
    return false;
  }

  if (isNativeAndroidRuntime()) {
    try {
      await Browser.open({
        url: safeUrl,
        toolbarColor: '#09090B',
        presentationStyle: 'popover',
      });
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export async function configureNativeStatusBar(): Promise<void> {
  if (!isNativeAndroidRuntime()) {
    return;
  }
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: '#09090B' });
  } catch {
    // Non-fatal on devices/webviews that restrict StatusBar plugin calls
  }
}

export interface NativeAndroidBindingOptions {
  getActiveModule: () => ModuleId;
  hasOpenOverlay: () => boolean;
  closeTopOverlay: () => void;
  navigateToModule: (id: ModuleId) => void;
}

/**
 * Registers Capacitor Android native behaviors:
 * - Dark StatusBar (#09090B)
 * - Cold-start & warm-start centraltricolor:// deep links via resolveAndroidDeepLink()
 * - Physical Back button handling (close overlay -> Inicio -> minimize app)
 * - External HTTPS link interception so YouTube & news open in external browser/app
 *   without replacing the WebView SPA state.
 *
 * Safe no-op in standard Web / AI Studio browsers.
 */
export function attachNativeAndroidRuntime(
  options: NativeAndroidBindingOptions
): () => void {
  if (!isNativeAndroidRuntime()) {
    return () => {};
  }

  let disposed = false;
  const removers: Array<() => Promise<void> | void> = [];

  void configureNativeStatusBar();

  // Cold-start deep link (app launched directly from centraltricolor://...)
  void CapacitorApp.getLaunchUrl()
    .then((launch) => {
      if (disposed || !launch?.url) {
        return;
      }
      const targetModule = resolveAndroidDeepLink(launch.url);
      options.navigateToModule(targetModule);
    })
    .catch(() => {
      // Ignore unavailable launch URL
    });

  // Warm-start deep link (app already running in background)
  void CapacitorApp.addListener('appUrlOpen', (event) => {
    if (disposed || !event?.url) {
      return;
    }
    const targetModule = resolveAndroidDeepLink(event.url);
    options.navigateToModule(targetModule);
  })
    .then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        removers.push(() => handle.remove());
      }
    })
    .catch(() => {
      // Non-fatal
    });

  // Physical Android Back button handling
  void CapacitorApp.addListener('backButton', () => {
    if (disposed) {
      return;
    }
    const action = resolveAndroidBackAction({
      hasOpenOverlay: options.hasOpenOverlay(),
      activeModule: options.getActiveModule(),
    });
    if (action.type === 'close-overlay') {
      options.closeTopOverlay();
      return;
    }
    if (action.type === 'navigate-home') {
      options.navigateToModule('inicio');
      return;
    }
    void CapacitorApp.minimizeApp();
  })
    .then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        removers.push(() => handle.remove());
      }
    })
    .catch(() => {
      // Non-fatal
    });

  // Delegated external link interceptor for <a target="_blank" href="https://...">
  const handleExternalLinkClick = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) {
      return;
    }
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest<HTMLAnchorElement>('a[href]');
    if (!anchor) {
      return;
    }
    const href = anchor.getAttribute('href');
    if (!href) {
      return;
    }
    const isExternalTarget = anchor.target === '_blank' || /^https:\/\//i.test(href);
    if (!isExternalTarget) {
      return;
    }
    const safeUrl = sanitizeExternalHttpsUrl(href);
    if (!safeUrl) {
      return;
    }
    // Keep same-origin links inside the app WebView
    if (typeof window !== 'undefined' && safeUrl.startsWith(window.location.origin)) {
      return;
    }
    event.preventDefault();
    void openExternalHttpsUrl(safeUrl);
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('click', handleExternalLinkClick);
    removers.push(() => {
      document.removeEventListener('click', handleExternalLinkClick);
    });
  }

  return () => {
    disposed = true;
    for (const remove of removers) {
      void remove();
    }
  };
}
