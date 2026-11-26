import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ruvren",
    short_name: "Ruvren",
    description: "Local-first flashcards, notes & study sessions — works fully offline.",
    start_url: "/",
    scope: "/",
    // Installed copies should have no browser bar at all. Window Controls
    // Overlay achieves that on desktop: the OS window buttons float over the
    // app instead of living in their own title bar, so the strip above the UI
    // is gone. Browsers without WCO (Android, Safari) fall through the list.
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone", "minimal-ui"],
    background_color: "#000000",
    theme_color: "#000000",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
