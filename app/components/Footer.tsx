"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { categoryLabelToSlug } from "../../lib/categorySeo";
import { DEFAULT_STOREFRONT_CONFIG, type StorefrontConfig } from "../../storefrontConfig";

export function Footer({
  footerConfig = DEFAULT_STOREFRONT_CONFIG.footer,
  categories,
  onSelectCategory,
}: {
  footerConfig?: StorefrontConfig["footer"];
  categories?: StorefrontConfig["catalogSection"]["categories"];
  onSelectCategory?: (filterValue: string) => void;
}) {
  const currentYear = new Date().getFullYear();
  const [isGateOpen, setIsGateOpen] = useState(false);
  const [accessKey, setAccessKey] = useState("");
  const [gateError, setGateError] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function openSecurityGate() {
    setGateError("");
    setAccessKey("");
    setIsGateOpen(true);
  }

  // Hidden triggers:
  // - Desktop keyboard shortcut: Ctrl + Shift + K (or Ctrl + Alt + A)
  // - Mobile / global custom event from Header or Drawer logo (long-press or 5-tap)
  // - Bookmarkable stealth URL hash: /#gate
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (
        (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "k") ||
        (e.ctrlKey && e.altKey && e.key.toLowerCase() === "a")
      ) {
        e.preventDefault();
        openSecurityGate();
      } else if (e.key === "Escape" && isGateOpen) {
        setIsGateOpen(false);
      }
    }

    function handleCustomOpen() {
      openSecurityGate();
    }

    function checkGateHash() {
      if (window.location.hash.toLowerCase() === "#gate") {
        openSecurityGate();
        window.history.replaceState(
          window.history.state,
          "",
          `${window.location.pathname}${window.location.search}`,
        );
      }
    }

    checkGateHash();
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("noovyx:open-admin-gate", handleCustomOpen);
    window.addEventListener("hashchange", checkGateHash);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("noovyx:open-admin-gate", handleCustomOpen);
      window.removeEventListener("hashchange", checkGateHash);
    };
  }, [isGateOpen]);

  useEffect(() => {
    if (isGateOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isGateOpen]);

  function handleSecretBrandTap() {
    tapCountRef.current += 1;
    if (tapTimerRef.current) {
      clearTimeout(tapTimerRef.current);
    }
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      setGateError("");
      setAccessKey("");
      setIsGateOpen(true);
      return;
    }
    tapTimerRef.current = setTimeout(() => {
      tapCountRef.current = 0;
    }, 1800);
  }

  async function handleUnlockGate(e: React.FormEvent) {
    e.preventDefault();
    if (!accessKey.trim() || isVerifying) return;
    setIsVerifying(true);
    setGateError("");

    try {
      const res = await fetch("/api/admin-gate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessKey: accessKey.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        redirectTo?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setGateError(data.error || "Access denied.");
        setIsVerifying(false);
        return;
      }

      setAccessKey("");
      setIsGateOpen(false);
      window.location.href = data.redirectTo || "/admin";
    } catch {
      setGateError("Network error while verifying key.");
      setIsVerifying(false);
    }
  }

  const showFooter = footerConfig.enabled !== false;
  const footerCategories = (
    categories && categories.length > 0
      ? categories
      : DEFAULT_STOREFRONT_CONFIG.catalogSection.categories
  ).filter((cat) => cat.visible !== false && cat.filterValue.toLowerCase() !== "all");

  return (
    <>
      {showFooter && (
        <footer className="site-footer" aria-label="Site footer">
      <div className="footer-inner">
        <div className="footer-brand-col">
          <div className="footer-brand">
            <span
              className="brand-mark"
              onClick={handleSecretBrandTap}
              style={{ userSelect: "none", cursor: "default" }}
            >
              {footerConfig.brandMark || "NX"}
            </span>
            <span>{footerConfig.brandName || "NOOVYX"}</span>
          </div>
          <p className="footer-brand-desc">{footerConfig.description}</p>
        </div>
        <div className="footer-links-col">
          <h4>Shop</h4>
          <ul>
            <li><Link href="/#bestsellers">Best Sellers</Link></li>
            <li><Link href="/#catalog">All Products</Link></li>
            <li><Link href="/category/gaming-iems">Gaming IEMs</Link></li>
            <li><Link href="/#sound-finder">Find Ideal Earphones</Link></li>
          </ul>
        </div>
        <div className="footer-links-col">
          <h4>Categories</h4>
          <ul>
            {footerCategories.map((cat) => (
              <li key={cat.id || cat.label}>
                <Link
                  href={`/category/${encodeURIComponent(categoryLabelToSlug(cat.filterValue))}`}
                  onClick={(e) => {
                    if (
                      onSelectCategory &&
                      typeof window !== "undefined" &&
                      window.location.pathname === "/" &&
                      !e.metaKey &&
                      !e.ctrlKey &&
                      !e.shiftKey &&
                      e.button === 0
                    ) {
                      e.preventDefault();
                      onSelectCategory(cat.filterValue);
                    }
                  }}
                >
                  {cat.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="footer-links-col">
          <h4>Information</h4>
          <ul>
            <li><Link href="/#guides">Audio Guides</Link></li>
            <li><Link href="/#faq">FAQ</Link></li>
            <li><Link href="/#catalog">How to Order</Link></li>
            <li><Link href="/#catalog">Cash on Delivery</Link></li>
          </ul>
        </div>
      </div>
      <div className="footer-bottom">
        <p>© {currentYear} {footerConfig.copyrightText}</p>
        <p className="footer-disclaimer">{footerConfig.disclaimerText}</p>
      </div>
        </footer>
      )}

      {isGateOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Operator Security Gate"
          onClick={() => setIsGateOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(3, 6, 14, 0.85)",
            backdropFilter: "blur(8px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleUnlockGate}
            style={{
              width: "100%",
              maxWidth: "380px",
              background: "#0a101e",
              border: "1px solid rgba(0, 229, 255, 0.28)",
              borderRadius: "14px",
              padding: "24px",
              boxShadow: "0 20px 50px rgba(0, 0, 0, 0.7)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
              <span style={{ fontSize: "0.72rem", letterSpacing: "0.12em", color: "#00e5ff", fontWeight: 700 }}>
                OPERATOR SECURITY GATE
              </span>
              <button
                type="button"
                onClick={() => setIsGateOpen(false)}
                aria-label="Close"
                style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "1.1rem" }}
              >
                ✕
              </button>
            </div>
            <p style={{ fontSize: "0.84rem", color: "#94a3b8", marginBottom: "14px" }}>
              Enter your server access passkey to unlock the command portal session.
            </p>
            <input
              ref={inputRef}
              type="password"
              autoComplete="off"
              placeholder="Enter ADMIN_ACCESS_KEY..."
              value={accessKey}
              onChange={(e) => setAccessKey(e.target.value)}
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: "8px",
                background: "#05070d",
                border: "1px solid rgba(148, 163, 184, 0.25)",
                color: "#f8fafc",
                fontSize: "16px",
                marginBottom: "10px",
              }}
              required
            />
            {gateError && (
              <p style={{ color: "#f87171", fontSize: "0.8rem", marginBottom: "10px" }}>
                ⚠ {gateError}
              </p>
            )}
            <button
              type="submit"
              className="primary-button wide"
              disabled={isVerifying}
              style={{ width: "100%", justifyContent: "center" }}
            >
              {isVerifying ? "Verifying..." : "Unlock Command Portal"}
            </button>
          </form>
        </div>
      )}
    </>
  );
}
