import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "../../../../../lib/supabase/admin";
import { getAuthenticatedServerUser } from "../../../../../lib/supabase/server";
import { loadStorefrontConfig } from "../../../../../storefrontConfig";
import { sendWhatsAppOrderReceipt } from "../../../../../lib/whatsappServer";

export async function POST(req: NextRequest) {
  const { user, isAdmin } = await getAuthenticatedServerUser().catch(() => ({
    supabase: null,
    user: null,
    isAdmin: false,
  }));

  if (!user || !isAdmin) {
    return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
  }

  let body: { orderId?: string; customMessage?: string } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";
  if (!orderId) {
    return NextResponse.json({ error: "orderId is required." }, { status: 400 });
  }

  const hasCustomMessage = typeof body.customMessage === "string" && body.customMessage.trim().length > 0;
  if (typeof body.customMessage === "string" && body.customMessage.length > 4000) {
    return NextResponse.json(
      { error: "Custom receipt message must be 4000 characters or fewer." },
      { status: 400 },
    );
  }

  const supabaseAdmin = getSupabaseAdminClient();
  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase admin client is not configured." }, { status: 503 });
  }

  const { data: orderRow, error: fetchError } = await supabaseAdmin
    .from("orders")
    .select(
      "id, order_number, customer_name, contact, address, notes, status, subtotal, shipping_fee, cod_fee, discount_amount, grand_total, order_items(name, variant_title, unit_price, quantity)",
    )
    .eq("id", orderId)
    .single();

  if (fetchError || !orderRow) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  const row = orderRow as Record<string, unknown>;
  const rawItems = Array.isArray(row.order_items) ? row.order_items : [];
  const items = rawItems.map((it) => {
    const item = it as Record<string, unknown>;
    return {
      name: String(item.name || ""),
      variantTitle: item.variant_title ? String(item.variant_title) : undefined,
      quantity: Math.max(1, Math.trunc(Number(item.quantity) || 1)),
      unitPrice: Math.max(0, Number(item.unit_price) || 0),
    };
  });

  const cmsConfig = await loadStorefrontConfig().catch(() => null);
  const result = await sendWhatsAppOrderReceipt(
    {
      orderId: String(row.id),
      orderNumber: row.order_number ? String(row.order_number) : undefined,
      customerName: String(row.customer_name || ""),
      contact: String(row.contact || ""),
      address: String(row.address || ""),
      notes: row.notes ? String(row.notes) : "",
      status: row.status ? String(row.status) : "new",
      subtotal: Number(row.subtotal) || 0,
      shippingFee: row.shipping_fee !== null && row.shipping_fee !== undefined ? Number(row.shipping_fee) : null,
      codFee: row.cod_fee !== null && row.cod_fee !== undefined ? Number(row.cod_fee) : null,
      discountAmount:
        row.discount_amount !== null && row.discount_amount !== undefined ? Number(row.discount_amount) : null,
      grandTotal: row.grand_total !== null && row.grand_total !== undefined ? Number(row.grand_total) : null,
      items,
    },
    {
      enabled: true,
      storeName: cmsConfig?.header?.brandTitle || "NOOVYX",
      greeting: cmsConfig?.whatsappOrder?.greetingTemplate,
      footer: cmsConfig?.whatsappOrder?.footerTemplate,
      paymentMethod: cmsConfig?.whatsappOrder?.paymentMethodLabel,
      receiptTemplate: cmsConfig?.whatsappOrder?.receiptTemplate,
      customMessage: hasCustomMessage ? body.customMessage!.trim() : undefined,
    },
  );

  if (result.status === "sent" || result.status === "failed") {
    try {
      const currentStatus = String(row.status || "new");
      await supabaseAdmin.from("order_events").insert({
        order_id: String(row.id),
        from_status: currentStatus,
        to_status: currentStatus,
        actor_id: user.id,
        actor_label: "admin-whatsapp-receipt",
        note:
          result.status === "sent"
            ? `Admin WhatsApp receipt sent via ${result.provider}${hasCustomMessage ? " (edited)" : ""}`
            : `Admin WhatsApp receipt failed (${result.provider}): ${result.error || "Unknown error"}`,
      });
    } catch {}
  }

  if (result.status === "sent") {
    return NextResponse.json({ ok: true, status: result.status, provider: result.provider }, { status: 200 });
  }

  return NextResponse.json(
    {
      ok: false,
      status: result.status,
      provider: result.provider,
      error:
        result.status === "not_configured"
          ? "No WhatsApp API provider is configured in your server environment variables yet."
          : result.error || "Failed to send WhatsApp receipt.",
    },
    { status: result.status === "not_configured" ? 503 : 502 },
  );
}
