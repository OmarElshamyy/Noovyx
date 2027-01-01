import type { MetadataRoute } from "next";
import { products as defaultProducts } from "../products";
import { getPublicProducts } from "../productService";
import { CATEGORY_SEO_PAGES, categoryLabelToSlug } from "../lib/categorySeo";
import { SEO_GUIDES } from "../lib/seoGuides";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = "https://noovyx.com";
  const lastModified = new Date();

  const liveProducts = await getPublicProducts().catch(() => defaultProducts);
  const activeProducts =
    liveProducts.filter((p) => p.isActive !== false).length > 0
      ? liveProducts.filter((p) => p.isActive !== false)
      : defaultProducts;

  const productEntries: MetadataRoute.Sitemap = activeProducts.map((product) => {
    const rawImgs =
      product.imageUrls && product.imageUrls.length > 0
        ? product.imageUrls
        : product.imageUrl
          ? [product.imageUrl]
          : [];
    const absImages = rawImgs
      .filter((img) => img && !img.startsWith("data:"))
      .map((img) =>
        img.startsWith("http")
          ? img
          : `${baseUrl}${img.startsWith("/") ? "" : "/"}${img}`,
      );

    const productLastMod =
      product.updatedAt && !Number.isNaN(Date.parse(product.updatedAt))
        ? new Date(product.updatedAt)
        : lastModified;

    return {
      url: `${baseUrl}/products/${encodeURIComponent(product.slug || product.id)}`,
      lastModified: productLastMod,
      changeFrequency: "daily",
      priority: 0.9,
      ...(absImages.length > 0 ? { images: absImages } : {}),
    };
  });

  const activeCategorySlugs = new Set<string>(["iems", "gaming-iems", "ear-tips"]);
  for (const product of activeProducts) {
    activeCategorySlugs.add(categoryLabelToSlug(product.category));
  }

  const categoryEntries: MetadataRoute.Sitemap = CATEGORY_SEO_PAGES.filter((cat) =>
    activeCategorySlugs.has(cat.slug),
  ).map((cat) => ({
    url: `${baseUrl}/category/${encodeURIComponent(cat.slug)}`,
    lastModified,
    changeFrequency: "weekly",
    priority: 0.85,
  }));

  const guideEntries: MetadataRoute.Sitemap = SEO_GUIDES.map((guide) => ({
    url: `${baseUrl}/guides/${encodeURIComponent(guide.slug)}`,
    lastModified: new Date(guide.updatedAt),
    changeFrequency: "weekly",
    priority: 0.75,
  }));

  return [
    {
      url: baseUrl,
      lastModified,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/products`,
      lastModified,
      changeFrequency: "daily",
      priority: 0.95,
    },
    {
      url: `${baseUrl}/collections`,
      lastModified,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/contact`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.85,
    },
    ...productEntries,
    ...categoryEntries,
    ...guideEntries,
  ];
}
