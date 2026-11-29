import type { MetadataRoute } from "next";

/**
 * Use relative start_url/scope so home-screen installs stay under /praxis.
 * Absolute "/" is origin-root (Odds Tool on the shared Funnel host). Absolute
 * "/praxis/" can get stripped by Next when basePath is set, becoming "/" again.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Exercise OS",
    short_name: "Exercise OS",
    description: "Personal local exercise operating system",
    id: "./",
    start_url: "./",
    scope: "./",
    display: "standalone",
    background_color: "#0f1216",
    theme_color: "#0f1216",
    icons: [
      {
        src: "./icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "./icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "./icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
