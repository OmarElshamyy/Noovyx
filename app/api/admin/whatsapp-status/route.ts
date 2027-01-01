import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedServerUser } from "../../../../lib/supabase/server";
import {
  checkWhatsAppProviderHealth,
  sendWhatsAppOrderReceipt,
} from "../../../../lib/whatsappServer";

const TEST_SEND_WINDOW_MS = 5 * 60 * 1000;
const TEST_SEND_MAX_PER_WINDOW = 5;
const adminTestSendLog = new Map<string, number[]>();

function checkAdminTestRateLimit(adminKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - TEST_SEND_WINDOW_MS;
  const recent = (adminTestSendLog.get(adminKey) || []).filter((ts) => ts > cutoff);
  if (recent.length >= TEST_SEND_MAX_PER_WINDOW) {
    const oldest = recent[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + TEST_SEND_WINDOW_MS - now) / 1000));
    adminTestSendLog.set(adminKey, recent);
    return { allowed: false, retryAfterSec };
  }
  recent.push(now);
  adminTestSendLog.set(adminKey, recent);
  return { allowed: true, retryAfterSec: 0 };
}

export async function GET() {
  const { isAdmin } = await getAuthenticatedServerUser().catch(() => ({
    supabase: null,
    user: null,
    isAdmin: false,
  }));

  if (!isAdmin) {
    return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
  }

  const health = await checkWhatsAppProviderHealth();
  return NextResponse.json(health, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(req: NextRequest) {
  const { user, isAdmin } = await getAuthenticatedServerUser().catch(() => ({
    supabase: null,
    user: null,
    isAdmin: false,
  }));

  if (!isAdmin) {
    return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
  }

  const rl = checkAdminTestRateLimit(user?.id || "admin");
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many test receipts sent. Please wait ${rl.retryAfterSec}s before trying again.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }

  let body: {
    phoneNumber?: string;
    greeting?: string;
    footer?: string;
    paymentMethod?: string;
    receiptTemplate?: string;
    customMessage?: string;
    storeName?: string;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const phoneNumber = String(body.phoneNumber || "").trim();
  if (!phoneNumber || phoneNumber.replace(/\D/g, "").length < 8) {
    return NextResponse.json(
      { error: "Enter a valid recipient phone number to send a test receipt." },
      { status: 400 },
    );
  }

  const result = await sendWhatsAppOrderReceipt(
    {
      orderId: "test-receipt",
      orderNumber: "NX-TEST",
      customerName: "Noovyx Admin Test",
      contact: phoneNumber,
      address: "Cairo - Test Delivery Address",
      notes: "Call before delivery",
      status: "new",
      subtotal: 950,
      grandTotal: 950,
      items: [
        {
          name: "KZ Gale",
          variantTitle: "Type-C",
          quantity: 1,
          unitPrice: 950,
        },
      ],
    },
    {
      enabled: true,
      storeName: body.storeName || "NOOVYX",
      greeting: body.greeting,
      footer: body.footer,
      paymentMethod: body.paymentMethod,
      receiptTemplate: body.receiptTemplate,
      customMessage: body.customMessage,
    },
  );

  if (result.status === "sent") {
    return NextResponse.json({ ok: true, ...result });
  }

  return NextResponse.json(
    {
      ok: false,
      ...result,
      error:
        result.status === "not_configured"
          ? "No WhatsApp API provider is configured in your server environment variables yet."
          : result.error || "Failed to send test WhatsApp receipt.",
    },
    { status: result.status === "not_configured" ? 503 : 502 },
  );
}
