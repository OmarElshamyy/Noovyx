"use client";

import React from "react";
import { DEFAULT_STOREFRONT_CONFIG, type StorefrontConfig } from "../../storefrontConfig";

export const STOREFRONT_FAQS = DEFAULT_STOREFRONT_CONFIG.faq!.items;

export function FaqSection({
  faqConfig = DEFAULT_STOREFRONT_CONFIG.faq,
}: {
  faqConfig?: StorefrontConfig["faq"];
}) {
  const cfg = faqConfig || DEFAULT_STOREFRONT_CONFIG.faq!;
  const visibleItems = (cfg.items || []).filter(
    (item) => item.question.trim().length > 0 && item.answer.trim().length > 0,
  );

  if (cfg.enabled === false || visibleItems.length === 0) {
    return null;
  }

  return (
    <section className="section faq-section" id="faq" aria-label="Frequently Asked Questions">
      <div className="kz-section-container">
        <div className="section-heading">
          {cfg.kicker ? <p className="category-label">{cfg.kicker}</p> : null}
          <h2>{cfg.title || "Frequently asked questions"}</h2>
          {cfg.subtitle ? <p className="section-sub">{cfg.subtitle}</p> : null}
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: "16px",
            marginTop: "24px",
          }}
        >
          {visibleItems.map((item, idx) => (
            <article
              key={item.id || idx}
              style={{
                background: "rgba(16, 25, 43, 0.72)",
                border: "1px solid rgba(0, 229, 255, 0.18)",
                borderRadius: "8px",
                padding: "20px 22px",
              }}
            >
              <h3 style={{ fontSize: "1.02rem", fontWeight: 700, color: "#f4f8ff", marginBottom: "10px" }}>
                {item.question}
              </h3>
              <p
                style={{
                  fontSize: "0.92rem",
                  color: "#9fb0cf",
                  lineHeight: 1.6,
                  margin: 0,
                  whiteSpace: "pre-line",
                }}
              >
                {item.answer}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
