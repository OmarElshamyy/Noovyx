import fs from "fs";
import path from "path";
import {
  SITE_ORIGIN,
  getGscConfigStatus,
  inspectUrlInGsc,
  listGscSitemaps,
  listVerifiedGscSites,
  notifySearchEnginesOnChange,
  queryGscSearchAnalytics,
} from "../lib/gsc";
import { getPublicProducts } from "../productService";
import { products as defaultProducts } from "../products";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

async function getActiveUrls(): Promise<string[]> {
  const live = await getPublicProducts().catch(() => defaultProducts);
  const activeProducts =
    live.filter((p) => p.isActive !== false).length > 0
      ? live.filter((p) => p.isActive !== false)
      : defaultProducts.filter((p) => p.isActive !== false);

  return Array.from(
    new Set([
      `${SITE_ORIGIN}/`,
      `${SITE_ORIGIN}/products`,
      `${SITE_ORIGIN}/collections`,
      `${SITE_ORIGIN}/contact`,
      `${SITE_ORIGIN}/category/iems`,
      `${SITE_ORIGIN}/category/gaming-iems`,
      ...activeProducts.map((p) => `${SITE_ORIGIN}/products/${encodeURIComponent(p.slug || p.id)}`),
    ]),
  );
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  loadEnvLocal();
  const cmd = (process.argv[2] || "status").toLowerCase();
  const status = getGscConfigStatus();

  if (cmd === "status") {
    console.log("Google Search Console Status:");
    console.log(JSON.stringify(status, null, 2));
    if (!status.configured) {
      console.log(
        "\nMissing credentials. Add GSC_SERVICE_ACCOUNT_JSON (or GSC_SERVICE_ACCOUNT_EMAIL + GSC_PRIVATE_KEY) to .env.local and Vercel Environment Variables.",
      );
      process.exit(0);
    }
    const [sites, sitemaps] = await Promise.all([
      listVerifiedGscSites(),
      listGscSitemaps().catch((err) => [{ error: err instanceof Error ? err.message : String(err) }]),
    ]);
    console.log("\nVerified Sites:");
    console.log(JSON.stringify(sites, null, 2));
    console.log("\nSitemaps:");
    console.log(JSON.stringify(sitemaps, null, 2));
    return;
  }

  if (!status.configured) {
    console.error(
      `Google Search Console credentials are not configured yet. Missing: ${status.missingEnvVars.join(", ")}`,
    );
    process.exit(1);
  }

  if (cmd === "sync") {
    const urls = await getActiveUrls();
    const result = await notifySearchEnginesOnChange(urls);
    console.log(JSON.stringify(result, null, 2));
    if (result.gsc.status === "failed") {
      process.exit(1);
    }
    return;
  }

  if (cmd === "report") {
    const [queries, pages] = await Promise.all([
      queryGscSearchAnalytics({ days: 28, rowLimit: 20, dimensions: ["query"] }),
      queryGscSearchAnalytics({ days: 28, rowLimit: 15, dimensions: ["page"] }),
    ]);

    console.log(`\nTop Queries (${queries.startDate} to ${queries.endDate}) — ${queries.siteUrl}`);
    if (queries.rows.length === 0) {
      console.log("  (no query rows yet)");
    } else {
      console.table(
        queries.rows.map((r) => ({
          query: r.keys[0],
          clicks: r.clicks,
          impressions: r.impressions,
          ctr: `${(r.ctr * 100).toFixed(1)}%`,
          position: Number(r.position.toFixed(1)),
        })),
      );
    }

    console.log(`\nTop Pages (${pages.startDate} to ${pages.endDate}) — ${pages.siteUrl}`);
    if (pages.rows.length === 0) {
      console.log("  (no page rows yet)");
    } else {
      console.table(
        pages.rows.map((r) => ({
          page: r.keys[0].replace(SITE_ORIGIN, "") || "/",
          clicks: r.clicks,
          impressions: r.impressions,
          ctr: `${(r.ctr * 100).toFixed(1)}%`,
          position: Number(r.position.toFixed(1)),
        })),
      );
    }
    return;
  }

  if (cmd === "inspect") {
    const arg = process.argv[3];
    const targets = arg && arg !== "--all" ? [arg] : await getActiveUrls();
    const results = [];
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      try {
        const res = await inspectUrlInGsc(target);
        results.push({
          url: res.inspectionUrl.replace(SITE_ORIGIN, "") || "/",
          verdict: res.verdict,
          coverageState: res.coverageState,
          lastCrawlTime: res.lastCrawlTime || "never",
        });
      } catch (err) {
        results.push({
          url: target.replace(SITE_ORIGIN, "") || "/",
          verdict: "ERROR",
          coverageState: err instanceof Error ? err.message : String(err),
          lastCrawlTime: "—",
        });
      }
      if (i < targets.length - 1) {
        await sleep(350);
      }
    }
    console.table(results);
    return;
  }

  console.error(`Unknown command "${cmd}". Use one of: status | sync | report | inspect [url|--all]`);
  process.exit(1);
}

main().catch((err) => {
  console.error("GSC CLI error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
