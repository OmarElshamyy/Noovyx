import type { Metadata } from "next";
import Link from "next/link";
import { products as defaultProducts } from "../../products";
import { getPublicProducts } from "../../productService";
import { CATEGORY_SEO_PAGES, categoryLabelToSlug } from "../../lib/categorySeo";
import type { Product } from "../../types";

export const dynamic = "force-dynamic";

const PAGE_URL = "https://noovyx.com/collections";
const PAGE_TITLE = "Collections | Noovyx";
const PAGE_DESCRIPTION =
  "Noovyx is Egypt's destination for pro audio gear. Explore authentic KZ In-Ear Monitors, Gaming IEMs, Memory Foam Ear Tips, USB-C DACs & Upgrade Cables.";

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

export const metadata: Metadata = {
  title: {
    absolute: PAGE_TITLE,
  },
  description: PAGE_DESCRIPTION,
  keywords: [
    "Noovyx Collections",
    "KZ IEM Collections Egypt",
    "Gaming IEM Egypt",
    "In-Ear Monitors Egypt",
    "IEM Ear Tips Egypt",
    "USB-C DAC Egypt",
    "IEM Upgrade Cables Egypt",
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
        alt: "Noovyx Audio Collections in Egypt",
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

export default async function CollectionsPage() {
  const activeProducts = await resolveActiveProducts();
  const baseUrl = "https://noovyx.com";

  const collectionsWithCounts = CATEGORY_SEO_PAGES.map((cat) => {
    const matching = activeProducts.filter((p) => matchesCategory(p, cat.filterValue));
    return {
      ...cat,
      count: matching.length,
      sampleImage: matching[0]?.imageUrl || matching[0]?.imageUrls?.[0] || "",
    };
  });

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
            name: "Collections",
            item: PAGE_URL,
          },
        ],
      },
      {
        "@type": "CollectionPage",
        "@id": `${PAGE_URL}#collection`,
        url: PAGE_URL,
        name: "Collections",
        description: PAGE_DESCRIPTION,
        isPartOf: { "@id": `${baseUrl}/#website` },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: collectionsWithCounts.length,
          itemListElement: collectionsWithCounts.map((cat, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: cat.heading,
            url: `${baseUrl}/category/${encodeURIComponent(cat.slug)}`,
          })),
        },
      },
    ],
  };

  return (
    <main
      className="storefront-shell"
      style={{ maxWidth: "1080px", margin: "0 auto", padding: "36px 20px 80px" }}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />

      <header
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "16px",
          paddingBottom: "24px",
          borderBottom: "1px solid rgba(0, 229, 255, 0.14)",
          marginBottom: "32px",
        }}
      >
        <Link
          href="/"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "10px",
            color: "#f4f8ff",
            fontWeight: 800,
            letterSpacing: "0.06em",
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: "34px",
              height: "34px",
              borderRadius: "8px",
              border: "1.5px solid #00e5ff",
              background: "#08111f",
              color: "#00e5ff",
              fontSize: "0.85rem",
              fontWeight: 900,
            }}
          >
            NX
          </span>
          <span>NOOVYX</span>
        </Link>

        <nav
          aria-label="Primary Navigation"
          style={{ display: "flex", flexWrap: "wrap", gap: "18px", fontSize: "0.92rem" }}
        >
          <Link href="/" style={{ color: "#9fb0cf" }}>
            Home
          </Link>
          <Link href="/products" style={{ color: "#9fb0cf" }}>
            Products
          </Link>
          <Link href="/collections" style={{ color: "#00e5ff", fontWeight: 600 }}>
            Collections
          </Link>
          <Link href="/category/gaming-iems" style={{ color: "#9fb0cf" }}>
            Gaming IEMs
          </Link>
          <Link href="/contact" style={{ color: "#9fb0cf" }}>
            Contact
          </Link>
        </nav>
      </header>

      <nav aria-label="Breadcrumb" style={{ marginBottom: "18px", fontSize: "0.86rem", color: "#9fb0cf" }}>
        <Link href="/" style={{ color: "#00e5ff" }}>
          Noovyx
        </Link>
        <span style={{ margin: "0 8px" }}>/</span>
        <span style={{ color: "#f4f8ff" }}>Collections</span>
      </nav>

      <section style={{ marginBottom: "36px" }}>
        <p
          style={{
            color: "#00e5ff",
            fontSize: "0.78rem",
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            margin: "0 0 10px",
            fontWeight: 700,
          }}
        >
          Noovyx Pro Audio · Egypt
        </p>
        <h1 style={{ fontSize: "clamp(1.9rem, 4vw, 2.7rem)", color: "#f4f8ff", margin: "0 0 14px", lineHeight: 1.2 }}>
          Audio Collections
        </h1>
        <p style={{ maxWidth: "680px", color: "#9fb0cf", fontSize: "1.02rem", lineHeight: 1.65, margin: 0 }}>
          {PAGE_DESCRIPTION}
        </p>
      </section>

      <section
        aria-label="Browse audio collections"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))",
          gap: "18px",
        }}
      >
        {collectionsWithCounts.map((cat) => (
          <Link
            key={cat.slug}
            href={`/category/${encodeURIComponent(cat.slug)}`}
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              background: "rgba(16, 25, 43, 0.78)",
              border: "1px solid rgba(0, 229, 255, 0.18)",
              borderRadius: "8px",
              padding: "22px",
              gap: "14px",
            }}
          >
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  marginBottom: "10px",
                }}
              >
                <span
                  style={{
                    color: "#00e5ff",
                    fontSize: "0.76rem",
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                  }}
                >
                  {cat.label}
                </span>
                <span
                  style={{
                    fontSize: "0.76rem",
                    color: cat.count > 0 ? "#f4f8ff" : "#9fb0cf",
                    background:
                      cat.count > 0 ? "rgba(0, 229, 255, 0.12)" : "rgba(159, 176, 207, 0.1)",
                    border:
                      cat.count > 0
                        ? "1px solid rgba(0, 229, 255, 0.3)"
                        : "1px solid rgba(159, 176, 207, 0.2)",
                    borderRadius: "999px",
                    padding: "3px 10px",
                  }}
                >
                  {cat.count > 0
                    ? `${cat.count} ${cat.count === 1 ? "product" : "products"}`
                    : "Coming soon"}
                </span>
              </div>
              <h2 style={{ fontSize: "1.2rem", color: "#f4f8ff", margin: "0 0 8px", lineHeight: 1.3 }}>
                {cat.heading}
              </h2>
              <p style={{ fontSize: "0.9rem", color: "#9fb0cf", lineHeight: 1.6, margin: 0 }}>
                {cat.description}
              </p>
            </div>
            <span style={{ color: "#00e5ff", fontSize: "0.88rem", fontWeight: 600 }}>
              Explore {cat.label} →
            </span>
          </Link>
        ))}
      </section>

      <section
        style={{
          marginTop: "40px",
          padding: "24px",
          background: "rgba(16, 25, 43, 0.56)",
          border: "1px solid rgba(0, 229, 255, 0.14)",
          borderRadius: "8px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "16px",
        }}
      >
        <div>
          <h2 style={{ fontSize: "1.15rem", color: "#f4f8ff", margin: "0 0 6px" }}>
            Want to see every available product at once?
          </h2>
          <p style={{ fontSize: "0.92rem", color: "#9fb0cf", margin: 0 }}>
            Compare all {activeProducts.length} active items inspected in Cairo with Cash on Delivery across Egypt.
          </p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
          <Link
            href="/products"
            style={{
              display: "inline-flex",
              alignItems: "center",
              padding: "10px 18px",
              borderRadius: "8px",
              background: "#00e5ff",
              color: "#05070d",
              fontWeight: 700,
              fontSize: "0.92rem",
            }}
          >
            View All Products
          </Link>
          <Link
            href="/contact"
            style={{
              display: "inline-flex",
              alignItems: "center",
              padding: "10px 18px",
              borderRadius: "8px",
              border: "1px solid rgba(0, 229, 255, 0.35)",
              color: "#f4f8ff",
              fontWeight: 600,
              fontSize: "0.92rem",
            }}
          >
            Ask on WhatsApp
          </Link>
        </div>
      </section>
    </main>
  );
}
