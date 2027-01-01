"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Product } from "../../types";

interface GscConfigStatus {
  configured: boolean;
  serviceAccountEmail: string | null;
  siteUrl: string | null;
  indexNowConfigured: boolean;
  missingEnvVars: string[];
}

interface GscSitemapContent {
  type?: string;
  submitted?: string;
  indexed?: string;
}

interface GscSitemapEntry {
  path: string;
  lastSubmitted?: string;
  lastDownloaded?: string;
  isPending?: boolean;
  warnings?: string;
  errors?: string;
  contents?: GscSitemapContent[];
}

interface GscAnalyticsRow {
  keys: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

interface GscAnalyticsResult {
  rows: GscAnalyticsRow[];
  startDate: string;
  endDate: string;
  siteUrl: string;
}

interface GscDashboardPayload {
  configStatus: GscConfigStatus;
  sitemaps: GscSitemapEntry[];
  topQueries: GscAnalyticsResult | null;
  topPages: GscAnalyticsResult | null;
  totals: {
    clicks: number;
    impressions: number;
    ctr: number;
    avgPosition: number;
  };
  errors: string[];
}

interface UrlInspectionResult {
  inspectionUrl: string;
  siteUrl: string;
  verdict: string;
  coverageState: string;
  indexingState: string;
  robotsTxtState: string;
  pageFetchState: string;
  lastCrawlTime: string | null;
  googleCanonical: string | null;
  userCanonical: string | null;
  crawledAs: string | null;
}

const SITE_ORIGIN = "https://noovyx.com";

function formatTimestamp(raw?: string | null): string {
  if (!raw) return "—";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleString("en-EG", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function getVerdictColor(verdict: string): string {
  const v = verdict.toUpperCase();
  if (v === "PASS") return "#22c55e";
  if (v === "PARTIAL" || v === "NEUTRAL") return "#f59e0b";
  if (v === "FAIL") return "#ef4444";
  return "#94a3b8";
}

export function AdminGscPanel({
  products,
  showToast,
}: {
  products: Product[];
  showToast: (type: "success" | "error", text: string) => void;
}) {
  const [data, setData] = useState<GscDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [selectedUrl, setSelectedUrl] = useState(`${SITE_ORIGIN}/`);
  const [customUrl, setCustomUrl] = useState("");
  const [inspection, setInspection] = useState<UrlInspectionResult | null>(null);
  const [syncSummary, setSyncSummary] = useState<string | null>(null);

  const inspectableOptions = useMemo(() => {
    const hubs = [
      { label: "Homepage (/)", url: `${SITE_ORIGIN}/` },
      { label: "Products (/products)", url: `${SITE_ORIGIN}/products` },
      { label: "Collections (/collections)", url: `${SITE_ORIGIN}/collections` },
      { label: "Contact (/contact)", url: `${SITE_ORIGIN}/contact` },
      { label: "IEMs (/category/iems)", url: `${SITE_ORIGIN}/category/iems` },
      { label: "Gaming IEMs (/category/gaming-iems)", url: `${SITE_ORIGIN}/category/gaming-iems` },
    ];
    const prodOptions = products
      .filter((p) => p.isActive !== false)
      .map((p) => ({
        label: `Product: ${p.name}`,
        url: `${SITE_ORIGIN}/products/${encodeURIComponent(p.slug || p.id)}`,
      }));
    return [...hubs, ...prodOptions];
  }, [products]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/gsc", { cache: "no-store" });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        showToast("error", err.error || "Failed to load Google Search Console status.");
        return;
      }
      const payload = (await res.json()) as GscDashboardPayload;
      setData(payload);
    } catch {
      showToast("error", "Network error loading Google Search Console data.");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function handleSyncNow() {
    setSyncing(true);
    setSyncSummary(null);
    try {
      const res = await fetch("/api/admin/gsc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync-sitemap" }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        searchSync?: {
          gsc?: { status?: string; error?: string };
          indexNow?: { status?: string; urlCount?: number; error?: string };
        };
      };
      if (!res.ok) {
        showToast("error", json.error || "Failed to trigger sitemap sync.");
        return;
      }

      const gscStatus = json.searchSync?.gsc?.status || "unknown";
      const inStatus = json.searchSync?.indexNow?.status || "unknown";
      const inCount = json.searchSync?.indexNow?.urlCount ?? 0;

      const summary = `GSC sitemap: ${gscStatus}${
        json.searchSync?.gsc?.error ? ` (${json.searchSync.gsc.error})` : ""
      } · IndexNow: ${inStatus}${inStatus === "submitted" ? ` (${inCount} URLs)` : ""}${
        json.searchSync?.indexNow?.error ? ` (${json.searchSync.indexNow.error})` : ""
      }`;
      setSyncSummary(summary);

      if (json.ok) {
        showToast("success", "Search engines notified with latest sitemap and URLs.");
        void loadDashboard();
      } else {
        showToast("error", summary);
      }
    } catch {
      showToast("error", "Network error while syncing sitemap.");
    } finally {
      setSyncing(false);
    }
  }

  async function handleInspectUrl() {
    const targetUrl = (customUrl.trim() || selectedUrl).trim();
    if (!targetUrl.startsWith(SITE_ORIGIN)) {
      showToast("error", `Enter a URL starting with ${SITE_ORIGIN}.`);
      return;
    }

    setInspecting(true);
    try {
      const res = await fetch("/api/admin/gsc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "inspect-url", url: targetUrl }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        inspection?: UrlInspectionResult;
      };
      if (!res.ok || !json.inspection) {
        showToast("error", json.error || "Google URL Inspection failed.");
        return;
      }
      setInspection(json.inspection);
      showToast("success", `Inspected ${targetUrl}`);
    } catch {
      showToast("error", "Network error inspecting URL.");
    } finally {
      setInspecting(false);
    }
  }

  const cardStyle: React.CSSProperties = {
    background: "#0a101e",
    border: "1px solid rgba(0, 229, 255, 0.16)",
    borderRadius: "10px",
    padding: "20px",
  };

  const buttonStyle: React.CSSProperties = {
    background: "#00e5ff",
    color: "#05070d",
    border: "none",
    borderRadius: "8px",
    padding: "9px 16px",
    fontWeight: 700,
    fontSize: "0.86rem",
    cursor: "pointer",
  };

  const ghostButtonStyle: React.CSSProperties = {
    background: "transparent",
    color: "#f4f8ff",
    border: "1px solid rgba(148, 163, 184, 0.3)",
    borderRadius: "8px",
    padding: "9px 14px",
    fontWeight: 600,
    fontSize: "0.86rem",
    cursor: "pointer",
  };

  return (
    <section
      aria-label="SEO & Google Search Console Automation"
      style={{ display: "grid", gap: "18px", padding: "4px 0 32px" }}
    >
      {/* Header / Status Bar */}
      <div
        style={{
          ...cardStyle,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "14px",
        }}
      >
        <div>
          <p
            style={{
              margin: "0 0 6px",
              fontSize: "0.72rem",
              letterSpacing: "0.14em",
              color: "#00e5ff",
              fontWeight: 700,
              textTransform: "uppercase",
            }}
          >
            Search Engine Automation
          </p>
          <h2 style={{ margin: "0 0 8px", fontSize: "1.35rem", color: "#f4f8ff" }}>
            Google Search Console &amp; IndexNow
          </h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
            <span
              style={{
                fontSize: "0.78rem",
                fontWeight: 700,
                padding: "3px 10px",
                borderRadius: "999px",
                background: data?.configStatus.configured
                  ? "rgba(34, 197, 94, 0.14)"
                  : "rgba(245, 158, 11, 0.14)",
                color: data?.configStatus.configured ? "#4ade80" : "#fbbf24",
                border: data?.configStatus.configured
                  ? "1px solid rgba(34, 197, 94, 0.35)"
                  : "1px solid rgba(245, 158, 11, 0.35)",
              }}
            >
              Google Search Console: {data?.configStatus.configured ? "Connected" : "Setup Required"}
            </span>
            <span
              style={{
                fontSize: "0.78rem",
                fontWeight: 700,
                padding: "3px 10px",
                borderRadius: "999px",
                background: data?.configStatus.indexNowConfigured
                  ? "rgba(0, 229, 255, 0.12)"
                  : "rgba(148, 163, 184, 0.12)",
                color: data?.configStatus.indexNowConfigured ? "#00e5ff" : "#94a3b8",
                border: data?.configStatus.indexNowConfigured
                  ? "1px solid rgba(0, 229, 255, 0.35)"
                  : "1px solid rgba(148, 163, 184, 0.25)",
              }}
            >
              IndexNow: {data?.configStatus.indexNowConfigured ? "Active" : "Optional"}
            </span>
            {data?.configStatus.siteUrl && (
              <span style={{ fontSize: "0.8rem", color: "#94a3b8" }}>
                Property: <strong style={{ color: "#f4f8ff" }}>{data.configStatus.siteUrl}</strong>
              </span>
            )}
          </div>
          {syncSummary && (
            <p style={{ margin: "10px 0 0", fontSize: "0.82rem", color: "#94a3b8" }}>
              {syncSummary}
            </p>
          )}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
          <button
            type="button"
            style={ghostButtonStyle}
            onClick={() => void loadDashboard()}
            disabled={loading}
          >
            {loading ? "Refreshing..." : "Refresh Data"}
          </button>
          <button
            type="button"
            style={buttonStyle}
            onClick={() => void handleSyncNow()}
            disabled={syncing}
          >
            {syncing ? "Syncing..." : "Sync Sitemap & IndexNow Now"}
          </button>
        </div>
      </div>

      {data?.errors && data.errors.length > 0 && (
        <div
          style={{
            ...cardStyle,
            borderColor: "rgba(239, 68, 68, 0.45)",
            background: "rgba(127, 29, 29, 0.18)",
          }}
        >
          <strong style={{ color: "#fca5a5", fontSize: "0.88rem" }}>API Warnings</strong>
          <ul style={{ margin: "8px 0 0", paddingLeft: "18px", color: "#fecaca", fontSize: "0.84rem" }}>
            {data.errors.map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {!loading && !data?.configStatus.configured && (
        <div style={cardStyle}>
          <h3 style={{ margin: "0 0 10px", fontSize: "1.08rem", color: "#f4f8ff" }}>
            Connect Google Search Console (One-Time Setup)
          </h3>
          <p style={{ margin: "0 0 14px", color: "#94a3b8", fontSize: "0.9rem", lineHeight: 1.6 }}>
            Once connected, every product add/edit/delete, category change, or CMS save in this
            admin panel automatically revalidates your pages, resubmits{" "}
            <code style={{ color: "#00e5ff" }}>sitemap.xml</code> to Google, and pings IndexNow
            (Bing / Yandex / DuckDuckGo).
          </p>
          <ol
            style={{
              margin: 0,
              paddingLeft: "20px",
              color: "#e2e8f0",
              fontSize: "0.88rem",
              lineHeight: 1.85,
            }}
          >
            <li>
              In <strong>Google Cloud Console</strong>, create a project (or use an existing one),
              enable the <strong>Google Search Console API</strong>, and create a{" "}
              <strong>Service Account</strong> with a JSON key.
            </li>
            <li>
              Copy the service account&apos;s <code style={{ color: "#00e5ff" }}>client_email</code>{" "}
              and add it in <strong>Google Search Console → Settings → Users and permissions</strong>{" "}
              as an <strong>Owner</strong> (or <strong>Full</strong> user) on{" "}
              <code style={{ color: "#00e5ff" }}>noovyx.com</code>.
            </li>
            <li>
              Add these environment variables to <strong>both</strong>{" "}
              <code style={{ color: "#00e5ff" }}>.env.local</code> and{" "}
              <strong>Vercel Project Settings → Environment Variables</strong>:
              <ul style={{ marginTop: "6px", color: "#94a3b8" }}>
                <li>
                  <code style={{ color: "#f4f8ff" }}>GSC_SERVICE_ACCOUNT_JSON</code> (entire JSON
                  or base64 string) — <em>or</em>{" "}
                  <code style={{ color: "#f4f8ff" }}>GSC_SERVICE_ACCOUNT_EMAIL</code> +{" "}
                  <code style={{ color: "#f4f8ff" }}>GSC_PRIVATE_KEY</code>
                </li>
                <li>
                  <code style={{ color: "#f4f8ff" }}>GSC_SITE_URL</code> (optional, e.g.{" "}
                  <code style={{ color: "#00e5ff" }}>sc-domain:noovyx.com</code>)
                </li>
                <li>
                  <code style={{ color: "#f4f8ff" }}>INDEXNOW_KEY</code> (optional 32-char hex key;
                  auto-served at <code style={{ color: "#00e5ff" }}>/indexnow-key.txt</code>)
                </li>
              </ul>
            </li>
            <li>
              Redeploy on Vercel. Click <strong>Refresh Data</strong> above or run{" "}
              <code style={{ color: "#00e5ff" }}>npm run gsc:status</code> from your workspace.
            </li>
          </ol>
        </div>
      )}

      {data?.configStatus.configured && (
        <>
          {/* 4 KPI cards */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "14px",
            }}
          >
            <div style={cardStyle}>
              <span style={{ fontSize: "0.78rem", color: "#94a3b8" }}>Clicks (28d)</span>
              <div style={{ fontSize: "1.7rem", fontWeight: 800, color: "#f4f8ff", marginTop: "4px" }}>
                {data.totals.clicks.toLocaleString()}
              </div>
            </div>
            <div style={cardStyle}>
              <span style={{ fontSize: "0.78rem", color: "#94a3b8" }}>Impressions (28d)</span>
              <div style={{ fontSize: "1.7rem", fontWeight: 800, color: "#f4f8ff", marginTop: "4px" }}>
                {data.totals.impressions.toLocaleString()}
              </div>
            </div>
            <div style={cardStyle}>
              <span style={{ fontSize: "0.78rem", color: "#94a3b8" }}>Avg CTR</span>
              <div style={{ fontSize: "1.7rem", fontWeight: 800, color: "#00e5ff", marginTop: "4px" }}>
                {(data.totals.ctr * 100).toFixed(1)}%
              </div>
            </div>
            <div style={cardStyle}>
              <span style={{ fontSize: "0.78rem", color: "#94a3b8" }}>Avg Position</span>
              <div style={{ fontSize: "1.7rem", fontWeight: 800, color: "#f4f8ff", marginTop: "4px" }}>
                {data.totals.avgPosition > 0 ? data.totals.avgPosition.toFixed(1) : "—"}
              </div>
            </div>
          </div>

          {/* Sitemap Health */}
          <div style={cardStyle}>
            <h3 style={{ margin: "0 0 12px", fontSize: "1.05rem", color: "#f4f8ff" }}>
              Sitemap Health
            </h3>
            {data.sitemaps.length === 0 ? (
              <p style={{ margin: 0, color: "#94a3b8", fontSize: "0.88rem" }}>
                No sitemap reported yet. Click <strong>Sync Sitemap &amp; IndexNow Now</strong> to
                submit <code style={{ color: "#00e5ff" }}>{SITE_ORIGIN}/sitemap.xml</code>.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "10px" }}>
                {data.sitemaps.map((sm) => (
                  <div
                    key={sm.path}
                    style={{
                      background: "#05070d",
                      border: "1px solid rgba(148, 163, 184, 0.16)",
                      borderRadius: "8px",
                      padding: "12px 14px",
                      display: "grid",
                      gap: "6px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        gap: "8px",
                      }}
                    >
                      <strong style={{ color: "#00e5ff", fontSize: "0.88rem" }}>{sm.path}</strong>
                      <span style={{ fontSize: "0.78rem", color: "#94a3b8" }}>
                        {sm.isPending ? "Pending" : "Processed"} · Warnings: {sm.warnings || "0"} ·
                        Errors: {sm.errors || "0"}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.8rem", color: "#94a3b8" }}>
                      Submitted: {formatTimestamp(sm.lastSubmitted)} · Last downloaded:{" "}
                      {formatTimestamp(sm.lastDownloaded)}
                    </div>
                    {sm.contents && sm.contents.length > 0 && (
                      <div style={{ fontSize: "0.8rem", color: "#cbd5e1" }}>
                        {sm.contents
                          .map(
                            (c) =>
                              `${c.type || "web"}: ${c.submitted || "0"} submitted / ${
                                c.indexed || "—"
                              } indexed`,
                          )
                          .join(" · ")}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live URL Inspector */}
          <div style={cardStyle}>
            <h3 style={{ margin: "0 0 10px", fontSize: "1.05rem", color: "#f4f8ff" }}>
              Live Google URL Inspector
            </h3>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
              <select
                value={selectedUrl}
                onChange={(e) => {
                  setSelectedUrl(e.target.value);
                  setCustomUrl("");
                }}
                style={{
                  flex: "1 1 260px",
                  background: "#05070d",
                  color: "#f4f8ff",
                  border: "1px solid rgba(148, 163, 184, 0.28)",
                  borderRadius: "8px",
                  padding: "9px 12px",
                  fontSize: "0.86rem",
                }}
              >
                {inspectableOptions.map((opt) => (
                  <option key={opt.url} value={opt.url}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <input
                type="url"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder={`Or paste ${SITE_ORIGIN}/...`}
                style={{
                  flex: "1 1 240px",
                  background: "#05070d",
                  color: "#f4f8ff",
                  border: "1px solid rgba(148, 163, 184, 0.28)",
                  borderRadius: "8px",
                  padding: "9px 12px",
                  fontSize: "0.86rem",
                }}
              />
              <button
                type="button"
                style={buttonStyle}
                onClick={() => void handleInspectUrl()}
                disabled={inspecting}
              >
                {inspecting ? "Inspecting..." : "Inspect in Google"}
              </button>
            </div>

            {inspection && (
              <div
                style={{
                  marginTop: "14px",
                  background: "#05070d",
                  border: "1px solid rgba(148, 163, 184, 0.18)",
                  borderRadius: "8px",
                  padding: "14px",
                  display: "grid",
                  gap: "6px",
                  fontSize: "0.84rem",
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
                  <strong style={{ color: "#f4f8ff" }}>{inspection.inspectionUrl}</strong>
                  <span
                    style={{
                      fontWeight: 700,
                      color: getVerdictColor(inspection.verdict),
                    }}
                  >
                    {inspection.verdict}
                  </span>
                </div>
                <div style={{ color: "#cbd5e1" }}>
                  Coverage: <strong>{inspection.coverageState}</strong> · Indexing:{" "}
                  {inspection.indexingState} · Fetch: {inspection.pageFetchState}
                </div>
                <div style={{ color: "#94a3b8" }}>
                  Last crawl: {formatTimestamp(inspection.lastCrawlTime)} · Crawled as:{" "}
                  {inspection.crawledAs || "—"}
                </div>
                <div style={{ color: "#94a3b8" }}>
                  Google canonical: {inspection.googleCanonical || "—"} · User canonical:{" "}
                  {inspection.userCanonical || "—"}
                </div>
              </div>
            )}
          </div>

          {/* Analytics tables */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: "16px",
            }}
          >
            <div style={cardStyle}>
              <h3 style={{ margin: "0 0 12px", fontSize: "1.02rem", color: "#f4f8ff" }}>
                Top Google Search Queries (28d)
              </h3>
              {data.topQueries && data.topQueries.rows.length > 0 ? (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}>
                    <thead>
                      <tr style={{ color: "#94a3b8", textAlign: "left" }}>
                        <th style={{ padding: "6px 4px" }}>Query</th>
                        <th style={{ padding: "6px 4px", textAlign: "right" }}>Clicks</th>
                        <th style={{ padding: "6px 4px", textAlign: "right" }}>Impr</th>
                        <th style={{ padding: "6px 4px", textAlign: "right" }}>Pos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.topQueries.rows.map((row) => (
                        <tr
                          key={row.keys[0]}
                          style={{ borderTop: "1px solid rgba(148, 163, 184, 0.12)" }}
                        >
                          <td style={{ padding: "7px 4px", color: "#f4f8ff" }}>{row.keys[0]}</td>
                          <td style={{ padding: "7px 4px", textAlign: "right", color: "#00e5ff" }}>
                            {row.clicks}
                          </td>
                          <td style={{ padding: "7px 4px", textAlign: "right", color: "#cbd5e1" }}>
                            {row.impressions}
                          </td>
                          <td style={{ padding: "7px 4px", textAlign: "right", color: "#94a3b8" }}>
                            {row.position.toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p style={{ margin: 0, color: "#94a3b8", fontSize: "0.86rem" }}>
                  No search query data returned for the last 28 days yet.
                </p>
              )}
            </div>

            <div style={cardStyle}>
              <h3 style={{ margin: "0 0 12px", fontSize: "1.02rem", color: "#f4f8ff" }}>
                Top Performing Pages (28d)
              </h3>
              {data.topPages && data.topPages.rows.length > 0 ? (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}>
                    <thead>
                      <tr style={{ color: "#94a3b8", textAlign: "left" }}>
                        <th style={{ padding: "6px 4px" }}>Page</th>
                        <th style={{ padding: "6px 4px", textAlign: "right" }}>Clicks</th>
                        <th style={{ padding: "6px 4px", textAlign: "right" }}>Impr</th>
                        <th style={{ padding: "6px 4px", textAlign: "right" }}>Pos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.topPages.rows.map((row) => (
                        <tr
                          key={row.keys[0]}
                          style={{ borderTop: "1px solid rgba(148, 163, 184, 0.12)" }}
                        >
                          <td
                            style={{
                              padding: "7px 4px",
                              color: "#f4f8ff",
                              wordBreak: "break-all",
                            }}
                          >
                            {row.keys[0].replace(SITE_ORIGIN, "") || "/"}
                          </td>
                          <td style={{ padding: "7px 4px", textAlign: "right", color: "#00e5ff" }}>
                            {row.clicks}
                          </td>
                          <td style={{ padding: "7px 4px", textAlign: "right", color: "#cbd5e1" }}>
                            {row.impressions}
                          </td>
                          <td style={{ padding: "7px 4px", textAlign: "right", color: "#94a3b8" }}>
                            {row.position.toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p style={{ margin: 0, color: "#94a3b8", fontSize: "0.86rem" }}>
                  No page performance data returned for the last 28 days yet.
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
