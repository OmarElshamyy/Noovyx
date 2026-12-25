"use client";

import React, { FormEvent, KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PRODUCT_CATEGORIES, formatCurrency, products as seedProducts } from "../products";
import { submitOrderInquiryDetailed, trackGuestOrder } from "../orders";
import { CATALOG_STORAGE_KEY, getCachedPublicProducts, getPublicProducts } from "../productService";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { getSupabaseBrowserClient } from "../lib/supabase/client";
import { getDataBackendMode } from "../lib/supabase/env";
import type { CartItem, GuestOrderTrackingResult, Product, ProductCategory, ProductVariant } from "../types";
import { AnnouncementBar } from "./components/AnnouncementBar";
import { SearchBar } from "./components/SearchBar";
import { useRecentlyViewed, RecentlyViewedSection } from "./components/RecentlyViewed";
import { TrustSection } from "./components/TrustSection";
import { BlogTeaser } from "./components/BlogTeaser";
import { FaqSection } from "./components/FaqSection";
import { Footer } from "./components/Footer";
import { SiteHeader, type MenuTab } from "./components/SiteHeader";
import { HeroSlideshow } from "./components/HeroSlideshow";
import { SoundStyleRecommender } from "./components/SoundStyleRecommender";
import { CustomerReviews } from "./components/CustomerReviews";
import {
  DEFAULT_STOREFRONT_CONFIG,
  STORAGE_KEY,
  getCachedStorefrontConfig,
  loadStorefrontConfig,
  type StorefrontConfig,
  type WhatsAppOrderConfig,
} from "../storefrontConfig";
import {
  buildWhatsAppUrl,
  formatCheckoutOrderWhatsAppMessage,
  formatProductWhatsAppMessage,
} from "../lib/whatsapp";


type SubmitState =
  | { status: "idle"; message: string }
  | { status: "loading"; message: string }
  | { status: "success"; message: string }
  | { status: "error"; message: string };

type CheckoutField = "customerName" | "contact" | "city" | "streetAddress";
type FormErrors = Partial<Record<CheckoutField, string>>;

type CheckoutForm = {
  customerName: string;
  contact: string;
  city: string;
  streetAddress: string;
  notes: string;
};

type SubmittedOrder = {
  orderId: string;
  orderNumber?: string;
  guestLookupToken?: string;
  items: CartItem[];
  subtotal: number;
  customerName: string;
  contact: string;
  address: string;
  notes: string;
};

const emptyForm: CheckoutForm = {
  customerName: "",
  contact: "",
  city: "",
  streetAddress: "",
  notes: "",
};

const EGYPT_GOVERNORATES = [
  "Cairo",
  "Giza",
  "Alexandria",
  "Dakahlia (Mansoura)",
  "Gharbia (Tanta)",
  "Sharqia (Zagazig)",
  "Qalyubia (Banha / Shubra)",
  "Monufia (Shibin El Kom)",
  "Beheira (Damanhur)",
  "Port Said",
  "Suez",
  "Ismailia",
  "Damietta",
  "Kafr El Sheikh",
  "Fayoum",
  "Beni Suef",
  "Minya",
  "Asyut",
  "Sohag",
  "Qena",
  "Luxor",
  "Aswan",
  "Red Sea (Hurghada / Gouna)",
  "South Sinai (Sharm El Sheikh / Dahab)",
  "Matrouh (North Coast)",
  "New Valley",
];

