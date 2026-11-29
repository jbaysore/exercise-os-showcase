import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The sandbox demo's build output. Gitignored, so it never reaches a
    // commit, but it is still on disk after `npm run build:demo` — and
    // without this, lint walks thousands of generated bundles and buries
    // the handful of real findings.
    ".next-demo/**",
  ]),
]);

export default eslintConfig;
