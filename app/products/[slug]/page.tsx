import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { products as defaultProducts } from "../../../products";
import { getPublicProducts } from "../../../productService";
import { buildProductSeoMeta } from "../../../lib/productSeo";
import { categoryLabelToSlug } from "../../../lib/categorySeo";
import { DEFAULT_STOREFRONT_CONFIG, loadStorefrontConfig } from "../../../storefrontConfig";
import { Storefront } from "../../storefront";
import type { Product } from "../../../types";

export const dynamic = "force-dynamic";

async function resolveCatalog(): Promise<Product[]> {
  const live = await getPublicProducts().catch(() => defaultProducts);
  const active = live.filter((p) => p.isActive !== false);
  return active.length > 0 ? active : defaultProducts;
}

function normalizeLookupKey(raw: string): string {
  return decodeURIComponent(raw || "")
    .toLowerCase()
    .trim()
    .replace(/duonic/g, "dounic")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-+|-+$)/g, "");
}

function findProductBySlug(catalog: Product[], rawSlug: string): Product | undefined {
  const exact = catalog.find((p) => p.slug === rawSlug || p.id === rawSlug);
  if (exact) return exact;
  const target = normalizeLookupKey(rawSlug);
  return catalog.find(
    (p) =>
      normalizeLookupKey(p.slug || "") === target ||
      normalizeLookupKey(p.id || "") === target ||
      normalizeLookupKey(p.name || "") === target,
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const catalog = await resolveCatalog();
  const product = findProductBySlug(catalog, slug);
  if (!product) {
    return { title: "Product Not Found" };
  }

  const canonicalSlug = product.slug || product.id;
  const canonicalUrl = `https://noovyx.com/products/${encodeURIComponent(canonicalSlug)}`;
  const primaryImage = product.imageUrl || product.imageUrls?.[0] || "/products/kz-castor-bass.png";
  const seo = buildProductSeoMeta(product);

  return {
    title: {
      absolute: seo.title,
    },
    description: seo.description,
    keywords: seo.keywords,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "website",
      url: canonicalUrl,
      siteName: "Noovyx",
      title: seo.title,
      description: seo.description,
      images: [
        {
          url: primaryImage,
          width: 800,
          height: 800,
          alt: `${seo.heading} — ${seo.highlight} at Noovyx Egypt`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: seo.title,
      description: seo.description,
      images: [primaryImage],
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [catalog, cmsConfig] = await Promise.all([
    resolveCatalog(),
    loadStorefrontConfig().catch(() => DEFAULT_STOREFRONT_CONFIG),
  ]);

  const product = findProductBySlug(catalog, slug);
  if (!product) {
    notFound();
  }

  if (product.slug && decodeURIComponent(slug) !== product.slug) {
    permanentRedirect(`/products/${encodeURIComponent(product.slug)}`);
  }

  const seo = buildProductSeoMeta(product);
  const baseUrl = "https://noovyx.com";
  const productSlug = product.slug || product.id;
  const canonicalUrl = `${baseUrl}/products/${encodeURIComponent(productSlug)}`;
  const images =
    product.imageUrls && product.imageUrls.length > 0
      ? product.imageUrls
      : product.imageUrl
        ? [product.imageUrl]
        : ["/products/kz-castor-bass.png"];
  const absImages = images.map((img) =>
    img.startsWith("http") ? img : `${baseUrl}${img.startsWith("/") ? "" : "/"}${img}`,
  );
  const brandName = product.name.split(" ")[0] || "KZ";

  const matchingReviews = (cmsConfig.reviews?.items || []).filter(
    (r) =>
      r.product.toLowerCase().includes(product.name.toLowerCase()) ||
      product.name.toLowerCase().includes(r.product.toLowerCase()),
  );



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
            name: product.category,
            item: `${baseUrl}/category/${encodeURIComponent(categoryLabelToSlug(product.category))}`,
          },
          {
            "@type": "ListItem",
            position: 3,
            name: product.name,
            item: canonicalUrl,
          },
        ],
      },
      {
        "@type": "Product",
        "@id": `${canonicalUrl}#product`,
        url: canonicalUrl,
        name: product.name,
        description: product.description,
        image: absImages,
        sku: product.id,
        mpn: product.id.toUpperCase(),
        category: product.category,
        brand: {
          "@type": "Brand",
          name: brandName,
        },
        ...(matchingReviews.length > 0
          ? {
              aggregateRating: {
                "@type": "AggregateRating",
                ratingValue: String(
                  (
                    matchingReviews.reduce((acc, r) => acc + (Number(r.rating) || 5), 0) /
                    matchingReviews.length
                  ).toFixed(1),
                ),
                reviewCount: String(matchingReviews.length),
                bestRating: "5",
                worstRating: "1",
              },
              review: matchingReviews.map((r) => ({
                "@type": "Review",
                author: { "@type": "Person", name: r.author },
                name: r.headline,
                reviewBody: r.text,
                reviewRating: {
                  "@type": "Rating",
                  ratingValue: String(r.rating),
                  bestRating: "5",
                  worstRating: "1",
                },
              })),
            }
          : {}),
        offers: {
          "@type": "Offer",
          url: canonicalUrl,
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
          shippingDetails: {
            "@type": "OfferShippingDetails",
            shippingDestination: {
              "@type": "DefinedRegion",
              addressCountry: "EG",
            },
            deliveryTime: {
              "@type": "ShippingDeliveryTime",
              handlingTime: {
                "@type": "QuantitativeValue",
                minValue: 0,
                maxValue: 1,
                unitCode: "DAY",
              },
              transitTime: {
                "@type": "QuantitativeValue",
                minValue: 1,
                maxValue: 3,
                unitCode: "DAY",
              },
            },
          },
          seller: {
            "@type": "Organization",
            name: "Noovyx",
            url: baseUrl,
          },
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
        initialProducts={catalog}
        initialSelectedProduct={product}
        initialProductHeading={seo.heading}
        initialProductHighlight={seo.highlight}
      />
    </>
  );
}