function toCategoryKey(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Ref-counted body scroll lock so stacked overlays (product modal + checkout) never leave the page stuck. */
function lockBodyScroll() {
  if (typeof document === "undefined") return;
  const body = document.body;
  const count = Number(body.dataset.kzScrollLocks || "0") + 1;
  body.dataset.kzScrollLocks = String(count);
  body.style.overflow = "hidden";
}

function unlockBodyScroll() {
  if (typeof document === "undefined") return;
  const body = document.body;
  const count = Math.max(0, Number(body.dataset.kzScrollLocks || "0") - 1);
  body.dataset.kzScrollLocks = String(count);
  if (count === 0) body.style.overflow = "";
}

export function Storefront({
  initialCmsConfig,
  initialProducts,
}: {
  initialCmsConfig?: StorefrontConfig;
  initialProducts?: Product[];
} = {}) {
  const [activeCategory, setActiveCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOrder, setSortOrder] = useState("featured");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<MenuTab>("all");
  const [cmsConfig, setCmsConfig] = useState<StorefrontConfig>(
    () => initialCmsConfig || DEFAULT_STOREFRONT_CONFIG,
  );

  const [catalogProducts, setCatalogProducts] = useState<Product[]>(
    () => initialProducts || getCachedPublicProducts(),
  );
  const { recentProducts, trackView } = useRecentlyViewed(catalogProducts);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | undefined>(undefined);
  const [heroImages, setHeroImages] = useState<string[]>([
    "/products/kz-castor-bass.png",
    "/products/kz-zsn-pro-x.png",
    "/products/kz-zs10-pro-2.png",
    "/products/kz-az09-wireless.png",
    "/products/kz-am02-dac.png",
  ]);
  const [heroIndex, setHeroIndex] = useState(0);
  const [isShuffle, setIsShuffle] = useState(true);
  const [shuffleInterval, setShuffleInterval] = useState(5000);
  const [heroImage, setHeroImage] = useState<string>("/products/kz-castor-bass.png");
  const [heroTitle, setHeroTitle] = useState<string>("KZ Flagship Audio");
  const [lastAddedProductId, setLastAddedProductId] = useState("");
  const [form, setForm] = useState<CheckoutForm>(emptyForm);
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [submitState, setSubmitState] = useState<SubmitState>({
    status: "idle",
    message: "",
  });
  const [submittedOrder, setSubmittedOrder] = useState<SubmittedOrder | null>(null);
  const isSubmittingRef = useRef(false);

  function handleViewProduct(p: Product, variantId?: string) {
    trackView(p.id);
    setSelectedVariantId(variantId);
    setSelectedProduct(p);
  }

  // Open a product directly when the page is loaded with a shareable #product-<slug> link
  const deepLinkHandledRef = useRef(false);
  useEffect(() => {
    if (deepLinkHandledRef.current || typeof window === "undefined") return;
    const hash = window.location.hash;
    if (!hash.startsWith("#product-")) {
      deepLinkHandledRef.current = true;
      return;
    }
    const key = decodeURIComponent(hash.slice("#product-".length));
    const match = catalogProducts.find((p) => p.slug === key || p.id === key);
    if (match) {
      deepLinkHandledRef.current = true;
      setSelectedProduct(match);
    }
  }, [catalogProducts]);


  const filteredProducts = useMemo(() => {
    let result = catalogProducts.filter((product) => product.isActive !== false);
    if (activeCategory !== "All") {
      const needle = activeCategory.toLowerCase().trim();
      const needleKey = toCategoryKey(activeCategory);
      result = result.filter((product) => {
        const catLower = product.category.toLowerCase();
        const catKey = toCategoryKey(product.category);
        return (
          catLower === needle ||
          (needleKey !== "" && catKey === needleKey) ||
          product.name.toLowerCase().includes(needle) ||
          product.description.toLowerCase().includes(needle) ||
          (needle === "accessories" && ["ear-tips", "cases", "cables"].includes(catKey)) ||
          (needle === "gamers" && (catKey === "iems" || catKey === "dacs"))
        );
      });
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q));
    }
    result = [...result].sort((a, b) => {
      if (sortOrder === "price-asc") return a.price - b.price;
      if (sortOrder === "price-desc") return b.price - a.price;
      if (sortOrder === "name-asc") return a.name.localeCompare(b.name);
      return 0; // featured or default
    });
    return result;
  }, [activeCategory, catalogProducts, searchQuery, sortOrder]);

  const featuredProducts = useMemo(
    () => catalogProducts.filter((product) => product.isActive !== false && product.featured),
    [catalogProducts],
  );

  const subtotal = useMemo(
    () => cart.reduce((total, item) => total + getCartUnitPrice(item) * item.quantity, 0),
    [cart],
  );

  const cartCount = useMemo(
    () => cart.reduce((total, item) => total + item.quantity, 0),
    [cart],
  );

  const whatsappConfig: WhatsAppOrderConfig = useMemo(() => {
    const base = cmsConfig.whatsappOrder || DEFAULT_STOREFRONT_CONFIG.whatsappOrder!;
    return {
      ...base,
      phoneNumber: base.phoneNumber?.trim() || cmsConfig.header.whatsappNumber || "",
    };
  }, [cmsConfig.header.whatsappNumber, cmsConfig.whatsappOrder]);

  useEffect(() => {
    let isMounted = true;

    // Load full Storefront CMS Config without overwriting live SSR Supabase config with stale cache
    if (!initialCmsConfig) {
      setCmsConfig(getCachedStorefrontConfig());
    }
    loadStorefrontConfig().then((loadedCfg) => {
      if (isMounted) setCmsConfig(loadedCfg);
    });

    const handleStorageUpdate = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || e.key === "kz_storefront_cms_config_v1") {
        setCmsConfig(getCachedStorefrontConfig());
      }
      if (e.key === CATALOG_STORAGE_KEY || !e.key) {
        setCatalogProducts(getCachedPublicProducts());
      }
    };
    const handleWindowFocus = () => {
      loadStorefrontConfig()
        .then((loadedCfg) => {
          if (isMounted) setCmsConfig(loadedCfg);
        })
        .catch(() => {});
      getPublicProducts()
        .then((fresh) => {
          if (isMounted) setCatalogProducts(fresh.filter((p) => p.isActive === true));
        })
        .catch(() => {});
    };
    window.addEventListener("storage", handleStorageUpdate);
    window.addEventListener("focus", handleWindowFocus);

    const mode = getDataBackendMode();
    const supabaseClient = mode === "supabase" || mode === "hybrid" ? getSupabaseBrowserClient() : null;
    const realtimeChannel = supabaseClient
      ? supabaseClient
          .channel("public-storefront-sync")
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "storefront_config" },
            () => {
              loadStorefrontConfig()
                .then((loadedCfg) => {
                  if (isMounted) setCmsConfig(loadedCfg);
                })
                .catch(() => {});
            },
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "products" },
            () => {
              getPublicProducts()
                .then((fresh) => {
                  if (isMounted) setCatalogProducts(fresh.filter((p) => p.isActive === true));
                })
                .catch(() => {});
            },
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "product_variants" },
            () => {
              getPublicProducts()
                .then((fresh) => {
                  if (isMounted) setCatalogProducts(fresh.filter((p) => p.isActive === true));
                })
                .catch(() => {});
            },
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "categories" },
            () => {
              getPublicProducts()
                .then((fresh) => {
                  if (isMounted) setCatalogProducts(fresh.filter((p) => p.isActive === true));
                })
                .catch(() => {});
            },
          )
          .subscribe()
      : null;

    // Legacy Firebase hero image loader (only when explicitly running Firebase backend)
    if (mode === "firebase") {
      if (typeof window !== "undefined") {
        const savedHero = localStorage.getItem("kz_hero_image");
        const savedTitle = localStorage.getItem("kz_hero_title");
        if (savedHero) setHeroImage(savedHero);
        if (savedTitle) setHeroTitle(savedTitle);
      }
      if (db) {
        getDoc(doc(db, "settings", "storefront"))
          .then((snap) => {
            if (snap.exists() && isMounted) {
              const data = snap.data();
              if (Array.isArray(data.heroImages) && data.heroImages.length > 0) {
                setHeroImages(data.heroImages);
              } else if (data.heroImage) {
                setHeroImages([data.heroImage]);
              }
              if (typeof data.shuffle === "boolean") {
                setIsShuffle(data.shuffle);
              }
              if (typeof data.intervalSeconds === "number") {
                setShuffleInterval(data.intervalSeconds * 1000);
              }
              if (data.heroImage) setHeroImage(data.heroImage);
              if (data.heroProductName) setHeroTitle(data.heroProductName);
            }
          })
          .catch(() => {});
      }
    }

    if (!initialProducts) {
      setCatalogProducts(getCachedPublicProducts());
    }
    getPublicProducts()
      .then((loadedProducts) => {
        if (isMounted) {
          setCatalogProducts(loadedProducts.filter((p) => p.isActive === true));
        }
      })
      .catch(() => {
        if (isMounted && !initialProducts) {
          setCatalogProducts(getCachedPublicProducts());
        }
      });

    return () => {
      isMounted = false;
      window.removeEventListener("storage", handleStorageUpdate);
      window.removeEventListener("focus", handleWindowFocus);
      if (supabaseClient && realtimeChannel) {
        void supabaseClient.removeChannel(realtimeChannel);
      }
    };
  }, [initialCmsConfig, initialProducts]);

  // Auto-shuffle / slideshow timer for top banner
  useEffect(() => {
    if (!isShuffle || heroImages.length <= 1) return;
    const timer = setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % heroImages.length);
    }, shuffleInterval);
    return () => clearInterval(timer);
  }, [isShuffle, heroImages.length, shuffleInterval]);

  function addToCart(product: Product, quantity = 1, variant?: ProductVariant) {
    const activeVariants = getActiveVariants(product);
    const chosenVariant = variant ?? (activeVariants.length > 0 ? getDefaultVariant(product) : undefined);
    const availableStock = chosenVariant ? chosenVariant.stockQuantity : product.stockQuantity;
    const isAvailable = chosenVariant ? chosenVariant.inStock : product.inStock;

    if (!isAvailable || availableStock < 1) {
      return;
    }

    const safeQuantity = Math.min(Math.max(Math.trunc(quantity), 1), availableStock);
    const targetKey = getCartLineKey(product.id, chosenVariant?.id);

    setCart((current) => {
      const existing = current.find((item) => getCartLineKey(item.product.id, item.variant?.id) === targetKey);

      if (existing) {
        const nextQuantity = Math.min(existing.quantity + safeQuantity, availableStock);

        return current.map((item) =>
          getCartLineKey(item.product.id, item.variant?.id) === targetKey
            ? { ...item, variant: chosenVariant, quantity: nextQuantity }
            : item,
        );
      }

      return [...current, { product, variant: chosenVariant, quantity: safeQuantity }];
    });
    setIsCartOpen(true);
    setLastAddedProductId(product.id);
    window.setTimeout(() => setLastAddedProductId(""), 900);
  }

  function validateCheckoutForm(): boolean {
    const nextErrors: FormErrors = {};

    const cleanName = form.customerName.trim();
    if (!cleanName) {
      nextErrors.customerName = "Please enter your full name.";
    } else if (cleanName.length < 2) {
      nextErrors.customerName = "Name must be at least 2 characters long.";
    }

    const cleanContact = form.contact.trim();
    if (!cleanContact) {
      nextErrors.contact = "Please enter your phone number or WhatsApp contact.";
    } else {
      const digitsOnly = cleanContact.replace(/\D/g, "");
      if (digitsOnly.length < 8) {
        nextErrors.contact = "Please enter a valid phone number (at least 8 digits).";
      }
    }

    const cleanCity = form.city.trim();
    if (!cleanCity) {
      nextErrors.city = "Please select or type your governorate or city.";
    }

    const cleanStreet = form.streetAddress.trim();
    if (!cleanStreet) {
      nextErrors.streetAddress = "Please enter your street address, building, or landmark.";
    } else if (cleanStreet.length < 3) {
      nextErrors.streetAddress = "Street address is too short.";
    }

    setFormErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function updateFormField(field: keyof CheckoutForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));

    if (field in formErrors) {
      setFormErrors((current) => ({ ...current, [field]: undefined }));
    }
  }

  function updateQuantity(lineKey: string, quantity: number) {
    setCart((current) => {
      if (quantity < 1) {
        return current.filter((item) => getCartLineKey(item.product.id, item.variant?.id) !== lineKey);
      }

      return current.map((item) => {
        if (getCartLineKey(item.product.id, item.variant?.id) !== lineKey) {
          return item;
        }

        const maxStock = getCartAvailableStock(item);
        return {
          ...item,
          quantity: Math.min(quantity, Math.max(maxStock, 1)),
        };
      });
    });
  }

  function removeFromCart(lineKey: string) {
    setCart((current) =>
      current.filter((item) => getCartLineKey(item.product.id, item.variant?.id) !== lineKey),
    );
  }

  async function submitCheckoutOrder(openWhatsAppAfter = false) {
    if (isSubmittingRef.current || submitState.status === "loading") {
      return;
    }

    if (!validateCheckoutForm()) {
      setSubmitState({
        status: "error",
        message: "Please review the highlighted fields before placing your order request.",
      });
      return;
    }

    if (cart.length === 0) {
      setSubmitState({
        status: "error",
        message: "Add at least one product to your cart before sending an inquiry.",
      });
      return;
    }

    isSubmittingRef.current = true;
    setSubmitState({ status: "loading", message: "Creating your order request..." });

    const combinedAddress = `${form.city.trim()} - ${form.streetAddress.trim()}`.slice(0, 240);
    const itemsSnapshot = [...cart];
    const subtotalSnapshot = subtotal;
    const customerNameSnapshot = form.customerName.trim();
    const contactSnapshot = form.contact.trim();
    const notesSnapshot = form.notes.trim();

    try {
      const result = await submitOrderInquiryDetailed({
        customerName: customerNameSnapshot.slice(0, 80),
        contact: contactSnapshot.slice(0, 120),
        governorate: form.city.trim().slice(0, 80),
        address: combinedAddress,
        notes: notesSnapshot.slice(0, 500),
        items: itemsSnapshot.map((item) => ({
          productId: item.product.id,
          variantId: item.variant?.id,
          name: item.product.name,
          quantity: item.quantity,
          unitPrice: item.variant?.priceOverride ?? item.product.price,
        })),
        subtotal: subtotalSnapshot,
      });

      const displayId = result.orderNumber || result.orderId;

      if (typeof window !== "undefined" && result.orderNumber && result.guestLookupToken) {
        try {
          const existingRaw = localStorage.getItem("noovyx_guest_orders_v1");
          const existing = existingRaw ? (JSON.parse(existingRaw) as unknown[]) : [];
          const next = [
            {
              orderNumber: result.orderNumber,
              trackingToken: result.guestLookupToken,
              createdAt: new Date().toISOString(),
            },
            ...(Array.isArray(existing) ? existing : []),
          ].slice(0, 5);
          localStorage.setItem("noovyx_guest_orders_v1", JSON.stringify(next));
        } catch {}
      }

      setSubmittedOrder({
        orderId: displayId,
        orderNumber: result.orderNumber,
        guestLookupToken: result.guestLookupToken,
        items: itemsSnapshot,
        subtotal: subtotalSnapshot,
        customerName: customerNameSnapshot,
        contact: contactSnapshot,
        address: combinedAddress,
        notes: notesSnapshot,
      });

      setCart([]);
      setForm(emptyForm);
      setFormErrors({});
      setSubmitState({
        status: "success",
        message: "Order request submitted successfully.",
      });

      if (
        (openWhatsAppAfter || whatsappConfig.autoOpenAfterOrder) &&
        whatsappConfig.enabled !== false &&
        typeof window !== "undefined"
      ) {
        const waUrl = buildWhatsAppUrl(
          whatsappConfig.phoneNumber,
          formatCheckoutOrderWhatsAppMessage({
            orderId: displayId,
            items: itemsSnapshot,
            subtotal: subtotalSnapshot,
            customerName: customerNameSnapshot,
            contact: contactSnapshot,
            address: combinedAddress,
            notes: notesSnapshot,
            greeting: whatsappConfig.greetingTemplate,
          }),
        );
        window.open(waUrl, "_blank", "noopener,noreferrer");
      }
    } catch (error) {
      setSubmitState({
        status: "error",
        message: error instanceof Error ? error.message : "Could not submit the order. Please try again.",
      });
    } finally {
      isSubmittingRef.current = false;
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submitCheckoutOrder(false);
  }

  async function handleOrderViaWhatsApp() {
    if (cart.length === 0 || submitState.status === "loading") return;
    const hasStartedForm = Boolean(
      form.customerName.trim() ||
        form.contact.trim() ||
        form.city.trim() ||
        form.streetAddress.trim(),
    );
    if (hasStartedForm) {
      await submitCheckoutOrder(true);
      return;
    }
    const waUrl = buildWhatsAppUrl(
      whatsappConfig.phoneNumber,
      formatCheckoutOrderWhatsAppMessage({
        items: cart,
        subtotal,
        notes: form.notes.trim() || undefined,
        greeting: whatsappConfig.greetingTemplate,
      }),
    );
    window.open(waUrl, "_blank", "noopener,noreferrer");
  }

  function handleCloseCheckout() {
    setIsCartOpen(false);
    if (submitState.status === "success") {
      // Clear submit state so reopening cart next time shows a clean state
      setSubmitState({ status: "idle", message: "" });
      setSubmittedOrder(null);
    }
  }

  function handleResetOrderSuccess() {
    setSubmitState({ status: "idle", message: "" });
    setSubmittedOrder(null);
    setIsCartOpen(false);
  }

  function handleSelectMenuTab(tab: MenuTab) {
    setActiveTab(tab);
    const key = toCategoryKey(tab);
    if (key === "all") {
      setActiveCategory("All");
      setSearchQuery("");
    } else if (key === "gamers") {
      setActiveCategory("IEMs");
      setSearchQuery("gaming");
    } else if (key === "accessories") {
      setActiveCategory("Accessories");
      setSearchQuery("");
    } else {
      const matchedCatalogTab = (
        cmsConfig.catalogSection.categories || DEFAULT_STOREFRONT_CONFIG.catalogSection.categories
      ).find(
        (c) =>
          toCategoryKey(c.filterValue) === key ||
          toCategoryKey(c.label) === key,
      );
      const matchedProductCat = catalogProducts.find(
        (p) => toCategoryKey(p.category) === key,
      )?.category;
      setActiveCategory(matchedCatalogTab?.filterValue || matchedProductCat || tab);
      setSearchQuery("");
    }
    document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <>
      <AnnouncementBar config={cmsConfig.announcement} />
      <SiteHeader
        cartCount={cartCount}
        activeTab={activeTab}
        onSelectTab={handleSelectMenuTab}
        onOpenCart={() => setIsCartOpen(true)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        catalogProducts={catalogProducts}
        onViewProduct={handleViewProduct}
        headerConfig={cmsConfig.header}
      />

      <main className="storefront-shell">
        {/* 1. Hero Slideshow - Flagship Launch Carousel */}
        <HeroSlideshow
          heroConfig={cmsConfig.hero}
          onSelectCategory={(cat) => {
            setActiveCategory(cat as ProductCategory | "All");
            document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
          }}
        />

        {/* 2. Best Sellers - Community Tested & Verified */}
        {cmsConfig.bestSellers.enabled && (
          <section className="section" id="bestsellers" aria-label="Best Sellers">
            <div className="kz-section-container">
              <div className="kz-section-header-row">
                <div>
                  <span className="kz-section-kicker">{cmsConfig.bestSellers.kicker}</span>
                  <h2 className="kz-section-title">{cmsConfig.bestSellers.title}</h2>
                  <p className="kz-section-subtitle">{cmsConfig.bestSellers.subtitle}</p>
                </div>
                <button
                  type="button"
                  className="kz-section-action-link"
                  onClick={() => {
                    setActiveCategory("All");
                    document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  <span>{cmsConfig.bestSellers.ctaText}</span>
                  <span className="kz-link-arrow">→</span>
                </button>
              </div>
              <div className="kz-products-grid">
                {featuredProducts
                  .slice(0, Math.max(1, Number(cmsConfig.bestSellers.maxItems) || 4))
                  .map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onView={handleViewProduct}
                      isRecentlyAdded={lastAddedProductId === product.id}
                      onAddToCart={(p, v) => addToCart(p, 1, v)}
                    />
                  ))}
              </div>
            </div>
          </section>
        )}

        {/* 3. Personalized Sound Style & Earphones Recommender */}
        <SoundStyleRecommender
          products={catalogProducts.filter((p) => p.isActive !== false)}
          onViewProduct={handleViewProduct}
          onAddToCart={(p) => addToCart(p, 1)}
          finderConfig={cmsConfig.soundFinder}
        />

        {/* 5. New Releases Section */}
        {cmsConfig.newReleases.enabled && (
          <section className="section" id="new-releases" aria-label="New Releases">
            <div className="kz-section-container">
              <div className="kz-section-header-row">
                <div>
                  <span className="kz-section-kicker">{cmsConfig.newReleases.kicker}</span>
                  <h2 className="kz-section-title">{cmsConfig.newReleases.title}</h2>
                  <p className="kz-section-subtitle">{cmsConfig.newReleases.subtitle}</p>
                </div>
                <button
                  type="button"
                  className="kz-section-action-link"
                  onClick={() => {
                    setActiveCategory("IEMs");
                    document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  <span>{cmsConfig.newReleases.ctaText}</span>
                  <span className="kz-link-arrow">→</span>
                </button>
              </div>
              <div className="kz-products-grid">
                {catalogProducts
                  .slice(0, Math.max(1, Number(cmsConfig.newReleases.maxItems) || 4))
                  .map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onView={handleViewProduct}
                      isRecentlyAdded={lastAddedProductId === product.id}
                      onAddToCart={(p, v) => addToCart(p, 1, v)}
                    />
                  ))}
              </div>
            </div>
          </section>
        )}

        {/* 7. Full Arsenal Catalog with Filters & Search */}
        {cmsConfig.catalogSection.enabled !== false && (
          <section className="section catalog" id="catalog">
            <div className="kz-section-container">
              <div className="section-heading">
                <p className="category-label">{cmsConfig.catalogSection.kicker}</p>
                <h2>{cmsConfig.catalogSection.title}</h2>
                <p className="section-sub">{cmsConfig.catalogSection.subtitle}</p>
              </div>
              <div className="catalog-toolbar">
                <div className="filters" aria-label="Product filters">
                  {(cmsConfig.catalogSection.categories?.length
                    ? cmsConfig.catalogSection.categories
                    : DEFAULT_STOREFRONT_CONFIG.catalogSection.categories
                  )
                    .filter((cat) => cat.visible !== false)
                    .map((cat, idx) => {
                      const isActive =
                        activeCategory.toLowerCase().trim() === cat.filterValue.toLowerCase().trim();
                      return (
                        <button
                          className={isActive ? "active" : ""}
                          key={cat.id || `${cat.filterValue}-${idx}`}
                          type="button"
                          onClick={() => setActiveCategory(cat.filterValue)}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                </div>
                <div className="catalog-controls">
                  <input
                    type="search"
                    placeholder="Filter catalog"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="catalog-search-inline"
                    aria-label="Filter catalog products"
                  />
                  <select
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value)}
                    className="catalog-sort-select"
                    aria-label="Sort products"
                  >
                    <option value="featured">Sort: Featured</option>
                    <option value="price-asc">Price: Low to High</option>
                    <option value="price-desc">Price: High to Low</option>
                    <option value="name-asc">Name: A to Z</option>
                  </select>
                </div>
              </div>
              <div className="kz-products-grid">
                {filteredProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    onView={handleViewProduct}
                    isRecentlyAdded={lastAddedProductId === product.id}
                    onAddToCart={(p, v) => addToCart(p, 1, v)}
                  />
                ))}
              </div>
              {filteredProducts.length === 0 && (
                <div className="catalog-empty">
                  <p>No products match your current filters.</p>
                  <button
                    className="ghost-button"
                    type="button"
                    onClick={() => {
                      setActiveCategory("All");
                      setSearchQuery("");
                    }}
                  >
                    Reset Filters
                  </button>
                </div>
              )}
            </div>
          </section>
        )}

        {/* 8. Let Customers Speak For Us - Real Verified Reviews */}
        <CustomerReviews reviewsConfig={cmsConfig.reviews} />

        {/* 9. Why Shop With Us Trust Section */}
        <TrustSection trustConfig={cmsConfig.trust} />

        {/* 10. Educational Audio Guides & Articles */}
        <BlogTeaser blogConfig={cmsConfig.blog} />

        {/* 11. Visible FAQ Section matching FAQPage JSON-LD */}
        <FaqSection faqConfig={cmsConfig.faq} />

        {/* 12. Recently Viewed Products History */}
        <RecentlyViewedSection
          products={recentProducts}
          onViewProduct={handleViewProduct}
          config={cmsConfig.recentlyViewed}
        />

        {/* 13. Support Strip & Final Call to Action */}
        {cmsConfig.supportStrip.enabled && cmsConfig.supportStrip.items.length > 0 && (
          <section className="support-strip">
            {cmsConfig.supportStrip.items.map((item, idx) => (
              <div key={item.id + idx}>
                <span>{item.num}</span>
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
              </div>
            ))}
          </section>
        )}

        {cmsConfig.finalCta.enabled && (
          <section className="final-cta">
            <p className="category-label">{cmsConfig.finalCta.kicker}</p>
            <h2>{cmsConfig.finalCta.title}</h2>
            <button className="primary-button" type="button" onClick={() => setIsCartOpen(true)}>
              {cmsConfig.finalCta.buttonText}
            </button>
          </section>
        )}

        {/* 14. Multi-column High-Tech Footer */}
        <Footer
          footerConfig={cmsConfig.footer}
          categories={cmsConfig.catalogSection.categories}
          onSelectCategory={(filterValue) => {
            setActiveCategory(filterValue);
            setSearchQuery("");
            document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
          }}
        />

        {/* 16. Checkout Experience Drawer */}
        <CheckoutExperience
          cart={cart}
          isOpen={isCartOpen}
          subtotal={subtotal}
          cartCount={cartCount}
          submitState={submitState}
          formErrors={formErrors}
          form={form}
          submittedOrder={submittedOrder}
          whatsappConfig={whatsappConfig}
          onClose={handleCloseCheckout}
          onUpdateQuantity={updateQuantity}
          onRemove={removeFromCart}
          onSubmit={handleSubmit}
          onOrderViaWhatsApp={handleOrderViaWhatsApp}
          onFormFieldChange={updateFormField}
          onResetOrderSuccess={handleResetOrderSuccess}
        />

        {/* 17. Product Details Modal */}
        {selectedProduct ? (
          <ProductDetailsModal
            initialVariantId={selectedVariantId}
            whatsappConfig={whatsappConfig}
            onAddToCart={addToCart}
            onClose={() => {
              setSelectedProduct(null);
              setSelectedVariantId(undefined);
            }}
            product={selectedProduct}
          />
        ) : null}
      </main>
    </>
  );
}

function ProductCard({
  product,
  onView,
  isRecentlyAdded,
  onAddToCart,
}: {
  product: Product;
  onView: (product: Product, variantId?: string) => void;
  isRecentlyAdded: boolean;
  onAddToCart?: (product: Product, variant?: ProductVariant) => void;
}) {
  const activeVariants = useMemo(() => getActiveVariants(product), [product]);
  const defaultVariant = useMemo(() => getDefaultVariant(product), [product]);
  const [selectedVariantId, setSelectedVariantId] = useState<string>(defaultVariant?.id || "");

  useEffect(() => {
    setSelectedVariantId((curr) => {
      if (curr && activeVariants.some((v) => v.id === curr)) return curr;
      return defaultVariant?.id || "";
    });
  }, [activeVariants, defaultVariant]);

  const activeVariant = useMemo(
    () => activeVariants.find((v) => v.id === selectedVariantId) ?? defaultVariant,
    [activeVariants, defaultVariant, selectedVariantId],
  );

  const images = useMemo(() => getProductImages(product, activeVariant), [product, activeVariant]);
  const mainImage = images[0] ?? "";
  const hoverImage = images[1] ?? "";
  const displayPrice = activeVariant?.priceOverride ?? product.price;
  const displayInStock = activeVariant ? activeVariant.inStock : product.inStock;
  const displayStockQty = activeVariant ? activeVariant.stockQuantity : product.stockQuantity;
  const stockAlert = getStockAlert(product, activeVariant);

  const cardRef = useRevealOnScroll<HTMLElement>();

  const openProduct = () => onView(product, activeVariant?.id);
  const openProductFromKeyboard = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openProduct();
    }
  };

  // Subtle pointer parallax: the product image drifts a few pixels toward the cursor.
  // Writes CSS variables directly so the card never re-renders while the mouse moves.
  const handlePointerMove = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse") return;
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty("--kz-mx", x.toFixed(3));
    el.style.setProperty("--kz-my", y.toFixed(3));
  };
  const handlePointerLeave = (event: React.PointerEvent<HTMLElement>) => {
    event.currentTarget.style.setProperty("--kz-mx", "0");
    event.currentTarget.style.setProperty("--kz-my", "0");
  };

  return (
    <article
      ref={cardRef}
      aria-label={`View details for ${product.name}`}
      className={`kz-product-card ${isRecentlyAdded ? "added" : ""}`}
      onClick={openProduct}
      onKeyDown={openProductFromKeyboard}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      role="button"
      tabIndex={0}
    >
      <div className="kz-card-badge-row">
        {product.featured ? <span className="kz-card-badge sale">Featured</span> : null}
        {stockAlert ? (
          <span className={`kz-card-badge ${stockAlert.type === "low" ? "low" : "hot"}`}>
            {stockAlert.label}
          </span>
        ) : null}
      </div>

      <div className="kz-card-img-frame">
        {mainImage ? (
          <>
            <img
              alt={product.name}
              className={`img-primary ${hoverImage ? "has-second" : ""}`}
              loading="lazy"
              decoding="async"
              src={mainImage}
            />
            {hoverImage ? (
              <img
                alt=""
                aria-hidden="true"
                className="img-secondary"
                loading="lazy"
                decoding="async"
                src={hoverImage}
              />
            ) : null}
          </>
        ) : (
          <span>{product.image}</span>
        )}
        <span className="kz-card-quickview" aria-hidden="true">Quick view</span>
      </div>

      <div className="kz-card-body">
        <div className="kz-card-meta-top">
          <span className="kz-card-category">{product.category}</span>
          <span className={`kz-card-stock-dot ${displayInStock ? "in" : "out"}`}>
            {displayInStock ? "In stock" : "Out of stock"}
          </span>
        </div>
        <h3 className="kz-card-title">
          <a
            href={`/products/${encodeURIComponent(product.slug || product.id)}`}
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) {
                e.preventDefault();
                e.stopPropagation();
                onView(product, activeVariant?.id);
              }
            }}
          >
            {product.name}
          </a>
        </h3>

        {activeVariants.length > 0 ? (
          <div
            className="kz-card-versions"
            role="group"
            aria-label={`Select version for ${product.name}`}
            onClick={(e) => e.stopPropagation()}
          >
            {activeVariants.map((variant) => {
              const isSelected = activeVariant?.id === variant.id;
              return (
                <button
                  key={variant.id}
                  type="button"
                  className={`kz-version-pill ${isSelected ? "active" : ""} ${!variant.inStock ? "out" : ""}`}
                  aria-pressed={isSelected}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedVariantId(variant.id);
                  }}
                >
                  <span className="kz-version-dot" aria-hidden="true" />
                  <span>{variant.title}</span>
                </button>
              );
            })}
          </div>
        ) : product.specs && product.specs.length > 0 ? (
          <p className="kz-card-spec-line">{product.specs.slice(0, 2).join(" · ")}</p>
        ) : null}

        <div className="kz-card-price-row">
          <span className="kz-card-sale-price">{formatCurrency(displayPrice)}</span>
        </div>

        <div className="kz-card-actions">
          {onAddToCart ? (
            <button
              type="button"
              className="kz-card-details-btn"
              onClick={(e) => {
                e.stopPropagation();
                onView(product, activeVariant?.id);
              }}
              aria-label={`View details for ${product.name}`}
            >
              Details
            </button>
          ) : null}
          <button
            type="button"
            className="kz-card-cart-btn"
            onClick={(e) => {
              e.stopPropagation();
              if (onAddToCart) {
                onAddToCart(product, activeVariant);
              } else {
                onView(product, activeVariant?.id);
              }
            }}
            disabled={!displayInStock || displayStockQty < 1}
          >
            {isRecentlyAdded ? (
              <span className="kz-card-added-label">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                Added
              </span>
            ) : displayInStock && displayStockQty > 0 ? (
              "Add to cart"
            ) : (
              "Out of stock"
            )}
          </button>
        </div>
      </div>
    </article>
  );
}

