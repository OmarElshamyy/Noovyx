export interface CategorySeoConfig {
  slug: string;
  filterValue: string;
  label: string;
  title: string;
  heading: string;
  description: string;
  keywords: string[];
}

export const CATEGORY_SEO_PAGES: CategorySeoConfig[] = [
  {
    slug: "iems",
    filterValue: "IEMs",
    label: "IEMs",
    title: "KZ & Hi-Fi In-Ear Monitors (IEMs) | Buy in Egypt | Noovyx",
    heading: "In-Ear Monitors (IEMs) in Egypt",
    description:
      "Shop authentic KZ In-Ear Monitors (IEMs) in Egypt: KZ Duonic, KZ Castor Pro 2, KZ AS16 Pro X, KZ D-Fi, KZ Gale & KZ EDX Pro X. Fast Cash on Delivery.",
    keywords: [
      "KZ IEM Egypt",
      "In-Ear Monitors Egypt",
      "IEM Egypt",
      "KZ Duonic Egypt",
      "KZ Castor Pro 2 Egypt",
      "KZ AS16 Pro X Egypt",
      "KZ D-Fi Egypt",
      "KZ Gale Egypt",
      "KZ EDX Pro X Egypt",
      "سماعات KZ مصر",
      "سماعات IEM مصر",
      "سماعات مونيتور مصر",
      "Noovyx Egypt",
    ],
  },
  {
    slug: "gaming-iems",
    filterValue: "gamers",
    label: "Gaming IEMs",
    title: "Best Gaming IEMs in Egypt | Valorant & CS2 | Noovyx",
    heading: "Gaming In-Ear Monitors (IEMs) in Egypt",
    description:
      "Find the best gaming IEMs in Egypt for Valorant, CS2 & FPS footsteps. Authentic KZ wired in-ear monitors with zero latency and Cash on Delivery.",
    keywords: [
      "Best Gaming IEM Egypt",
      "Gaming IEM Egypt",
      "Gaming Earphones Egypt",
      "IEM for Valorant Egypt",
      "IEM for CS2 Egypt",
      "KZ Gale Gaming IEM",
      "سماعات جيمنج احترافية",
      "سماعات IEM للجيمنج مصر",
      "Noovyx Egypt",
    ],
  },
  {
    slug: "ear-tips",
    filterValue: "Ear tips",
    label: "Ear tips",
    title: "Memory Foam & Silicone IEM Ear Tips | Buy Egypt | Noovyx",
    heading: "Acoustic Ear Tips for IEMs in Egypt",
    description:
      "Upgrade your IEM seal, comfort & noise isolation with authentic memory foam and silicone ear tips in Egypt. S/M/L sizes with fast Cash on Delivery.",
    keywords: [
      "IEM Ear Tips Egypt",
      "Memory Foam Ear Tips Egypt",
      "TRN Ear Tips Egypt",
      "Silicone Ear Tips Egypt",
      "Replacement Ear Tips Egypt",
      "جلد سماعات IEM مصر",
      "Noovyx Egypt",
    ],
  },
  {
    slug: "dacs",
    filterValue: "DACs",
    label: "DACs",
    title: "USB-C Hi-Fi DAC Dongles & Amps | Buy Egypt | Noovyx",
    heading: "Portable USB-C DAC Dongles in Egypt",
    description:
      "Clean, zero-hiss USB-C to 3.5mm Hi-Fi DAC dongles & headphone amps in Egypt for IEMs and phones. Fast Cash on Delivery across Cairo, Giza & Egypt.",
    keywords: [
      "USB-C DAC Egypt",
      "Type-C DAC Dongle Egypt",
      "Portable DAC Amp Egypt",
      "Hi-Fi Audio Dongle Egypt",
      "تحويلة Type-C DAC مصر",
      "Noovyx Egypt",
    ],
  },
  {
    slug: "cables",
    filterValue: "Cables",
    label: "Cables",
    title: "2-Pin IEM Upgrade Audio Cables | Buy Egypt | Noovyx",
    heading: "2-Pin IEM Upgrade Cables in Egypt",
    description:
      "Braided 0.75mm & 0.78mm 2-pin silver-plated and OCC upgrade cables for KZ and Hi-Fi IEMs in Egypt. Fast Cash on Delivery across all governorates.",
    keywords: [
      "IEM Upgrade Cable Egypt",
      "KZ 2-Pin Cable Egypt",
      "0.75mm 2-Pin Cable Egypt",
      "Silver-Plated IEM Cable Egypt",
      "كابل سماعات KZ مصر",
      "Noovyx Egypt",
    ],
  },
  {
    slug: "wireless",
    filterValue: "Wireless",
    label: "Wireless",
    title: "Wireless IEM Bluetooth Earhooks & TWS | Buy Egypt | Noovyx",
    heading: "Wireless IEM Adapters & TWS in Egypt",
    description:
      "Convert wired IEMs to low-latency wireless audio with Bluetooth earhooks and Hi-Fi TWS earbuds in Egypt. Fast Cash on Delivery across Egypt.",
    keywords: [
      "Wireless IEM Adapter Egypt",
      "Bluetooth Earhooks Egypt",
      "KZ AZ09 Egypt",
      "Hi-Fi TWS Egypt",
      "Noovyx Egypt",
    ],
  },
  {
    slug: "cases",
    filterValue: "Cases",
    label: "Cases",
    title: "IEM Carrying & Hard Shell Cases | Buy Egypt | Noovyx",
    heading: "IEM Protective Carrying Cases in Egypt",
    description:
      "Protect your in-ear monitors, upgrade cables, and USB-C DAC dongles with compact hard shell and leather IEM cases in Egypt. Cash on Delivery.",
    keywords: [
      "IEM Carrying Case Egypt",
      "Earphone Hard Case Egypt",
      "KZ Storage Case Egypt",
      "Noovyx Egypt",
    ],
  },
];

const SLUG_MAP = new Map<string, CategorySeoConfig>(
  CATEGORY_SEO_PAGES.map((cfg) => [cfg.slug, cfg]),
);

export function categoryLabelToSlug(label: string): string {
  const normalized = (label || "").trim().toLowerCase();
  if (normalized === "gamers" || normalized === "gaming" || normalized === "gaming iems") {
    return "gaming-iems";
  }
  if (normalized === "iems" || normalized === "iem") return "iems";
  if (normalized === "ear tips" || normalized === "ear-tips" || normalized === "eartips") {
    return "ear-tips";
  }
  if (normalized === "dacs" || normalized === "dac") return "dacs";
  if (normalized === "cables" || normalized === "cable") return "cables";
  if (normalized === "wireless") return "wireless";
  if (normalized === "cases" || normalized === "case") return "cases";
  return normalized.replace(/[^a-z0-9]+/g, "-").replace(/(^-+|-+$)/g, "") || "iems";
}

export function getCategorySeoBySlug(slug: string): CategorySeoConfig | undefined {
  const key = decodeURIComponent(slug || "").trim().toLowerCase();
  return SLUG_MAP.get(key);
}
