import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { products as defaultProducts } from "../../../products";
import { getPublicProducts } from "../../../productService";
import { categoryLabelToSlug, getCategorySeoBySlug } from "../../../lib/categorySeo";
import { DEFAULT_STOREFRONT_CONFIG, loadStorefrontConfig } from "../../../storefrontConfig";
import { Storefront } from "../../storefront";
import type { Product } from "../../../types";

export const dynamic = "force-dynamic";

async function resolveActiveProducts(): Promise<Product[]> {
  const fallback = defaultProducts.filter((p) => p.isActive !== false);
  const live = await getPublicProducts().catch(() => fallback);
  const active = live.filter((p) => p.isActive !== false);
  return active.length > 0 ? active : fallback;
}

function matchesCategory(product: Product, filterValue: string): boolean {
  const needle = filterValue.toLowerCase().trim();
  const catSlug = categoryLabelToSlug(product.category);
  const needleSlug = categoryLabelToSlug(filterValue);
  if (needle === "gamers") {
    return catSlug === "iems" || catSlug === "dacs";
  }
  if (needle === "accessories") {
    return catSlug === "ear-tips" || catSlug === "cases" || catSlug === "cables";
  }
  return (
    product.category.toLowerCase().trim() === needle ||
    catSlug === needleSlug ||
    product.name.toLowerCase().includes(needle) ||
    product.description.toLowerCase().includes(needle)
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const cfg = getCategorySeoBySlug(slug);
  if (!cfg) {
    return { title: "Category Not Found" };
  }

  const canonicalUrl = `https://noovyx.com/category/${encodeURIComponent(cfg.slug)}`;
  return {
    title: {
      absolute: cfg.title,
    },
    description: cfg.description,
    keywords: cfg.keywords,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "website",
      url: canonicalUrl,
      siteName: "Noovyx",
      title: cfg.title,
      description: cfg.description,
      locale: "en_EG",
      alternateLocale: ["ar_EG", "en_US"],
      images: [
        {
          url: "/opengraph-image",
          width: 1200,
          height: 630,
          alt: `${cfg.heading} — Noovyx Egypt`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: cfg.title,
      description: cfg.description,
      images: ["/opengraph-image"],
    },
  };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const cfg = getCategorySeoBySlug(slug);
  if (!cfg) {
    notFound();
  }

  const [cmsConfig, activeProducts] = await Promise.all([
    loadStorefrontConfig().catch(() => DEFAULT_STOREFRONT_CONFIG),
    resolveActiveProducts(),
  ]);

  const matchingProducts = activeProducts.filter((p) => matchesCategory(p, cfg.filterValue));
  const baseUrl = "https://noovyx.com";
  const canonicalUrl = `${baseUrl}/category/${encodeURIComponent(cfg.slug)}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        "@id": `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Noovyx Egypt",
            item: baseUrl,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: cfg.heading,
            item: canonicalUrl,
          },
        ],
      },
      {
        "@type": "CollectionPage",
        "@id": `${canonicalUrl}#collection`,
        url: canonicalUrl,
        name: cfg.heading,
        description: cfg.description,
        isPartOf: { "@id": `${baseUrl}/#website` },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: matchingProducts.length,
          itemListElement: matchingProducts.map((product, index) => {
            const pSlug = product.slug || product.id;
            const pUrl = `${baseUrl}/products/${encodeURIComponent(pSlug)}`;
            const rawImg = product.imageUrl || product.imageUrls?.[0] || "/products/kz-castor-bass.png";
            const absImg = rawImg.startsWith("http")
              ? rawImg
              : `${baseUrl}${rawImg.startsWith("/") ? "" : "/"}${rawImg}`;

            return {
              "@type": "ListItem",
              position: index + 1,
              item: {
                "@type": "Product",
                "@id": `${pUrl}#product`,
                url: pUrl,
                name: product.name,
                description: product.description,
                image: absImg,
                sku: product.id,
                category: product.category,
                offers: {
                  "@type": "Offer",
                  url: pUrl,
                  priceCurrency: "EGP",
                  price: String(product.price),
                  availability: product.inStock
                    ? "https://schema.org/InStock"
                    : "https://schema.org/OutOfStock",
                  itemCondition: "https://schema.org/NewCondition",
                  areaServed: {
                    "@type": "Country",
                    name: "EG",
                  },
                  seller: {
                    "@id": `${baseUrl}/#organization`,
                  },
                },
              },
            };
          }),
        },
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <Storefront
        initialCmsConfig={cmsConfig}
        initialProducts={activeProducts}
        initialCategory={cfg.filterValue}
      />
    </>
  );
}
