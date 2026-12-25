import { formatCurrency } from "../products";
import { normalizeWhatsAppNumber } from "./whatsapp";

export type WhatsAppProviderName = "meta" | "waha" | "evolution" | "ultramsg" | "twilio" | "webhook";

export type WhatsAppReceiptOrder = {
  orderId: string;
  orderNumber?: string;
  customerName: string;
  contact: string;
  address: string;
  notes?: string;
  subtotal: number;
  shippingFee?: number | null;
  codFee?: number | null;
  discountAmount?: number | null;
  grandTotal?: number | null;
  items: {
    name: string;
    variantTitle?: string;
    quantity: number;
    unitPrice: number;
  }[];
};

export type WhatsAppSendResult = {
  status: "sent" | "not_configured" | "failed" | "disabled";
  provider?: WhatsAppProviderName;
  error?: string;
};

export function getConfiguredWhatsAppProvider(): {
  configured: boolean;
  provider: WhatsAppProviderName | null;
  providerLabel: string;
} {
  if (process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() && process.env.WHATSAPP_ACCESS_TOKEN?.trim()) {
    return { configured: true, provider: "meta", providerLabel: "Meta WhatsApp Cloud API" };
  }
  if (process.env.WAHA_API_URL?.trim()) {
    return { configured: true, provider: "waha", providerLabel: "WAHA Self-Hosted WhatsApp" };
  }
  if (
    process.env.EVOLUTION_API_URL?.trim() &&
    process.env.EVOLUTION_API_KEY?.trim() &&
    process.env.EVOLUTION_INSTANCE?.trim()
  ) {
    return { configured: true, provider: "evolution", providerLabel: "Evolution API Self-Hosted WhatsApp" };
  }
  if (process.env.ULTRAMSG_INSTANCE_ID?.trim() && process.env.ULTRAMSG_TOKEN?.trim()) {
    return { configured: true, provider: "ultramsg", providerLabel: "UltraMsg WhatsApp Gateway" };
  }
  if (
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
    process.env.TWILIO_AUTH_TOKEN?.trim() &&
    process.env.TWILIO_WHATSAPP_FROM?.trim()
  ) {
    return { configured: true, provider: "twilio", providerLabel: "Twilio WhatsApp API" };
  }
  if (process.env.WHATSAPP_WEBHOOK_URL?.trim()) {
    return { configured: true, provider: "webhook", providerLabel: "Custom WhatsApp Webhook" };
  }
  return { configured: false, provider: null, providerLabel: "Not configured" };
}

export function formatCustomerOrderReceipt(
  order: WhatsAppReceiptOrder,
  options?: {
    storeName?: string;
    greeting?: string;
  },
): string {
  const storeName = (options?.storeName || "NOOVYX").trim();
  const displayId = order.orderNumber || order.orderId;
  const total = order.grandTotal ?? order.subtotal;

  const lines: string[] = [
    `*${storeName} — Order Receipt*`,
    `Order ID: *#${displayId}*`,
    "",
    options?.greeting?.trim()
      ? options.greeting.trim()
      : `Thank you, ${order.customerName}! Your order request has been received.`,
    "",
    "*Order Summary:*",
  ];

  order.items.forEach((item, idx) => {
    const versionPart = item.variantTitle ? ` (${item.variantTitle})` : "";
    lines.push(
      `${idx + 1}. ${item.quantity}× ${item.name}${versionPart} — ${formatCurrency(item.unitPrice * item.quantity)}`,
    );
  });

  lines.push("");
  lines.push(`Subtotal: ${formatCurrency(order.subtotal)}`);
  if (typeof order.discountAmount === "number" && order.discountAmount > 0) {
    lines.push(`Discount: -${formatCurrency(order.discountAmount)}`);
  }
  if (typeof order.shippingFee === "number" && order.shippingFee > 0) {
    lines.push(`Shipping: ${formatCurrency(order.shippingFee)}`);
  }
  if (typeof order.codFee === "number" && order.codFee > 0) {
    lines.push(`COD Fee: ${formatCurrency(order.codFee)}`);
  }
  lines.push(`*Total: ${formatCurrency(total)}*`);
  lines.push("Payment Method: Cash on Delivery (COD)");

  lines.push("", "*Delivery Details:*", `Name: ${order.customerName}`, `Address: ${order.address}`);
  if (order.notes?.trim()) {
    lines.push(`Notes: ${order.notes.trim()}`);
  }

  lines.push(
    "",
    "Our team will confirm stock and delivery timing with you shortly. Thank you for shopping with Noovyx!",
  );

  return lines.join("\n");
}

