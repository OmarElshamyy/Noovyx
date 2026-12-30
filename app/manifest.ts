import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Noovyx — Pro Audio & IEM Store Egypt",
    short_name: "Noovyx",
    description:
      "Authentic KZ & Hi-Fi In-Ear Monitors (IEMs), acoustic ear tips, USB-C DACs, and upgrade cables in Egypt with Cash on Delivery.",
    start_url: "/",
    display: "standalone",
    background_color: "#05070d",
    theme_color: "#00e5ff",
    icons: [
      {
        src: "/icon",
        sizes: "any",
        type: "image/png",
      },
    ],
  };
}
