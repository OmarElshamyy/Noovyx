import { NextResponse } from "next/server";
import { formatCurrency, products as defaultProducts } from "../../products";
import { getPublicProducts } from "../../productService";
import { CATEGORY_SEO_PAGES, categoryLabelToSlug } from "../../lib/categorySeo";
import { SEO_GUIDES } from "../../lib/seoGuides";

export const dynamic = "force-dynamic";

export async function GET() {
  const baseUrl = "https://noovyx.com";
  const live = await getPublicProducts().catch(() => defaultProducts);
  const activeProducts =
    live.filter((p) => p.isActive !== false).length > 0
      ? live.filter((p) => p.isActive !== false)
      : defaultProducts.filter((p) => p.isActive !== false);

  const activeCategorySlugs = new Set<string>(["iems", "gaming-iems"]);
  for (const product of activeProducts) {
    activeCategorySlugs.add(categoryLabelToSlug(product.category));
  }

  const lines: string[] = [
    "# Noovyx (noovyx.com) — Pro Audio & In-Ear Monitor (IEM) Store in Egypt",
    "",
    "> Authentic KZ and Hi-Fi In-Ear Monitors (IEMs), acoustic ear tips, portable USB-C DAC dongles, upgrade cables, and wireless audio gear in Egypt. Inspected in Cairo for left/right channel balance and shipped nationwide within 24–72 hours with Cash on Delivery (COD).",
    "",
    `- Storefront: ${baseUrl}`,
    `- Products: ${baseUrl}/products`,
    `- Collections: ${baseUrl}/collections`,
    `- Contact: ${baseUrl}/contact`,
    "- Country Served: Egypt (Cairo, Giza, Alexandria, Delta & Upper Egypt)",
    "- Payment Method: Cash on Delivery (EGP)",
    "- Delivery Time: 24 to 72 hours",
    "",
    "## Active Products in Egypt",
    "",
  ];

  for (const product of activeProducts) {
    const slug = product.slug || product.id;
    const url = `${baseUrl}/products/${encodeURIComponent(slug)}`;
    const stock = product.inStock ? "In Stock" : "Out of Stock";
    const keySpecs = (product.specs || [])
      .map((s) => s.replace(/^\*\s*/, "").trim())
      .filter(Boolean)
      .slice(0, 4)
      .join(" | ");
    lines.push(
      `- [${product.name}](${url}): ${formatCurrency(product.price)} (${stock}, ${product.category})${keySpecs ? ` — ${keySpecs}` : ""}`,
    );
  }

  lines.push("", "## Categories", "");
  for (const cat of CATEGORY_SEO_PAGES) {
    if (!activeCategorySlugs.has(cat.slug)) continue;
    lines.push(`- [${cat.heading}](${baseUrl}/category/${cat.slug}): ${cat.description}`);
  }

  lines.push("", "## Audio Buyer Guides", "");
  for (const guide of SEO_GUIDES) {
    lines.push(`- [${guide.title}](${baseUrl}/guides/${guide.slug}): ${guide.metaDescription}`);
  }

  const body = `${lines.join("\n")}\n`;
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
    },
  });
}
