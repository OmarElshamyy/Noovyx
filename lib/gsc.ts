import crypto from "crypto";

export const SITE_ORIGIN = "https://noovyx.com";
export const SITEMAP_URL = `${SITE_ORIGIN}/sitemap.xml`;
const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GSC_WEBMASTERS_BASE = "https://www.googleapis.com/webmasters/v3";
const GSC_URL_INSPECTION_URL = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect";
const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters";
const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

export interface GscConfigStatus {
  configured: boolean;
  serviceAccountEmail: string | null;
  siteUrl: string | null;
  indexNowConfigured: boolean;
  missingEnvVars: string[];
}

export interface GscSiteEntry {
  siteUrl: string;
  permissionLevel: string;
}

export interface GscSitemapContent {
  type?: string;
  submitted?: string;
  indexed?: string;
}

export interface GscSitemapEntry {
  path: string;
  lastSubmitted?: string;
  lastDownloaded?: string;
  isPending?: boolean;
  warnings?: string;
  errors?: string;
  contents?: GscSitemapContent[];
}

export interface GscSitemapSubmitResult {
  status: "submitted" | "not_configured" | "failed";
  siteUrl?: string;
  sitemapUrl: string;
  error?: string;
}

export interface GscAnalyticsRow {
  keys: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface GscAnalyticsResult {
  rows: GscAnalyticsRow[];
  startDate: string;
  endDate: string;
  siteUrl: string;
}

export interface GscUrlInspectionResult {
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
  referringUrls: string[];
}

export interface IndexNowResult {
  status: "submitted" | "not_configured" | "failed";
  urlCount: number;
  httpStatus?: number;
  error?: string;
}

export interface SearchEngineSyncResult {
  gsc: GscSitemapSubmitResult;
  indexNow: IndexNowResult;
}

interface ServiceAccountCredentials {
  clientEmail: string;
  privateKey: string;
}

let cachedToken: { token: string; expiresAt: number } | null = null;

function normalizePrivateKey(raw: string): string {
  return raw.replace(/\\n/g, "\n").trim();
}

function parseServiceAccountCredentials(): ServiceAccountCredentials | null {
  const rawJson = (process.env.GSC_SERVICE_ACCOUNT_JSON || "").trim();
  if (rawJson) {
    try {
      const decoded = rawJson.startsWith("{")
        ? rawJson
        : Buffer.from(rawJson, "base64").toString("utf8");
      const parsed = JSON.parse(decoded) as {
        client_email?: unknown;
        private_key?: unknown;
      };
      const clientEmail = typeof parsed.client_email === "string" ? parsed.client_email.trim() : "";
      const privateKey =
        typeof parsed.private_key === "string" ? normalizePrivateKey(parsed.private_key) : "";
      if (clientEmail && privateKey.includes("PRIVATE KEY")) {
        return { clientEmail, privateKey };
      }
    } catch {
      return null;
    }
  }

  const clientEmail = (process.env.GSC_SERVICE_ACCOUNT_EMAIL || "").trim();
  const privateKey = normalizePrivateKey(process.env.GSC_PRIVATE_KEY || "");
  if (clientEmail && privateKey.includes("PRIVATE KEY")) {
    return { clientEmail, privateKey };
  }

  return null;
}

export function getGscConfigStatus(): GscConfigStatus {
  const creds = parseServiceAccountCredentials();
  const siteUrl = (process.env.GSC_SITE_URL || "").trim() || null;
  const indexNowKey = (process.env.INDEXNOW_KEY || "").trim();
  const indexNowConfigured = /^[A-Za-z0-9-]{8,128}$/.test(indexNowKey);

  const missingEnvVars: string[] = [];
  if (!creds) {
    missingEnvVars.push(
      "GSC_SERVICE_ACCOUNT_JSON (or GSC_SERVICE_ACCOUNT_EMAIL + GSC_PRIVATE_KEY)",
    );
  }

  return {
    configured: Boolean(creds),
    serviceAccountEmail: creds?.clientEmail || null,
    siteUrl,
    indexNowConfigured,
    missingEnvVars,
  };
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function formatDateYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function getGoogleAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.token;
  }

  const creds = parseServiceAccountCredentials();
  if (!creds) {
    throw new Error(
      "Google Search Console credentials are not configured. Set GSC_SERVICE_ACCOUNT_JSON or GSC_SERVICE_ACCOUNT_EMAIL + GSC_PRIVATE_KEY.",
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: GSC_SCOPE,
      aud: GOOGLE_OAUTH_TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );

  const unsignedJwt = `${header}.${payload}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsignedJwt);
  signer.end();
  const signature = base64UrlEncode(signer.sign(creds.privateKey));
  const assertion = `${unsignedJwt}.${signature}`;

  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google OAuth token exchange failed (${res.status}): ${errText.slice(0, 260)}`);
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error("Google OAuth token response did not include access_token.");
  }

  const expiresInMs = Math.max(60, Number(data.expires_in) || 3600) * 1000;
  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + expiresInMs,
  };
  return data.access_token;
}

