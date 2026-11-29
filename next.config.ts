import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Home-directory package.json/lockfile would otherwise be inferred as the workspace root.
const appRoot = path.dirname(fileURLToPath(import.meta.url));

/** Set PRAXIS_BASE_PATH=/praxis for Tailscale Funnel path mounting (see scripts/). */
const configuredBasePath = process.env.PRAXIS_BASE_PATH?.trim() || undefined;

/**
 * Sandbox demo builds are a separate artefact: basePath=/praxis-demo and
 * distDir=.next-demo, so production's `.next` on :3100 / `/praxis` is never
 * overwritten. demo/start-demo.ps1 sets PRAXIS_DEMO=1 for both build and start.
 */
const isDemo = process.env.PRAXIS_DEMO === "1";
const demoPathPrefix = process.env.DEMO_PATH_PREFIX?.trim() || "/praxis-demo";
const basePath = isDemo ? demoPathPrefix : configuredBasePath;

const nextConfig: NextConfig = {
  ...(basePath ? { basePath } : {}),
  ...(isDemo ? { distDir: ".next-demo" } : {}),
  env: {
    // Client SW register + manifest helpers (build-time).
    NEXT_PUBLIC_PRAXIS_BASE_PATH: basePath ?? "",
    NEXT_PUBLIC_PRAXIS_DEMO: isDemo ? "1" : "",
  },
  experimental: {
    // Keep request limits above the 100 MB ZIP cap enforced by the importer.
    proxyClientMaxBodySize: "105mb",
    serverActions: {
      bodySizeLimit: "105mb",
    },
  },
  serverExternalPackages: ["better-sqlite3"],
  outputFileTracingRoot: appRoot,
  turbopack: { root: appRoot },
  outputFileTracingExcludes: {
    "**/*": [
      "./data/**/*",
      "./demo/data/**/*",
      "./.env*",
      "./*.sqlite*",
      "./*.db*",
      "./AGENTS.md",
      "./CLAUDE.md",
      "./README.md",
      "./PLAN.md",
      "./STATUS.md",
      "./ARCHITECTURE.md",
      "./drizzle.config.ts",
      "./eslint.config.mjs",
      "./next.config.ts",
      "./postcss.config.mjs",
      "./tsconfig*.json",
      "./drizzle/meta/*_snapshot.json",
      "./scripts/**/*",
      "./desktop/**/*",
      "./logs/**/*",
    ],
  },
};

export default nextConfig;
