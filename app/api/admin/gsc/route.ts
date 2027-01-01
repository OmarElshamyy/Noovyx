import { NextRequest, NextResponse } from "next/server";
import {
  SITE_ORIGIN,
  getGscConfigStatus,
  inspectUrlInGsc,
  listGscSitemaps,
  notifySearchEnginesOnChange,
  queryGscSearchAnalytics,
} from "../../../../lib/gsc";
import { getPublicProducts } from "../../../../productService";
import { products as defaultProducts } from "../../../../products";
import { getAuthenticatedServerUser } from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

async function requireAdmin() {
  const auth = await getAuthenticatedServerUser().catch(() => ({
    supabase: null,
    user: null,
    isAdmin: false,
  }));
  return auth.isAdmin;
}

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
  }

  const configStatus = getGscConfigStatus();
  if (!configStatus.configured) {
    return NextResponse.json(
      {
        configStatus,
        sitemaps: [],
        topQueries: null,
        topPages: null,
        totals: { clicks: 0, impressions: 0, ctr: 0, avgPosition: 0 },
        errors: [],
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const errors: string[] = [];

  const [sitemapsRes, queriesRes, pagesRes] = await Promise.all([
    listGscSitemaps().catch((err) => {
      errors.push(err instanceof Error ? err.message : "Failed to load sitemaps.");
      return [];
    }),
    queryGscSearchAnalytics({ days: 28, rowLimit: 20, dimensions: ["query"] }).catch((err) => {
      errors.push(err instanceof Error ? err.message : "Failed to load search queries.");
      return null;
    }),
    queryGscSearchAnalytics({ days: 28, rowLimit: 15, dimensions: ["page"] }).catch((err) => {
      errors.push(err instanceof Error ? err.message : "Failed to load top pages.");
      return null;
    }),
  ]);

  const rowsForTotals = pagesRes?.rows?.length ? pagesRes.rows : queriesRes?.rows || [];
  const totalClicks = rowsForTotals.reduce((sum, r) => sum + r.clicks, 0);
  const totalImpressions = rowsForTotals.reduce((sum, r) => sum + r.impressions, 0);
  const ctr = totalImpressions > 0 ? totalClicks / totalImpressions : 0;
  const weightedPos = rowsForTotals.reduce((sum, r) => sum + r.position * r.impressions, 0);
  const avgPosition =
    totalImpressions > 0
      ? weightedPos / totalImpressions
      : rowsForTotals.length > 0
        ? rowsForTotals.reduce((sum, r) => sum + r.position, 0) / rowsForTotals.length
        : 0;

  return NextResponse.json(
    {
      configStatus,
      sitemaps: sitemapsRes,
      topQueries: queriesRes,
      topPages: pagesRes,
      totals: {
        clicks: totalClicks,
        impressions: totalImpressions,
        ctr,
        avgPosition,
      },
      errors,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
  }

  let body: { action?: unknown; url?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";

  if (action === "sync-sitemap") {
    const live = await getPublicProducts().catch(() => defaultProducts);
    const activeProducts = live.filter((p) => p.isActive !== false);
    const paths = [
      "/",
      "/products",
      "/collections",
      "/contact",
      "/category/iems",
      "/category/gaming-iems",
      "/category/ear-tips",
      ...activeProducts.map((p) => `/products/${encodeURIComponent(p.slug || p.id)}`),
    ];

    const searchSync = await notifySearchEnginesOnChange(paths);
    const ok =
      searchSync.gsc.status === "submitted" || searchSync.indexNow.status === "submitted";

    return NextResponse.json(
      { ok, searchSync },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (action === "inspect-url") {
    const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
    if (!rawUrl || !rawUrl.startsWith(SITE_ORIGIN)) {
      return NextResponse.json(
        { error: `Please provide a full URL starting with ${SITE_ORIGIN}.` },
        { status: 400 },
      );
    }

    try {
      const inspection = await inspectUrlInGsc(rawUrl);
      return NextResponse.json(
        { ok: true, inspection },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    } catch (err) {
      return NextResponse.json(
        {
          ok: false,
          error: err instanceof Error ? err.message : "Google URL inspection failed.",
        },
        { status: 502 },
      );
    }
  }

  return NextResponse.json(
    { error: 'Invalid action. Expected "sync-sitemap" or "inspect-url".' },
    { status: 400 },
  );
}
