"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { Product } from "../../types";
import { PRODUCT_CATEGORIES, formatCurrency } from "../../products";
import {
  DEFAULT_STOREFRONT_CONFIG,
  mergeStorefrontConfig,
  type StorefrontConfig,
  type HeroSlideConfig,
  type SoundStyleConfig,
  type ReviewItemConfig,
  type TrustItemConfig,
  type BlogArticleConfig,
  type FaqItemConfig,
  type SupportStripItemConfig,
  type CatalogCategoryItemConfig,
} from "../../storefrontConfig";
import {
  DEFAULT_WHATSAPP_PAYMENT_METHOD,
  DEFAULT_WHATSAPP_RECEIPT_FOOTER,
  DEFAULT_WHATSAPP_RECEIPT_GREETING,
  DEFAULT_WHATSAPP_RECEIPT_TEMPLATE,
  SAMPLE_WHATSAPP_RECEIPT_ORDER,
  WHATSAPP_RECEIPT_PLACEHOLDERS,
  renderWhatsAppReceipt,
} from "../../lib/whatsapp";
import type { MenuTab } from "./SiteHeader";

type CmsSubTab =
  | "overview"
  | "hero"
  | "header"
  | "sections"
  | "sound-finder"
  | "reviews"
  | "trust-blog"
  | "faq"
  | "whatsapp"
  | "footer";

interface AdminHomepageEditorProps {
  config: StorefrontConfig;
  onChange: (next: StorefrontConfig) => void;
  onSave: (cfg?: StorefrontConfig) => Promise<void>;
  isSaving: boolean;
  products: Product[];
  categories?: string[];
  onToggleProductFeatured: (product: Product) => Promise<void>;
  onToggleProductActive: (product: Product) => Promise<void>;
  onCompressImage: (file: File, removeWhiteBg?: boolean) => Promise<string>;
  showToast: (type: "success" | "error", text: string) => void;
  requestedSubTab?: { tab: CmsSubTab; nonce: number } | null;
}

