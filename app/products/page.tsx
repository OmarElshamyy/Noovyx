import type { Metadata } from "next";
import { products as defaultProducts } from "../../products";
import { getPublicProducts } from "../../productService";
import { DEFAULT_STOREFRONT_CONFIG, loadStorefrontConfig } from "../../storefrontConfig";
import { Storefront } from "../storefront";
import type { Product } from "../../types";

export const dynamic = "force-dynamic";

const PAGE_URL = "https://noovyx.com/products";
const PAGE_TITLE = "Products | Noovyx";
const PAGE_DESCRIPTION =
  "Egypt's specialist store for authentic KZ In-Ear Monitors (IEMs), gaming earphones, acoustic ear tips & Hi-Fi audio gear. Inspected in Cairo with fast Cash on Delivery.";

async function resolveActiveProducts(): Promise<Product[]> {
  const fallback = defaultProducts.filter((p) => p.isActive !== false);
  const live = await getPublicProducts().catch(() => fallback);
  const active = live.filter((p) => p.isActive !== false);
  return active.length > 0 ? active : fallback;
}

export const metadata: Metadata = {
  title: {
    absolute: PAGE_TITLE,
  },
  description: PAGE_DESCRIPTION,
  keywords: [
    "Noovyx Products",
    "KZ IEM Egypt",
    "In-Ear Monitors Egypt",
    "Gaming IEM Egypt",
    "Hi-Fi Earphones Egypt",
    "Ear Tips Egypt",
    "سماعات KZ مصر",
    "نوفيكس",
  ],
  alternates: {
    canonical: PAGE_URL,
  },
  openGraph: {
    type: "website",
    url: PAGE_URL,
    siteName: "Noovyx",
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    locale: "en_EG",
    alternateLocale: ["ar_EG", "en_US"],
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Noovyx Products — KZ IEMs & Hi-Fi Audio Gear in Egypt",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    images: ["/opengraph-image"],
  },
};

export default async function ProductsPage() {
  const [cmsConfig, activeProducts] = await Promise.all([
    loadStorefrontConfig().catch(() => DEFAULT_STOREFRONT_CONFIG),
    resolveActiveProducts(),
  ]);

  const baseUrl = "https://noovyx.com";

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        "@id": `${PAGE_URL}#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Noovyx",
            item: baseUrl,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: "Products",
            item: PAGE_URL,
          },
        ],
      },
      {
        "@type": "CollectionPage",
        "@id": `${PAGE_URL}#collection`,
        url: PAGE_URL,
        name: "Products",
        description: PAGE_DESCRIPTION,
        isPartOf: { "@id": `${baseUrl}/#website` },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: activeProducts.length,
          itemListElement: activeProducts.map((product, index) => {
            const pSlug = product.slug || product.id;
            const pUrl = `${baseUrl}/products/${encodeURIComponent(pSlug)}`;
            const rawImg =
              product.imageUrl || product.imageUrls?.[0] || "/products/kz-castor-bass.png";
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
        initialCategory="All"
        scrollToCatalogOnLoad={true}
      />
    </>
  );
}