export async function listVerifiedGscSites(): Promise<GscSiteEntry[]> {
  const token = await getGoogleAccessToken();
  const res = await fetch(`${GSC_WEBMASTERS_BASE}/sites`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Failed to list Search Console sites (${res.status}): ${errText.slice(0, 260)}`);
  }

  const data = (await res.json()) as { siteEntry?: GscSiteEntry[] };
  return Array.isArray(data.siteEntry) ? data.siteEntry : [];
}

export async function resolveGscSiteUrl(tokenOverride?: string): Promise<string> {
  const explicit = (process.env.GSC_SITE_URL || "").trim();
  if (explicit) return explicit;

  const token = tokenOverride || (await getGoogleAccessToken());
  const res = await fetch(`${GSC_WEBMASTERS_BASE}/sites`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Failed to resolve Search Console property (${res.status}): ${errText.slice(0, 260)}`);
  }

  const data = (await res.json()) as { siteEntry?: GscSiteEntry[] };
  const entries = Array.isArray(data.siteEntry) ? data.siteEntry : [];

  const exactDomain = entries.find((s) => s.siteUrl === "sc-domain:noovyx.com");
  if (exactDomain) return exactDomain.siteUrl;

  const exactUrl = entries.find(
    (s) => s.siteUrl === "https://noovyx.com/" || s.siteUrl === "https://noovyx.com",
  );
  if (exactUrl) return exactUrl.siteUrl;

  const partialMatch = entries.find((s) => s.siteUrl.toLowerCase().includes("noovyx.com"));
  if (partialMatch) return partialMatch.siteUrl;

  const creds = parseServiceAccountCredentials();
  const emailHint = creds?.clientEmail || "your service account email";
  throw new Error(
    `No Google Search Console property for noovyx.com is accessible yet. Add ${emailHint} as an Owner or Full user in Google Search Console → Settings → Users and permissions.`,
  );
}

export async function submitSitemapToGsc(
  sitemapUrl: string = SITEMAP_URL,
): Promise<GscSitemapSubmitResult> {
  const status = getGscConfigStatus();
  if (!status.configured) {
    return { status: "not_configured", sitemapUrl };
  }

  try {
    const token = await getGoogleAccessToken();
    const siteUrl = await resolveGscSiteUrl(token);
    const endpoint = `${GSC_WEBMASTERS_BASE}/sites/${encodeURIComponent(siteUrl)}/sitemaps/${encodeURIComponent(sitemapUrl)}`;

    const res = await fetch(endpoint, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });

    if (!res.ok && res.status !== 204) {
      const errText = await res.text().catch(() => "");
      return {
        status: "failed",
        siteUrl,
        sitemapUrl,
        error: `GSC sitemap submit failed (${res.status}): ${errText.slice(0, 260)}`,
      };
    }

    return {
      status: "submitted",
      siteUrl,
      sitemapUrl,
    };
  } catch (err) {
    return {
      status: "failed",
      sitemapUrl,
      error: err instanceof Error ? err.message : "Unknown GSC sitemap submission error.",
    };
  }
}

export async function listGscSitemaps(): Promise<GscSitemapEntry[]> {
  const token = await getGoogleAccessToken();
  const siteUrl = await resolveGscSiteUrl(token);
  const endpoint = `${GSC_WEBMASTERS_BASE}/sites/${encodeURIComponent(siteUrl)}/sitemaps`;

  const res = await fetch(endpoint, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Failed to fetch GSC sitemaps (${res.status}): ${errText.slice(0, 260)}`);
  }

  const data = (await res.json()) as { sitemap?: GscSitemapEntry[] };
  return Array.isArray(data.sitemap) ? data.sitemap : [];
}

export async function queryGscSearchAnalytics(options?: {
  days?: number;
  rowLimit?: number;
  dimensions?: ("query" | "page" | "country" | "device")[];
}): Promise<GscAnalyticsResult> {
  const days = Math.max(1, Math.min(365, Math.trunc(options?.days ?? 28)));
  const rowLimit = Math.max(1, Math.min(250, Math.trunc(options?.rowLimit ?? 25)));
  const dimensions = options?.dimensions?.length ? options.dimensions : ["query"];

  const end = new Date();
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
  const startDate = formatDateYmd(start);
  const endDate = formatDateYmd(end);

  const token = await getGoogleAccessToken();
  const siteUrl = await resolveGscSiteUrl(token);
  const endpoint = `${GSC_WEBMASTERS_BASE}/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      startDate,
      endDate,
      dimensions,
      rowLimit,
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`GSC Search Analytics query failed (${res.status}): ${errText.slice(0, 260)}`);
  }

  const data = (await res.json()) as {
    rows?: {
      keys?: string[];
      clicks?: number;
      impressions?: number;
      ctr?: number;
      position?: number;
    }[];
  };

  const rows: GscAnalyticsRow[] = (Array.isArray(data.rows) ? data.rows : []).map((row) => ({
    keys: Array.isArray(row.keys) ? row.keys.map(String) : [],
    clicks: Number(row.clicks) || 0,
    impressions: Number(row.impressions) || 0,
    ctr: Number(row.ctr) || 0,
    position: Number(row.position) || 0,
  }));

  return { rows, startDate, endDate, siteUrl };
}