function toCategoryTabId(label: string): string {
  return label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function AdminHomepageEditor({
  config,
  onChange,
  onSave,
  isSaving,
  products,
  categories,
  onToggleProductFeatured,
  onToggleProductActive,
  onCompressImage,
  showToast,
  requestedSubTab,
}: AdminHomepageEditorProps) {
  const liveCategories = useMemo(() => {
    const base = categories && categories.length > 0 ? categories : [...PRODUCT_CATEGORIES];
    const fromProducts = products.map((p) => p.category).filter(Boolean);
    return Array.from(new Set([...base, ...fromProducts]));
  }, [categories, products]);

  const menuTabOptions = useMemo(() => {
    const map = new Map<string, string>();
    map.set("all", "All Products");
    for (const cat of liveCategories) {
      const id = toCategoryTabId(cat);
      if (id && !map.has(id)) {
        map.set(id, cat);
      }
    }
    if (!map.has("gamers")) map.set("gamers", "For Gamers");
    if (!map.has("accessories")) map.set("accessories", "Accessories");
    for (const link of config.header.navLinks || []) {
      if (link.id && !map.has(link.id)) map.set(link.id, link.label || link.id);
    }
    for (const dc of config.header.drawerCategories || []) {
      if (dc.id && !map.has(dc.id)) map.set(dc.id, dc.label || dc.id);
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id: id as MenuTab, label }));
  }, [config.header.drawerCategories, config.header.navLinks, liveCategories]);
  const [subTab, setSubTab] = useState<CmsSubTab>("overview");
  const [activeSlideIdx, setActiveSlideIdx] = useState<number>(0);
  const [activeStyleIdx, setActiveStyleIdx] = useState<number>(0);
  const [newAnnouncementMsg, setNewAnnouncementMsg] = useState("");
  const [newTrustBadge, setNewTrustBadge] = useState("");
  const [heroProductSearch, setHeroProductSearch] = useState("");
  const [newCatalogCatLabel, setNewCatalogCatLabel] = useState("");
  const [newCatalogCatFilter, setNewCatalogCatFilter] = useState("IEMs");
  const [newNavLabel, setNewNavLabel] = useState("");
  const [newNavTab, setNewNavTab] = useState<MenuTab>("iems");
  const [newDrawerLabel, setNewDrawerLabel] = useState("");
  const [newDrawerTab, setNewDrawerTab] = useState<MenuTab>("iems");
  const [newDrawerImage, setNewDrawerImage] = useState("/products/kz-castor-bass.png");
  const [waServerStatus, setWaServerStatus] = useState<{
    loaded: boolean;
    configured: boolean;
    healthy: boolean;
    providerLabel: string;
    sessionStatus?: string;
    accountPhoneMasked?: string;
    detail?: string;
  }>({ loaded: false, configured: false, healthy: false, providerLabel: "Checking..." });
  const [isCheckingWaStatus, setIsCheckingWaStatus] = useState(false);
  const [waTestPhone, setWaTestPhone] = useState("");
  const [isSendingWaTest, setIsSendingWaTest] = useState(false);

  useEffect(() => {
    if (requestedSubTab?.tab) {
      setSubTab(requestedSubTab.tab);
    }
  }, [requestedSubTab]);

  async function refreshWhatsAppStatus() {
    setIsCheckingWaStatus(true);
    try {
      const res = await fetch("/api/admin/whatsapp-status", { cache: "no-store" });
      const data = res.ok
        ? ((await res.json()) as {
            configured?: boolean;
            healthy?: boolean;
            providerLabel?: string;
            sessionStatus?: string;
            accountPhoneMasked?: string;
            detail?: string;
          })
        : null;
      if (data) {
        setWaServerStatus({
          loaded: true,
          configured: Boolean(data.configured),
          healthy: Boolean(data.healthy),
          providerLabel: data.providerLabel || "Not configured",
          sessionStatus: data.sessionStatus,
          accountPhoneMasked: data.accountPhoneMasked,
          detail: data.detail,
        });
      } else {
        setWaServerStatus({
          loaded: true,
          configured: false,
          healthy: false,
          providerLabel: "Not configured",
        });
      }
    } catch {
      setWaServerStatus({
        loaded: true,
        configured: false,
        healthy: false,
        providerLabel: "Not configured",
        detail: "Could not check WhatsApp server status.",
      });
    } finally {
      setIsCheckingWaStatus(false);
    }
  }

  useEffect(() => {
    if (subTab !== "whatsapp") return;
    void refreshWhatsAppStatus();
  }, [subTab]);

  async function handleSendWhatsAppTest() {
    if (!waTestPhone.trim()) {
      showToast("error", "Enter a recipient phone number (e.g. 01012345678).");
      return;
    }
    setIsSendingWaTest(true);
    try {
      const res = await fetch("/api/admin/whatsapp-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumber: waTestPhone.trim(),
          storeName: config.header.brandTitle || "NOOVYX",
          greeting: waCfg.greetingTemplate,
          footer: waCfg.footerTemplate,
          paymentMethod: waCfg.paymentMethodLabel,
          receiptTemplate: waCfg.receiptTemplate,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; provider?: string };
      if (!res.ok || !data.ok) {
        showToast("error", data.error || "Could not send test receipt.");
      } else {
        showToast("success", `Test WhatsApp receipt sent to ${waTestPhone.trim()} via ${data.provider}!`);
      }
    } catch {
      showToast("error", "Network error while sending test WhatsApp receipt.");
    } finally {
      setIsSendingWaTest(false);
    }
  }

  const faqCfg = config.faq || DEFAULT_STOREFRONT_CONFIG.faq!;
  const waCfg = config.whatsappOrder || {
    ...DEFAULT_STOREFRONT_CONFIG.whatsappOrder!,
    phoneNumber: config.header.whatsappNumber || DEFAULT_STOREFRONT_CONFIG.whatsappOrder!.phoneNumber,
  };

  function updateFaq(patch: Partial<NonNullable<StorefrontConfig["faq"]>>) {
    onChange({
      ...config,
      faq: {
        ...faqCfg,
        ...patch,
      },
    });
  }

  function updateWhatsAppOrder(patch: Partial<NonNullable<StorefrontConfig["whatsappOrder"]>>) {
    const nextWa = {
      ...waCfg,
      ...patch,
    };
    onChange({
      ...config,
      whatsappOrder: nextWa,
      ...(patch.phoneNumber !== undefined
        ? {
            header: {
              ...config.header,
              whatsappNumber: patch.phoneNumber,
            },
          }
        : {}),
    });
  }

  // Helper to update a top-level section of StorefrontConfig
  function updateSection<K extends keyof StorefrontConfig>(
    section: K,
    patch: Partial<StorefrontConfig[K]>,
  ) {
    onChange({
      ...config,
      [section]: {
        ...config[section],
        ...patch,
      },
    });
  }

  // --- HERO SLIDE HELPERS ---
  const slides = config.hero.slides || [];
  const safeSlideIdx = Math.min(activeSlideIdx, Math.max(0, slides.length - 1));
  const currentSlide: HeroSlideConfig | undefined = slides[safeSlideIdx];

  function updateCurrentSlide(patch: Partial<HeroSlideConfig>) {
    if (!currentSlide) return;
    const nextSlides = slides.map((s, idx) => (idx === safeSlideIdx ? { ...s, ...patch } : s));
    updateSection("hero", { slides: nextSlides });
  }

  function addHeroSlide(fromProduct?: Product) {
    const newSlide: HeroSlideConfig = fromProduct
      ? {
          id: `slide-${Date.now()}`,
          badge: `FEATURED ${fromProduct.category.toUpperCase()} // 2026`,
          tagline: "PRECISION ACOUSTIC ENGINEERING",
          title: fromProduct.name.toUpperCase(),
          desc:
            fromProduct.description ||
            "High-resolution audio hardware tuned for competitive gaming and studio monitoring.",
          primaryCtaText: `SHOP ${fromProduct.name.split(" ").slice(0, 2).join(" ").toUpperCase()}`,
          primaryCtaTarget: "#catalog",
          secondaryCtaText: "EXPLORE SOUND",
          secondaryCtaTarget: "#sound-finder",
          image: fromProduct.imageUrl || fromProduct.imageUrls?.[0] || "/products/kz-castor-bass.png",
          features:
            fromProduct.specs?.length > 0
              ? fromProduct.specs.slice(0, 4)
              : ["High-Res Audio", " Ergonomic Shell", "Detachable Cable", "Verified Authentic"],
          targetCategory: fromProduct.category,
        }
      : {
          id: `slide-${Date.now()}`,
          badge: "NEW HARDWARE DROP // 2026",
          tagline: "NEXT-GEN SOUNDSTAGE",
          title: "NEW KZ FLAGSHIP MONITOR",
          desc: "Engineered for pinpoint positional cues, deep sub-bass extension, and zero-fatigue studio clarity.",
          primaryCtaText: "SHOP NOW",
          primaryCtaTarget: "#catalog",
          secondaryCtaText: "FIND YOUR SOUND",
          secondaryCtaTarget: "#sound-finder",
          image: "/products/kz-castor-bass.png",
          features: ["Hybrid Drivers", "Custom Crossover", "Noise Isolation", "2-Pin Detachable"],
          targetCategory: "IEMs",
        };

    const nextSlides = [...slides, newSlide];
    updateSection("hero", { slides: nextSlides });
    setActiveSlideIdx(nextSlides.length - 1);
    showToast("success", `Added slide "${newSlide.title}". Don't forget to Save!`);
  }

  function removeHeroSlide(index: number) {
    if (slides.length <= 1) {
      showToast("error", "Hero slideshow must have at least 1 slide.");
      return;
    }
    const nextSlides = slides.filter((_, i) => i !== index);
    updateSection("hero", { slides: nextSlides });
    setActiveSlideIdx(Math.max(0, index - 1));
  }

  function moveHeroSlide(index: number, dir: "up" | "down") {
    const target = dir === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= slides.length) return;
    const nextSlides = [...slides];
    const temp = nextSlides[index];
    nextSlides[index] = nextSlides[target];
    nextSlides[target] = temp;
    updateSection("hero", { slides: nextSlides });
    setActiveSlideIdx(target);
  }

  // --- SOUND FINDER HELPERS ---
  const styles = config.soundFinder.styles || [];
  const safeStyleIdx = Math.min(activeStyleIdx, Math.max(0, styles.length - 1));
  const currentStyle: SoundStyleConfig | undefined = styles[safeStyleIdx];

  function updateCurrentStyle(patch: Partial<SoundStyleConfig>) {
    if (!currentStyle) return;
    const nextStyles = styles.map((s, idx) => (idx === safeStyleIdx ? { ...s, ...patch } : s));
    updateSection("soundFinder", { styles: nextStyles });
  }

  function addSoundStyle() {
    const newStyle: SoundStyleConfig = {
      id: `style-${Date.now()}`,
      name: "New Sound Profile",
      image: "/styles/gamers.jpg",
      desc: "Describe who this sound signature is tuned for and what acoustic traits stand out.",
      tags: ["Custom Tuning", "High Clarity", "Comfort Fit"],
      matchCategories: ["IEMs"],
      matchKeywords: ["kz"],
      pinnedProductIds: [],
    };
    const next = [...styles, newStyle];
    updateSection("soundFinder", { styles: next });
    setActiveStyleIdx(next.length - 1);
  }

  function removeSoundStyle(idx: number) {
    if (styles.length <= 1) {
      showToast("error", "Keep at least 1 sound profile.");
      return;
    }
    const next = styles.filter((_, i) => i !== idx);
    updateSection("soundFinder", { styles: next });
    setActiveStyleIdx(0);
  }

  // --- EXPORT / IMPORT CONFIG ---
  function exportCmsJson() {
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kz_homepage_config_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast("success", "Exported Homepage CMS configuration to JSON.");
  }

  function handleImportCmsJson(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      showToast("error", "Configuration JSON file exceeds the 1 MB maximum size limit.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || "{}")) as Record<string, unknown>;
        onChange(mergeStorefrontConfig(parsed));
        showToast("success", "Imported Homepage configuration! Click Save & Publish to apply.");
      } catch {
        showToast("error", "Invalid JSON configuration file.");
      }
    };
    reader.readAsText(file);
  }

  const cardStyle: React.CSSProperties = {
    background: "rgba(10, 16, 30, 0.75)",
    border: "1px solid rgba(0, 229, 255, 0.16)",
    borderRadius: "12px",
    padding: "20px",
    marginBottom: "20px",
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "9px 12px",
    borderRadius: "8px",
    background: "rgba(5, 7, 13, 0.9)",
    border: "1px solid rgba(0, 229, 255, 0.22)",
    color: "#f4f8ff",
    fontSize: "0.88rem",
  };

  return (
    <section className="admin-card cms-editor-root">
      {/* TOP STICKY ACTION BAR */}
      <div className="cms-sticky-header">
        <div className="cms-sticky-header-copy">
          <span className="admin-status-pill" style={{ marginBottom: "8px" }}>
            <span className="admin-status-dot" aria-hidden="true" />
            Storefront CMS &amp; Visual Builder
          </span>
          <h2>Homepage Control Center</h2>
          <p className="field-help" style={{ margin: 0 }}>
            Toggle section visibility globally and customize banners, links, reviews, guides, and footer copy.
          </p>
        </div>

        <div className="cms-header-actions">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="ghost-button admin-icon-btn"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <span>Preview</span>
          </a>

          <button
            type="button"
            className="ghost-button admin-icon-btn"
            onClick={exportCmsJson}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>Backup</span>
          </button>

          <label className="ghost-button admin-icon-btn" style={{ cursor: "pointer", margin: 0 }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            <span>Restore</span>
            <input type="file" accept=".json" style={{ display: "none" }} onChange={handleImportCmsJson} />
          </label>

          <button
            type="button"
            className="ghost-button admin-icon-btn"
            style={{ color: "#f87171" }}
            onClick={() => {
              if (window.confirm("Reset all homepage texts, banners, and sections to factory defaults?")) {
                onChange(DEFAULT_STOREFRONT_CONFIG);
                onSave(DEFAULT_STOREFRONT_CONFIG);
              }
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="1 4 1 10 7 10" />
              <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
            </svg>
            <span>Reset</span>
          </button>

          <button
            type="button"
            className="primary-button admin-icon-btn cms-publish-cta"
            disabled={isSaving}
            onClick={() => onSave()}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
            <span>{isSaving ? "Publishing..." : "Save & Publish"}</span>
          </button>
        </div>
      </div>

      {/* SUB-NAVIGATION TABS FOR EVERY HOMEPAGE AREA */}
      <div className="cms-subtabs-bar" role="tablist" aria-label="Homepage CMS Sections">
        {(
          [
            { id: "overview", label: "Section Switches" },
            { id: "hero", label: "Hero Slideshow" },
            { id: "header", label: "Header & Menu" },
            { id: "sections", label: "Catalog & Sections" },
            { id: "sound-finder", label: "Sound Finder" },
            { id: "reviews", label: "Reviews" },
            { id: "trust-blog", label: "Trust & Guides" },
            { id: "faq", label: "FAQ" },
            { id: "whatsapp", label: "WhatsApp Receipts" },
            { id: "footer", label: "CTA & Footer" },
          ] as { id: CmsSubTab; label: string }[]
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`cms-subtab-btn ${active ? "active" : ""}`}
              onClick={() => setSubTab(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* =====================================================================
          SUB-TAB 1: OVERVIEW & MASTER SECTION VISIBILITY SWITCHES
         ===================================================================== */}
      {subTab === "overview" && (
        <div>
          <div style={cardStyle}>
            <h3 style={{ marginTop: 0, color: "var(--cyan)", fontSize: "1.05rem" }}>
              Master Homepage Section Switches
            </h3>
            <p className="field-help" style={{ marginBottom: "16px" }}>
              Turn any storefront section ON or OFF globally, or open a section to edit its content.
            </p>

            <div className="cms-grid-switches">
              {[
                {
                  label: "Top Announcement Bar",
                  desc: `${config.announcement.messages.length} rotating messages`,
                  enabled: config.announcement.enabled,
                  onToggle: (v: boolean) => updateSection("announcement", { enabled: v }),
                  editTab: "header" as CmsSubTab,
                },
                {
                  label: "Hero Launch Slideshow",
                  desc: `${config.hero.slides.length} active slides (${config.hero.intervalSeconds}s timer)`,
                  enabled: config.hero.enabled,
                  onToggle: (v: boolean) => updateSection("hero", { enabled: v }),
                  editTab: "hero" as CmsSubTab,
                },
                {
                  label: "Best Sellers Section",
                  desc: `"${config.bestSellers.title}" (Up to ${config.bestSellers.maxItems} items)`,
                  enabled: config.bestSellers.enabled,
                  onToggle: (v: boolean) => updateSection("bestSellers", { enabled: v }),
                  editTab: "sections" as CmsSubTab,
                },
                {
                  label: "Find Your Ideal Earphones",
                  desc: `${config.soundFinder.styles.length} sound profiles`,
                  enabled: config.soundFinder.enabled,
                  onToggle: (v: boolean) => updateSection("soundFinder", { enabled: v }),
                  editTab: "sound-finder" as CmsSubTab,
                },
                {
                  label: "New Releases Section",
                  desc: `"${config.newReleases.title}" (Up to ${config.newReleases.maxItems} items)`,
                  enabled: config.newReleases.enabled,
                  onToggle: (v: boolean) => updateSection("newReleases", { enabled: v }),
                  editTab: "sections" as CmsSubTab,
                },
                {
                  label: "Shop by Category (Main Catalog)",
                  desc: `"${config.catalogSection.title}" (${(config.catalogSection.categories || DEFAULT_STOREFRONT_CONFIG.catalogSection.categories).filter((c) => c.visible !== false).length} active categories)`,
                  enabled: config.catalogSection.enabled !== false,
                  onToggle: (v: boolean) => updateSection("catalogSection", { enabled: v }),
                  editTab: "sections" as CmsSubTab,
                },
                {
                  label: "Customer Reviews Section",
                  desc: `${config.reviews.items.length} verified reviews (${config.reviews.overallRating})`,
                  enabled: config.reviews.enabled,
                  onToggle: (v: boolean) => updateSection("reviews", { enabled: v }),
                  editTab: "reviews" as CmsSubTab,
                },
                {
                  label: "Why Shop With Us (Trust)",
                  desc: `${config.trust.items.length} trust pillars`,
                  enabled: config.trust.enabled,
                  onToggle: (v: boolean) => updateSection("trust", { enabled: v }),
                  editTab: "trust-blog" as CmsSubTab,
                },
                {
                  label: "Guides & Resources (Blog)",
                  desc: `${config.blog.articles.length} audio guides`,
                  enabled: config.blog.enabled,
                  onToggle: (v: boolean) => updateSection("blog", { enabled: v }),
                  editTab: "trust-blog" as CmsSubTab,
                },
                {
                  label: "Frequently Asked Questions (FAQ)",
                  desc: `${faqCfg.items.length} Q&A items (synced to SEO schema)`,
                  enabled: faqCfg.enabled !== false,
                  onToggle: (v: boolean) => updateFaq({ enabled: v }),
                  editTab: "faq" as CmsSubTab,
                },
                {
                  label: "Automated WhatsApp Order Receipts",
                  desc: "Auto-sends order receipt to customer's WhatsApp on submit",
                  enabled: waCfg.enabled !== false,
                  onToggle: (v: boolean) => updateWhatsAppOrder({ enabled: v }),
                  editTab: "whatsapp" as CmsSubTab,
                },
                {
                  label: "01-02-03 Support Strip",
                  desc: `${config.supportStrip.items.length} support highlights`,
                  enabled: config.supportStrip.enabled,
                  onToggle: (v: boolean) => updateSection("supportStrip", { enabled: v }),
                  editTab: "footer" as CmsSubTab,
                },
                {
                  label: "Recently Viewed History",
                  desc: `"${config.recentlyViewed?.title || "Recently Viewed"}" (after 2+ views)`,
                  enabled: config.recentlyViewed?.enabled !== false,
                  onToggle: (v: boolean) =>
                    onChange({
                      ...config,
                      recentlyViewed: {
                        ...(config.recentlyViewed || DEFAULT_STOREFRONT_CONFIG.recentlyViewed!),
                        enabled: v,
                      },
                    }),
                  editTab: "sections" as CmsSubTab,
                },
                {
                  label: "Final Call-To-Action Banner",
                  desc: `"${config.finalCta.title}"`,
                  enabled: config.finalCta.enabled,
                  onToggle: (v: boolean) => updateSection("finalCta", { enabled: v }),
                  editTab: "footer" as CmsSubTab,
                },
                {
                  label: "Site Footer",
                  desc: `${config.footer.brandName || "Noovyx"} footer & links`,
                  enabled: config.footer.enabled !== false,
                  onToggle: (v: boolean) => updateSection("footer", { enabled: v }),
                  editTab: "footer" as CmsSubTab,
                },
              ].map((sec) => (
                <div
                  key={sec.label}
                  style={{
                    padding: "14px 16px",
                    borderRadius: "10px",
                    background: sec.enabled ? "rgba(0, 229, 255, 0.06)" : "rgba(15, 23, 42, 0.5)",
                    border: sec.enabled
                      ? "1px solid rgba(0, 229, 255, 0.3)"
                      : "1px solid rgba(255, 255, 255, 0.08)",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: "12px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                    <div>
                      <strong style={{ color: "white", fontSize: "0.94rem", display: "block" }}>
                        {sec.label}
                      </strong>
                      <span style={{ fontSize: "0.78rem", color: "#94a3b8" }}>{sec.desc}</span>
                    </div>
                    <span
                      className={`stock-badge ${sec.enabled ? "in" : "out"}`}
                      style={{ fontSize: "0.7rem" }}
                    >
                      {sec.enabled ? "VISIBLE" : "HIDDEN"}
                    </span>
                  </div>

                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      className="table-clone-btn"
                      style={{ flex: 1, fontSize: "0.78rem", padding: "6px 10px" }}
                      onClick={() => sec.onToggle(!sec.enabled)}
                    >
                      {sec.enabled ? "Hide Section" : "Show Section"}
                    </button>
                    <button
                      type="button"
                      className="ghost-button"
                      style={{ fontSize: "0.78rem", padding: "6px 12px" }}
                      onClick={() => setSubTab(sec.editTab)}
                    >
                      ✏️ Edit Content →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 2: HERO SLIDESHOW & LAUNCH BANNER
         ===================================================================== */}
      {subTab === "hero" && (
        <div>
          {/* Global Hero Controls */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.1rem" }}>
                🎬 Hero Carousel Settings & Floating Badges
              </h3>
              <div style={{ display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", margin: 0, color: "white", fontWeight: 700 }}>
                  <input
                    type="checkbox"
                    checked={config.hero.enabled}
                    onChange={(e) => updateSection("hero", { enabled: e.target.checked })}
                    style={{ width: "17px", height: "17px", accentColor: "var(--cyan)" }}
                  />
                  <span>Show Hero Section</span>
                </label>

                <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", margin: 0, color: "white", fontWeight: 700 }}>
                  <input
                    type="checkbox"
                    checked={config.hero.autoPlay}
                    onChange={(e) => updateSection("hero", { autoPlay: e.target.checked })}
                    style={{ width: "17px", height: "17px", accentColor: "var(--cyan)" }}
                  />
                  <span>Auto-Rotate Slides</span>
                </label>

                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ fontSize: "0.82rem", color: "#94a3b8" }}>Speed (sec):</span>
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={config.hero.intervalSeconds}
                    onChange={(e) => updateSection("hero", { intervalSeconds: Number(e.target.value) || 6 })}
                    style={{ ...inputStyle, width: "68px", padding: "5px 8px" }}
                  />
                </div>
              </div>
            </div>

            <div className="cms-grid-auto" style={{ marginBottom: "16px" }}>
              <label style={{ color: "#cbd5e1", fontSize: "0.84rem" }}>
                Top-Left Floating Stage Tag
                <input
                  style={{ ...inputStyle, marginTop: "5px" }}
                  value={config.hero.topLeftTag}
                  onChange={(e) => updateSection("hero", { topLeftTag: e.target.value })}
                  placeholder="e.g. HYBRID DRIVERS"
                />
              </label>

              <label style={{ color: "#cbd5e1", fontSize: "0.84rem" }}>
                Bottom-Right Floating Stage Tag
                <input
                  style={{ ...inputStyle, marginTop: "5px" }}
                  value={config.hero.bottomRightTag}
                  onChange={(e) => updateSection("hero", { bottomRightTag: e.target.value })}
                  placeholder="e.g. HI-RES AUDIO"
                />
              </label>
            </div>

            {/* Hero Trust Badges Row */}
            <div>
              <span style={{ fontSize: "0.84rem", color: "#cbd5e1", display: "block", marginBottom: "8px" }}>
                Bottom Hero Trust Bar Items:
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                {config.hero.trustBadges.map((tb, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      background: "rgba(15, 23, 42, 0.9)",
                      border: "1px solid rgba(0, 229, 255, 0.25)",
                      padding: "5px 10px",
                      borderRadius: "6px",
                    }}
                  >
                    <input
                      value={tb}
                      onChange={(e) => {
                        const next = [...config.hero.trustBadges];
                        next[idx] = e.target.value;
                        updateSection("hero", { trustBadges: next });
                      }}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "white",
                        fontSize: "0.82rem",
                        width: "210px",
                      }}
                    />
                    <button
                      type="button"
                      className="copy-mini-btn"
                      style={{ color: "#f87171" }}
                      onClick={() => {
                        const next = config.hero.trustBadges.filter((_, i) => i !== idx);
                        updateSection("hero", { trustBadges: next });
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", gap: "8px", maxWidth: "420px" }}>
                <input
                  style={inputStyle}
                  placeholder="Add hero trust item (e.g. 🇪🇬 Fast Delivery)..."
                  value={newTrustBadge}
                  onChange={(e) => setNewTrustBadge(e.target.value)}
                />
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => {
                    if (!newTrustBadge.trim()) return;
                    updateSection("hero", {
                      trustBadges: [...config.hero.trustBadges, newTrustBadge.trim()],
                    });
                    setNewTrustBadge("");
                  }}
                >
                  + Add
                </button>
              </div>
            </div>
          </div>

          {/* Slides Selector & Slide Editor */}
          <div className="cms-split-sidebar">
            {/* Left Column: Slide List & Quick Add from Catalog */}
            <div style={cardStyle}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <h4 style={{ margin: 0, color: "white", fontSize: "0.96rem" }}>
                  Slides ({slides.length})
                </h4>
                <button
                  type="button"
                  className="primary-button"
                  style={{ padding: "5px 12px", fontSize: "0.78rem" }}
                  onClick={() => addHeroSlide()}
                >
                  + Blank Slide
                </button>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "20px" }}>
                {slides.map((s, idx) => {
                  const isSelected = idx === safeSlideIdx;
                  return (
                    <div
                      key={s.id + idx}
                      onClick={() => setActiveSlideIdx(idx)}
                      style={{
                        padding: "10px",
                        borderRadius: "8px",
                        background: isSelected ? "rgba(0, 229, 255, 0.14)" : "rgba(15, 23, 42, 0.7)",
                        border: isSelected ? "1px solid var(--cyan)" : "1px solid rgba(255, 255, 255, 0.08)",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "10px", overflow: "hidden" }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={s.image}
                          alt=""
                          style={{ width: "38px", height: "38px", objectFit: "contain", flexShrink: 0 }}
                        />
                        <div style={{ overflow: "hidden" }}>
                          <strong
                            style={{
                              color: "white",
                              fontSize: "0.82rem",
                              display: "block",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {idx + 1}. {s.title}
                          </strong>
                          <span style={{ fontSize: "0.7rem", color: "var(--cyan)" }}>{s.tagline}</span>
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: "3px", flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="copy-mini-btn"
                          disabled={idx === 0}
                          onClick={() => moveHeroSlide(idx, "up")}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="copy-mini-btn"
                          disabled={idx === slides.length - 1}
                          onClick={() => moveHeroSlide(idx, "down")}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="copy-mini-btn"
                          style={{ color: "#f87171" }}
                          onClick={() => removeHeroSlide(idx)}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <h4 style={{ fontSize: "0.86rem", color: "#cbd5e1", marginBottom: "8px" }}>
                ⚡ Generate Slide from Product
              </h4>
              <input
                style={{ ...inputStyle, marginBottom: "8px", padding: "6px 10px", fontSize: "0.8rem" }}
                placeholder="Search product to add as slide..."
                value={heroProductSearch}
                onChange={(e) => setHeroProductSearch(e.target.value)}
              />
              <div style={{ maxHeight: "230px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "6px" }}>
                {products
                  .filter((p) => p.isActive !== false)
                  .filter((p) => !heroProductSearch.trim() || p.name.toLowerCase().includes(heroProductSearch.toLowerCase()))
                  .map((p) => (
                    <div
                      key={p.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "6px 8px",
                        background: "rgba(15, 23, 42, 0.5)",
                        borderRadius: "6px",
                        fontSize: "0.78rem",
                      }}
                    >
                      <span style={{ color: "white", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {p.name}
                      </span>
                      <button
                        type="button"
                        className="copy-mini-btn"
                        onClick={() => addHeroSlide(p)}
                      >
                        + Slide
                      </button>
                    </div>
                  ))}
              </div>
            </div>

            {/* Right Column: Active Slide Full Form Editor */}
            {currentSlide && (
              <div style={cardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                  <h3 style={{ margin: 0, color: "white", fontSize: "1.08rem" }}>
                    ✏️ Editing Slide #{safeSlideIdx + 1}: <span style={{ color: "var(--cyan)" }}>{currentSlide.title}</span>
                  </h3>
                </div>

                {/* Image Preview & Image Selector */}
                <div
                  className="cms-hero-image-row"
                  style={{
                    padding: "14px",
                    background: "rgba(5, 7, 13, 0.85)",
                    borderRadius: "10px",
                    border: "1px solid rgba(0, 229, 255, 0.2)",
                    marginBottom: "18px",
                    alignItems: "center",
                  }}
                >
                  <div
                    style={{
                      height: "140px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "radial-gradient(circle, rgba(0,229,255,0.12), transparent 70%)",
                      borderRadius: "8px",
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={currentSlide.image}
                      alt={currentSlide.title}
                      style={{ maxHeight: "125px", maxWidth: "160px", objectFit: "contain" }}
                    />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                      Slide Product Image URL / Path
                      <input
                        style={{ ...inputStyle, marginTop: "4px" }}
                        value={currentSlide.image}
                        onChange={(e) => updateCurrentSlide({ image: e.target.value })}
                        placeholder="/products/kz-castor-bass.png or https://..."
                      />
                    </label>

                    <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
                      <label
                        className="ghost-button"
                        style={{ fontSize: "0.8rem", padding: "6px 12px", cursor: "pointer", margin: 0 }}
                      >
                        📁 Upload PNG (Keep Original Alpha)
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: "none" }}
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const dataUrl = await onCompressImage(f, false);
                            updateCurrentSlide({ image: dataUrl });
                            showToast("success", "Updated slide image!");
                          }}
                        />
                      </label>

                      <select
                        style={{ ...inputStyle, width: "auto", padding: "6px 10px", fontSize: "0.8rem" }}
                        value=""
                        onChange={(e) => {
                          if (e.target.value) updateCurrentSlide({ image: e.target.value });
                        }}
                      >
                        <option value="">Quick Pick Product Image...</option>
                        {products
                          .filter((p) => p.isActive !== false && p.imageUrl)
                          .map((p) => (
                            <option key={p.id} value={p.imageUrl}>
                              {p.name} ({p.imageUrl})
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Text Fields */}
                <div className="cms-grid-2" style={{ marginBottom: "14px" }}>
                  <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                    Top Pill Badge
                    <input
                      style={{ ...inputStyle, marginTop: "4px" }}
                      value={currentSlide.badge}
                      onChange={(e) => updateCurrentSlide({ badge: e.target.value })}
                      placeholder="FLAGSHIP DUAL-DRIVER // 2026 DROP"
                    />
                  </label>

                  <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                    Cyan Kicker / Tagline
                    <input
                      style={{ ...inputStyle, marginTop: "4px" }}
                      value={currentSlide.tagline}
                      onChange={(e) => updateCurrentSlide({ tagline: e.target.value })}
                      placeholder="ACOUSTIC MASTERCLASS"
                    />
                  </label>
                </div>

                <label style={{ fontSize: "0.84rem", color: "#cbd5e1", display: "block", marginBottom: "14px" }}>
                  Main Headline Title
                  <input
                    style={{ ...inputStyle, marginTop: "4px", fontSize: "1rem", fontWeight: 700 }}
                    value={currentSlide.title}
                    onChange={(e) => updateCurrentSlide({ title: e.target.value })}
                    placeholder="KZ CASTOR BASS EDITION"
                  />
                </label>

                <label style={{ fontSize: "0.84rem", color: "#cbd5e1", display: "block", marginBottom: "14px" }}>
                  Supporting Description
                  <textarea
                    rows={3}
                    style={{ ...inputStyle, marginTop: "4px" }}
                    value={currentSlide.desc}
                    onChange={(e) => updateCurrentSlide({ desc: e.target.value })}
                  />
                </label>

                <label style={{ fontSize: "0.84rem", color: "#cbd5e1", display: "block", marginBottom: "14px" }}>
                  Feature Checkmark Pills (comma-separated)
                  <input
                    style={{ ...inputStyle, marginTop: "4px" }}
                    value={(currentSlide.features || []).join(", ")}
                    onChange={(e) =>
                      updateCurrentSlide({
                        features: e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="Dual Dynamic Drivers, 4 Tuning Switches, Sub-Bass Profile, 0.75mm 2-Pin"
                  />
                </label>

                <div className="cms-grid-3" style={{ marginBottom: "12px" }}>
                  <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                    Primary Button Text
                    <input
                      style={{ ...inputStyle, marginTop: "4px" }}
                      value={currentSlide.primaryCtaText}
                      onChange={(e) => updateCurrentSlide({ primaryCtaText: e.target.value })}
                    />
                  </label>

                  <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                    Primary Target Anchor
                    <input
                      style={{ ...inputStyle, marginTop: "4px" }}
                      value={currentSlide.primaryCtaTarget}
                      onChange={(e) => updateCurrentSlide({ primaryCtaTarget: e.target.value })}
                      placeholder="#catalog"
                    />
                  </label>

                  <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                    Filter Category on Click
                    <select
                      style={{ ...inputStyle, marginTop: "4px" }}
                      value={currentSlide.targetCategory || "All"}
                      onChange={(e) => updateCurrentSlide({ targetCategory: e.target.value })}
                    >
                      <option value="All">All Products</option>
                      {liveCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="cms-grid-2">
                  <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                    Secondary Button Text
                    <input
                      style={{ ...inputStyle, marginTop: "4px" }}
                      value={currentSlide.secondaryCtaText}
                      onChange={(e) => updateCurrentSlide({ secondaryCtaText: e.target.value })}
                    />
                  </label>

                  <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                    Secondary Target Anchor
                    <input
                      style={{ ...inputStyle, marginTop: "4px" }}
                      value={currentSlide.secondaryCtaTarget}
                      onChange={(e) => updateCurrentSlide({ secondaryCtaTarget: e.target.value })}
                      placeholder="#sound-finder"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 3: TOP ANNOUNCEMENT BAR, HEADER & NAVIGATION MENU
         ===================================================================== */}
      {subTab === "header" && (
        <div>
          {/* Announcement Bar */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                📢 Top Promotional Announcement Bar
              </h3>
              <div style={{ display: "flex", gap: "16px", alignItems: "center" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", margin: 0, color: "white", fontWeight: 700 }}>
                  <input
                    type="checkbox"
                    checked={config.announcement.enabled}
                    onChange={(e) => updateSection("announcement", { enabled: e.target.checked })}
                  />
                  <span>Show Announcement Bar</span>
                </label>

                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ fontSize: "0.82rem", color: "#94a3b8" }}>Speed (sec):</span>
                  <input
                    type="number"
                    min={2}
                    max={20}
                    style={{ ...inputStyle, width: "65px", padding: "5px 8px" }}
                    value={config.announcement.intervalSeconds}
                    onChange={(e) =>
                      updateSection("announcement", { intervalSeconds: Number(e.target.value) || 4 })
                    }
                  />
                </div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "12px" }}>
              {config.announcement.messages.map((msg, idx) => (
                <div key={idx} style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  <span style={{ color: "var(--cyan)", fontWeight: 700, width: "24px" }}>#{idx + 1}</span>
                  <input
                    style={inputStyle}
                    value={msg}
                    onChange={(e) => {
                      const next = [...config.announcement.messages];
                      next[idx] = e.target.value;
                      updateSection("announcement", { messages: next });
                    }}
                  />
                  <button
                    type="button"
                    className="copy-mini-btn"
                    style={{ color: "#f87171", padding: "6px 10px" }}
                    onClick={() => {
                      const next = config.announcement.messages.filter((_, i) => i !== idx);
                      updateSection("announcement", { messages: next });
                    }}
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: "8px" }}>
              <input
                style={inputStyle}
                placeholder="Type a new promotional banner message..."
                value={newAnnouncementMsg}
                onChange={(e) => setNewAnnouncementMsg(e.target.value)}
              />
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  if (!newAnnouncementMsg.trim()) return;
                  updateSection("announcement", {
                    messages: [...config.announcement.messages, newAnnouncementMsg.trim()],
                  });
                  setNewAnnouncementMsg("");
                }}
              >
                + Add Message
              </button>
            </div>
          </div>

          {/* Brand Logo & Header Settings */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                🏷️ Header Brand Identity, Search & WhatsApp Support
              </h3>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "white", fontWeight: 700, margin: 0, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={config.header.showSearch !== false}
                  onChange={(e) => updateSection("header", { showSearch: e.target.checked })}
                />
                <span>Show Search Bar</span>
              </label>
            </div>
            <div className="cms-grid-auto" style={{ marginBottom: "14px" }}>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Brand Icon Letters
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.header.brandMark}
                  onChange={(e) => updateSection("header", { brandMark: e.target.value })}
                />
              </label>

              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Brand Main Title
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.header.brandTitle}
                  onChange={(e) => updateSection("header", { brandTitle: e.target.value })}
                />
              </label>

              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Brand Subtitle
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.header.brandSub}
                  onChange={(e) => updateSection("header", { brandSub: e.target.value })}
                />
              </label>

              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Search Box Placeholder
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.header.searchPlaceholder}
                  onChange={(e) => updateSection("header", { searchPlaceholder: e.target.value })}
                />
              </label>

              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                WhatsApp Support &amp; Order Number (with country code)
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.header.whatsappNumber}
                  onChange={(e) => updateWhatsAppOrder({ phoneNumber: e.target.value })}
                  placeholder="201000000000"
                />
              </label>

              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Mobile Drawer Footer Tagline
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.header.drawerTagline}
                  onChange={(e) => updateSection("header", { drawerTagline: e.target.value })}
                />
              </label>
            </div>
          </div>

          {/* Desktop Navigation Bar Links */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "8px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                🧭 Desktop Navigation Bar Links
              </h3>
              <button
                type="button"
                className="ghost-button"
                style={{ fontSize: "0.78rem", padding: "5px 10px" }}
                onClick={() => updateSection("header", { navLinks: DEFAULT_STOREFRONT_CONFIG.header.navLinks })}
              >
                ↺ Reset Default Nav Links
              </button>
            </div>
            <p className="field-help">Add, rename, reorder, hide, or delete top navigation links.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "14px" }}>
              {config.header.navLinks.map((link, idx) => (
                <div
                  key={link.id + idx}
                  style={{
                    padding: "10px 12px",
                    background: link.visible !== false ? "rgba(15, 23, 42, 0.75)" : "rgba(15, 23, 42, 0.35)",
                    borderRadius: "8px",
                    border: link.visible !== false ? "1px solid rgba(0, 229, 255, 0.2)" : "1px solid rgba(255, 255, 255, 0.06)",
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    flexWrap: "wrap",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={link.visible !== false}
                    title="Show or hide this link"
                    onChange={(e) => {
                      const next = [...config.header.navLinks];
                      next[idx] = { ...link, visible: e.target.checked };
                      updateSection("header", { navLinks: next });
                    }}
                  />
                  <input
                    style={{ ...inputStyle, flex: "1 1 180px", padding: "6px 10px" }}
                    value={link.label}
                    placeholder="Link Label"
                    onChange={(e) => {
                      const next = [...config.header.navLinks];
                      next[idx] = { ...link, label: e.target.value };
                      updateSection("header", { navLinks: next });
                    }}
                  />
                  <select
                    style={{ ...inputStyle, width: "auto", padding: "6px 10px" }}
                    value={link.id}
                    onChange={(e) => {
                      const next = [...config.header.navLinks];
                      next[idx] = { ...link, id: e.target.value as MenuTab };
                      updateSection("header", { navLinks: next });
                    }}
                  >
                    {menuTabOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        Target: {o.label}
                      </option>
                    ))}
                  </select>
                  <div style={{ display: "flex", gap: "4px" }}>
                    <button
                      type="button"
                      className="copy-mini-btn"
                      disabled={idx === 0}
                      onClick={() => {
                        const next = [...config.header.navLinks];
                        [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                        updateSection("header", { navLinks: next });
                      }}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="copy-mini-btn"
                      disabled={idx === config.header.navLinks.length - 1}
                      onClick={() => {
                        const next = [...config.header.navLinks];
                        [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                        updateSection("header", { navLinks: next });
                      }}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="copy-mini-btn"
                      style={{ color: "#f87171" }}
                      onClick={() => {
                        const next = config.header.navLinks.filter((_, i) => i !== idx);
                        updateSection("header", { navLinks: next });
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <input
                style={{ ...inputStyle, flex: "1 1 200px" }}
                placeholder="New nav link label (e.g. Gaming Gear)..."
                value={newNavLabel}
                onChange={(e) => setNewNavLabel(e.target.value)}
              />
              <select
                style={{ ...inputStyle, width: "auto" }}
                value={newNavTab}
                onChange={(e) => setNewNavTab(e.target.value as MenuTab)}
              >
                {menuTabOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    Target: {o.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  if (!newNavLabel.trim()) return;
                  updateSection("header", {
                    navLinks: [
                      ...config.header.navLinks,
                      { id: newNavTab, label: newNavLabel.trim(), visible: true },
                    ],
                  });
                  setNewNavLabel("");
                }}
              >
                + Add Nav Link
              </button>
            </div>
          </div>

          {/* Mobile Drawer Categories */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "8px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                📱 Mobile Slide-Out Drawer Menu Categories
              </h3>
              <button
                type="button"
                className="ghost-button"
                style={{ fontSize: "0.78rem", padding: "5px 10px" }}
                onClick={() => updateSection("header", { drawerCategories: DEFAULT_STOREFRONT_CONFIG.header.drawerCategories })}
              >
                ↺ Reset Default Drawer Categories
              </button>
            </div>
            <p className="field-help">Add, rename, hide/show, reorder, or delete categories in the mobile left sidebar menu.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "14px" }}>
              {config.header.drawerCategories.map((dc, idx) => (
                <div
                  key={dc.id + idx}
                  className="cms-row-drawer"
                  style={{
                    padding: "10px 12px",
                    background: dc.visible !== false ? "rgba(15, 23, 42, 0.75)" : "rgba(15, 23, 42, 0.35)",
                    border: dc.visible !== false ? "1px solid rgba(0, 229, 255, 0.2)" : "1px solid rgba(255, 255, 255, 0.06)",
                    borderRadius: "8px",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={dc.visible !== false}
                    title="Show or hide this category"
                    onChange={(e) => {
                      const next = [...config.header.drawerCategories];
                      next[idx] = { ...dc, visible: e.target.checked };
                      updateSection("header", { drawerCategories: next });
                    }}
                  />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={dc.image} alt="" style={{ width: "36px", height: "36px", objectFit: "contain" }} />
                  <input
                    style={inputStyle}
                    value={dc.label}
                    onChange={(e) => {
                      const next = [...config.header.drawerCategories];
                      next[idx] = { ...dc, label: e.target.value };
                      updateSection("header", { drawerCategories: next });
                    }}
                    placeholder="Menu Label"
                  />
                  <input
                    style={inputStyle}
                    value={dc.image}
                    onChange={(e) => {
                      const next = [...config.header.drawerCategories];
                      next[idx] = { ...dc, image: e.target.value };
                      updateSection("header", { drawerCategories: next });
                    }}
                    placeholder="Thumbnail Image URL"
                  />
                  <select
                    style={{ ...inputStyle, width: "auto" }}
                    value={dc.id}
                    onChange={(e) => {
                      const next = [...config.header.drawerCategories];
                      next[idx] = { ...dc, id: e.target.value as MenuTab };
                      updateSection("header", { drawerCategories: next });
                    }}
                  >
                    {menuTabOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <div style={{ display: "flex", gap: "4px" }}>
                    <button
                      type="button"
                      className="copy-mini-btn"
                      disabled={idx === 0}
                      onClick={() => {
                        const next = [...config.header.drawerCategories];
                        [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                        updateSection("header", { drawerCategories: next });
                      }}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="copy-mini-btn"
                      disabled={idx === config.header.drawerCategories.length - 1}
                      onClick={() => {
                        const next = [...config.header.drawerCategories];
                        [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                        updateSection("header", { drawerCategories: next });
                      }}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="copy-mini-btn"
                      style={{ color: "#f87171" }}
                      onClick={() => {
                        const next = config.header.drawerCategories.filter((_, i) => i !== idx);
                        updateSection("header", { drawerCategories: next });
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <input
                style={{ ...inputStyle, flex: "1 1 180px" }}
                placeholder="New drawer category label..."
                value={newDrawerLabel}
                onChange={(e) => setNewDrawerLabel(e.target.value)}
              />
              <input
                style={{ ...inputStyle, flex: "1 1 180px" }}
                placeholder="Image URL (/products/...)"
                value={newDrawerImage}
                onChange={(e) => setNewDrawerImage(e.target.value)}
              />
              <select
                style={{ ...inputStyle, width: "auto" }}
                value={newDrawerTab}
                onChange={(e) => setNewDrawerTab(e.target.value as MenuTab)}
              >
                {menuTabOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    Target: {o.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  if (!newDrawerLabel.trim()) return;
                  updateSection("header", {
                    drawerCategories: [
                      ...config.header.drawerCategories,
                      {
                        id: newDrawerTab,
                        label: newDrawerLabel.trim(),
                        image: newDrawerImage.trim() || "/products/kz-castor-bass.png",
                        visible: true,
                      },
                    ],
                  });
                  setNewDrawerLabel("");
                }}
              >
                + Add Drawer Category
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 4: PRODUCT SECTIONS (BEST SELLERS, NEW RELEASES, CATALOG)
         ===================================================================== */}
      {subTab === "sections" && (
        <div>
          {/* Best Sellers */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                🔥 Best Sellers Section
              </h3>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "white", fontWeight: 700, margin: 0 }}>
                <input
                  type="checkbox"
                  checked={config.bestSellers.enabled}
                  onChange={(e) => updateSection("bestSellers", { enabled: e.target.checked })}
                />
                <span>Show Best Sellers Section</span>
              </label>
            </div>

            <div className="cms-grid-auto" style={{ marginBottom: "16px" }}>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Section Kicker
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.bestSellers.kicker}
                  onChange={(e) => updateSection("bestSellers", { kicker: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Section Title
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.bestSellers.title}
                  onChange={(e) => updateSection("bestSellers", { title: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Action Link Text
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.bestSellers.ctaText}
                  onChange={(e) => updateSection("bestSellers", { ctaText: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Max Cards Shown
                <input
                  type="number"
                  min={1}
                  max={16}
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.bestSellers.maxItems}
                  onChange={(e) => updateSection("bestSellers", { maxItems: Number(e.target.value) || 4 })}
                />
              </label>
            </div>

            <label style={{ fontSize: "0.84rem", color: "#cbd5e1", display: "block", marginBottom: "16px" }}>
              Section Subtitle
              <input
                style={{ ...inputStyle, marginTop: "4px" }}
                value={config.bestSellers.subtitle}
                onChange={(e) => updateSection("bestSellers", { subtitle: e.target.value })}
              />
            </label>

            <div>
              <h4 style={{ fontSize: "0.9rem", color: "white", marginBottom: "8px" }}>
                ★ Choose Which Products Appear in Best Sellers (Click to Toggle Featured Status)
              </h4>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: "8px", maxHeight: "240px", overflowY: "auto" }}>
                {products
                  .filter((p) => p.isActive !== false)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onToggleProductFeatured(p)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        padding: "8px 10px",
                        borderRadius: "8px",
                        background: p.featured ? "rgba(0, 229, 255, 0.14)" : "rgba(15, 23, 42, 0.65)",
                        border: p.featured ? "1px solid var(--cyan)" : "1px solid rgba(255, 255, 255, 0.08)",
                        color: "white",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.imageUrl} alt="" style={{ width: "32px", height: "32px", objectFit: "contain" }} />
                      <div style={{ overflow: "hidden" }}>
                        <div style={{ fontSize: "0.78rem", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {p.name}
                        </div>
                        <div style={{ fontSize: "0.7rem", color: p.featured ? "var(--cyan)" : "#64748b" }}>
                          {p.featured ? "★ Featured Best Seller" : "Click to Feature"}
                        </div>
                      </div>
                    </button>
                  ))}
              </div>
            </div>
          </div>

          {/* New Releases */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                ✨ New Releases Section
              </h3>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "white", fontWeight: 700, margin: 0 }}>
                <input
                  type="checkbox"
                  checked={config.newReleases.enabled}
                  onChange={(e) => updateSection("newReleases", { enabled: e.target.checked })}
                />
                <span>Show New Releases Section</span>
              </label>
            </div>

            <div className="cms-grid-auto" style={{ marginBottom: "12px" }}>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Section Kicker
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.newReleases.kicker}
                  onChange={(e) => updateSection("newReleases", { kicker: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Section Title
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.newReleases.title}
                  onChange={(e) => updateSection("newReleases", { title: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Action Link Text
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.newReleases.ctaText}
                  onChange={(e) => updateSection("newReleases", { ctaText: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Max Cards Shown
                <input
                  type="number"
                  min={1}
                  max={16}
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.newReleases.maxItems}
                  onChange={(e) => updateSection("newReleases", { maxItems: Number(e.target.value) || 4 })}
                />
              </label>
            </div>

            <label style={{ fontSize: "0.84rem", color: "#cbd5e1", display: "block" }}>
              Section Subtitle
              <input
                style={{ ...inputStyle, marginTop: "4px" }}
                value={config.newReleases.subtitle}
                onChange={(e) => updateSection("newReleases", { subtitle: e.target.value })}
              />
            </label>
          </div>

          {/* Main Catalog ("Shop by Category") Section */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                🗂️ &quot;Shop by Category&quot; (Main Catalog) Section
              </h3>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "white", fontWeight: 700, margin: 0, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={config.catalogSection.enabled !== false}
                  onChange={(e) => updateSection("catalogSection", { enabled: e.target.checked })}
                />
                <span>Show &quot;Shop by Category&quot; Section</span>
              </label>
            </div>

            <div className="cms-grid-2" style={{ marginBottom: "12px" }}>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Kicker Label
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.catalogSection.kicker}
                  onChange={(e) => updateSection("catalogSection", { kicker: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Main Heading
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.catalogSection.title}
                  onChange={(e) => updateSection("catalogSection", { title: e.target.value })}
                />
              </label>
            </div>
            <label style={{ fontSize: "0.84rem", color: "#cbd5e1", display: "block", marginBottom: "20px" }}>
              Catalog Subtitle
              <input
                style={{ ...inputStyle, marginTop: "4px" }}
                value={config.catalogSection.subtitle}
                onChange={(e) => updateSection("catalogSection", { subtitle: e.target.value })}
              />
            </label>

            {/* Shop by Category Filter Buttons CRUD Manager */}
            <div
              style={{
                padding: "16px",
                borderRadius: "10px",
                background: "rgba(5, 7, 13, 0.7)",
                border: "1px solid rgba(0, 229, 255, 0.22)",
                marginBottom: "20px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "8px" }}>
                <div>
                  <h4 style={{ margin: 0, fontSize: "0.96rem", color: "var(--cyan)" }}>
                    🏷️ Shop by Category Tabs — Add, Rename, Hide, Reorder &amp; Delete
                  </h4>
                  <p className="field-help" style={{ margin: "4px 0 0 0" }}>
                    Control every category filter button shown in the &quot;Shop by Category&quot; bar. You can rename labels, hide or show categories, change which product category/keyword they filter, reorder them, or add custom categories.
                  </p>
                </div>
                <button
                  type="button"
                  className="ghost-button"
                  style={{ fontSize: "0.78rem", padding: "6px 12px" }}
                  onClick={() =>
                    updateSection("catalogSection", {
                      categories: DEFAULT_STOREFRONT_CONFIG.catalogSection.categories,
                    })
                  }
                >
                  ↺ Reset Default Categories
                </button>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px", marginBottom: "14px" }}>
                {(config.catalogSection.categories || DEFAULT_STOREFRONT_CONFIG.catalogSection.categories).map(
                  (cat: CatalogCategoryItemConfig, idx: number, arr: CatalogCategoryItemConfig[]) => (
                    <div
                      key={cat.id || `${cat.filterValue}-${idx}`}
                      className="cms-row-cat"
                      style={{
                        padding: "10px 12px",
                        borderRadius: "8px",
                        background: cat.visible !== false ? "rgba(15, 23, 42, 0.85)" : "rgba(15, 23, 42, 0.38)",
                        border:
                          cat.visible !== false
                            ? "1px solid rgba(0, 229, 255, 0.25)"
                            : "1px solid rgba(255, 255, 255, 0.06)",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={cat.visible !== false}
                        title="Show or hide this category button"
                        onChange={(e) => {
                          const next = [...arr];
                          next[idx] = { ...cat, visible: e.target.checked };
                          updateSection("catalogSection", { categories: next });
                        }}
                      />

                      <div>
                        <span style={{ fontSize: "0.7rem", color: "#94a3b8", display: "block", marginBottom: "2px" }}>
                          Display Name (Button Label)
                        </span>
                        <input
                          style={{ ...inputStyle, padding: "6px 10px" }}
                          value={cat.label}
                          placeholder="Category Button Name"
                          onChange={(e) => {
                            const next = [...arr];
                            next[idx] = { ...cat, label: e.target.value };
                            updateSection("catalogSection", { categories: next });
                          }}
                        />
                      </div>

                      <div>
                        <span style={{ fontSize: "0.7rem", color: "#94a3b8", display: "block", marginBottom: "2px" }}>
                          Filter Target (Category or Keyword)
                        </span>
                        <div style={{ display: "flex", gap: "6px" }}>
                          <input
                            style={{ ...inputStyle, padding: "6px 10px" }}
                            value={cat.filterValue}
                            placeholder="All, IEMs, Wireless, or keyword..."
                            onChange={(e) => {
                              const next = [...arr];
                              next[idx] = { ...cat, filterValue: e.target.value };
                              updateSection("catalogSection", { categories: next });
                            }}
                          />
                          <select
                            style={{ ...inputStyle, width: "auto", padding: "6px 8px" }}
                            value={
                              ["All", ...liveCategories, "Accessories", "Gamers"].includes(cat.filterValue)
                                ? cat.filterValue
                                : ""
                            }
                            onChange={(e) => {
                              if (!e.target.value) return;
                              const next = [...arr];
                              next[idx] = { ...cat, filterValue: e.target.value };
                              updateSection("catalogSection", { categories: next });
                            }}
                          >
                            <option value="">Preset...</option>
                            <option value="All">All Products</option>
                            {liveCategories.map((pc) => (
                              <option key={pc} value={pc}>
                                {pc}
                              </option>
                            ))}
                            <option value="Accessories">Accessories</option>
                            <option value="Gamers">Gamers</option>
                          </select>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="copy-mini-btn"
                        style={{
                          color: cat.visible !== false ? "#34d399" : "#94a3b8",
                          padding: "6px 10px",
                        }}
                        onClick={() => {
                          const next = [...arr];
                          next[idx] = { ...cat, visible: cat.visible === false };
                          updateSection("catalogSection", { categories: next });
                        }}
                      >
                        {cat.visible !== false ? "Visible" : "Hidden"}
                      </button>

                      <div style={{ display: "flex", gap: "4px" }}>
                        <button
                          type="button"
                          className="copy-mini-btn"
                          disabled={idx === 0}
                          title="Move Left / Up"
                          onClick={() => {
                            const next = [...arr];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            updateSection("catalogSection", { categories: next });
                          }}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="copy-mini-btn"
                          disabled={idx === arr.length - 1}
                          title="Move Right / Down"
                          onClick={() => {
                            const next = [...arr];
                            [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                            updateSection("catalogSection", { categories: next });
                          }}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="copy-mini-btn"
                          style={{ color: "#f87171", padding: "6px 10px" }}
                          title="Delete Category"
                          onClick={() => {
                            if (arr.length <= 1) {
                              showToast("error", "Keep at least 1 category tab in Shop by Category.");
                              return;
                            }
                            const next = arr.filter((_, i) => i !== idx);
                            updateSection("catalogSection", { categories: next });
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ),
                )}
              </div>

              {/* Add New Category Row */}
              <div
                style={{
                  display: "flex",
                  gap: "8px",
                  flexWrap: "wrap",
                  alignItems: "center",
                  paddingTop: "10px",
                  borderTop: "1px solid rgba(255, 255, 255, 0.08)",
                }}
              >
                <input
                  style={{ ...inputStyle, flex: "1 1 200px" }}
                  placeholder="New Category Button Name (e.g. Gaming IEMs, Moondrop)..."
                  value={newCatalogCatLabel}
                  onChange={(e) => setNewCatalogCatLabel(e.target.value)}
                />
                <input
                  style={{ ...inputStyle, flex: "1 1 180px" }}
                  placeholder="Filter Target (e.g. IEMs, Wireless, or keyword)..."
                  value={newCatalogCatFilter}
                  onChange={(e) => setNewCatalogCatFilter(e.target.value)}
                />
                <select
                  style={{ ...inputStyle, width: "auto" }}
                  value={
                    ["All", ...liveCategories, "Accessories", "Gamers"].includes(newCatalogCatFilter)
                      ? newCatalogCatFilter
                      : ""
                  }
                  onChange={(e) => {
                    if (e.target.value) {
                      setNewCatalogCatFilter(e.target.value);
                      if (!newCatalogCatLabel.trim()) {
                        setNewCatalogCatLabel(e.target.value);
                      }
                    }
                  }}
                >
                  <option value="">Pick Target Preset...</option>
                  <option value="All">All</option>
                  {liveCategories.map((pc) => (
                    <option key={pc} value={pc}>
                      {pc}
                    </option>
                  ))}
                  <option value="Accessories">Accessories</option>
                  <option value="Gamers">Gamers</option>
                </select>
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => {
                    const label = newCatalogCatLabel.trim();
                    const filterValue = (newCatalogCatFilter.trim() || label || "All");
                    if (!label) {
                      showToast("error", "Enter a display name for the new category button.");
                      return;
                    }
                    const currentCats =
                      config.catalogSection.categories || DEFAULT_STOREFRONT_CONFIG.catalogSection.categories;
                    const nextCats: CatalogCategoryItemConfig[] = [
                      ...currentCats,
                      {
                        id: `cat-${Date.now()}`,
                        label,
                        filterValue,
                        visible: true,
                      },
                    ];
                    updateSection("catalogSection", { categories: nextCats });
                    setNewCatalogCatLabel("");
                    showToast("success", `Added category "${label}". Click Save & Publish to apply!`);
                  }}
                >
                  + Add Category
                </button>
              </div>
            </div>

            {/* Quick Product Visibility Manager */}
            <h4 style={{ fontSize: "0.9rem", color: "white", marginBottom: "8px" }}>
              👁️ Quick Homepage Product Visibility Toggle ({products.filter((p) => p.isActive).length} visible / {products.length} total)
            </h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(195px, 1fr))", gap: "8px", maxHeight: "260px", overflowY: "auto" }}>
              {products.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onToggleProductActive(p)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "7px 10px",
                    borderRadius: "8px",
                    background: p.isActive ? "rgba(16, 185, 129, 0.1)" : "rgba(15, 23, 42, 0.5)",
                    border: p.isActive ? "1px solid rgba(16, 185, 129, 0.35)" : "1px solid rgba(255, 255, 255, 0.06)",
                    color: p.isActive ? "white" : "#64748b",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.imageUrl} alt="" style={{ width: "28px", height: "28px", objectFit: "contain" }} />
                  <div style={{ overflow: "hidden" }}>
                    <div style={{ fontSize: "0.76rem", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {p.name}
                    </div>
                    <div style={{ fontSize: "0.68rem", color: p.isActive ? "#34d399" : "#94a3b8" }}>
                      {p.isActive ? "✓ Shown on Homepage" : "Hidden"}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
          {/* Recently Viewed History Section */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                🕘 Recently Viewed History Section
              </h3>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "white", fontWeight: 700, margin: 0, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={config.recentlyViewed?.enabled !== false}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      recentlyViewed: {
                        ...(config.recentlyViewed || DEFAULT_STOREFRONT_CONFIG.recentlyViewed!),
                        enabled: e.target.checked,
                      },
                    })
                  }
                />
                <span>Show Recently Viewed Section</span>
              </label>
            </div>
            <div className="cms-grid-3-trailing">
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Kicker Label
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.recentlyViewed?.kicker || "Your history"}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      recentlyViewed: {
                        ...(config.recentlyViewed || DEFAULT_STOREFRONT_CONFIG.recentlyViewed!),
                        kicker: e.target.value,
                      },
                    })
                  }
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Section Title
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.recentlyViewed?.title || "Recently Viewed"}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      recentlyViewed: {
                        ...(config.recentlyViewed || DEFAULT_STOREFRONT_CONFIG.recentlyViewed!),
                        title: e.target.value,
                      },
                    })
                  }
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Max Items
                <input
                  type="number"
                  min={2}
                  max={12}
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.recentlyViewed?.maxItems || 6}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      recentlyViewed: {
                        ...(config.recentlyViewed || DEFAULT_STOREFRONT_CONFIG.recentlyViewed!),
                        maxItems: Math.max(2, Math.min(12, Number(e.target.value) || 6)),
                      },
                    })
                  }
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 5: SOUND STYLE FINDER ("FIND YOUR IDEAL EARPHONES")
         ===================================================================== */}
      {subTab === "sound-finder" && (
        <div>
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                🎧 &quot;Find Your Ideal Earphones&quot; — Sound Style Recommender
              </h3>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "white", fontWeight: 700, margin: 0 }}>
                <input
                  type="checkbox"
                  checked={config.soundFinder.enabled}
                  onChange={(e) => updateSection("soundFinder", { enabled: e.target.checked })}
                />
                <span>Show Section</span>
              </label>
            </div>

            <div className="cms-grid-2" style={{ marginBottom: "12px" }}>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Section Kicker
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.soundFinder.kicker}
                  onChange={(e) => updateSection("soundFinder", { kicker: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Section Title
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.soundFinder.title}
                  onChange={(e) => updateSection("soundFinder", { title: e.target.value })}
                />
              </label>
            </div>
            <label style={{ fontSize: "0.84rem", color: "#cbd5e1", display: "block" }}>
              Section Subtitle
              <input
                style={{ ...inputStyle, marginTop: "4px" }}
                value={config.soundFinder.subtitle}
                onChange={(e) => updateSection("soundFinder", { subtitle: e.target.value })}
              />
            </label>
          </div>

          <div className="cms-split-sidebar cms-split-sidebar-sm">
            <div style={cardStyle}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <h4 style={{ margin: 0, color: "white" }}>Sound Profiles ({styles.length})</h4>
                <button type="button" className="copy-mini-btn" onClick={addSoundStyle}>
                  + Add Profile
                </button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {styles.map((st, idx) => (
                  <div
                    key={st.id + idx}
                    onClick={() => setActiveStyleIdx(idx)}
                    style={{
                      padding: "10px 12px",
                      borderRadius: "8px",
                      background: idx === safeStyleIdx ? "rgba(0, 229, 255, 0.14)" : "rgba(15, 23, 42, 0.7)",
                      border: idx === safeStyleIdx ? "1px solid var(--cyan)" : "1px solid rgba(255, 255, 255, 0.08)",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <strong style={{ color: "white", fontSize: "0.86rem" }}>{st.name}</strong>
                    <button
                      type="button"
                      className="copy-mini-btn"
                      style={{ color: "#f87171" }}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeSoundStyle(idx);
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {currentStyle && (
              <div style={cardStyle}>
                <h3 style={{ marginTop: 0, color: "white", fontSize: "1.05rem" }}>
                  Editing Profile: <span style={{ color: "var(--cyan)" }}>{currentStyle.name}</span>
                </h3>

                <div className="cms-grid-2" style={{ marginBottom: "12px" }}>
                  <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                    Profile Name
                    <input
                      style={{ ...inputStyle, marginTop: "4px" }}
                      value={currentStyle.name}
                      onChange={(e) => updateCurrentStyle({ name: e.target.value })}
                    />
                  </label>
                  <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                    Card Background Image URL
                    <div style={{ display: "flex", gap: "6px", marginTop: "4px" }}>
                      <input
                        style={inputStyle}
                        value={currentStyle.image}
                        onChange={(e) => updateCurrentStyle({ image: e.target.value })}
                      />
                      <label className="ghost-button" style={{ padding: "6px 10px", cursor: "pointer", margin: 0, whiteSpace: "nowrap", fontSize: "0.78rem" }}>
                        📁 Upload
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: "none" }}
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const url = await onCompressImage(f, false);
                            updateCurrentStyle({ image: url });
                          }}
                        />
                      </label>
                    </div>
                  </label>
                </div>

                <label style={{ fontSize: "0.84rem", color: "#cbd5e1", display: "block", marginBottom: "12px" }}>
                  Spotlight Description
                  <textarea
                    rows={2}
                    style={{ ...inputStyle, marginTop: "4px" }}
                    value={currentStyle.desc}
                    onChange={(e) => updateCurrentStyle({ desc: e.target.value })}
                  />
                </label>

                <label style={{ fontSize: "0.84rem", color: "#cbd5e1", display: "block", marginBottom: "16px" }}>
                  Acoustic Tags (comma-separated)
                  <input
                    style={{ ...inputStyle, marginTop: "4px" }}
                    value={(currentStyle.tags || []).join(", ")}
                    onChange={(e) =>
                      updateCurrentStyle({
                        tags: e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </label>

                <h4 style={{ fontSize: "0.88rem", color: "white", marginBottom: "8px" }}>
                  📌 Pin Specific Recommended Products for &quot;{currentStyle.name}&quot; (up to 4)
                </h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(175px, 1fr))", gap: "8px", maxHeight: "220px", overflowY: "auto" }}>
                  {products
                    .filter((p) => p.isActive !== false)
                    .map((p) => {
                      const pinned = currentStyle.pinnedProductIds || [];
                      const isPinned = pinned.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            const nextPinned = isPinned
                              ? pinned.filter((id) => id !== p.id)
                              : [...pinned, p.id];
                            updateCurrentStyle({ pinnedProductIds: nextPinned });
                          }}
                          style={{
                            padding: "7px 10px",
                            borderRadius: "8px",
                            background: isPinned ? "rgba(0, 229, 255, 0.15)" : "rgba(15, 23, 42, 0.6)",
                            border: isPinned ? "1px solid var(--cyan)" : "1px solid rgba(255, 255, 255, 0.08)",
                            color: "white",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            textAlign: "left",
                          }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={p.imageUrl} alt="" style={{ width: "28px", height: "28px", objectFit: "contain" }} />
                          <span style={{ fontSize: "0.76rem", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {isPinned ? "✓ " : ""}{p.name}
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 6: CUSTOMER REVIEWS
         ===================================================================== */}
      {subTab === "reviews" && (
        <div>
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                ⭐ Customer Reviews Section
              </h3>
              <div style={{ display: "flex", gap: "14px", alignItems: "center" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "white", fontWeight: 700, margin: 0 }}>
                  <input
                    type="checkbox"
                    checked={config.reviews.enabled}
                    onChange={(e) => updateSection("reviews", { enabled: e.target.checked })}
                  />
                  <span>Show Customer Reviews</span>
                </label>
                <button
                  type="button"
                  className="primary-button"
                  style={{ padding: "6px 12px", fontSize: "0.8rem" }}
                  onClick={() => {
                    const newRev: ReviewItemConfig = {
                      id: `rev-${Date.now()}`,
                      author: "New Customer",
                      city: "Cairo, Egypt",
                      date: "October 2026",
                      product: "KZ Castor Bass Edition",
                      rating: 5,
                      headline: "Awesome soundstage and build quality",
                      text: "Fast delivery and authentic KZ packaging. Highly recommended!",
                      verified: true,
                    };
                    updateSection("reviews", { items: [newRev, ...config.reviews.items] });
                  }}
                >
                  + Add Review
                </button>
              </div>
            </div>

            <div className="cms-grid-auto" style={{ marginBottom: "18px" }}>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Kicker
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.reviews.kicker}
                  onChange={(e) => updateSection("reviews", { kicker: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Section Title
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.reviews.title}
                  onChange={(e) => updateSection("reviews", { title: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Overall Score Text
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.reviews.overallRating}
                  onChange={(e) => updateSection("reviews", { overallRating: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Score Subtitle
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.reviews.overallSubtext}
                  onChange={(e) => updateSection("reviews", { overallSubtext: e.target.value })}
                />
              </label>
            </div>

            <div className="cms-grid-cards">
              {config.reviews.items.map((rev, idx) => (
                <div
                  key={rev.id + idx}
                  style={{
                    padding: "14px",
                    borderRadius: "10px",
                    background: "rgba(15, 23, 42, 0.7)",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ color: "var(--cyan)", fontSize: "0.85rem" }}>Review #{idx + 1}</strong>
                    <button
                      type="button"
                      className="copy-mini-btn"
                      style={{ color: "#f87171" }}
                      onClick={() => {
                        const next = config.reviews.items.filter((_, i) => i !== idx);
                        updateSection("reviews", { items: next });
                      }}
                    >
                      Delete
                    </button>
                  </div>

                  <div className="cms-grid-2 cms-grid-2-tight">
                    <input
                      style={inputStyle}
                      value={rev.author}
                      placeholder="Author Name"
                      onChange={(e) => {
                        const next = [...config.reviews.items];
                        next[idx] = { ...rev, author: e.target.value };
                        updateSection("reviews", { items: next });
                      }}
                    />
                    <input
                      style={inputStyle}
                      value={rev.city}
                      placeholder="City"
                      onChange={(e) => {
                        const next = [...config.reviews.items];
                        next[idx] = { ...rev, city: e.target.value };
                        updateSection("reviews", { items: next });
                      }}
                    />
                  </div>

                  <div className="cms-grid-3-trailing cms-grid-2-tight">
                    <input
                      style={inputStyle}
                      value={rev.product}
                      placeholder="Product Name"
                      onChange={(e) => {
                        const next = [...config.reviews.items];
                        next[idx] = { ...rev, product: e.target.value };
                        updateSection("reviews", { items: next });
                      }}
                    />
                    <input
                      style={inputStyle}
                      value={rev.date}
                      placeholder="Date"
                      onChange={(e) => {
                        const next = [...config.reviews.items];
                        next[idx] = { ...rev, date: e.target.value };
                        updateSection("reviews", { items: next });
                      }}
                    />
                    <input
                      type="number"
                      min={1}
                      max={5}
                      style={inputStyle}
                      value={rev.rating}
                      onChange={(e) => {
                        const next = [...config.reviews.items];
                        next[idx] = { ...rev, rating: Number(e.target.value) || 5 };
                        updateSection("reviews", { items: next });
                      }}
                    />
                  </div>

                  <input
                    style={{ ...inputStyle, fontWeight: 700 }}
                    value={rev.headline}
                    placeholder="Review Headline"
                    onChange={(e) => {
                      const next = [...config.reviews.items];
                      next[idx] = { ...rev, headline: e.target.value };
                      updateSection("reviews", { items: next });
                    }}
                  />

                  <textarea
                    rows={3}
                    style={inputStyle}
                    value={rev.text}
                    placeholder="Review Body"
                    onChange={(e) => {
                      const next = [...config.reviews.items];
                      next[idx] = { ...rev, text: e.target.value };
                      updateSection("reviews", { items: next });
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 7: WHY SHOP WITH US (TRUST) & GUIDES / BLOG
         ===================================================================== */}
      {subTab === "trust-blog" && (
        <div>
          {/* Trust Section */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                🛡️ &quot;Why Shop With Us&quot; Trust Pillars
              </h3>
              <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "white", fontWeight: 700, margin: 0 }}>
                  <input
                    type="checkbox"
                    checked={config.trust.enabled}
                    onChange={(e) => updateSection("trust", { enabled: e.target.checked })}
                  />
                  <span>Show Trust Section</span>
                </label>
                <button
                  type="button"
                  className="ghost-button"
                  style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                  onClick={() => {
                    const next: TrustItemConfig[] = [
                      ...config.trust.items,
                      { id: `t-${Date.now()}`, title: "New Trust Pillar", desc: "Describe your store guarantee." },
                    ];
                    updateSection("trust", { items: next });
                  }}
                >
                  + Add Pillar
                </button>
              </div>
            </div>

            <div className="cms-grid-2" style={{ marginBottom: "14px" }}>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Section Kicker
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.trust.kicker}
                  onChange={(e) => updateSection("trust", { kicker: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Section Title
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.trust.title}
                  onChange={(e) => updateSection("trust", { title: e.target.value })}
                />
              </label>
            </div>

            <div className="cms-grid-cards-sm">
              {config.trust.items.map((item, idx) => (
                <div
                  key={item.id + idx}
                  style={{
                    padding: "12px",
                    background: "rgba(15, 23, 42, 0.7)",
                    borderRadius: "8px",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ fontSize: "0.78rem", color: "var(--cyan)", fontWeight: 700 }}>Pillar #{idx + 1}</span>
                    <button
                      type="button"
                      className="copy-mini-btn"
                      style={{ color: "#f87171" }}
                      onClick={() => {
                        const next = config.trust.items.filter((_, i) => i !== idx);
                        updateSection("trust", { items: next });
                      }}
                    >
                      ✕
                    </button>
                  </div>
                  <input
                    style={{ ...inputStyle, fontWeight: 700 }}
                    value={item.title}
                    onChange={(e) => {
                      const next = [...config.trust.items];
                      next[idx] = { ...item, title: e.target.value };
                      updateSection("trust", { items: next });
                    }}
                  />
                  <textarea
                    rows={2}
                    style={inputStyle}
                    value={item.desc}
                    onChange={(e) => {
                      const next = [...config.trust.items];
                      next[idx] = { ...item, desc: e.target.value };
                      updateSection("trust", { items: next });
                    }}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Blog / Audio Guides */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                📚 Guides & Resources (Blog Section)
              </h3>
              <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "white", fontWeight: 700, margin: 0 }}>
                  <input
                    type="checkbox"
                    checked={config.blog.enabled}
                    onChange={(e) => updateSection("blog", { enabled: e.target.checked })}
                  />
                  <span>Show Guides Section</span>
                </label>
                <button
                  type="button"
                  className="ghost-button"
                  style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                  onClick={() => {
                    const next: BlogArticleConfig[] = [
                      ...config.blog.articles,
                      {
                        id: `b-${Date.now()}`,
                        image: "/blog/blog-guitarists.png",
                        tag: "Audio Guide",
                        title: "New Audio Buying Guide",
                        excerpt: "Key tips for selecting your next in-ear monitor setup.",
                        readMoreText: "Read Guide →",
                      },
                    ];
                    updateSection("blog", { articles: next });
                  }}
                >
                  + Add Article
                </button>
              </div>
            </div>

            <div className="cms-grid-3" style={{ marginBottom: "14px" }}>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Kicker
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.blog.kicker}
                  onChange={(e) => updateSection("blog", { kicker: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Title
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.blog.title}
                  onChange={(e) => updateSection("blog", { title: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Subtitle
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.blog.subtitle}
                  onChange={(e) => updateSection("blog", { subtitle: e.target.value })}
                />
              </label>
            </div>

            <div className="cms-grid-cards">
              {config.blog.articles.map((art, idx) => (
                <div
                  key={art.id + idx}
                  style={{
                    padding: "14px",
                    background: "rgba(15, 23, 42, 0.7)",
                    borderRadius: "10px",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: "var(--cyan)", fontSize: "0.8rem", fontWeight: 700 }}>Guide #{idx + 1}</span>
                    <button
                      type="button"
                      className="copy-mini-btn"
                      style={{ color: "#f87171" }}
                      onClick={() => {
                        const next = config.blog.articles.filter((_, i) => i !== idx);
                        updateSection("blog", { articles: next });
                      }}
                    >
                      Delete
                    </button>
                  </div>

                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={art.image} alt="" style={{ width: "48px", height: "48px", objectFit: "cover", borderRadius: "6px" }} />
                    <input
                      style={inputStyle}
                      value={art.image}
                      placeholder="Image URL"
                      onChange={(e) => {
                        const next = [...config.blog.articles];
                        next[idx] = { ...art, image: e.target.value };
                        updateSection("blog", { articles: next });
                      }}
                    />
                    <label className="ghost-button" style={{ padding: "6px 10px", fontSize: "0.75rem", cursor: "pointer", margin: 0 }}>
                      📁
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: "none" }}
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const url = await onCompressImage(f, false);
                          const next = [...config.blog.articles];
                          next[idx] = { ...art, image: url };
                          updateSection("blog", { articles: next });
                        }}
                      />
                    </label>
                  </div>

                  <div className="cms-grid-2 cms-grid-2-tight">
                    <input
                      style={inputStyle}
                      value={art.tag}
                      placeholder="Category Tag"
                      onChange={(e) => {
                        const next = [...config.blog.articles];
                        next[idx] = { ...art, tag: e.target.value };
                        updateSection("blog", { articles: next });
                      }}
                    />
                    <input
                      style={inputStyle}
                      value={art.readMoreText}
                      placeholder="Read Guide →"
                      onChange={(e) => {
                        const next = [...config.blog.articles];
                        next[idx] = { ...art, readMoreText: e.target.value };
                        updateSection("blog", { articles: next });
                      }}
                    />
                  </div>

                  <input
                    style={{ ...inputStyle, fontWeight: 700 }}
                    value={art.title}
                    placeholder="Article Title"
                    onChange={(e) => {
                      const next = [...config.blog.articles];
                      next[idx] = { ...art, title: e.target.value };
                      updateSection("blog", { articles: next });
                    }}
                  />

                  <textarea
                    rows={3}
                    style={inputStyle}
                    value={art.excerpt}
                    placeholder="Article Excerpt"
                    onChange={(e) => {
                      const next = [...config.blog.articles];
                      next[idx] = { ...art, excerpt: e.target.value };
                      updateSection("blog", { articles: next });
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 8: FREQUENTLY ASKED QUESTIONS (FAQ)
         ===================================================================== */}
      {subTab === "faq" && (
        <div>
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "14px" }}>
              <div>
                <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                  ❓ Frequently Asked Questions (FAQ) Manager
                </h3>
                <p className="field-help" style={{ margin: "4px 0 0" }}>
                  Add, edit, reorder, or delete FAQ items. Changes update both the live storefront FAQ section and Google FAQPage structured data automatically.
                </p>
              </div>
              <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "white", fontWeight: 700, margin: 0, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={faqCfg.enabled !== false}
                    onChange={(e) => updateFaq({ enabled: e.target.checked })}
                  />
                  <span>Show FAQ Section</span>
                </label>
                <button
                  type="button"
                  className="ghost-button"
                  style={{ fontSize: "0.78rem", padding: "6px 10px" }}
                  onClick={() => updateFaq(DEFAULT_STOREFRONT_CONFIG.faq!)}
                >
                  ↺ Reset Defaults
                </button>
                <button
                  type="button"
                  className="primary-button"
                  style={{ fontSize: "0.8rem", padding: "7px 14px" }}
                  onClick={() => {
                    const newItem: FaqItemConfig = {
                      id: `faq-${Date.now()}`,
                      question: "New Question?",
                      answer: "Write a clear, helpful answer for your customers here.",
                    };
                    updateFaq({ items: [...faqCfg.items, newItem] });
                  }}
                >
                  + Add Question
                </button>
              </div>
            </div>

            <div className="cms-grid-2" style={{ marginBottom: "12px" }}>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Section Kicker
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={faqCfg.kicker}
                  onChange={(e) => updateFaq({ kicker: e.target.value })}
                  placeholder="Answers & ordering guide"
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Section Heading
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={faqCfg.title}
                  onChange={(e) => updateFaq({ title: e.target.value })}
                  placeholder="Frequently asked questions"
                />
              </label>
            </div>

            <label style={{ fontSize: "0.84rem", color: "#cbd5e1", display: "block", marginBottom: "18px" }}>
              Section Subtitle
              <input
                style={{ ...inputStyle, marginTop: "4px" }}
                value={faqCfg.subtitle}
                onChange={(e) => updateFaq({ subtitle: e.target.value })}
                placeholder="Ordering authentic audio gear in Egypt with Cash on Delivery."
              />
            </label>

            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {faqCfg.items.length === 0 ? (
                <p className="field-help" style={{ margin: 0 }}>
                  No FAQ questions yet. Click &quot;+ Add Question&quot; to add one.
                </p>
              ) : (
                faqCfg.items.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    style={{
                      padding: "14px",
                      background: "rgba(15, 23, 42, 0.72)",
                      borderRadius: "10px",
                      border: "1px solid rgba(0, 229, 255, 0.16)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span style={{ color: "var(--cyan)", fontSize: "0.82rem", fontWeight: 700 }}>
                        FAQ #{idx + 1}
                      </span>
                      <div style={{ display: "flex", gap: "6px" }}>
                        <button
                          type="button"
                          className="copy-mini-btn"
                          disabled={idx === 0}
                          title="Move up"
                          onClick={() => {
                            const next = [...faqCfg.items];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            updateFaq({ items: next });
                          }}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="copy-mini-btn"
                          disabled={idx === faqCfg.items.length - 1}
                          title="Move down"
                          onClick={() => {
                            const next = [...faqCfg.items];
                            [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                            updateFaq({ items: next });
                          }}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="copy-mini-btn"
                          style={{ color: "#f87171" }}
                          onClick={() => {
                            const next = faqCfg.items.filter((_, i) => i !== idx);
                            updateFaq({ items: next });
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    <label style={{ fontSize: "0.8rem", color: "#94a3b8" }}>
                      Question
                      <input
                        style={{ ...inputStyle, marginTop: "4px", fontWeight: 700 }}
                        value={item.question}
                        placeholder="Enter customer question..."
                        onChange={(e) => {
                          const next = [...faqCfg.items];
                          next[idx] = { ...item, question: e.target.value };
                          updateFaq({ items: next });
                        }}
                      />
                    </label>

                    <label style={{ fontSize: "0.8rem", color: "#94a3b8" }}>
                      Answer
                      <textarea
                        rows={3}
                        style={{ ...inputStyle, marginTop: "4px" }}
                        value={item.answer}
                        placeholder="Enter answer..."
                        onChange={(e) => {
                          const next = [...faqCfg.items];
                          next[idx] = { ...item, answer: e.target.value };
                          updateFaq({ items: next });
                        }}
                      />
                    </label>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 9: AUTOMATED WHATSAPP ORDER RECEIPTS (STORE -> CUSTOMER)
         ===================================================================== */}
      {subTab === "whatsapp" && (
        <div>
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "14px" }}>
              <div>
                <h3 style={{ margin: 0, color: "#34d399", fontSize: "1.08rem" }}>
                  💬 Automated WhatsApp Order Receipts (Store → Customer)
                </h3>
                <p className="field-help" style={{ margin: "4px 0 0" }}>
                  When a customer clicks <strong>Place Order Request</strong> in the cart, the server saves their order and automatically sends an official WhatsApp order receipt directly to the customer&apos;s phone number.
                </p>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "white", fontWeight: 700, margin: 0, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={waCfg.enabled !== false}
                  onChange={(e) => updateWhatsAppOrder({ enabled: e.target.checked })}
                />
                <span>Send WhatsApp Receipts Automatically</span>
              </label>
            </div>

            {/* Live Server Provider Status Banner */}
            <div
              style={{
                padding: "12px 14px",
                borderRadius: "10px",
                marginBottom: "16px",
                background:
                  waServerStatus.configured && waServerStatus.healthy
                    ? "rgba(16, 185, 129, 0.12)"
                    : waServerStatus.configured && !waServerStatus.healthy
                      ? "rgba(239, 68, 68, 0.12)"
                      : "rgba(245, 158, 11, 0.1)",
                border:
                  waServerStatus.configured && waServerStatus.healthy
                    ? "1px solid rgba(52, 211, 153, 0.4)"
                    : waServerStatus.configured && !waServerStatus.healthy
                      ? "1px solid rgba(248, 113, 113, 0.45)"
                      : "1px solid rgba(245, 158, 11, 0.38)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "10px",
              }}
            >
              <div>
                <strong
                  style={{
                    color:
                      waServerStatus.configured && waServerStatus.healthy
                        ? "#34d399"
                        : waServerStatus.configured && !waServerStatus.healthy
                          ? "#f87171"
                          : "#fbbf24",
                    fontSize: "0.88rem",
                  }}
                >
                  {waServerStatus.configured && waServerStatus.healthy
                    ? `✓ Connected & Ready: ${waServerStatus.providerLabel}${waServerStatus.sessionStatus ? ` (${waServerStatus.sessionStatus})` : ""}${waServerStatus.accountPhoneMasked ? ` · ${waServerStatus.accountPhoneMasked}` : ""}`
                    : waServerStatus.configured && !waServerStatus.healthy
                      ? `⚠ Gateway Attention Needed: ${waServerStatus.providerLabel}${waServerStatus.sessionStatus ? ` (${waServerStatus.sessionStatus})` : ""}`
                      : `⚠ ${waServerStatus.providerLabel !== "Not configured" && waServerStatus.providerLabel !== "Checking..." ? waServerStatus.providerLabel : "Server WhatsApp Provider Not Configured Yet"}`}
                </strong>
                <p className="field-help" style={{ margin: "4px 0 0" }}>
                  {waServerStatus.detail
                    ? waServerStatus.detail
                    : waServerStatus.configured && waServerStatus.healthy
                      ? "Your server is ready to send automated WhatsApp order receipts to customers upon order submission."
                      : "Add credentials for ONE supported provider in your Vercel Project Environment Variables, then redeploy:"}
                </p>
              </div>
              <button
                type="button"
                className="ghost-button"
                disabled={isCheckingWaStatus}
                onClick={() => void refreshWhatsAppStatus()}
                style={{ fontSize: "0.78rem", padding: "6px 12px" }}
              >
                {isCheckingWaStatus ? "Checking..." : "Recheck Connection"}
              </button>
            </div>

            {!waServerStatus.configured && (
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: "10px",
                  marginBottom: "16px",
                  background: "rgba(5, 7, 13, 0.85)",
                  border: "1px solid rgba(148, 163, 184, 0.2)",
                  fontSize: "0.8rem",
                  color: "#cbd5e1",
                  display: "grid",
                  gap: "8px",
                }}
              >
                <div>
                  <strong style={{ color: "#34d399" }}>Option A — WAHA Self-Hosted ($0/month):</strong>{" "}
                  <code>WAHA_API_URL</code> (HTTPS required), <code>WAHA_API_KEY</code> (required), <code>WAHA_SESSION</code>
                </div>
                <div>
                  <strong style={{ color: "#34d399" }}>Option B — Evolution API Self-Hosted ($0/month):</strong>{" "}
                  <code>EVOLUTION_API_URL</code>, <code>EVOLUTION_API_KEY</code>, <code>EVOLUTION_INSTANCE</code>
                </div>
                <div>
                  <strong style={{ color: "var(--cyan)" }}>Option C — Meta WhatsApp Business Cloud API (Official):</strong>{" "}
                  <code>WHATSAPP_PHONE_NUMBER_ID</code>, <code>WHATSAPP_ACCESS_TOKEN</code> (optional: <code>WHATSAPP_TEMPLATE_NAME</code>, <code>WHATSAPP_TEMPLATE_LANG</code>)
                </div>
                <div>
                  <strong style={{ color: "var(--cyan)" }}>Option D — UltraMsg / Twilio / Custom Webhook:</strong>{" "}
                  <code>ULTRAMSG_INSTANCE_ID</code> + <code>ULTRAMSG_TOKEN</code>, or <code>TWILIO_*</code>, or <code>WHATSAPP_WEBHOOK_URL</code>
                </div>
              </div>
            )}

            <div className="cms-grid-2" style={{ marginBottom: "16px" }}>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Receipt Intro / Greeting Message
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={waCfg.greetingTemplate}
                  onChange={(e) => updateWhatsAppOrder({ greetingTemplate: e.target.value })}
                  placeholder={DEFAULT_WHATSAPP_RECEIPT_GREETING}
                />
                <span className="field-help" style={{ display: "block", marginTop: "6px" }}>
                  Inserted into <code>{"{{greeting}}"}</code> in the WhatsApp receipt sent to the customer.
                </span>
              </label>

              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Store Support WhatsApp Number (Header &amp; Drawer)
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={waCfg.phoneNumber}
                  onChange={(e) => updateWhatsAppOrder({ phoneNumber: e.target.value })}
                  placeholder="201012345678"
                />
                <span className="field-help" style={{ display: "block", marginTop: "6px" }}>
                  Used for the header/drawer WhatsApp support icon.
                </span>
              </label>

              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Payment Method Label
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={waCfg.paymentMethodLabel ?? DEFAULT_WHATSAPP_PAYMENT_METHOD}
                  onChange={(e) => updateWhatsAppOrder({ paymentMethodLabel: e.target.value })}
                  placeholder={DEFAULT_WHATSAPP_PAYMENT_METHOD}
                />
                <span className="field-help" style={{ display: "block", marginTop: "6px" }}>
                  Inserted into <code>{"{{payment_method}}"}</code>.
                </span>
              </label>

              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Receipt Footer / Closing Message
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={waCfg.footerTemplate ?? DEFAULT_WHATSAPP_RECEIPT_FOOTER}
                  onChange={(e) => updateWhatsAppOrder({ footerTemplate: e.target.value })}
                  placeholder={DEFAULT_WHATSAPP_RECEIPT_FOOTER}
                />
                <span className="field-help" style={{ display: "block", marginTop: "6px" }}>
                  Inserted into <code>{"{{footer}}"}</code> at the bottom of the receipt.
                </span>
              </label>
            </div>

            {/* Full Editable Receipt Template */}
            <div
              style={{
                padding: "14px",
                borderRadius: "10px",
                background: "rgba(15, 23, 42, 0.75)",
                border: "1px solid rgba(0, 229, 255, 0.18)",
                marginBottom: "16px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                <strong style={{ color: "white", fontSize: "0.88rem" }}>
                  Full WhatsApp Receipt Template
                </strong>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="ghost-button"
                    style={{ padding: "6px 12px", fontSize: "0.78rem" }}
                    onClick={() => {
                      updateWhatsAppOrder({
                        greetingTemplate: DEFAULT_WHATSAPP_RECEIPT_GREETING,
                        footerTemplate: DEFAULT_WHATSAPP_RECEIPT_FOOTER,
                        paymentMethodLabel: DEFAULT_WHATSAPP_PAYMENT_METHOD,
                        receiptTemplate: DEFAULT_WHATSAPP_RECEIPT_TEMPLATE,
                      });
                      showToast("success", "Receipt template reset to default.");
                    }}
                  >
                    Reset to Default Template
                  </button>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={isSaving}
                    style={{ padding: "6px 14px", fontSize: "0.78rem" }}
                    onClick={() => void onSave(config)}
                  >
                    {isSaving ? "Saving..." : "Save Receipt Template"}
                  </button>
                </div>
              </div>

              <textarea
                rows={12}
                style={{
                  ...inputStyle,
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                  fontSize: "0.82rem",
                  lineHeight: 1.5,
                  resize: "vertical",
                }}
                value={waCfg.receiptTemplate ?? DEFAULT_WHATSAPP_RECEIPT_TEMPLATE}
                onChange={(e) => updateWhatsAppOrder({ receiptTemplate: e.target.value })}
                placeholder={DEFAULT_WHATSAPP_RECEIPT_TEMPLATE}
              />

              <div style={{ marginTop: "10px" }}>
                <span className="field-help" style={{ display: "block", marginBottom: "6px" }}>
                  Click a placeholder to append it to your template:
                </span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {WHATSAPP_RECEIPT_PLACEHOLDERS.map((ph) => (
                    <button
                      key={ph.token}
                      type="button"
                      title={ph.label}
                      onClick={() => {
                        const current = waCfg.receiptTemplate ?? DEFAULT_WHATSAPP_RECEIPT_TEMPLATE;
                        const sep = current && !current.endsWith("\n") && !current.endsWith(" ") ? " " : "";
                        updateWhatsAppOrder({ receiptTemplate: `${current}${sep}${ph.token}` });
                      }}
                      style={{
                        background: "rgba(0, 229, 255, 0.08)",
                        border: "1px solid rgba(0, 229, 255, 0.25)",
                        color: "var(--cyan)",
                        borderRadius: "6px",
                        padding: "3px 8px",
                        fontSize: "0.74rem",
                        cursor: "pointer",
                        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                      }}
                    >
                      {ph.token}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Send Test Receipt Tool */}
            <div
              style={{
                padding: "14px",
                borderRadius: "10px",
                background: "rgba(15, 23, 42, 0.75)",
                border: "1px solid rgba(0, 229, 255, 0.18)",
                marginBottom: "16px",
              }}
            >
              <strong style={{ color: "white", fontSize: "0.86rem", display: "block", marginBottom: "8px" }}>
                Send a Test WhatsApp Receipt
              </strong>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <input
                  style={{ ...inputStyle, flex: "1 1 220px" }}
                  placeholder="Recipient phone (e.g. 01012345678 or 201012345678)"
                  value={waTestPhone}
                  onChange={(e) => setWaTestPhone(e.target.value)}
                />
                <button
                  type="button"
                  className="primary-button"
                  disabled={isSendingWaTest}
                  onClick={() => void handleSendWhatsAppTest()}
                  style={{ padding: "8px 16px", fontSize: "0.82rem" }}
                >
                  {isSendingWaTest ? "Sending..." : "Send Test Receipt"}
                </button>
              </div>
            </div>

            {/* Live Receipt Preview */}
            <div
              style={{
                padding: "14px",
                borderRadius: "10px",
                background: "rgba(5, 7, 13, 0.85)",
                border: "1px solid rgba(52, 211, 153, 0.28)",
              }}
            >
              <strong style={{ color: "#34d399", fontSize: "0.84rem", display: "block", marginBottom: "8px" }}>
                Customer WhatsApp Receipt Preview
              </strong>
              <pre
                style={{
                  margin: 0,
                  whiteSpace: "pre-wrap",
                  fontSize: "0.8rem",
                  lineHeight: 1.55,
                  color: "#cbd5e1",
                  fontFamily: "inherit",
                }}
              >
                {renderWhatsAppReceipt(SAMPLE_WHATSAPP_RECEIPT_ORDER, {
                  storeName: config.header.brandTitle || "NOOVYX",
                  greeting: waCfg.greetingTemplate,
                  footer: waCfg.footerTemplate,
                  paymentMethod: waCfg.paymentMethodLabel,
                  receiptTemplate: waCfg.receiptTemplate,
                })}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 10: SUPPORT STRIP, FINAL CTA & FOOTER
         ===================================================================== */}
      {subTab === "footer" && (
        <div>
          {/* 01-02-03 Support Strip */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                🔢 01-02-03 Support Strip
              </h3>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "white", fontWeight: 700, margin: 0 }}>
                <input
                  type="checkbox"
                  checked={config.supportStrip.enabled}
                  onChange={(e) => updateSection("supportStrip", { enabled: e.target.checked })}
                />
                <span>Show Support Strip</span>
              </label>
            </div>

            <div className="cms-grid-cards-sm">
              {config.supportStrip.items.map((item: SupportStripItemConfig, idx: number) => (
                <div
                  key={item.id + idx}
                  style={{
                    padding: "12px",
                    background: "rgba(15, 23, 42, 0.7)",
                    borderRadius: "8px",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "grid", gridTemplateColumns: "60px 1fr", gap: "8px" }}>
                    <input
                      style={{ ...inputStyle, color: "var(--cyan)", fontWeight: 800 }}
                      value={item.num}
                      onChange={(e) => {
                        const next = [...config.supportStrip.items];
                        next[idx] = { ...item, num: e.target.value };
                        updateSection("supportStrip", { items: next });
                      }}
                    />
                    <input
                      style={{ ...inputStyle, fontWeight: 700 }}
                      value={item.title}
                      onChange={(e) => {
                        const next = [...config.supportStrip.items];
                        next[idx] = { ...item, title: e.target.value };
                        updateSection("supportStrip", { items: next });
                      }}
                    />
                  </div>
                  <textarea
                    rows={2}
                    style={inputStyle}
                    value={item.desc}
                    onChange={(e) => {
                      const next = [...config.supportStrip.items];
                      next[idx] = { ...item, desc: e.target.value };
                      updateSection("supportStrip", { items: next });
                    }}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Final Call To Action */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                🎯 Final Call-To-Action Banner
              </h3>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "white", fontWeight: 700, margin: 0 }}>
                <input
                  type="checkbox"
                  checked={config.finalCta.enabled}
                  onChange={(e) => updateSection("finalCta", { enabled: e.target.checked })}
                />
                <span>Show Final CTA Banner</span>
              </label>
            </div>

            <div className="cms-grid-cta-row">
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Kicker Label
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.finalCta.kicker}
                  onChange={(e) => updateSection("finalCta", { kicker: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Headline Text
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.finalCta.title}
                  onChange={(e) => updateSection("finalCta", { title: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Button Text
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.finalCta.buttonText}
                  onChange={(e) => updateSection("finalCta", { buttonText: e.target.value })}
                />
              </label>
            </div>
          </div>

          {/* Site Footer */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "14px" }}>
              <h3 style={{ margin: 0, color: "var(--cyan)", fontSize: "1.08rem" }}>
                🦶 Site Footer Content
              </h3>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", color: "white", fontWeight: 700, margin: 0, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={config.footer.enabled !== false}
                  onChange={(e) => updateSection("footer", { enabled: e.target.checked })}
                />
                <span>Show Site Footer</span>
              </label>
            </div>
            <div className="cms-grid-brand-row" style={{ marginBottom: "12px" }}>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Brand Mark
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.footer.brandMark}
                  onChange={(e) => updateSection("footer", { brandMark: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Brand Name
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.footer.brandName}
                  onChange={(e) => updateSection("footer", { brandName: e.target.value })}
                />
              </label>
            </div>

            <label style={{ fontSize: "0.84rem", color: "#cbd5e1", display: "block", marginBottom: "12px" }}>
              Footer About / Description
              <textarea
                rows={2}
                style={{ ...inputStyle, marginTop: "4px" }}
                value={config.footer.description}
                onChange={(e) => updateSection("footer", { description: e.target.value })}
              />
            </label>

            <div className="cms-grid-2">
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Copyright Text
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.footer.copyrightText}
                  onChange={(e) => updateSection("footer", { copyrightText: e.target.value })}
                />
              </label>
              <label style={{ fontSize: "0.84rem", color: "#cbd5e1" }}>
                Bottom Disclaimer Text
                <input
                  style={{ ...inputStyle, marginTop: "4px" }}
                  value={config.footer.disclaimerText}
                  onChange={(e) => updateSection("footer", { disclaimerText: e.target.value })}
                />
              </label>
            </div>
          </div>
        </div>
      )}
      {/* Mobile Sticky Save Bar */}
      <div className="cms-mobile-save-bar">
        <button
          type="button"
          className="primary-button wide"
          disabled={isSaving}
          onClick={() => onSave()}
        >
          {isSaving ? "Publishing Changes..." : "Save & Publish All Changes"}
        </button>
      </div>
    </section>
  );
}
