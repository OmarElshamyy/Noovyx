import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedServerUser } from "../../../../lib/supabase/server";
import {
  getConfiguredWhatsAppProvider,
  sendWhatsAppOrderReceipt,
} from "../../../../lib/whatsappServer";

export async function GET() {
  const { isAdmin } = await getAuthenticatedServerUser().catch(() => ({
    supabase: null,
    user: null,
    isAdmin: false,
  }));

  if (!isAdmin) {
    return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
  }

  const status = getConfiguredWhatsAppProvider();
  return NextResponse.json({
    configured: status.configured,
    provider: status.provider,
    providerLabel: status.providerLabel,
  });
}

export async function POST(req: NextRequest) {
  const { isAdmin } = await getAuthenticatedServerUser().catch(() => ({
    supabase: null,
    user: null,
    isAdmin: false,
  }));

  if (!isAdmin) {
    return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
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
