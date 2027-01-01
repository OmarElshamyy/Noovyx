"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { categoryLabelToSlug } from "../../lib/categorySeo";
import type { Product } from "../../types";
import { formatCurrency } from "../../products";
import { DEFAULT_STOREFRONT_CONFIG, type StorefrontConfig } from "../../storefrontConfig";

export type MenuTab = string;

function toCategorySlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function navTabToHref(tabId: string): string {
  const key = toCategorySlug(tabId);
  if (key === "all" || key === "products") return "/products";
  if (key === "gamers" || key === "gaming" || key === "gaming-iems") return "/category/gaming-iems";
  if (key === "collections") return "/collections";
  if (key === "contact") return "/contact";
  if (key === "accessories") return "/category/ear-tips";
  return `/category/${encodeURIComponent(categoryLabelToSlug(tabId))}`;
}

interface SiteHeaderProps {
  cartCount: number;
  activeTab: MenuTab;
  onSelectTab: (tab: MenuTab) => void;
  onOpenCart: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  catalogProducts: Product[];
  onViewProduct: (p: Product) => void;
  headerConfig?: StorefrontConfig["header"];
}

export function SiteHeader({
  cartCount,
  activeTab,
  onSelectTab,
  onOpenCart,
  searchQuery,
  onSearchChange,
  catalogProducts,
  onViewProduct,
  headerConfig = DEFAULT_STOREFRONT_CONFIG.header,
}: SiteHeaderProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [selectedSearchCat] = useState<string>("All");
  const searchContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchFocused(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Lock body scroll and listen for Escape when mobile side drawer is open
  useEffect(() => {
    if (!isMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setIsMenuOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMenuOpen]);

  const searchResults = React.useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase();
    return catalogProducts
      .filter((p) => {
        const matchesCat = selectedSearchCat === "All" || p.category === selectedSearchCat;
        const matchesQuery =
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q);
        return matchesCat && matchesQuery;
      })
      .slice(0, 5);
  }, [catalogProducts, searchQuery, selectedSearchCat]);

  const navLinks = (headerConfig.navLinks || DEFAULT_STOREFRONT_CONFIG.header.navLinks).filter(
    (item) => item.visible !== false,
  );

  const drawerCategories = (
    headerConfig.drawerCategories || DEFAULT_STOREFRONT_CONFIG.header.drawerCategories
  ).filter((item) => item.visible !== false);

  const categoryCounts = React.useMemo(() => {
    const active = catalogProducts.filter((p) => p.isActive !== false);
    const counts: Record<string, number> = {
      all: active.length,
      gamers: active.filter(
        (p) =>
          p.category.toLowerCase() === "iems" ||
          p.name.toLowerCase().includes("gaming") ||
          p.description.toLowerCase().includes("gaming"),
      ).length,
      accessories: active.filter((p) => {
        const slug = toCategorySlug(p.category);
        return slug === "ear-tips" || slug === "cases" || slug === "cables";
      }).length,
    };

    const keys = new Set<string>([
      "iems",
      "wireless",
      "cables",
      "dacs",
      "ear-tips",
      "cases",
      ...drawerCategories.map((item) => item.id),
      ...navLinks.map((item) => item.id),
    ]);

    for (const key of keys) {
      if (key in counts) continue;
      const needle = key.toLowerCase().trim();
      const slugNeedle = toCategorySlug(key);
      counts[key] = active.filter(
        (p) =>
          p.category.toLowerCase() === needle ||
          toCategorySlug(p.category) === slugNeedle ||
          p.name.toLowerCase().includes(needle),
      ).length;
    }

    return counts;
  }, [catalogProducts, drawerCategories, navLinks]);

  const cleanWa = (headerConfig.whatsappNumber || "201000000000").replace(/[^0-9]/g, "");

  const brandTapCountRef = useRef(0);
  const brandTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const brandHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (brandTapTimerRef.current) clearTimeout(brandTapTimerRef.current);
      if (brandHoldTimerRef.current) clearTimeout(brandHoldTimerRef.current);
    };
  }, []);

  function triggerMobileAdminGate() {
    setIsMenuOpen(false);
    window.dispatchEvent(new CustomEvent("noovyx:open-admin-gate"));
  }

  function handleBrandSecretTap(e: React.MouseEvent) {
    brandTapCountRef.current += 1;
    if (brandTapTimerRef.current) clearTimeout(brandTapTimerRef.current);
    if (brandTapCountRef.current >= 5) {
      e.preventDefault();
      e.stopPropagation();
      brandTapCountRef.current = 0;
      triggerMobileAdminGate();
      return;
    }
    brandTapTimerRef.current = setTimeout(() => {
      brandTapCountRef.current = 0;
    }, 2500);
  }

  function handleBrandHoldStart() {
    if (brandHoldTimerRef.current) clearTimeout(brandHoldTimerRef.current);
    brandHoldTimerRef.current = setTimeout(() => {
      brandTapCountRef.current = 0;
      triggerMobileAdminGate();
    }, 1200);
  }

  function handleBrandHoldEnd() {
    if (brandHoldTimerRef.current) {
      clearTimeout(brandHoldTimerRef.current);
      brandHoldTimerRef.current = null;
    }
  }

  function jumpToSection(sectionId: string) {
    setIsMenuOpen(false);
    setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth" });
    }, 80);
  }

  const showSearch = headerConfig.showSearch !== false;

  return (
    <>
      <header className="kz-header-wrapper">
        <div className="kz-header-main">
          <div className="kz-header-container">
            <button
              className={`kz-mobile-menu-btn ${isMenuOpen ? "open" : ""}`}
              type="button"
              onClick={() => setIsMenuOpen((prev) => !prev)}
              aria-label="Toggle Navigation Menu"
              aria-expanded={isMenuOpen}
            >
              <span className="kz-hamburger-icon">
                <span />
                <span />
                <span />
              </span>
            </button>

            <Link
              className="kz-brand"
              href="/"
              aria-label="Noovyx Home"
              onClick={handleBrandSecretTap}
              onTouchStart={handleBrandHoldStart}
              onTouchEnd={handleBrandHoldEnd}
              onTouchMove={handleBrandHoldEnd}
              onTouchCancel={handleBrandHoldEnd}
            >
              <div className="kz-brand-icon">{headerConfig.brandMark || "NX"}</div>
              <div className="kz-brand-text">
                <span className="kz-brand-title">{headerConfig.brandTitle || "NOOVYX"}</span>
                <span className="kz-brand-sub">{headerConfig.brandSub || "PRO AUDIO // EGYPT"}</span>
              </div>
            </Link>

            <nav className="kz-desktop-nav" aria-label="Primary Navigation">
              {navLinks.map((item) => {
                const isActive = activeTab === item.id;
                const href = navTabToHref(item.id);
                const isDedicatedPage = href === "/collections" || href === "/contact";
                return (
                  <Link
                    key={item.id}
                    href={href}
                    className={`kz-nav-link ${isActive ? "active" : ""}`}
                    onClick={(e) => {
                      if (
                        !isDedicatedPage &&
                        typeof window !== "undefined" &&
                        window.location.pathname === "/" &&
                        !e.metaKey &&
                        !e.ctrlKey &&
                        !e.shiftKey &&
                        e.button === 0
                      ) {
                        e.preventDefault();
                        onSelectTab(item.id);
                      }
                    }}
                  >
                    <span>{item.label}</span>
                    {isActive && <span className="kz-nav-active-pill" />}
                  </Link>
                );
              })}
              {!navLinks.some(
                (item) =>
                  navTabToHref(item.id) === "/collections" ||
                  item.label.trim().toLowerCase() === "collections",
              ) && (
                <Link href="/collections" className="kz-nav-link">
                  <span>Collections</span>
                </Link>
              )}
              {!navLinks.some(
                (item) =>
                  navTabToHref(item.id) === "/contact" ||
                  item.label.trim().toLowerCase() === "contact",
              ) && (
                <Link href="/contact" className="kz-nav-link">
                  <span>Contact</span>
                </Link>
              )}
            </nav>

            <div className="kz-header-right">
              {showSearch && (
                <div className="kz-search-wrapper" ref={searchContainerRef}>
                <div className="kz-search-bar">
                  <span className="kz-search-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                  </span>

                  <input
                    type="text"
                    className="kz-search-input"
                    placeholder={headerConfig.searchPlaceholder || "Search audio gear..."}
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    onFocus={() => setIsSearchFocused(true)}
                    aria-label="Search audio products"
                  />

                  {searchQuery ? (
                    <button
                      type="button"
                      className="kz-search-clear-btn"
                      onClick={() => onSearchChange("")}
                      aria-label="Clear search"
                    >
                      ×
                    </button>
                  ) : null}
                </div>

                {isSearchFocused && searchQuery.trim().length > 0 && (
                  <div className="kz-search-dropdown" role="region" aria-label="Search Suggestions">
                    <div className="kz-search-dropdown-header">
                      <span>Matching products ({searchResults.length})</span>
                      <button type="button" onClick={() => setIsSearchFocused(false)}>
                        Close
                      </button>
                    </div>

                    {searchResults.length > 0 ? (
                      <div className="kz-search-results-list">
                        {searchResults.map((product) => (
                          <div
                            key={product.id}
                            className="kz-search-result-item"
                            onClick={() => {
                              onViewProduct(product);
                              setIsSearchFocused(false);
                            }}
                            role="button"
                            tabIndex={0}
                          >
                            <div className="kz-search-result-img">
                              <img
                                src={product.imageUrl || product.imageUrls?.[0] || ""}
                                alt={product.name}
                                loading="lazy"
                                decoding="async"
                              />
                            </div>
                            <div className="kz-search-result-info">
                              <span className="kz-search-result-cat">{product.category}</span>
                              <span className="kz-search-result-title">{product.name}</span>
                              <span className="kz-search-result-price">{formatCurrency(product.price)}</span>
                            </div>
                            <span className="kz-search-result-arrow">→</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="kz-search-no-results">
                        <p>No products found matching &quot;{searchQuery}&quot;</p>
                        <span className="kz-search-no-sub">Try searching for &quot;Castor&quot;, &quot;ZS10&quot;, &quot;Wireless&quot; or &quot;Cable&quot;</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
              )}

              {showSearch && (
                <button
                  className="kz-mobile-search-btn"
                  type="button"
                  onClick={() => setIsMobileSearchOpen((prev) => !prev)}
                  aria-label="Toggle mobile search"
                  aria-expanded={isMobileSearchOpen}
                >
                  <svg viewBox="0 0 24 24" width="17" height="17" stroke="currentColor" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                </button>
              )}

              <button
                className="kz-action-btn kz-cart-trigger"
                type="button"
                onClick={onOpenCart}
                aria-label={`Open shopping cart, ${cartCount} items`}
              >
                <svg className="kz-action-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <path d="M16 10a4 4 0 0 1-8 0" />
                </svg>
                <span className="kz-action-label hidden-mobile">Cart</span>
                <span className="kz-action-badge kz-cart-badge">{cartCount}</span>
              </button>
            </div>
          </div>
        </div>

        {showSearch && isMobileSearchOpen && (
          <div className="kz-mobile-search-bar">
            <div className="kz-mobile-search-inner">
              <input
                type="search"
                className="kz-mobile-search-input"
                placeholder={headerConfig.searchPlaceholder || "Search audio gear..."}
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                autoFocus
              />
              {searchQuery && (
                <button
                  type="button"
                  className="kz-search-clear-btn"
                  onClick={() => onSearchChange("")}
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
              <button
                type="button"
                className="kz-mobile-search-close"
                onClick={() => setIsMobileSearchOpen(false)}
              >
                Done
              </button>
            </div>
            {searchQuery.trim().length > 0 && (
              <div className="kz-mobile-search-results">
                {searchResults.length > 0 ? (
                  searchResults.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      className="kz-search-result-item"
                      onClick={() => {
                        onViewProduct(product);
                        setIsMobileSearchOpen(false);
                      }}
                    >
                      <div className="kz-search-result-img">
                        <img src={product.imageUrl || product.imageUrls?.[0] || ""} alt={product.name} loading="lazy" />
                      </div>
                      <div className="kz-search-result-info">
                        <span className="kz-search-result-cat">{product.category}</span>
                        <span className="kz-search-result-title">{product.name}</span>
                        <span className="kz-search-result-price">{formatCurrency(product.price)}</span>
                      </div>
                      <span className="kz-search-result-arrow">→</span>
                    </button>
                  ))
                ) : (
                  <div className="kz-search-no-results">
                    <p>No products found matching &quot;{searchQuery}&quot;</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      {/* Rendered outside <header> so backdrop-filter on the sticky header never clips position:fixed! */}
      {isMenuOpen && (
        <div
          className="kz-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Category Navigation"
          onClick={() => setIsMenuOpen(false)}
        >
          <aside className="kz-drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="kz-drawer-header">
              <div
                className="kz-brand"
                onClick={handleBrandSecretTap}
                onTouchStart={handleBrandHoldStart}
                onTouchEnd={handleBrandHoldEnd}
                onTouchMove={handleBrandHoldEnd}
                onTouchCancel={handleBrandHoldEnd}
              >
                <span className="kz-brand-icon">{headerConfig.brandMark || "NX"}</span>
                <div className="kz-brand-text">
                  <span className="kz-brand-title">{headerConfig.brandTitle || "NOOVYX"}</span>
                  <span className="kz-drawer-subtitle">{headerConfig.brandSub || "Pro Audio · Egypt"}</span>
                </div>
              </div>
              <button
                type="button"
                className="kz-drawer-close"
                onClick={() => setIsMenuOpen(false)}
                aria-label="Close menu"
              >
                ✕
              </button>
            </div>

            <div className="kz-drawer-content">
              {/* Embedded Quick Search inside Drawer */}
              <div className="kz-drawer-search-box">
                <div className="kz-drawer-search-input-wrap">
                  <svg viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" fill="none" strokeWidth="2.2">
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <input
                    type="search"
                    placeholder={headerConfig.searchPlaceholder || "Search IEMs, DACs, cables..."}
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    aria-label="Search products in menu"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      className="kz-search-clear-btn"
                      onClick={() => onSearchChange("")}
                      aria-label="Clear search"
                    >
                      ×
                    </button>
                  )}
                </div>
                {searchQuery.trim().length > 0 && (
                  <div className="kz-drawer-search-results">
                    {searchResults.length > 0 ? (
                      searchResults.map((product) => (
                        <button
                          key={product.id}
                          type="button"
                          className="kz-search-result-item"
                          onClick={() => {
                            onViewProduct(product);
                            setIsMenuOpen(false);
                          }}
                        >
                          <div className="kz-search-result-img">
                            <img src={product.imageUrl || product.imageUrls?.[0] || ""} alt={product.name} loading="lazy" />
                          </div>
                          <div className="kz-search-result-info">
                            <span className="kz-search-result-cat">{product.category}</span>
                            <span className="kz-search-result-title">{product.name}</span>
                            <span className="kz-search-result-price">{formatCurrency(product.price)}</span>
                          </div>
                          <span className="kz-search-result-arrow">→</span>
                        </button>
                      ))
                    ) : (
                      <div className="kz-search-no-results">
                        <p>No matches for &quot;{searchQuery}&quot;</p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Shop by Category List */}
              <div className="kz-drawer-group">
                <span className="kz-drawer-group-title">Shop by category</span>
                <ul className="kz-drawer-links">
                  {drawerCategories.map((item) => {
                    const isCurrent = activeTab === item.id;
                    const count = categoryCounts[item.id] ?? 0;
                    return (
                      <li key={item.id + item.label}>
                        <button
                          type="button"
                          className={`kz-drawer-cat-btn ${isCurrent ? "active" : ""}`}
                          onClick={() => {
                            onSelectTab(item.id);
                            setIsMenuOpen(false);
                          }}
                        >
                          <div className="kz-drawer-cat-thumb-wrap">
                            <img
                              src={item.image}
                              alt=""
                              className="kz-dropdown-thumb"
                              loading="lazy"
                              decoding="async"
                            />
                          </div>
                          <div className="kz-drawer-cat-info">
                            <span className="kz-drawer-cat-label">{item.label}</span>
                            <span className="kz-drawer-cat-count">{count} products</span>
                          </div>
                          <span className="kz-drawer-arrow">→</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Quick Store Sections */}
              <div className="kz-drawer-group">
                <span className="kz-drawer-group-title">Quick navigation</span>
                <div className="kz-drawer-quick-grid">
                  <button type="button" onClick={() => jumpToSection("bestsellers")}>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                    <span>Best sellers</span>
                  </button>
                  <button type="button" onClick={() => jumpToSection("sound-finder")}>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>
                    <span>Sound finder</span>
                  </button>
                  <button type="button" onClick={() => jumpToSection("new-releases")}>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                    <span>New releases</span>
                  </button>
                  <button type="button" onClick={() => jumpToSection("catalog")}>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
                    <span>Full catalog</span>
                  </button>
                </div>
              </div>

              {/* Drawer Footer */}
              <div className="kz-drawer-footer">
                <button
                  type="button"
                  className="kz-drawer-cart-cta"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onOpenCart();
                  }}
                >
                  <span>View shopping cart</span>
                  <span className="kz-drawer-cart-badge">{cartCount} items</span>
                </button>
                <p className="kz-drawer-tagline">{headerConfig.drawerTagline}</p>
                <a
                  href={`https://wa.me/${cleanWa}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="kz-drawer-wa"
                >
                  <span>WhatsApp support & order help</span>
                  <span>→</span>
                </a>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
