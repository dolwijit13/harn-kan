import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Harn-Kan — หารกัน",
    short_name: "Harn-Kan",
    description: "Couple-first multi-currency expense splitting with monthly analytics",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FAF9F6",
    theme_color: "#0F766E",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Add Expense",
        short_name: "Add",
        url: "/?add=1",
      },
      {
        name: "Analytics",
        short_name: "Charts",
        url: "/analytics",
      },
    ],
  };
}