export async function inspectUrlInGsc(inspectionUrl: string): Promise<GscUrlInspectionResult> {
  const normalized = normalizeSiteUrl(inspectionUrl);
  if (!normalized) {
    throw new Error(`URL must belong to ${SITE_ORIGIN}.`);
  }

  const token = await getGoogleAccessToken();
  const siteUrl = await resolveGscSiteUrl(token);

  const res = await fetch(GSC_URL_INSPECTION_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      inspectionUrl: normalized,
      siteUrl,
      languageCode: "en",
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`GSC URL inspection failed (${res.status}): ${errText.slice(0, 260)}`);
  }

  const data = (await res.json()) as {
    inspectionResult?: {
      indexStatusResult?: {
        verdict?: string;
        coverageState?: string;
        indexingState?: string;
        robotsTxtState?: string;
        pageFetchState?: string;
        lastCrawlTime?: string;
        googleCanonical?: string;
        userCanonical?: string;
        crawledAs?: string;
        referringUrls?: string[];
      };
    };
  };

  const idx = data.inspectionResult?.indexStatusResult || {};
  return {
    inspectionUrl: normalized,
    siteUrl,
    verdict: idx.verdict || "UNKNOWN",
    coverageState: idx.coverageState || "Unknown",
    indexingState: idx.indexingState || "UNKNOWN",
    robotsTxtState: idx.robotsTxtState || "UNKNOWN",
    pageFetchState: idx.pageFetchState || "UNKNOWN",
    lastCrawlTime: idx.lastCrawlTime || null,
    googleCanonical: idx.googleCanonical || null,
    userCanonical: idx.userCanonical || null,
    crawledAs: idx.crawledAs || null,
    referringUrls: Array.isArray(idx.referringUrls) ? idx.referringUrls : [],
  };
}

function normalizeSiteUrl(raw: string): string | null {
  const trimmed = (raw || "").trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) {
    return `${SITE_ORIGIN}${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.origin !== SITE_ORIGIN) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function pingIndexNow(urls: string[]): Promise<IndexNowResult> {
  const key = (process.env.INDEXNOW_KEY || "").trim();
  if (!/^[A-Za-z0-9-]{8,128}$/.test(key)) {
    return { status: "not_configured", urlCount: 0 };
  }

  const urlList = Array.from(
    new Set(urls.map(normalizeSiteUrl).filter((u): u is string => Boolean(u))),
  ).slice(0, 10000);

  if (urlList.length === 0) {
    return { status: "submitted", urlCount: 0 };
  }

  try {
    const res = await fetch(INDEXNOW_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: "noovyx.com",
        key,
        keyLocation: `${SITE_ORIGIN}/indexnow-key.txt`,
        urlList,
      }),
      cache: "no-store",
    });

    if (res.ok || res.status === 202) {
      return { status: "submitted", urlCount: urlList.length, httpStatus: res.status };
    }

    const errText = await res.text().catch(() => "");
    return {
      status: "failed",
      urlCount: urlList.length,
      httpStatus: res.status,
      error: `IndexNow returned ${res.status}: ${errText.slice(0, 200)}`,
    };
  } catch (err) {
    return {
      status: "failed",
      urlCount: urlList.length,
      error: err instanceof Error ? err.message : "Unknown IndexNow error.",
    };
  }
}

export async function notifySearchEnginesOnChange(
  changedPaths: string[] = [],
): Promise<SearchEngineSyncResult> {
  const coreUrls = [
    SITE_ORIGIN,
    `${SITE_ORIGIN}/products`,
    `${SITE_ORIGIN}/collections`,
    SITEMAP_URL,
  ];
  const combined = Array.from(
    new Set(
      [...coreUrls, ...changedPaths]
        .map(normalizeSiteUrl)
        .filter((u): u is string => Boolean(u)),
    ),
  );

  const [gsc, indexNow] = await Promise.all([
    submitSitemapToGsc(SITEMAP_URL),
    pingIndexNow(combined),
  ]);

  return { gsc, indexNow };
}
