/**
 * PWA Service Worker Update Checker & Lifecycle Controller
 * Path: src/lib/pwa/updateChecker.ts
 */

export interface UpdateCheckResult {
  hasUpdate: boolean;
  message: string;
  unavailable?: boolean;
}

let updateAvailableListener: (() => void) | null = null;
let isUpdateAvailable = false;

/**
 * Initializes Service Worker update listeners (visibility change, updatefound, controllerchange).
 */
export function initUpdateChecker(onUpdateAvailable: () => void): () => void {
  updateAvailableListener = onUpdateAvailable;

  if (typeof globalThis.navigator === "undefined" || !("serviceWorker" in globalThis.navigator)) {
    return () => {};
  }

  const workers = globalThis.navigator.serviceWorker;
  let previous = workers.controller;
  let active = true;
  const cleanup: Array<() => void> = [];
  const announce = () => {
    if (!active) return;
    isUpdateAvailable = true;
    onUpdateAvailable();
    globalThis.dispatchEvent?.(new Event("pwaUpdateAvailable"));
  };
  const visible = () => {
    if (globalThis.document?.visibilityState === "visible") void checkForAppUpdate();
  };
  const changed = () => {
    const old = previous;
    previous = workers.controller;
    // clientsClaim() after the very first install is not an update.
    if (old && previous && previous !== old) announce();
  };
  const watch = (worker: ServiceWorker | null) => {
    if (!worker || !workers.controller) return;
    const state = () => {
      if (worker.state === "installed") announce();
    };
    worker.addEventListener("statechange", state);
    cleanup.push(() => worker.removeEventListener("statechange", state));
  };
  globalThis.document?.addEventListener("visibilitychange", visible);
  workers.addEventListener("controllerchange", changed);
  void workers.getRegistration().then((reg) => {
    if (!active || !reg) return;
    if (reg.waiting && workers.controller) announce();
    watch(reg.installing);
    const found = () => watch(reg.installing);
    reg.addEventListener("updatefound", found);
    cleanup.push(() => reg.removeEventListener("updatefound", found));
  }).catch(() => {/* Manual checks can report unavailable storage. */});
  return () => {
    active = false;
    for (const remove of cleanup) remove();
    globalThis.document?.removeEventListener("visibilitychange", visible);
    workers.removeEventListener("controllerchange", changed);
    if (updateAvailableListener === onUpdateAvailable) updateAvailableListener = null;
  };
}

/**
 * Manually checks for Service Worker updates.
 */
export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  if (typeof globalThis.navigator === "undefined" || !("serviceWorker" in globalThis.navigator)) {
    return {
      unavailable: true,
      hasUpdate: false,
      message: "Service worker not supported in this environment",
    };
  }

  try {
    const reg = await globalThis.navigator.serviceWorker.getRegistration();
    if (!reg || !globalThis.navigator.serviceWorker.controller) {
      return { unavailable: true, hasUpdate: false, message: "No active service worker found" };
    }

    if (reg.waiting) {
      isUpdateAvailable = true;
      if (updateAvailableListener) updateAvailableListener();
      return { hasUpdate: true, message: "New version ready to install" };
    }

    await reg.update();

    if (reg.waiting) {
      isUpdateAvailable = true;
      if (updateAvailableListener) updateAvailableListener();
      return { hasUpdate: true, message: "Update ready" };
    }

    return {
      hasUpdate: isUpdateAvailable,
      message: isUpdateAvailable ? "New version ready" : "App is up to date",
    };
  } catch (err) {
    return {
      hasUpdate: false,
      unavailable: true,
      message: `Update check failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * Immediately applies the update by posting skipWaiting and reloading the page.
 */
export function applyAppUpdate(): void {
  const reload = () => {
    if (typeof globalThis.location !== "undefined") {
      globalThis.location.reload();
    }
  };

  if (typeof globalThis.navigator !== "undefined" && "serviceWorker" in globalThis.navigator) {
    globalThis.navigator.serviceWorker.getRegistration().then((reg) => {
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: "SKIP_WAITING" });
      }
      reload();
    }).catch(() => {
      reload();
    });
  } else {
    reload();
  }
}

/**
 * Returns whether an update is currently known to be available.
 */
export function getIsUpdateAvailable(): boolean {
  return isUpdateAvailable;
}
