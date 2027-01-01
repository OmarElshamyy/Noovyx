import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  const key = (process.env.INDEXNOW_KEY || "").trim();
  if (!key || !/^[A-Za-z0-9-]{8,128}$/.test(key)) {
    return new NextResponse("IndexNow key not configured.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  return new NextResponse(key, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
