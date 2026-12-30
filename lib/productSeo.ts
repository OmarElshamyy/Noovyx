import { formatCurrency } from "../products";
import type { Product } from "../types";

export interface ProductSeoMeta {
  title: string;
  heading: string;
  highlight: string;
  description: string;
  keywords: string[];
}

function cleanBaseName(rawName: string, combinedText: string): string {
  const withoutParens = rawName
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (/^trn\s+eartips$/i.test(withoutParens) && /memory foam/i.test(combinedText)) {
    return "TRN Memory Foam Ear Tips";
  }

  return withoutParens || rawName.trim();
}

function buildHeading(baseName: string, category: string, description: string): string {
  if (category === "IEMs") {
    if (/\biem\b/i.test(baseName)) return baseName;
    if (/gaming/i.test(description) && /\bgale\b/i.test(baseName)) {
      return `${baseName} Gaming IEM`;
    }
    return `${baseName} IEM`;
  }
  if (category === "DACs") {
    return /\bdac\b/i.test(baseName) ? baseName : `${baseName} USB-C DAC`;
  }
  if (category === "Wireless") {
    return /\b(wireless|tws|earhook|earhooks)\b/i.test(baseName)
      ? baseName
      : `${baseName} Wireless Audio`;
  }
  if (category === "Cables") {
    return /\bcable\b/i.test(baseName) ? baseName : `${baseName} IEM Cable`;
  }
  if (category === "Ear tips") {
    return /\btips?\b/i.test(baseName) ? baseName : `${baseName} Ear Tips`;
  }
  if (category === "Cases") {
    return /\b(case|bag|pod)\b/i.test(baseName) ? baseName : `${baseName} IEM Case`;
  }
  return baseName;
}

function deriveHighlight(product: Product, heading: string, combinedText: string): string {
  const hasPlanar = /planar/i.test(combinedText);
  const hasDynamic = /dynamic/i.test(combinedText);

  if (hasPlanar && hasDynamic) {
    return heading.length > 16 ? "Planar + Dynamic Hybrid" : "Planar + Dynamic Hybrid Driver";
  }

  const baMatch = combinedText.match(/(\d+)\s*(?:custom\s*)?balanced armature/i);
  if (baMatch) {
    if (hasDynamic) return "Hybrid BA + DD Drivers";
    return `${baMatch[1]} Balanced Armature Drivers`;
  }

  if (/dual[- ]?magnet.*dynamic/i.test(combinedText)) {
    return "Dual-Magnet Dynamic Driver";
  }
  if (/super[- ]?linear.*dynamic/i.test(combinedText)) {
    return "Super-Linear Dynamic Driver";
  }
  if (/dual dynamic/i.test(combinedText)) {
    return "Dual Dynamic Driver";
  }
  if (/planar magnetic/i.test(combinedText)) {
    return "Planar Magnetic Driver";
  }

  const dacMatch = combinedText.match(/\b(CS43131|ES9038Q2M|ESS Sabre)\b/i);
  if (dacMatch) {
    return `${dacMatch[1]} Hi-Fi DAC Amp`;
  }

  if (product.category === "Ear tips") {
    if (/memory foam/i.test(combinedText) && /3 pairs/i.test(combinedText)) {
      return "3 Pairs S/M/L";
    }
    if (/medical[- ]grade silicone/i.test(combinedText)) {
      return "Medical Silicone Seal";
    }
  }

  if (product.category === "Wireless") {
    const btMatch = combinedText.match(/bluetooth\s*(5\.\d)/i);
    if (btMatch) return `Bluetooth ${btMatch[1]} Wireless`;
    if (/\banc\b/i.test(combinedText)) return "Active Noise Cancelling";
  }

  if (product.category === "Cables") {
    if (/silver[- ]plated/i.test(combinedText)) return "Silver-Plated 2-Pin Cable";
    if (/\bocc\b/i.test(combinedText)) return "OCC Copper Upgrade Cable";
  }

  for (const rawSpec of product.specs || []) {
    const cleaned = rawSpec
      .replace(/^\*\s*/, "")
      .replace(/^(brand|model|technical specifications)\b[:\s–-]*/i, "")
      .trim();
    if (!cleaned || cleaned.length < 4 || /^(kz|trn|moondrop|kiwi ears)$/i.test(cleaned)) {
      continue;
    }
    if (cleaned.length <= 30) {
      return cleaned;
    }
    return `${cleaned.slice(0, 27).trim()}...`;
  }

  return "Authentic Hi-Fi Audio";
}

function fitTitle(heading: string, highlight: string): string {
  const full = `${heading} | ${highlight} | Buy Egypt`;
  if (full.length <= 64) return full;

  const shortened = highlight.replace(/\s+Drivers?$/i, "").trim();
  const compact = `${heading} | ${shortened} | Buy Egypt`;
  if (compact.length <= 64) return compact;

  const maxHighlightLen = Math.max(8, 64 - `${heading} |  | Buy Egypt`.length);
  const trimmed =
    shortened.length > maxHighlightLen
      ? shortened.slice(0, maxHighlightLen).replace(/\s+\S*$/, "").trim()
      : shortened;

  return trimmed
    ? `${heading} | ${trimmed} | Buy Egypt`
    : `${heading} | Buy Egypt`;
}

export function buildProductSeoMeta(product: Product): ProductSeoMeta {
  const specsJoined = (product.specs || []).join(" ");
  const combinedText = `${product.name} ${product.description || ""} ${specsJoined}`;
  const baseName = cleanBaseName(product.name, combinedText);
  const heading = buildHeading(baseName, product.category, product.description || "");
  const highlight = deriveHighlight(product, heading, combinedText);
  const title = fitTitle(heading, highlight);
  const priceText = formatCurrency(product.price);

  const rawDesc = `Buy ${heading} in Egypt at Noovyx (${priceText}). ${highlight} — authentic stock with fast Cash on Delivery across Cairo, Giza & Egypt.`;
  const description = rawDesc.length > 155 ? `${rawDesc.slice(0, 152).replace(/\s+\S*$/, "")}...` : rawDesc;

  const isDuonic = /duonic|dounic/i.test(`${product.slug || ""} ${product.name}`);
  const keywords = Array.from(
    new Set([
      baseName,
      heading,
      `${baseName} Egypt`,
      `${baseName} price in Egypt`,
      `Buy ${baseName} Egypt`,
      `${product.category} Egypt`,
      `سماعة ${baseName} مصر`,
      `سعر ${baseName} في مصر`,
      ...(isDuonic ? ["KZ Duonic", "KZ Dounic", "KZ Duonic IEM Egypt", "KZ Dounic Bass Edition"] : []),
      "Noovyx",
      "Noovyx Egypt",
      "noovyx.com",
    ]),
  );

  return {
    title,
    heading,
    highlight,
    description,
    keywords,
  };
}
