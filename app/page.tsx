import type { Metadata } from "next";
import { Storefront } from "./storefront";
import { products as defaultProducts } from "../products";
import { getPublicProducts } from "../productService";
import {
  DEFAULT_STOREFRONT_CONFIG,
  loadStorefrontConfig,
  type FaqItemConfig,
  type ReviewItemConfig,
} from "../storefrontConfig";
import type { Product } from "../types";

export const dynamic = "force-dynamic";

async function resolveActiveProducts(): Promise<Product[]> {
  const fallbackProducts = defaultProducts.filter((p) => p.isActive !== false);
  const live = await getPublicProducts().catch(() => fallbackProducts);
  const active = live.filter((p) => p.isActive !== false);
  return active.length > 0 ? active : fallbackProducts;
}

export async function generateMetadata(): Promise<Metadata> {
  const activeProducts = await resolveActiveProducts();
  const description =
    "Egypt's specialist store for authentic KZ In-Ear Monitors (IEMs), gaming earphones & Hi-Fi audio gear. Inspected in Cairo with fast Cash on Delivery.";

  const dynamicKeywords = activeProducts.flatMap((p) => {
    const clean = p.name.replace(/\s*\([^)]*\)\s*/g, " ").trim();
    return [
      p.name,
      clean,
      `${clean} Egypt`,
      `${clean} price in Egypt`,
      `سماعة ${clean} مصر`,
    ];
  });

  const homeTitle = "Noovyx: Gaming IEMs, KZ Earphones & Hi-Fi Audio in Egypt";

  return {
    title: {
      absolute: homeTitle,
    },
    description,
    keywords: [
      "Noovyx",
      "noovyx.com",
      "Noovyx Egypt",
      "IEM Egypt",
      "In-Ear Monitors Egypt",
      "KZ Audio Egypt",
      "KZ IEM Egypt",
      ...dynamicKeywords,
      "KZ Duonic Bass Edition Egypt",
      "KZ Dounic Bass Edition Egypt",
      "سماعات KZ مصر",
      "سماعات IEM مصر",
      "متجر سماعات مصر",
      "نوفيكس",
    ],
    alternates: {
      canonical: "https://noovyx.com",
    },
    openGraph: {
      type: "website",
      url: "https://noovyx.com",
      siteName: "Noovyx",
      title: homeTitle,
      description,
      locale: "en_EG",
      alternateLocale: ["ar_EG", "en_US"],
      images: [
        {
          url: "/opengraph-image",
          width: 1200,
          height: 630,
          alt: "Noovyx — Gaming IEMs, KZ Earphones & Hi-Fi Audio in Egypt",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: homeTitle,
      description,
      images: ["/opengraph-image"],
    },
  };
}

function buildStructuredData(
  liveProducts: Product[],
  visibleReviews: ReviewItemConfig[],
  visibleFaqs: FaqItemConfig[],
  whatsappPhone?: string,
) {
  const baseUrl = "https://noovyx.com";
  const activeProducts =
    liveProducts.filter((p) => p.isActive !== false).length > 0
      ? liveProducts.filter((p) => p.isActive !== false)
      : defaultProducts;
  const cleanDigits = (whatsappPhone || "").replace(/\D/g, "");
  const contactPhone = cleanDigits ? `+${cleanDigits}` : undefined;

  const onlineStoreSchema = {
    "@type": ["OnlineStore", "Organization"],
    "@id": `${baseUrl}/#organization`,
    name: "Noovyx",
    alternateName: ["Noovyx Egypt", "Noovyx Pro Audio", "noovyx.com", "نوفيكس"],
    url: baseUrl,
    logo: `${baseUrl}/icon`,
    image: `${baseUrl}/opengraph-image`,
    description:
      "Egypt's destination for authentic In-Ear Monitors (IEMs), Hi-Fi portable DACs, upgrade audio cables, and wireless audio gear with Cash on Delivery across all Egyptian governorates.",
    address: {
      "@type": "PostalAddress",
      addressLocality: "Cairo",
      addressCountry: "EG",
    },
    ...(contactPhone
      ? {
          contactPoint: {
            "@type": "ContactPoint",
            contactType: "customer service",
            telephone: contactPhone,
            areaServed: "EG",
            availableLanguage: ["English", "Arabic"],
          },
        }
      : {}),
    areaServed: {
      "@type": "Country",
      name: "EG",
    },
    currenciesAccepted: "EGP",
    paymentAccepted: "Cash on Delivery",
    priceRange: "EGP 160 - EGP 3250",
  };

  const websiteSchema = {
    "@type": "WebSite",
    "@id": `${baseUrl}/#website`,
    url: baseUrl,
    name: "Noovyx",
    alternateName: ["Noovyx Egypt", "noovyx.com", "نوفيكس"],
    publisher: {
      "@id": `${baseUrl}/#organization`,
    },
    inLanguage: "en-EG",
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${baseUrl}/?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };

  const navigationSchemas = [
    {
      "@type": "SiteNavigationElement",
      "@id": `${baseUrl}/#nav-products`,
      name: "Products",
      url: `${baseUrl}/products`,
    },
    {
      "@type": "SiteNavigationElement",
      "@id": `${baseUrl}/#nav-iems`,
      name: "In-Ear Monitors",
      url: `${baseUrl}/category/iems`,
    },
    {
      "@type": "SiteNavigationElement",
      "@id": `${baseUrl}/#nav-gaming-iems`,
      name: "Gaming IEMs",
      url: `${baseUrl}/category/gaming-iems`,
    },
    {
      "@type": "SiteNavigationElement",
      "@id": `${baseUrl}/#nav-collections`,
      name: "Collections",
      url: `${baseUrl}/collections`,
    },
    {
      "@type": "SiteNavigationElement",
      "@id": `${baseUrl}/#nav-contact`,
      name: "Contact",
      url: `${baseUrl}/contact`,
    },
  ];

  const itemListSchema = {
    "@type": "ItemList",
    "@id": `${baseUrl}/#catalog-list`,
    name: "Noovyx Pro Audio & IEM Catalog Egypt",
    numberOfItems: activeProducts.length,
    itemListElement: activeProducts.map((product, index) => {
      const slug = product.slug || product.id;
      const productUrl = `${baseUrl}/products/${encodeURIComponent(slug)}`;
      const rawImg = product.imageUrl || product.imageUrls?.[0] || "/products/kz-castor-bass.png";
      const absImg = rawImg.startsWith("http")
        ? rawImg
        : `${baseUrl}${rawImg.startsWith("/") ? "" : "/"}${rawImg}`;
      const brandName = product.name.split(" ")[0] || "KZ";

      const matchingReviews = visibleReviews.filter(
        (r) =>
          r.product.toLowerCase().includes(product.name.toLowerCase()) ||
          product.name.toLowerCase().includes(r.product.toLowerCase()),
      );

      const reviewProps =
        matchingReviews.length > 0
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
                author: {
                  "@type": "Person",
                  name: r.author,
                },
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
          : {};

      return {
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@type": "Product",
          "@id": `${productUrl}#product`,
          url: productUrl,
          name: product.name,
          description: product.description,
          image: absImg,
          sku: product.id,
          category: product.category,
          brand: {
            "@type": "Brand",
            name: brandName,
          },
          ...reviewProps,
          offers: {
            "@type": "Offer",
            url: productUrl,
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
              "@id": `${baseUrl}/#organization`,
            },
          },
        },
      };
    }),
  };

  const faqSchema =
    visibleFaqs.length > 0
      ? {
          "@type": "FAQPage",
          "@id": `${baseUrl}/#faq`,
          mainEntity: visibleFaqs.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: item.answer,
            },
          })),
        }
      : null;

  return {
    "@context": "https://schema.org",
    "@graph": [
      onlineStoreSchema,
      websiteSchema,
      ...navigationSchemas,
      itemListSchema,
      ...(faqSchema ? [faqSchema] : []),
    ],
  };
}

export default async function Home() {
  const [initialCmsConfig, activeProducts] = await Promise.all([
    loadStorefrontConfig().catch(() => DEFAULT_STOREFRONT_CONFIG),
    resolveActiveProducts(),
  ]);
  const visibleReviews =
    initialCmsConfig.reviews?.enabled !== false
      ? initialCmsConfig.reviews?.items || DEFAULT_STOREFRONT_CONFIG.reviews.items
      : [];
  const visibleFaqs =
    initialCmsConfig.faq?.enabled !== false
      ? (initialCmsConfig.faq?.items || DEFAULT_STOREFRONT_CONFIG.faq!.items).filter(
          (item) => item.question.trim().length > 0 && item.answer.trim().length > 0,
        )
      : [];
  const whatsappPhone =
    initialCmsConfig.whatsappOrder?.phoneNumber || initialCmsConfig.header?.whatsappNumber;
  const jsonLd = buildStructuredData(activeProducts, visibleReviews, visibleFaqs, whatsappPhone);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <Storefront initialCmsConfig={initialCmsConfig} initialProducts={activeProducts} />
    </>
  );
}