async function sendViaMetaCloudApi(
  toDigits: string,
  message: string,
  order: WhatsAppReceiptOrder,
): Promise<WhatsAppSendResult> {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID!.trim();
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN!.trim();
  const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || "v21.0";
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME?.trim();
  const templateLang = process.env.WHATSAPP_TEMPLATE_LANG?.trim() || "en_US";

  const displayId = order.orderNumber || order.orderId;
  const itemsSummary = order.items
    .map((i) => `${i.quantity}x ${i.name}${i.variantTitle ? ` (${i.variantTitle})` : ""}`)
    .join(", ")
    .slice(0, 500);
  const totalFormatted = formatCurrency(order.grandTotal ?? order.subtotal);

  const payload = templateName
    ? {
        messaging_product: "whatsapp",
        to: toDigits,
        type: "template",
        template: {
          name: templateName,
          language: { code: templateLang },
          components: [
            {
              type: "body",
              parameters: [
                { type: "text", text: order.customerName.slice(0, 80) },
                { type: "text", text: `#${displayId}` },
                { type: "text", text: itemsSummary },
                { type: "text", text: totalFormatted },
                { type: "text", text: order.address.slice(0, 200) },
              ],
            },
          ],
        },
      }
    : {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: toDigits,
        type: "text",
        text: {
          preview_url: false,
          body: message,
        },
      };

  const res = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(6000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return {
      status: "failed",
      provider: "meta",
      error: `Meta API ${res.status}: ${errText.slice(0, 200)}`,
    };
  }

  return { status: "sent", provider: "meta" };
}

async function sendViaWaha(toDigits: string, message: string): Promise<WhatsAppSendResult> {
  const baseUrl = process.env.WAHA_API_URL!.trim().replace(/\/+$/, "");
  const apiKey = process.env.WAHA_API_KEY?.trim();
  const session = process.env.WAHA_SESSION?.trim() || "default";

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers["X-Api-Key"] = apiKey;
  }

  const res = await fetch(`${baseUrl}/api/sendText`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      session,
      chatId: `${toDigits}@c.us`,
      text: message,
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return {
      status: "failed",
      provider: "waha",
      error: `WAHA ${res.status}: ${errText.slice(0, 200)}`,
    };
  }

  return { status: "sent", provider: "waha" };
}

async function sendViaEvolution(toDigits: string, message: string): Promise<WhatsAppSendResult> {
  const baseUrl = process.env.EVOLUTION_API_URL!.trim().replace(/\/+$/, "");
  const apiKey = process.env.EVOLUTION_API_KEY!.trim();
  const instance = process.env.EVOLUTION_INSTANCE!.trim();

  const res = await fetch(`${baseUrl}/message/sendText/${encodeURIComponent(instance)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: apiKey,
    },
    body: JSON.stringify({
      number: toDigits,
      text: message,
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return {
      status: "failed",
      provider: "evolution",
      error: `Evolution API ${res.status}: ${errText.slice(0, 200)}`,
    };
  }

  return { status: "sent", provider: "evolution" };
}

async function sendViaUltraMsg(toDigits: string, message: string): Promise<WhatsAppSendResult> {
  const instanceId = process.env.ULTRAMSG_INSTANCE_ID!.trim();
  const token = process.env.ULTRAMSG_TOKEN!.trim();

  const body = new URLSearchParams({
    token,
    to: `+${toDigits}`,
    body: message,
  });

  const res = await fetch(`https://api.ultramsg.com/${encodeURIComponent(instanceId)}/messages/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(6000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return {
      status: "failed",
      provider: "ultramsg",
      error: `UltraMsg ${res.status}: ${errText.slice(0, 200)}`,
    };
  }

  return { status: "sent", provider: "ultramsg" };
}