/**
 * Adds `kz-reveal` on mount and `is-revealed` once the element scrolls into view,
 * so product cards ease up into place. Cards stay fully visible without JS,
 * and users with prefers-reduced-motion get them immediately.
 */
function useRevealOnScroll<T extends HTMLElement>() {
  const ref = useRef<T>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || typeof IntersectionObserver === "undefined") {
      el.classList.add("is-revealed");
      return;
    }

    el.classList.add("kz-reveal");
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            el.classList.add("is-revealed");
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.08 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return ref;
}

function getActiveVariants(product: Product): ProductVariant[] {
  if (!Array.isArray(product.variants) || product.variants.length === 0) return [];
  return [...product.variants]
    .filter((v) => v && v.isActive !== false && v.title.trim().length > 0)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
}

function getDefaultVariant(product: Product): ProductVariant | undefined {
  const active = getActiveVariants(product);
  if (active.length === 0) return undefined;
  return active.find((v) => v.inStock && v.stockQuantity > 0) ?? active[0];
}

function getCartLineKey(productId: string, variantId?: string): string {
  return `${productId}::${variantId || ""}`;
}

function getCartUnitPrice(item: CartItem): number {
  return item.variant?.priceOverride ?? item.product.price;
}

function getCartAvailableStock(item: CartItem): number {
  return item.variant ? item.variant.stockQuantity : item.product.stockQuantity;
}

