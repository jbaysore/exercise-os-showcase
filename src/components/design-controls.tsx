"use client";

import { useEffect, useSyncExternalStore } from "react";

const STORAGE_KEY = "praxis-design";

type DesignPrefs = {
  accent: "blue" | "teal" | "amber";
  density: "comfortable" | "compact";
  /** How much horizontal room the content column is allowed to take. */
  width: "comfortable" | "wide" | "full";
};

const defaults: DesignPrefs = {
  accent: "blue",
  density: "comfortable",
  width: "wide",
};

function applyPrefs(prefs: DesignPrefs) {
  const root = document.documentElement;
  root.dataset.accent = prefs.accent;
  root.dataset.density = prefs.density;
  root.dataset.width = prefs.width;
}

function readRaw(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function parsePrefs(raw: string | null): DesignPrefs {
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<DesignPrefs>;
    return {
      accent:
        parsed.accent === "teal" || parsed.accent === "amber"
          ? parsed.accent
          : "blue",
      density: parsed.density === "compact" ? "compact" : "comfortable",
      width:
        parsed.width === "comfortable" || parsed.width === "full"
          ? parsed.width
          : "wide",
    };
  } catch {
    return defaults;
  }
}

/**
 * localStorage is the source of truth, so prefs are read through
 * useSyncExternalStore rather than copied into state inside an effect. The
 * snapshot is cached because useSyncExternalStore re-renders forever if
 * getSnapshot returns a fresh object on every call.
 */
const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedPrefs: DesignPrefs = defaults;

function getSnapshot(): DesignPrefs {
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedPrefs = parsePrefs(raw);
  }
  return cachedPrefs;
}

function getServerSnapshot(): DesignPrefs {
  return defaults;
}

function onStorage(event: StorageEvent) {
  if (event.key !== null && event.key !== STORAGE_KEY) return;
  emit();
}

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

function savePrefs(next: DesignPrefs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage can be unavailable; the change still applies for this session.
  }
  applyPrefs(next);
  emit();
}

function useDesignPrefs() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Apply stored prefs ASAP (also used as a boot script child). */
export function DesignPrefsBoot() {
  const prefs = useDesignPrefs();
  useEffect(() => {
    applyPrefs(prefs);
  }, [prefs]);
  return null;
}

export function DesignControls() {
  const prefs = useDesignPrefs();

  function update(next: Partial<DesignPrefs>) {
    savePrefs({ ...prefs, ...next });
  }

  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
      <div>
        <h2 className="text-sm font-medium">Design</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Dark editorial baseline stays. Accent, density, and content width
          persist in this browser.
        </p>
      </div>
      <label className="block text-sm">
        <span className="text-[var(--muted)]">Accent</span>
        <select
          className="mt-1 w-full max-w-sm rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          value={prefs.accent}
          onChange={(e) =>
            update({ accent: e.target.value as DesignPrefs["accent"] })
          }
        >
          <option value="blue">Sage</option>
          <option value="teal">Teal</option>
          <option value="amber">Amber</option>
        </select>
      </label>
      <label className="block text-sm">
        <span className="text-[var(--muted)]">Density</span>
        <select
          className="mt-1 w-full max-w-sm rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          value={prefs.density}
          onChange={(e) =>
            update({ density: e.target.value as DesignPrefs["density"] })
          }
        >
          <option value="comfortable">Comfortable</option>
          <option value="compact">Compact</option>
        </select>
      </label>
      <label className="block text-sm">
        <span className="text-[var(--muted)]">Content width</span>
        <select
          className="mt-1 w-full max-w-sm rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          value={prefs.width}
          onChange={(e) =>
            update({ width: e.target.value as DesignPrefs["width"] })
          }
        >
          <option value="comfortable">Comfortable (narrow column)</option>
          <option value="wide">Wide (default)</option>
          <option value="full">Full width</option>
        </select>
        <span className="mt-1 block text-xs text-[var(--muted)]">
          Wide fills a 1080p screen and most of a 1440p one. Full removes the
          cap entirely on ultrawide monitors.
        </span>
      </label>
    </section>
  );
}
