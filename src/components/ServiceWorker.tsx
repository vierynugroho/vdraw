"use client";

import { useEffect } from "react";

/** Registers /sw.js (offline support + installability) in production builds. */
export default function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // offline support is optional
    });
  }, []);
  return null;
}