function getStockAlert(product: Product, variant?: ProductVariant) {
  const inStock = variant ? variant.inStock : product.inStock;
  const stockQuantity = variant ? variant.stockQuantity : product.stockQuantity;
  if (!inStock || stockQuantity < 1) {
    return { label: "Out of stock", type: "out" };
  }

  if (stockQuantity <= product.lowStockThreshold) {
    return { label: "Low stock", type: "low" };
  }

  return null;
}

function getProductImages(product: Product, variant?: ProductVariant) {
  const variantUrls = (variant?.imageUrls || []).filter(Boolean);
  if (variantUrls.length > 0) {
    return variantUrls;
  }
  const urls = (product.imageUrls || []).filter(Boolean);
  const main = (product.imageUrl || "").trim();
  if (urls.length === 0) {
    return main ? [main] : [];
  }
  // Always show the admin-selected main image first
  if (main && urls.includes(main) && urls[0] !== main) {
    return [main, ...urls.filter((u) => u !== main)];
  }
  return urls;
}

function ProductCardGallery({ product }: { product: Product }) {
  const images = useMemo(() => getProductImages(product), [product]);
  const mainImage = images[0] ?? "";
  const hoverImage = images[1] ?? "";

  return (
    <div className={hoverImage ? "card-gallery has-hover-image" : "card-gallery"}>
      {mainImage ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt={product.name} className="card-gallery-image main" loading="lazy" decoding="async" src={mainImage} />
          {hoverImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt="" aria-hidden="true" className="card-gallery-image hover" loading="lazy" decoding="async" src={hoverImage} />
          ) : null}
        </>
      ) : (
        <span>{product.image}</span>
      )}
    </div>
  );
}

