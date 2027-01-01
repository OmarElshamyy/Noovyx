import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { notifySearchEnginesOnChange } from "../../../lib/gsc";
import { getAuthenticatedServerUser } from "../../../lib/supabase/server";

function hasValidAutomationSecret(req: NextRequest): boolean {
  const configured = (process.env.GSC_AUTOMATION_SECRET || "").trim();
  if (!configured) return false;
  const authHeader = (req.headers.get("authorization") || "").trim();
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const cronSecret = (req.headers.get("x-cron-secret") || "").trim();
  return bearerToken === configured || cronSecret === configured;
}

export async function POST(req: NextRequest) {
  try {
    let authorized = hasValidAutomationSecret(req);
    if (!authorized) {
      const { user, isAdmin } = await getAuthenticatedServerUser();
      authorized = Boolean(user && isAdmin);
    }

    if (!authorized) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body: { paths?: unknown; urls?: unknown; reason?: unknown } = {};
    try {
      const raw = await req.text();
      if (raw.trim()) {
        body = JSON.parse(raw) as typeof body;
      }
    } catch {
      body = {};
    }

    const extraPaths = Array.isArray(body.paths)
      ? body.paths.filter((p): p is string => typeof p === "string" && p.trim().length > 0)
      : [];
    const extraUrls = Array.isArray(body.urls)
      ? body.urls.filter((u): u is string => typeof u === "string" && u.trim().length > 0)
      : [];

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/products");
    revalidatePath("/collections");
    revalidatePath("/contact");
    revalidatePath("/sitemap.xml");
    revalidatePath("/llms.txt");
    revalidatePath("/category/[slug]", "page");
    revalidatePath("/products/[slug]", "page");
    revalidatePath("/guides/[slug]", "page");

    for (const p of extraPaths) {
      const trimmed = p.trim();
      if (trimmed.startsWith("/")) {
        revalidatePath(trimmed);
      }
    }

    const searchSync = await notifySearchEnginesOnChange([...extraPaths, ...extraUrls]);

    return NextResponse.json({ revalidated: true, searchSync }, { status: 200 });
  } catch {
    return NextResponse.json({ revalidated: false }, { status: 500 });
  }
}
