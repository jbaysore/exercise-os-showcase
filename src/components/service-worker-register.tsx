"use client";

import { useEffect } from "react";

function basePath(): string {
  const raw = process.env.NEXT_PUBLIC_PRAXIS_BASE_PATH?.trim() || "";
  if (!raw) return "";
  return raw.startsWith("/") ? raw.replace(/\/$/, "") : `/${raw.replace(/\/$/, "")}`;
}

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    const base = basePath();
    const swUrl = `${base}/sw.js`;
    const scope = base ? `${base}/` : "/";
    const register = () => {
      navigator.serviceWorker.register(swUrl, { scope }).catch(() => {
        /* ignore — offline cache is best-effort */
      });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register);
    return () => window.removeEventListener("load", register);
  }, []);
  return null;
}
