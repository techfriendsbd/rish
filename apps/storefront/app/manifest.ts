import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return { id: "/", name: "Rish Marketplace", short_name: "Rish", description: "Shop across Bangladesh",
    start_url: "/", scope: "/", display: "standalone", background_color: "#f0f3e9", theme_color: "#f0f3e9",
    icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }] };
}
