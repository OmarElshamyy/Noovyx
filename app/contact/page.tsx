import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_STOREFRONT_CONFIG, loadStorefrontConfig } from "../../storefrontConfig";

export const dynamic = "force-dynamic";

const PAGE_URL = "https://noovyx.com/contact";
const PAGE_TITLE = "Contact | Noovyx";
const PAGE_DESCRIPTION =
  "Contact Noovyx Egypt. Questions about an order, KZ IEM model, 2-pin cable compatibility, or Cash on Delivery across Cairo, Giza & Egypt? Message us on WhatsApp.";

export const metadata: Metadata = {
  title: {
    absolute: PAGE_TITLE,
  },
  description: PAGE_DESCRIPTION,
  keywords: [
    "Contact Noovyx",
    "Noovyx Egypt WhatsApp",
    "Noovyx Support Egypt",
    "KZ IEM Support Egypt",
    "Cash on Delivery Egypt Audio",
    "تواصل مع نوفيكس",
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
        alt: "Contact Noovyx Egypt — Support & Order Help",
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

export default async function ContactPage() {
  const cmsConfig = await loadStorefrontConfig().catch(() => DEFAULT_STOREFRONT_CONFIG);
  const rawPhone =
    cmsConfig.whatsappOrder?.phoneNumber || cmsConfig.header?.whatsappNumber || "";
  const cleanDigits = rawPhone.replace(/\D/g, "");
  const displayPhone = cleanDigits ? `+${cleanDigits}` : "";
  const whatsappUrl = cleanDigits
    ? `https://wa.me/${cleanDigits}?text=${encodeURIComponent(
        "Hello Noovyx! I have a question about an order or IEM recommendation.",
      )}`
    : "";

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
            name: "Contact",
            item: PAGE_URL,
          },
        ],
      },
      {
        "@type": "ContactPage",
        "@id": `${PAGE_URL}#contact`,
        url: PAGE_URL,
        name: "Contact Noovyx",
        description: PAGE_DESCRIPTION,
        isPartOf: { "@id": `${baseUrl}/#website` },
        mainEntity: {
          "@type": "Organization",
          "@id": `${baseUrl}/#organization`,
          name: "Noovyx",
          url: baseUrl,
          address: {
            "@type": "PostalAddress",
            addressLocality: "Cairo",
            addressCountry: "EG",
          },
          ...(displayPhone
            ? {
                contactPoint: {
                  "@type": "ContactPoint",
                  contactType: "customer service",
                  telephone: displayPhone,
                  areaServed: "EG",
                  availableLanguage: ["English", "Arabic"],
                },
              }
            : {}),
        },
      },
    ],
  };

  return (
    <main
      className="storefront-shell"
      style={{ maxWidth: "960px", margin: "0 auto", padding: "36px 20px 80px" }}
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
          <Link href="/collections" style={{ color: "#9fb0cf" }}>
            Collections
          </Link>
          <Link href="/category/gaming-iems" style={{ color: "#9fb0cf" }}>
            Gaming IEMs
          </Link>
          <Link href="/contact" style={{ color: "#00e5ff", fontWeight: 600 }}>
            Contact
          </Link>
        </nav>
      </header>

      <nav aria-label="Breadcrumb" style={{ marginBottom: "18px", fontSize: "0.86rem", color: "#9fb0cf" }}>
        <Link href="/" style={{ color: "#00e5ff" }}>
          Noovyx
        </Link>
        <span style={{ margin: "0 8px" }}>/</span>
        <span style={{ color: "#f4f8ff" }}>Contact</span>
      </nav>

      <section style={{ marginBottom: "32px" }}>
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
          Support & Order Help
        </p>
        <h1 style={{ fontSize: "clamp(1.9rem, 4vw, 2.6rem)", color: "#f4f8ff", margin: "0 0 14px", lineHeight: 1.2 }}>
          Contact Noovyx
        </h1>
        <p style={{ maxWidth: "660px", color: "#9fb0cf", fontSize: "1.02rem", lineHeight: 1.65, margin: 0 }}>
          Questions about an order, choosing the right KZ In-Ear Monitor (IEM) for gaming or music, or checking cable and USB-C DAC compatibility? Reach our Cairo audio team directly on WhatsApp.
        </p>
      </section>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: "18px",
          marginBottom: "32px",
        }}
      >
        <section
          style={{
            background: "rgba(16, 25, 43, 0.82)",
            border: "1px solid rgba(0, 229, 255, 0.28)",
            borderRadius: "8px",
            padding: "24px",
          }}
        >
          <h2 style={{ fontSize: "1.18rem", color: "#f4f8ff", margin: "0 0 10px" }}>
            WhatsApp Support
          </h2>
          <p style={{ fontSize: "0.92rem", color: "#9fb0cf", lineHeight: 1.6, margin: "0 0 16px" }}>
            Fastest response for order updates, Cash on Delivery confirmation, and IEM recommendations in English or Arabic.
          </p>
          {displayPhone && (
            <p style={{ fontSize: "0.95rem", color: "#f4f8ff", fontWeight: 700, margin: "0 0 14px" }}>
              {displayPhone}
            </p>
          )}
          {whatsappUrl ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "10px 18px",
                borderRadius: "8px",
                background: "#00e5ff",
                color: "#05070d",
                fontWeight: 700,
                fontSize: "0.92rem",
              }}
            >
              Message us on WhatsApp →
            </a>
          ) : (
            <Link
              href="/products"
              style={{ color: "#00e5ff", fontSize: "0.92rem", fontWeight: 600 }}
            >
              Browse products →
            </Link>
          )}
        </section>

        <section
          style={{
            background: "rgba(16, 25, 43, 0.72)",
            border: "1px solid rgba(0, 229, 255, 0.16)",
            borderRadius: "8px",
            padding: "24px",
          }}
        >
          <h2 style={{ fontSize: "1.18rem", color: "#f4f8ff", margin: "0 0 10px" }}>
            Dispatch & Cash on Delivery
          </h2>
          <ul style={{ paddingLeft: "18px", color: "#9fb0cf", fontSize: "0.92rem", lineHeight: 1.75, margin: 0 }}>
            <li>Dispatched from Cairo, Egypt</li>
            <li>Every unit inspected for left/right channel balance</li>
            <li>24–72 hour delivery across Cairo, Giza, Alexandria &amp; all governorates</li>
            <li>Pay in EGP with Cash on Delivery</li>
          </ul>
        </section>

        <section
          style={{
            background: "rgba(16, 25, 43, 0.72)",
            border: "1px solid rgba(0, 229, 255, 0.16)",
            borderRadius: "8px",
            padding: "24px",
          }}
        >
          <h2 style={{ fontSize: "1.18rem", color: "#f4f8ff", margin: "0 0 10px" }}>
            Compatibility &amp; Sizing Help
          </h2>
          <p style={{ fontSize: "0.92rem", color: "#9fb0cf", lineHeight: 1.6, margin: 0 }}>
            Not sure whether your IEM uses a 0.75mm QDC or 0.78mm 2-pin cable, which ear tip size seals best, or if your phone needs a USB-C DAC dongle? Send us your phone and game or music preferences before ordering.
          </p>
        </section>
      </div>

      <section
        style={{
          background: "rgba(16, 25, 43, 0.56)",
          border: "1px solid rgba(0, 229, 255, 0.14)",
          borderRadius: "8px",
          padding: "22px 24px",
        }}
      >
        <h2 style={{ fontSize: "1.08rem", color: "#f4f8ff", margin: "0 0 14px" }}>
          Quick Links
        </h2>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "18px", fontSize: "0.92rem" }}>
          <Link href="/products" style={{ color: "#00e5ff", fontWeight: 600 }}>
            All Products →
          </Link>
          <Link href="/collections" style={{ color: "#00e5ff", fontWeight: 600 }}>
            Collections →
          </Link>
          <Link href="/category/iems" style={{ color: "#00e5ff", fontWeight: 600 }}>
            In-Ear Monitors →
          </Link>
          <Link href="/category/gaming-iems" style={{ color: "#00e5ff", fontWeight: 600 }}>
            Gaming IEMs →
          </Link>
          <Link href="/" style={{ color: "#9fb0cf", fontWeight: 600 }}>
            Back to Storefront →
          </Link>
        </div>
      </section>
    </main>
  );
}