function ProductVisualFrame({
  product,
  imagePath,
  large = false,
}: {
  product: Product;
  imagePath: string;
  large?: boolean;
}) {
  return (
    <div className={large ? "product-visual large" : "product-visual"}>
      {imagePath ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={imagePath} alt={product.name} src={imagePath} />
      ) : (
        <span>{product.image}</span>
      )}
    </div>
  );
}

function ProductGallery({ product, variant }: { product: Product; variant?: ProductVariant }) {
  const images = useMemo(() => getProductImages(product, variant), [product, variant]);
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    setActiveIndex(0);
  }, [product.id, variant?.id]);

  const activeImage = images[activeIndex] ?? images[0] ?? "";

  const goPrev = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
  }, [images.length]);

  const goNext = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % images.length);
  }, [images.length]);

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    goPrev();
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    goNext();
  };

  // Keyboard navigation for image gallery
  useEffect(() => {
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (images.length <= 1) return;
      if (e.key === "ArrowLeft") {
        goPrev();
      } else if (e.key === "ArrowRight") {
        goNext();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [images.length, goPrev, goNext]);

  // Touch swipe (mobile) to move between images
  function handleTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0]?.clientX ?? null;
    touchStartY.current = e.touches[0]?.clientY ?? null;
  }

  function handleTouchEnd(e: React.TouchEvent) {
    if (touchStartX.current === null || touchStartY.current === null || images.length <= 1) return;
    const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
    const dy = (e.changedTouches[0]?.clientY ?? 0) - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) goNext();
      else goPrev();
    }
  }

  return (
    <div className={images.length > 1 ? "product-gallery has-thumbs" : "product-gallery single-image"}>
      {/* Main visual with arrows (desktop), swipe + dots (mobile) and counter */}
      <div
        className="pdm-stage"
        style={{ position: "relative", width: "100%" }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <ProductVisualFrame product={product} imagePath={activeImage} large />
        {images.length > 1 ? (
          <>
            <button
              className="gallery-nav-btn prev"
              type="button"
              onClick={handlePrev}
              title="Previous image (Left Arrow)"
              aria-label="Previous image"
            >
              ‹
            </button>
            <button
              className="gallery-nav-btn next"
              type="button"
              onClick={handleNext}
              title="Next image (Right Arrow)"
              aria-label="Next image"
            >
              ›
            </button>
            <span className="gallery-counter-badge">
              {activeIndex + 1} / {images.length}
            </span>
            <div className="pdm-dots" aria-hidden="true">
              {images.map((imagePath, idx) => (
                <span key={imagePath + idx} className={idx === activeIndex ? "active" : ""} />
              ))}
            </div>
          </>
        ) : null}
      </div>

      {/* Thumbnails row to move between images for the same product */}
      {images.length > 1 ? (
        <div className="gallery-thumbs" aria-label={`${product.name} images`}>
          {images.map((imagePath, idx) => (
            <button
              className={idx === activeIndex ? "active" : ""}
              key={imagePath + idx}
              type="button"
              onClick={() => setActiveIndex(idx)}
              title={`View angle ${idx + 1}`}
              aria-label={`View image ${idx + 1}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="" src={imagePath} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Product Details Modal (v2 UX)
 * - Smooth open / close animation (respects prefers-reduced-motion)
 * - Close with: ✕ button, "Back to shop" button, Escape key, clicking outside,
 *   or the phone / browser BACK button (history-aware)
 * - Sticky top bar so the exit is always reachable while scrolling
 * - Mobile: full-screen sheet with sticky bottom "Add to cart" bar and swipeable gallery
 * - Switching to a related product scrolls back to the top instantly
 * - Shareable deep link: /#product-<slug>
 */
function ProductDetailsModal({
  product,
  initialVariantId,
  whatsappConfig,
  onAddToCart,
  onClose,
}: {
  product: Product;
  initialVariantId?: string;
  whatsappConfig: WhatsAppOrderConfig;
  onAddToCart: (product: Product, quantity?: number, variant?: ProductVariant) => void;
  onClose: () => void;
}) {
  const activeVariants = useMemo(() => getActiveVariants(product), [product]);
  const defaultVariant = useMemo(() => getDefaultVariant(product), [product]);
  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    initialVariantId && activeVariants.some((v) => v.id === initialVariantId)
      ? initialVariantId
      : defaultVariant?.id || "",
  );
  const [quantity, setQuantity] = useState(1);
  const [isClosing, setIsClosing] = useState(false);
  const dialogRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const historyPushedRef = useRef(false);
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);

  const activeVariant = useMemo(
    () => activeVariants.find((v) => v.id === selectedVariantId) ?? defaultVariant,
    [activeVariants, defaultVariant, selectedVariantId],
  );
  const displayPrice = activeVariant?.priceOverride ?? product.price;
  const displayInStock = activeVariant ? activeVariant.inStock : product.inStock;
  const displayStockQty = activeVariant ? activeVariant.stockQuantity : product.stockQuantity;
  const stockAlert = getStockAlert(product, activeVariant);


  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Reset quantity, selected version, and scroll position whenever product changes
  useEffect(() => {
    setQuantity(1);
    setSelectedVariantId(
      initialVariantId && activeVariants.some((v) => v.id === initialVariantId)
        ? initialVariantId
        : defaultVariant?.id || "",
    );
    scrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [product.id, initialVariantId, activeVariants, defaultVariant]);

  const finishClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setIsClosing(true);
    if (window.location.hash.startsWith("#product-")) {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
    }
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(() => onCloseRef.current(), reduceMotion ? 0 : 210);
  }, []);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    if (historyPushedRef.current) {
      historyPushedRef.current = false;
      window.history.back(); // popstate listener below finishes the close
      window.setTimeout(finishClose, 350); // safety net if popstate never fires
    } else {
      finishClose();
    }
  }, [finishClose]);

  // History integration: phone / browser Back button closes the product instead of leaving the site
  useEffect(() => {
    const url = `${window.location.pathname}${window.location.search}#product-${encodeURIComponent(product.slug || product.id)}`;
    if (!historyPushedRef.current) {
      window.history.pushState({ ...(window.history.state || {}), kzProductModal: true }, "", url);
      historyPushedRef.current = true;
    } else {
      window.history.replaceState(window.history.state, "", url);
    }
  }, [product.id, product.slug]);

  useEffect(() => {
    const handlePopState = () => {
      historyPushedRef.current = false;
      finishClose();
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [finishClose]);

  // Lock page scroll, move focus into the dialog, and restore focus on exit
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    lockBodyScroll();
    closeBtnRef.current?.focus({ preventScroll: true });
    return () => {
      unlockBodyScroll();
      if (!document.querySelector(".checkout-modal-container")) {
        previouslyFocused?.focus?.({ preventScroll: true });
      }
    };
  }, []);

  // Escape to close + keep keyboard focus inside the dialog
  useEffect(() => {
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        requestClose();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [requestClose]);

  function changeQuantity(nextQuantity: number) {
    setQuantity(Math.min(Math.max(nextQuantity, 1), Math.max(displayStockQty, 1)));
  }

  function addSelectedQuantity() {
    if (!displayInStock || displayStockQty < 1) return;
    onAddToCart(product, quantity, activeVariant);
    requestClose();
  }

  const addLabel = displayInStock && displayStockQty > 0 ? "Add to cart" : "Out of stock";

  return (
    <div
      className={`modal-backdrop pdm-backdrop ${isClosing ? "is-closing" : ""}`}
      role="presentation"
      onClick={requestClose}
    >
      <section
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="pdm-product-title"
        className={`product-modal pdm-dialog ${isClosing ? "is-closing" : ""}`}
        role="dialog"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Sticky top bar: exit is always one tap away */}
        <header className="pdm-topbar">
          <button className="pdm-back-btn" type="button" onClick={requestClose} aria-label="Back to shop">
            <span aria-hidden="true">←</span>
            <span className="pdm-back-label">Back to shop</span>
          </button>
          <span className="pdm-topbar-title">{product.name}</span>
          <button
            ref={closeBtnRef}
            aria-label="Close product details"
            className="pdm-close-btn"
            type="button"
            onClick={requestClose}
          >
            ✕
          </button>
        </header>

        <div className="pdm-scroll" ref={scrollRef}>
          <div className="product-modal-top">
            <ProductGallery product={product} variant={activeVariant} />
            <div className="purchase-panel">
              <p className="category-label">{product.category}</p>
              <h2 id="pdm-product-title">{product.name}</h2>
              <strong className="detail-price">{formatCurrency(displayPrice)}</strong>
              <p className={stockAlert ? `detail-stock ${stockAlert.type}` : "detail-stock in"}>
                {stockAlert ? stockAlert.label : "In stock"}
              </p>
              {activeVariants.length > 0 ? (
                <div className="pdm-versions-group" role="group" aria-label={`Choose version for ${product.name}`}>
                  <div className="pdm-versions-head">
                    <span className="pdm-versions-label">Version</span>
                    <strong className="pdm-versions-selected">{activeVariant?.title}</strong>
                  </div>
                  <div className="pdm-versions-pills">
                    {activeVariants.map((variant) => {
                      const isSelected = activeVariant?.id === variant.id;
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          className={`pdm-version-btn ${isSelected ? "active" : ""} ${!variant.inStock ? "out" : ""}`}
                          aria-pressed={isSelected}
                          aria-label={variant.inStock ? variant.title : `${variant.title} (Out of stock)`}
                          onClick={() => {
                            setSelectedVariantId(variant.id);
                            setQuantity(1);
                          }}
                        >
                          <span className="pdm-version-indicator" aria-hidden="true">
                            {isSelected ? (
                              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                            ) : (
                              <span className="pdm-version-ring" />
                            )}
                          </span>
                          <span className="pdm-version-name">{variant.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
              <div className="detail-quantity">
                <span>Quantity</span>
                <div className="quantity-controls">
                  <button
                    aria-label={`Decrease ${product.name} quantity`}
                    type="button"
                    onClick={() => changeQuantity(quantity - 1)}
                  >
                    -
                  </button>
                  <span>{quantity}</span>
                  <button
                    aria-label={`Increase ${product.name} quantity`}
                    type="button"
                    onClick={() => changeQuantity(quantity + 1)}
                  >
                    +
                  </button>
                </div>
              </div>
              <button
                className="primary-button wide pdm-desktop-add"
                disabled={!displayInStock || displayStockQty < 1}
                type="button"
                onClick={addSelectedQuantity}
              >
                {addLabel}
              </button>
              {whatsappConfig.enabled !== false &&
              whatsappConfig.showProductButton !== false &&
              displayInStock &&
              displayStockQty > 0 ? (
                <a
                  className="whatsapp-order-btn wide"
                  href={buildWhatsAppUrl(
                    whatsappConfig.phoneNumber,
                    formatProductWhatsAppMessage({
                      product,
                      variant: activeVariant,
                      quantity,
                      unitPrice: displayPrice,
                      greeting: whatsappConfig.greetingTemplate,
                    }),
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                  </svg>
                  <span>Order via WhatsApp</span>
                </a>
              ) : null}
              <button className="pdm-continue-link" type="button" onClick={requestClose}>
                ← Continue shopping
              </button>
            </div>
          </div>

          <div className="product-detail-sections">
            <section className="product-overview">
              <p className="category-label">Description</p>
              <h3>About {product.name}</h3>
              <p style={{ whiteSpace: "pre-line" }}>
                {product.description || "Authentic audio gear inspected before dispatch across Egypt."}
              </p>
            </section>

            <section className="technical-specs">
              <p className="category-label">Specifications</p>
              <h3>Technical specs</h3>
              <div className="spec-grid">
                {(product.specs && product.specs.length > 0
                  ? product.specs
                  : [
                      `Category: ${product.category}`,
                      displayInStock ? "Availability: In stock" : "Availability: Out of stock",
                      ...(activeVariants.length > 0
                        ? [`Versions: ${activeVariants.map((v) => v.title).join(", ")}`]
                        : []),
                    ]
                ).map((spec, index) => (
                  <div key={spec + index}>
                    <span>{String(index + 1).padStart(2, "0")}</span>
                    <strong>{spec.replace(/^\*\s*/, "")}</strong>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>

        {/* Mobile sticky purchase bar */}
        <footer className="pdm-mobile-bar">
          <div className="pdm-mobile-price">
            <strong>{formatCurrency(displayPrice * quantity)}</strong>
            <small>
              {activeVariant ? `${activeVariant.title} · ` : ""}
              {quantity} × {formatCurrency(displayPrice)}
            </small>
          </div>
          <div className="quantity-controls pdm-qty">
            <button aria-label="Decrease quantity" type="button" onClick={() => changeQuantity(quantity - 1)}>
              -
            </button>
            <span>{quantity}</span>
            <button aria-label="Increase quantity" type="button" onClick={() => changeQuantity(quantity + 1)}>
              +
            </button>
          </div>
          <button
            className="primary-button pdm-mobile-add"
            disabled={!displayInStock || displayStockQty < 1}
            type="button"
            onClick={addSelectedQuantity}
          >
            {addLabel}
          </button>
        </footer>
      </section>
    </div>
  );
}

/**
 * High-tech Checkout & Order Experience
 * Implements the UX structure from UX-CONTRACT.md (referencing Nyvrix checkout organization):
 * 1. Cart / Order Summary
 * 2. Customer Information
 * 3. Delivery Information
 * 4. Optional Order Notes
 * 5. Final Order Summary
 * 6. Place Order Request CTA
 * 7. Order Success / Confirmation
 * Retains 100% existing gaming-tech dark visual identity and backend schema.
 */
function CheckoutExperience({
  cart,
  isOpen,
  subtotal,
  cartCount,
  submitState,
  formErrors,
  form,
  submittedOrder,
  whatsappConfig,
  onClose,
  onUpdateQuantity,
  onRemove,
  onSubmit,
  onOrderViaWhatsApp,
  onFormFieldChange,
  onResetOrderSuccess,
}: {
  cart: CartItem[];
  isOpen: boolean;
  subtotal: number;
  cartCount: number;
  submitState: SubmitState;
  formErrors: FormErrors;
  form: CheckoutForm;
  submittedOrder: SubmittedOrder | null;
  whatsappConfig: WhatsAppOrderConfig;
  onClose: () => void;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onRemove: (productId: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onOrderViaWhatsApp: () => void;
  onFormFieldChange: (field: keyof CheckoutForm, value: string) => void;
  onResetOrderSuccess: () => void;
}) {
  const [isMobileSummaryOpen, setIsMobileSummaryOpen] = useState(false);
  const [copiedOrderId, setCopiedOrderId] = useState(false);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Lock body scroll when checkout is open
  useEffect(() => {
    if (!isOpen) return;
    lockBodyScroll();
    return () => unlockBodyScroll();
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  function handleCopyOrderId(orderId: string) {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(orderId).then(() => {
        setCopiedOrderId(true);
        setTimeout(() => setCopiedOrderId(false), 2200);
      });
    }
  }

  return (
    <div className="checkout-backdrop" role="presentation" onClick={onClose}>
      <div
        aria-modal="true"
        className="checkout-modal-container"
        id="order"
        role="dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="checkout-top-header">
          <div className="checkout-header-branding">
            <span className="brand-mark">NX</span>
            <div>
              <p className="checkout-kicker">Noovyx · Cash on Delivery</p>
              <h2>Order Checkout</h2>
            </div>
          </div>
          <button
            aria-label="Close checkout"
            className="icon-button checkout-close-btn"
            type="button"
            onClick={onClose}
          >
            ✕
          </button>
        </header>

        {submitState.status === "success" && submittedOrder ? (
          <OrderConfirmationView
            order={submittedOrder}
            whatsappConfig={whatsappConfig}
            copiedOrderId={copiedOrderId}
            onCopyOrderId={handleCopyOrderId}
            onContinueShopping={onResetOrderSuccess}
          />
        ) : cart.length === 0 ? (
          <EmptyCartView onClose={onClose} />
        ) : (
          <div className="checkout-body-grid">
            {/* Mobile Collapsible Order Summary Bar */}
            <div className="mobile-order-summary-toggle">
              <button
                type="button"
                className="summary-toggle-btn"
                onClick={() => setIsMobileSummaryOpen((prev) => !prev)}
                aria-expanded={isMobileSummaryOpen}
              >
                <div className="summary-toggle-info">
                  <span className="summary-cart-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                      <line x1="3" y1="6" x2="21" y2="6" />
                      <path d="M16 10a4 4 0 0 1-8 0" />
                    </svg>
                  </span>
                  <span>{isMobileSummaryOpen ? "Hide order summary" : "Show order summary"}</span>
                  <span className="summary-items-count">({cartCount} {cartCount === 1 ? "item" : "items"})</span>
                  <span className="summary-arrow">{isMobileSummaryOpen ? "▲" : "▼"}</span>
                </div>
                <strong className="summary-toggle-price">{formatCurrency(subtotal)}</strong>
              </button>

              {isMobileSummaryOpen ? (
                <div className="mobile-summary-dropdown">
                  <OrderItemsList
                    cart={cart}
                    onUpdateQuantity={onUpdateQuantity}
                    onRemove={onRemove}
                  />
                  <PricingBreakdown subtotal={subtotal} />
                </div>
              ) : null}
            </div>

            {/* Left Column: Form & Steps */}
            <section className="checkout-main-flow">
              <div className="checkout-steps-indicator" aria-label="Checkout Progression Steps">
                <span className="step-pill active">
                  <span className="step-num">01</span> Customer
                </span>
                <span className="step-arrow">›</span>
                <span className="step-pill active">
                  <span className="step-num">02</span> Delivery
                </span>
                <span className="step-arrow">›</span>
                <span className="step-pill">
                  <span className="step-num">03</span> Notes
                </span>
                <span className="step-arrow">›</span>
                <span className="step-pill">
                  <span className="step-num">04</span> Confirmation
                </span>
              </div>

              <form className="checkout-form" noValidate onSubmit={onSubmit}>
                {/* 01. Customer Information */}
                <fieldset className="checkout-fieldset">
                  <legend className="checkout-fieldset-legend">
                    <span className="legend-tag">01</span>
                    <span className="legend-title">Customer Information</span>
                  </legend>
                  <p className="fieldset-desc">
                    Enter your contact details so our team can confirm your order before dispatch.
                  </p>

                  <div className="form-field-group">
                    <label htmlFor="customerName">
                      Full name <span className="req-star" aria-hidden="true">*</span>
                    </label>
                    <input
                      autoComplete="name"
                      aria-describedby={formErrors.customerName ? "customerName-error" : undefined}
                      aria-invalid={Boolean(formErrors.customerName)}
                      id="customerName"
                      maxLength={80}
                      value={form.customerName}
                      onChange={(e) => onFormFieldChange("customerName", e.target.value)}
                      placeholder="e.g. Omar Tarek"
                      className={formErrors.customerName ? "input-error" : ""}
                    />
                    {formErrors.customerName ? (
                      <p className="field-error-text" id="customerName-error">
                        ⚠ {formErrors.customerName}
                      </p>
                    ) : null}
                  </div>

                  <div className="form-field-group">
                    <label htmlFor="contact">
                      Phone Number / WhatsApp <span className="req-star" aria-hidden="true">*</span>
                    </label>
                    <input
                      autoComplete="tel"
                      aria-describedby={formErrors.contact ? "contact-error" : undefined}
                      aria-invalid={Boolean(formErrors.contact)}
                      id="contact"
                      maxLength={120}
                      value={form.contact}
                      onChange={(e) => onFormFieldChange("contact", e.target.value)}
                      placeholder="e.g. 01012345678 or +20..."
                      className={formErrors.contact ? "input-error" : ""}
                    />
                    <p className="field-hint-text">
                      We contact you on this number via WhatsApp or call to confirm stock, delivery address, and timing.
                    </p>
                    {formErrors.contact ? (
                      <p className="field-error-text" id="contact-error">
                        ⚠ {formErrors.contact}
                      </p>
                    ) : null}
                  </div>
                </fieldset>

                {/* 02. Delivery Information */}
                <fieldset className="checkout-fieldset">
                  <legend className="checkout-fieldset-legend">
                    <span className="legend-tag">02</span>
                    <span className="legend-title">Delivery Information</span>
                  </legend>
                  <p className="fieldset-desc">
                    Specify your delivery destination in Egypt. Delivery cost is confirmed after order review.
                  </p>

                  <div className="form-field-group">
                    <label htmlFor="city">
                      Governorate / City <span className="req-star" aria-hidden="true">*</span>
                    </label>
                    <input
                      list="egypt-governorates"
                      autoComplete="address-level1"
                      aria-describedby={formErrors.city ? "city-error" : undefined}
                      aria-invalid={Boolean(formErrors.city)}
                      id="city"
                      maxLength={80}
                      value={form.city}
                      onChange={(e) => onFormFieldChange("city", e.target.value)}
                      placeholder="Select or enter your governorate / city"
                      className={formErrors.city ? "input-error" : ""}
                    />
                    <datalist id="egypt-governorates">
                      {EGYPT_GOVERNORATES.map((gov) => (
                        <option key={gov} value={gov} />
                      ))}
                    </datalist>
                    {formErrors.city ? (
                      <p className="field-error-text" id="city-error">
                        ⚠ {formErrors.city}
                      </p>
                    ) : null}
                  </div>

                  <div className="form-field-group">
                    <label htmlFor="streetAddress">
                      Detailed Street Address & Landmarks <span className="req-star" aria-hidden="true">*</span>
                    </label>
                    <input
                      autoComplete="street-address"
                      aria-describedby={formErrors.streetAddress ? "streetAddress-error" : undefined}
                      aria-invalid={Boolean(formErrors.streetAddress)}
                      id="streetAddress"
                      maxLength={160}
                      value={form.streetAddress}
                      onChange={(e) => onFormFieldChange("streetAddress", e.target.value)}
                      placeholder="Street name, building number, apartment/floor, or landmark"
                      className={formErrors.streetAddress ? "input-error" : ""}
                    />
                    {formErrors.streetAddress ? (
                      <p className="field-error-text" id="streetAddress-error">
                        ⚠ {formErrors.streetAddress}
                      </p>
                    ) : null}
                  </div>
                </fieldset>

                {/* 03. Optional Order Notes */}
                <fieldset className="checkout-fieldset">
                  <legend className="checkout-fieldset-legend">
                    <span className="legend-tag">03</span>
                    <span className="legend-title">Order Notes & Preferences (Optional)</span>
                  </legend>
                  <div className="form-field-group">
                    <div className="label-with-count">
                      <label htmlFor="notes">Special requests or instructions</label>
                      <span className="char-counter">{form.notes.length} / 500</span>
                    </div>
                    <textarea
                      id="notes"
                      maxLength={500}
                      value={form.notes}
                      onChange={(e) => onFormFieldChange("notes", e.target.value)}
                      placeholder="e.g. Preferred cable termination (3.5mm / Type-C), ear tip size preference, delivery time instructions..."
                      rows={3}
                    />
                  </div>
                </fieldset>

                {/* Order Process Notice & Trust Badge */}
                <div className="checkout-guarantee-card">
                  <div className="guarantee-badge">
                    <span className="guarantee-shield" aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                        <path d="m9 12 2 2 4-4" />
                      </svg>
                    </span>
                    <div>
                      <strong>Cash on Delivery · Verified Order</strong>
                      <p>
                        Your order is reviewed and confirmed with you before dispatch.
                        No advance online payment required — pay only after inspecting your package.
                      </p>
                    </div>
                  </div>
                </div>

                {submitState.message && submitState.status === "error" ? (
                  <div className="form-alert error" role="alert">
                    <span>⚠</span> {submitState.message}
                  </div>
                ) : null}

                {/* Submit Action */}
                <div className="checkout-action-row">
                  <button
                    className="primary-button checkout-submit-btn"
                    disabled={submitState.status === "loading" || cart.length === 0}
                    type="submit"
                  >
                    {submitState.status === "loading" ? (
                      <span className="btn-loading-content">
                        <span className="btn-spinner" aria-hidden="true" />
                        Submitting order request...
                      </span>
                    ) : (
                      "Place Order Request"
                    )}
                  </button>
                  {whatsappConfig.enabled !== false && whatsappConfig.showCheckoutButton !== false ? (
                    <button
                      className="whatsapp-order-btn checkout-whatsapp-btn"
                      disabled={submitState.status === "loading" || cart.length === 0}
                      type="button"
                      onClick={onOrderViaWhatsApp}
                    >
                      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                      </svg>
                      <span>Order &amp; Send Details on WhatsApp</span>
                    </button>
                  ) : null}
                  <p className="checkout-sub-disclaimer">
                    Place your order directly or send your complete order details via WhatsApp for instant confirmation.
                  </p>
                </div>
              </form>
            </section>

            {/* Right Column: Sticky Order Summary (Desktop) */}
            <aside className="checkout-summary-column" aria-label="Order Summary">
              <div className="summary-sticky-wrap">
                <div className="summary-card-header">
                  <div>
                    <p className="summary-tag">Your Selection</p>
                    <h3>Order Summary</h3>
                  </div>
                  <span className="summary-count-badge">
                    {cartCount} {cartCount === 1 ? "item" : "items"}
                  </span>
                </div>

                <OrderItemsList
                  cart={cart}
                  onUpdateQuantity={onUpdateQuantity}
                  onRemove={onRemove}
                />

                <PricingBreakdown subtotal={subtotal} />

                <div className="summary-trust-bullets">
                  <div>
                    <span className="bullet-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                      </svg>
                    </span>
                    <span>100% Authentic Factory-Sealed Audio Gear</span>
                  </div>
                  <div>
                    <span className="bullet-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="1" y="3" width="15" height="13" />
                        <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
                        <circle cx="5.5" cy="18.5" r="2.5" />
                        <circle cx="18.5" cy="18.5" r="2.5" />
                      </svg>
                    </span>
                    <span>Inspected & Packed Before Dispatch</span>
                  </div>
                  <div>
                    <span className="bullet-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                      </svg>
                    </span>
                    <span>Direct WhatsApp Confirmation & Support</span>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}

function OrderItemsList({
  cart,
  onUpdateQuantity,
  onRemove,
}: {
  cart: CartItem[];
  onUpdateQuantity: (lineKey: string, quantity: number) => void;
  onRemove: (lineKey: string) => void;
}) {
  return (
    <div className="checkout-items-list" role="list">
      {cart.map((item) => {
        const lineKey = getCartLineKey(item.product.id, item.variant?.id);
        const unitPrice = getCartUnitPrice(item);
        const maxStock = getCartAvailableStock(item);
        return (
          <article className="checkout-item-row" key={lineKey} role="listitem">
            <ProductThumb product={item.product} variant={item.variant} />
            <div className="checkout-item-info">
              <div className="checkout-item-header">
                <h4 className="checkout-item-name">
                  {item.product.name}
                  {item.variant ? (
                    <span className="checkout-item-variant"> · {item.variant.title}</span>
                  ) : null}
                </h4>
                <strong className="checkout-item-total">
                  {formatCurrency(unitPrice * item.quantity)}
                </strong>
              </div>
              <div className="checkout-item-meta">
                <span className="checkout-item-cat">{item.product.category}</span>
                <span className="checkout-item-unit-price">
                  {formatCurrency(unitPrice)} each
                </span>
              </div>
              <div className="checkout-item-actions">
                <div className="quantity-controls compact" aria-label={`Quantity for ${item.product.name}`}>
                  <button
                    aria-label={`Decrease ${item.product.name} quantity`}
                    type="button"
                    onClick={() => onUpdateQuantity(lineKey, item.quantity - 1)}
                  >
                    -
                  </button>
                  <span className="qty-number">{item.quantity}</span>
                  <button
                    aria-label={`Increase ${item.product.name} quantity`}
                    type="button"
                    disabled={item.quantity >= maxStock}
                    onClick={() => onUpdateQuantity(lineKey, item.quantity + 1)}
                  >
                    +
                  </button>
                </div>
                <button
                  className="checkout-remove-btn"
                  type="button"
                  onClick={() => onRemove(lineKey)}
                >
                  Remove
                </button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function PricingBreakdown({ subtotal }: { subtotal: number }) {
  return (
    <div className="pricing-summary-card">
      <div className="pricing-row">
        <span>Subtotal</span>
        <strong>{formatCurrency(subtotal)}</strong>
      </div>
      <div className="pricing-row delivery-row">
        <div>
          <span>Delivery</span>
          <span className="delivery-info-tooltip">
            (Exact rate confirmed via WhatsApp before dispatch)
          </span>
        </div>
        <span className="delivery-status-text">Confirmed upon review</span>
      </div>
      <div className="pricing-divider" />
      <div className="pricing-row final-total-row">
        <div>
          <strong>Total</strong>
          <span className="total-currency-tag">EGP</span>
        </div>
        <strong className="final-total-amount">{formatCurrency(subtotal)}</strong>
      </div>
      <p className="pricing-footnote">
        * Final courier delivery fee will be communicated and confirmed with you during the order verification call/message.
      </p>
    </div>
  );
}

function OrderConfirmationView({
  order,
  whatsappConfig,
  copiedOrderId,
  onCopyOrderId,
  onContinueShopping,
}: {
  order: SubmittedOrder;
  whatsappConfig: WhatsAppOrderConfig;
  copiedOrderId: boolean;
  onCopyOrderId: (orderId: string) => void;
  onContinueShopping: () => void;
}) {
  return (
    <section className="order-confirmation-screen" aria-label="Order Confirmation">
      <div className="confirmation-badge-row">
        <div className="celebrate-icon-box">✓</div>
        <p className="confirmation-tag">Order Confirmed · Request Recorded</p>
        <h2>Order Request Received</h2>
        <p className="confirmation-lead">
          Thank you, <strong>{order.customerName}</strong>! Your order request has been logged and our team will contact you shortly.
        </p>
      </div>

      {/* Request ID Display */}
      <div className="request-id-card">
        <div className="request-id-details">
          <span className="id-label">Order Request ID</span>
          <code className="id-code">#{order.orderId}</code>
          {order.guestLookupToken ? (
            <div style={{ marginTop: "8px", fontSize: "0.78rem", color: "#94a3b8" }}>
              <span>PRIVATE TRACKING KEY: </span>
              <code style={{ color: "#00e5ff", wordBreak: "break-all" }}>{order.guestLookupToken}</code>
            </div>
          ) : null}
        </div>
        <button
          className="ghost-button copy-id-btn"
          type="button"
          onClick={() =>
            onCopyOrderId(
              order.guestLookupToken
                ? `${order.orderId} (Key: ${order.guestLookupToken})`
                : order.orderId,
            )
          }
        >
          {copiedOrderId ? "✓ Copied" : order.guestLookupToken ? "Copy ID & key" : "Copy ID"}
        </button>
      </div>

      {/* 3-Step Next Steps Progression */}
      <div className="next-steps-container">
        <h3 className="next-steps-heading">What happens next</h3>
        <div className="next-steps-grid">
          <div className="next-step-card">
            <span className="step-card-num">01</span>
            <h4>Stock Verification</h4>
            <p>Our team checks warehouse stock, driver units, and accessories for your selected models.</p>
          </div>
          <div className="next-step-card highlight">
            <span className="step-card-num">02</span>
            <h4>WhatsApp / Phone Confirmation</h4>
            <p>We contact you at <strong>{order.contact}</strong> to confirm the delivery address and courier fee.</p>
          </div>
          <div className="next-step-card">
            <span className="step-card-num">03</span>
            <h4>Doorstep Delivery & COD</h4>
            <p>Your gear is dispatched in protective packaging. Inspect your items and pay cash upon arrival.</p>
          </div>
        </div>
      </div>

      {/* Summary of Submitted Order */}
      <div className="submitted-order-recap">
        <h3 className="recap-heading">Submitted Order Summary</h3>
        <div className="recap-details-grid">
          <div className="recap-info-block">
            <span className="recap-label">Recipient</span>
            <strong>{order.customerName}</strong>
            <span className="recap-contact">{order.contact}</span>
          </div>
          <div className="recap-info-block">
            <span className="recap-label">Destination</span>
            <strong>{order.address}</strong>
          </div>
          {order.notes ? (
            <div className="recap-info-block full-width">
              <span className="recap-label">Customer Notes</span>
              <p className="recap-notes-text">{order.notes}</p>
            </div>
          ) : null}
        </div>

        <div className="recap-items-table">
          {order.items.map((item) => {
            const lineKey = getCartLineKey(item.product.id, item.variant?.id);
            const unitPrice = getCartUnitPrice(item);
            return (
              <div className="recap-item-line" key={lineKey}>
                <div className="recap-item-name-group">
                  <ProductThumb product={item.product} variant={item.variant} />
                  <div>
                    <strong>
                      {item.product.name}
                      {item.variant ? ` (${item.variant.title})` : ""}
                    </strong>
                    <span className="recap-item-qty">Qty: {item.quantity} × {formatCurrency(unitPrice)}</span>
                  </div>
                </div>
                <strong className="recap-item-total">
                  {formatCurrency(unitPrice * item.quantity)}
                </strong>
              </div>
            );
          })}
          <div className="recap-subtotal-line">
            <span>Subtotal</span>
            <strong>{formatCurrency(order.subtotal)}</strong>
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="confirmation-actions">
        {whatsappConfig.enabled !== false ? (
          <a
            className="whatsapp-order-btn whatsapp-confirm-btn"
            href={buildWhatsAppUrl(
              whatsappConfig.phoneNumber,
              formatCheckoutOrderWhatsAppMessage({
                orderId: order.orderId,
                items: order.items,
                subtotal: order.subtotal,
                customerName: order.customerName,
                contact: order.contact,
                address: order.address,
                notes: order.notes,
                greeting: whatsappConfig.greetingTemplate,
              }),
            )}
            target="_blank"
            rel="noopener noreferrer"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
            </svg>
            <span>Send Full Order Details on WhatsApp →</span>
          </a>
        ) : null}
        <button
          className="primary-button continue-shopping-btn"
          type="button"
          onClick={onContinueShopping}
        >
          Continue Shopping
        </button>
      </div>
    </section>
  );
}

function EmptyCartView({ onClose }: { onClose: () => void }) {
  const [orderNum, setOrderNum] = useState("");
  const [trackKey, setTrackKey] = useState("");
  const [trackResult, setTrackResult] = useState<GuestOrderTrackingResult | null>(null);
  const [trackError, setTrackError] = useState("");
  const [isTracking, setIsTracking] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("noovyx_guest_orders_v1");
      if (raw) {
        const list = JSON.parse(raw) as { orderNumber?: string; trackingToken?: string }[];
        if (Array.isArray(list) && list[0]?.orderNumber && list[0]?.trackingToken) {
          setOrderNum(list[0].orderNumber);
          setTrackKey(list[0].trackingToken);
        }
      }
    } catch {}
  }, []);

  async function handleTrackLookup(e: FormEvent) {
    e.preventDefault();
    if (!orderNum.trim() || !trackKey.trim()) return;
    setIsTracking(true);
    setTrackError("");
    setTrackResult(null);
    try {
      const res = await trackGuestOrder(orderNum, trackKey);
      setTrackResult(res);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : "Could not locate order.");
    } finally {
      setIsTracking(false);
    }
  }

  return (
    <div className="empty-checkout-view">
      <div className="empty-cart-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
          <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
        </svg>
      </div>
      <h3>Your Cart is Empty</h3>
      <p>
        Explore our in-ear monitors, upgrade cables, ear tips, and portable DACs to start your order.
      </p>
      <button
        className="primary-button"
        type="button"
        onClick={() => {
          onClose();
          const catalogEl = document.getElementById("catalog");
          if (catalogEl) {
            catalogEl.scrollIntoView({ behavior: "smooth" });
          }
        }}
      >
        Browse Catalog
      </button>

      <div
        style={{
          marginTop: "24px",
          width: "100%",
          maxWidth: "420px",
          padding: "16px",
          borderRadius: "12px",
          background: "rgba(10, 16, 30, 0.72)",
          border: "1px solid rgba(148, 163, 184, 0.2)",
          textAlign: "left",
        }}
      >
        <p style={{ fontSize: "0.75rem", letterSpacing: "0.08em", color: "var(--cyan)", fontWeight: 700, marginBottom: "8px" }}>
          TRACK GUEST ORDER STATUS
        </p>
        <form onSubmit={handleTrackLookup} style={{ display: "grid", gap: "8px" }}>
          <input
            type="text"
            placeholder="Order Number (e.g. NX-1001)"
            value={orderNum}
            onChange={(e) => setOrderNum(e.target.value)}
            style={{ padding: "8px 10px", borderRadius: "8px", background: "#05070d", border: "1px solid rgba(148,163,184,0.25)", color: "#f8fafc", fontSize: "0.85rem" }}
          />
          <input
            type="password"
            placeholder="Private Tracking Key"
            value={trackKey}
            onChange={(e) => setTrackKey(e.target.value)}
            style={{ padding: "8px 10px", borderRadius: "8px", background: "#05070d", border: "1px solid rgba(148,163,184,0.25)", color: "#f8fafc", fontSize: "0.85rem" }}
          />
          <button type="submit" className="ghost-button" disabled={isTracking}>
            {isTracking ? "Checking..." : "Check Order Status"}
          </button>
        </form>
        {trackError ? (
          <p style={{ color: "#f87171", fontSize: "0.8rem", marginTop: "8px" }}>{trackError}</p>
        ) : null}
        {trackResult ? (
          <div style={{ marginTop: "10px", fontSize: "0.82rem", color: "#cbd5e1", display: "grid", gap: "4px" }}>
            <div>
              <strong>{trackResult.orderNumber}</strong> — Status:{" "}
              <strong style={{ color: "var(--cyan)", textTransform: "uppercase" }}>{trackResult.status}</strong>
            </div>
            <div>
              Recipient: {trackResult.customerMasked} ({trackResult.contactMasked})
            </div>
            <div>Subtotal: {formatCurrency(trackResult.subtotal)}</div>
            <div style={{ fontSize: "0.76rem", color: "#94a3b8" }}>
              {trackResult.items.map((it) => `${it.quantity}× ${it.name}`).join(" • ")}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ProductThumb({ product, variant }: { product: Product; variant?: ProductVariant }) {
  const imagePath = getProductImages(product, variant)[0] ?? "";

  return (
    <div className="product-thumb">
      {imagePath ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img alt="" src={imagePath} />
      ) : (
        <span>{product.image}</span>
      )}
    </div>
  );
}
