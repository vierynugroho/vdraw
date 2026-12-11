"use client";

import { useCallback, useEffect, useState } from "react";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    /** set by the early inline script in layout.tsx (the event can fire before React mounts) */
    __vdrawInstallPrompt?: BeforeInstallPromptEvent | null;
    __vdrawInstalled?: boolean;
  }
}

/** Inline script for <head>: keeps the install prompt event even if it fires before the app loads. */
export const INSTALL_CAPTURE_SCRIPT = `
window.addEventListener("beforeinstallprompt", function (e) {
  e.preventDefault();
  window.__vdrawInstallPrompt = e;
  window.dispatchEvent(new Event("vdraw:installable"));
});
window.addEventListener("appinstalled", function () {
  window.__vdrawInstallPrompt = null;
  window.__vdrawInstalled = true;
  window.dispatchEvent(new Event("vdraw:installed"));
});`;

const isStandalone = () =>
  window.__vdrawInstalled === true ||
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** browsers without an install prompt, where the user installs from a menu */
function manualPlatform(): "ios" | "mac-safari" | null {
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (iOS) return "ios";
  const safari = /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS/.test(ua);
  if (safari && /Macintosh/.test(ua)) return "mac-safari";
  return null;
}

export type InstallResult = "accepted" | "dismissed" | "ios" | "mac-safari" | "unavailable";

/**
 * PWA install state.
 * - `canInstall`: show an Install button
 * - `install()`: opens the browser prompt, or returns which manual instructions to show
 */
export function useInstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    () => window.__vdrawInstallPrompt ?? null,
  );
  const [installed, setInstalled] = useState(isStandalone);
  const [manual] = useState(manualPlatform);

  useEffect(() => {
    const onInstallable = () => setDeferred(window.__vdrawInstallPrompt ?? null);
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    // in case the inline script didn't run (e.g. blocked), listen directly too
    const onPrompt = (e: Event) => {
      e.preventDefault();
      window.__vdrawInstallPrompt = e as BeforeInstallPromptEvent;
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("vdraw:installable", onInstallable);
    window.addEventListener("vdraw:installed", onInstalled);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("vdraw:installable", onInstallable);
      window.removeEventListener("vdraw:installed", onInstalled);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = useCallback(async (): Promise<InstallResult> => {
    if (deferred) {
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      // a prompt event can only be used once
      window.__vdrawInstallPrompt = null;
      setDeferred(null);
      return outcome;
    }
    return manual ?? "unavailable";
  }, [deferred, manual]);

  return { canInstall: !installed && (!!deferred || !!manual), install };
}
