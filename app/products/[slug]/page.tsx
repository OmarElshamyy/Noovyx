import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { formatCurrency, products as defaultProducts } from "../../../products";
import { getPublicProducts } from "../../../productService";
import { buildProductSeoMeta } from "../../../lib/productSeo";
import { DEFAULT_STOREFRONT_CONFIG, loadStorefrontConfig } from "../../../storefrontConfig";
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
            item: `${baseUrl}/#catalog`,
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
    <main className="storefront-shell" style={{ maxWidth: "1180px", margin: "0 auto", padding: "36px 20px 72px" }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />

      <nav aria-label="Breadcrumb" style={{ marginBottom: "24px", fontSize: "0.88rem", color: "#9fb0cf" }}>
        <Link href="/" style={{ color: "#00e5ff" }}>Noovyx Egypt</Link>
        <span style={{ margin: "0 8px" }}>/</span>
        <Link href="/#catalog" style={{ color: "#9fb0cf" }}>{product.category}</Link>
        <span style={{ margin: "0 8px" }}>/</span>
        <span style={{ color: "#f4f8ff" }}>{product.name}</span>
      </nav>

      <section
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: "32px",
          background: "rgba(16, 25, 43, 0.78)",
          border: "1px solid rgba(0, 229, 255, 0.18)",
          borderRadius: "8px",
          padding: "28px",
        }}
      >
        <div>
          <img
            src={images[0]}
            alt={`${product.name} — Authentic ${product.category} in Egypt at Noovyx`}
            width={560}
            height={560}
            style={{
              width: "100%",
              height: "auto",
              borderRadius: "8px",
              background: "#05070d",
              border: "1px solid rgba(0, 229, 255, 0.14)",
            }}
          />
          {images.length > 1 && (
            <div style={{ display: "flex", gap: "10px", marginTop: "12px", flexWrap: "wrap" }}>
              {images.slice(1).map((imgUrl, idx) => (
                <img
                  key={imgUrl + idx}
                  src={imgUrl}
                  alt={`${product.name} view ${idx + 2}`}
                  width={110}
                  height={110}
                  loading="lazy"
                  style={{
                    width: "84px",
                    height: "84px",
                    objectFit: "cover",
                    borderRadius: "6px",
                    border: "1px solid rgba(0, 229, 255, 0.18)",
                  }}
                />
              ))}
            </div>
          )}
        </div>

        <div>
          <p className="category-label" style={{ color: "#00e5ff", textTransform: "uppercase", fontSize: "0.78rem", letterSpacing: "0.12em" }}>
            {product.category} · Authentic Stock in Egypt (متوفر في مصر)
          </p>
          <h1 style={{ fontSize: "2rem", margin: "8px 0 6px", color: "#f4f8ff" }}>{seo.heading}</h1>
          <p style={{ fontSize: "1rem", fontWeight: 600, color: "#9fb0cf", margin: "0 0 12px" }}>
            {seo.highlight}
          </p>
          <p style={{ fontSize: "1.5rem", fontWeight: 700, color: "#00e5ff", margin: "0 0 12px" }}>
            {formatCurrency(product.price)}
          </p>
          <p style={{ color: product.inStock ? "#34d399" : "#f87171", fontWeight: 600, marginBottom: "16px" }}>
            {product.inStock
              ? "In stock in Cairo — 24–72h Cash on Delivery across Egypt (الدفع عند الاستلام)"
              : "Currently out of stock"}
          </p>
          <p style={{ color: "#e5eefc", lineHeight: 1.65, marginBottom: "20px", whiteSpace: "pre-line" }}>
            {product.description}
          </p>

          {product.specs && product.specs.length > 0 && (
            <div style={{ marginBottom: "24px" }}>
              <h2 style={{ fontSize: "1rem", color: "#f4f8ff", marginBottom: "10px" }}>
                Technical Specifications — {product.name}
              </h2>
              <ul style={{ paddingLeft: "18px", color: "#9fb0cf", lineHeight: 1.7 }}>
                {product.specs.map((spec) => (
                  <li key={spec}>{spec.replace(/^\*\s*/, "")}</li>
                ))}
              </ul>
            </div>
          )}

          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
            <a
              href={`/#product-${encodeURIComponent(productSlug)}`}
              className="kz-btn-primary"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "12px 22px",
                borderRadius: "8px",
                background: "#00e5ff",
                color: "#05070d",
                fontWeight: 700,
              }}
            >
              Order with Cash on Delivery →
            </a>
            <Link
              href="/#catalog"
              className="kz-btn-secondary"
              style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "12px 18px",
                borderRadius: "8px",
                border: "1px solid rgba(0, 229, 255, 0.28)",
                color: "#f4f8ff",
              }}
            >
              Browse Full Catalog
            </Link>
          </div>
        </div>
      </section>

    </main>
  );
}
