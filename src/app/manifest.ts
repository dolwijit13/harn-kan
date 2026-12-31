import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "หารกัน",
    short_name: "หารกัน",
    description: "หารค่าใช้จ่ายกับแฟนหรือเพื่อน",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F2F3F2",
    theme_color: "#F2F3F2",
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
        name: "เพิ่มรายการ",
        short_name: "เพิ่ม",
        url: "/?add=1",
      },
      {
        name: "สรุป",
        short_name: "สรุป",
        url: "/analytics",
      },
    ],
  };
}
