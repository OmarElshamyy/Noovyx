import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://noovyx.com"),
  title: {
    default: "Noovyx: Gaming IEMs, KZ Earphones & Hi-Fi Audio in Egypt",
    template: "%s | Noovyx",
  },
  description:
    "Buy authentic KZ & Hi-Fi In-Ear Monitors (IEMs), Type-C DAC dongles, and upgrade cables in Egypt. Inspected in Cairo with fast Cash on Delivery.",
  applicationName: "Noovyx",
  keywords: [
    "Noovyx",
    "noovyx.com",
    "Noovyx Egypt",
    "IEM Egypt",
    "In-Ear Monitors Egypt",
    "Pro Audio Egypt",
    "KZ Audio Egypt",
    "KZ IEM Egypt",
    "KZ Castor Egypt",
    "KZ Castor Bass Edition Egypt",
    "KZ ZS10 Pro 2 Egypt",
    "KZ ZSN Pro X Egypt",
    "KZ EDX Pro X Egypt",
    "KZ AZ09 Wireless Egypt",
    "Moondrop Egypt",
    "Gaming IEM Egypt",
    "Gaming Earphones Egypt",
    "USB-C DAC Egypt",
    "Portable DAC Dongle Egypt",
    "Audiophile Egypt",
    "Stage Monitors Egypt",
    "سماعات KZ مصر",
    "سماعات IEM مصر",
    "سماعات جيمنج احترافية",
    "سماعات مونيتور مصر",
    "متجر سماعات مصر",
    "نوفيكس",
  ],
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  alternates: {
    canonical: "https://noovyx.com",
  },
  openGraph: {
    type: "website",
    url: "https://noovyx.com",
    siteName: "Noovyx",
    title: "Noovyx: Gaming IEMs, KZ Earphones & Hi-Fi Audio in Egypt",
    description:
      "Egypt's specialist store for authentic KZ In-Ear Monitors (IEMs), gaming earphones & Hi-Fi audio gear. Inspected in Cairo with fast Cash on Delivery.",
    locale: "en_EG",
    alternateLocale: ["ar_EG", "en_US"],
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Noovyx — Pro Audio & IEM Store Egypt (noovyx.com)",
      },
      {
        url: "/products/kz-castor-bass.png",
        width: 800,
        height: 800,
        alt: "KZ Castor Bass Edition In-Ear Monitor at Noovyx Egypt",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Noovyx: Gaming IEMs, KZ Earphones & Hi-Fi Audio in Egypt",
    description:
      "Egypt's specialist store for authentic KZ In-Ear Monitors (IEMs), gaming earphones & Hi-Fi audio gear. Inspected in Cairo with fast Cash on Delivery.",
    images: ["/opengraph-image"],
  },
  category: "electronics",
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || process.env.NEXT_PUBLIC_BING_VERIFICATION
    ? {
        verification: {
          ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
            ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }
            : {}),
          ...(process.env.NEXT_PUBLIC_BING_VERIFICATION
            ? { other: { "msvalidate.01": process.env.NEXT_PUBLIC_BING_VERIFICATION } }
            : {}),
        },
      }
    : {}),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" style={{ background: "#05070d", colorScheme: "dark" }}>
      <head>
        {/* Critical: dark background & baseline resets before ANY CSS loads */}
        <style>{`
          *,html,body{margin:0;box-sizing:border-box;}
          html{background:#05070d;color-scheme:dark;}
          body{
            background:linear-gradient(180deg,#05070d 0%,#08111f 45%,#05070d 100%);
            color:#f4f8ff;
            font-family:Inter,ui-sans-serif,system-ui,-apple-system,sans-serif;
          }
          img{max-width:100%;height:auto;display:block;}
          a{color:inherit;text-decoration:none;}
        `}</style>
      </head>
      <body style={{ background: "linear-gradient(180deg,#05070d 0%,#08111f 45%,#05070d 100%)", color: "#f4f8ff", margin: 0 }}>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