async function sendViaTwilio(toDigits: string, message: string): Promise<WhatsAppSendResult> {
  const sid = process.env.TWILIO_ACCOUNT_SID!.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN!.trim();
  const rawFrom = process.env.TWILIO_WHATSAPP_FROM!.trim();
  const from = rawFrom.startsWith("whatsapp:") ? rawFrom : `whatsapp:+${normalizeWhatsAppNumber(rawFrom)}`;
  const to = `whatsapp:+${toDigits}`;

  const body = new URLSearchParams({
    From: from,
    To: to,
    Body: message,
  });

  const authHeader = Buffer.from(`${sid}:${authToken}`).toString("base64");
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${authHeader}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
    signal: AbortSignal.timeout(6000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return {
      status: "failed",
      provider: "twilio",
      error: `Twilio ${res.status}: ${errText.slice(0, 200)}`,
    };
  }

  return { status: "sent", provider: "twilio" };
}

async function sendViaWebhook(
  toDigits: string,
  message: string,
  order: WhatsAppReceiptOrder,
): Promise<WhatsAppSendResult> {
  const url = process.env.WHATSAPP_WEBHOOK_URL!.trim();
  const secret = process.env.WHATSAPP_WEBHOOK_SECRET?.trim();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (secret) {
    headers.Authorization = `Bearer ${secret}`;
    headers["x-webhook-secret"] = secret;
  }

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      event: "order.receipt",
      to: toDigits,
      phoneE164: `+${toDigits}`,
      message,
      order: {
        id: order.orderId,
        orderNumber: order.orderNumber || order.orderId,
        customerName: order.customerName,
        address: order.address,
        notes: order.notes || "",
        subtotal: order.subtotal,
        grandTotal: order.grandTotal ?? order.subtotal,
        items: order.items,
      },
    }),
    signal: AbortSignal.timeout(6000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return {
      status: "failed",
      provider: "webhook",
      error: `Webhook ${res.status}: ${errText.slice(0, 200)}`,
    };
  }

  return { status: "sent", provider: "webhook" };
}

/**
 * Sends a WhatsApp order receipt from the store to the customer's phone number.
 * Never throws; returns a structured status so checkout stays resilient even if
 * no WhatsApp provider is configured or the upstream provider temporarily fails.
 */
export async function sendWhatsAppOrderReceipt(
  order: WhatsAppReceiptOrder,
  options?: {
    enabled?: boolean;
    storeName?: string;
    greeting?: string;
  },
): Promise<WhatsAppSendResult> {
  if (options?.enabled === false) {
    return { status: "disabled" };
  }

  const providerInfo = getConfiguredWhatsAppProvider();
  if (!providerInfo.configured || !providerInfo.provider) {
    return { status: "not_configured" };
  }

  const toDigits = normalizeWhatsAppNumber(order.contact);
  if (!toDigits || toDigits.length < 8) {
    return {
      status: "failed",
      provider: providerInfo.provider,
      error: "Customer phone number could not be formatted for WhatsApp.",
    };
  }

  const message = formatCustomerOrderReceipt(order, {
    storeName: options?.storeName,
    greeting: options?.greeting,
  });

  try {
    if (providerInfo.provider === "meta") {
      return await sendViaMetaCloudApi(toDigits, message, order);
    }
    if (providerInfo.provider === "waha") {
      return await sendViaWaha(toDigits, message);
    }
    if (providerInfo.provider === "evolution") {
      return await sendViaEvolution(toDigits, message);
    }
    if (providerInfo.provider === "ultramsg") {
      return await sendViaUltraMsg(toDigits, message);
    }
    if (providerInfo.provider === "twilio") {
      return await sendViaTwilio(toDigits, message);
    }
    return await sendViaWebhook(toDigits, message, order);
  } catch (err) {
    return {
      status: "failed",
      provider: providerInfo.provider,
      error: err instanceof Error ? err.message : "Network error sending WhatsApp receipt.",
    };
  }
}
