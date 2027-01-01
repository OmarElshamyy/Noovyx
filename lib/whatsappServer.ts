import { formatCurrency } from "../products";
import { normalizeWhatsAppNumber, renderWhatsAppReceipt, type WhatsAppReceiptData } from "./whatsapp";

export type WhatsAppProviderName = "meta" | "waha" | "evolution" | "ultramsg" | "twilio" | "webhook";

export type WhatsAppReceiptOrder = WhatsAppReceiptData;

export type WhatsAppSendResult = {
  status: "sent" | "not_configured" | "failed" | "disabled";
  provider?: WhatsAppProviderName;
  error?: string;
};

export type WhatsAppProviderHealth = {
  configured: boolean;
  provider: WhatsAppProviderName | null;
  providerLabel: string;
  healthy: boolean;
  sessionStatus?: string;
  accountPhoneMasked?: string;
  detail?: string;
};

function sanitizeProviderError(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.slice(0, 180) || "Upstream provider returned an error.";
}

function maskPhoneDigits(digits: string): string {
  const clean = String(digits || "").replace(/[^0-9]/g, "");
  if (clean.length <= 4) return clean ? "***" : "";
  return `${clean.slice(0, 4)}***${clean.slice(-2)}`;
}

function validateWahaBaseUrl(
  raw: string,
): { ok: true; baseUrl: string } | { ok: false; reason: string } {
  const trimmed = String(raw || "").trim();
  if (!trimmed) {
    return { ok: false, reason: "WAHA_API_URL is empty." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: "WAHA_API_URL is not a valid URL." };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: "WAHA_API_URL must not contain embedded credentials." };
  }

  const host = parsed.hostname.toLowerCase();
  if (host === "169.254.169.254" || host === "0.0.0.0" || host === "[::]") {
    return { ok: false, reason: "WAHA_API_URL points to a blocked internal address." };
  }

  const isLocalhost = host === "localhost" || host === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocalhost)) {
    return { ok: false, reason: "WAHA_API_URL must use HTTPS (HTTP is only allowed for localhost)." };
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, "");
  return { ok: true, baseUrl: `${parsed.origin}${normalizedPath}` };
}

export function getConfiguredWhatsAppProvider(): {
  configured: boolean;
  provider: WhatsAppProviderName | null;
  providerLabel: string;
} {
  if (process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() && process.env.WHATSAPP_ACCESS_TOKEN?.trim()) {
    return { configured: true, provider: "meta", providerLabel: "Meta WhatsApp Cloud API" };
  }
  const wahaUrl = process.env.WAHA_API_URL?.trim();
  const wahaKey = process.env.WAHA_API_KEY?.trim();
  if (wahaUrl && wahaKey && validateWahaBaseUrl(wahaUrl).ok) {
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
    footer?: string;
    paymentMethod?: string;
    receiptTemplate?: string;
  },
): string {
  return renderWhatsAppReceipt(order, options);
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
  const urlCheck = validateWahaBaseUrl(process.env.WAHA_API_URL || "");
  if (!urlCheck.ok) {
    return {
      status: "failed",
      provider: "waha",
      error: urlCheck.reason,
    };
  }

  const apiKey = process.env.WAHA_API_KEY?.trim();
  if (!apiKey) {
    return {
      status: "failed",
      provider: "waha",
      error: "WAHA_API_KEY is required and not configured.",
    };
  }

  const baseUrl = urlCheck.baseUrl;
  const session = process.env.WAHA_SESSION?.trim() || "default";
  const authHeaders: Record<string, string> = {
    "X-Api-Key": apiKey,
  };

  // Anti-ban check: skip sending when the recipient phone is not registered on WhatsApp
  let chatId = `${toDigits}@c.us`;
  try {
    const checkRes = await fetch(
      `${baseUrl}/api/contacts/check-exists?phone=${encodeURIComponent(toDigits)}&session=${encodeURIComponent(session)}`,
      {
        method: "GET",
        headers: authHeaders,
        signal: AbortSignal.timeout(5000),
      },
    );

    if (checkRes.status === 401 || checkRes.status === 403) {
      return {
        status: "failed",
        provider: "waha",
        error: "WAHA authentication failed (check WAHA_API_KEY).",
      };
    }

    if (checkRes.ok) {
      const checkData = (await checkRes.json().catch(() => null)) as {
        numberExists?: boolean;
        chatId?: string;
      } | null;
      if (checkData && checkData.numberExists === false) {
        return {
          status: "failed",
          provider: "waha",
          error: "Recipient phone number is not registered on WhatsApp.",
        };
      }
      if (checkData?.chatId) {
        chatId = checkData.chatId;
      }
    }
  } catch {
    // If check-exists times out transiently, continue to sendText below
  }

  const payload = JSON.stringify({
    session,
    chatId,
    text: message,
    linkPreview: false,
  });

  const postSend = () =>
    fetch(`${baseUrl}/api/sendText`, {
      method: "POST",
      headers: {
        ...authHeaders,
        "Content-Type": "application/json",
      },
      body: payload,
      signal: AbortSignal.timeout(8000),
    });

  let res: Response | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await postSend();
      if (res.ok || ![502, 503, 504].includes(res.status) || attempt === 1) {
        break;
      }
    } catch (err) {
      lastError = err;
      if (attempt === 1) {
        throw err;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 600));
  }

  if (!res) {
    throw lastError instanceof Error ? lastError : new Error("Failed to contact WAHA gateway.");
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return {
      status: "failed",
      provider: "waha",
      error: `WAHA ${res.status}: ${sanitizeProviderError(errText)}`,
    };
  }

  return { status: "sent", provider: "waha" };
}

export async function checkWhatsAppProviderHealth(): Promise<WhatsAppProviderHealth> {
  const providerInfo = getConfiguredWhatsAppProvider();
  if (!providerInfo.configured || !providerInfo.provider) {
    const rawWahaUrl = process.env.WAHA_API_URL?.trim();
    const rawWahaKey = process.env.WAHA_API_KEY?.trim();
    if (rawWahaUrl && !rawWahaKey) {
      return {
        configured: false,
        provider: null,
        providerLabel: "WAHA misconfigured",
        healthy: false,
        detail: "WAHA_API_KEY is required for secure WAHA connections.",
      };
    }
    if (rawWahaUrl) {
      const check = validateWahaBaseUrl(rawWahaUrl);
      if (!check.ok) {
        return {
          configured: false,
          provider: null,
          providerLabel: "WAHA misconfigured",
          healthy: false,
          detail: check.reason,
        };
      }
    }
    return {
      configured: false,
      provider: null,
      providerLabel: "Not configured",
      healthy: false,
    };
  }

  if (providerInfo.provider !== "waha") {
    return {
      ...providerInfo,
      healthy: true,
      detail: "Provider environment variables are configured.",
    };
  }

  const urlCheck = validateWahaBaseUrl(process.env.WAHA_API_URL || "");
  const apiKey = process.env.WAHA_API_KEY?.trim() || "";
  const session = process.env.WAHA_SESSION?.trim() || "default";

  if (!urlCheck.ok || !apiKey) {
    return {
      ...providerInfo,
      healthy: false,
      sessionStatus: "MISCONFIGURED",
      detail: !urlCheck.ok ? urlCheck.reason : "WAHA_API_KEY is missing.",
    };
  }

  try {
    const res = await fetch(
      `${urlCheck.baseUrl}/api/sessions/${encodeURIComponent(session)}`,
      {
        method: "GET",
        headers: {
          "X-Api-Key": apiKey,
        },
        signal: AbortSignal.timeout(5000),
      },
    );

    if (res.status === 401 || res.status === 403) {
      return {
        ...providerInfo,
        healthy: false,
        sessionStatus: "UNAUTHORIZED",
        detail: "WAHA rejected X-Api-Key (verify WAHA_API_KEY in Vercel).",
      };
    }

    if (res.status === 404) {
      return {
        ...providerInfo,
        healthy: false,
        sessionStatus: "NOT_FOUND",
        detail: `WAHA session "${session}" not found (verify WAHA_SESSION in Vercel).`,
      };
    }

    if (!res.ok) {
      return {
        ...providerInfo,
        healthy: false,
        sessionStatus: `HTTP_${res.status}`,
        detail: `WAHA returned HTTP ${res.status} while checking session health.`,
      };
    }

    const data = (await res.json().catch(() => ({}))) as {
      status?: string;
      me?: { id?: string };
    };
    const sessionStatus = data.status || "UNKNOWN";
    const healthy = sessionStatus === "WORKING";
    const rawPhone = data.me?.id ? String(data.me.id).split("@")[0] : "";
    const accountPhoneMasked = rawPhone ? maskPhoneDigits(rawPhone) : undefined;

    return {
      ...providerInfo,
      healthy,
      sessionStatus,
      accountPhoneMasked,
      detail: healthy
        ? "WAHA gateway reachable and session is WORKING."
        : `WAHA reachable, but session status is ${sessionStatus}.`,
    };
  } catch {
    return {
      ...providerInfo,
      healthy: false,
      sessionStatus: "UNREACHABLE",
      detail: "Could not reach WAHA gateway URL (verify tunnel & PC are online).",
    };
  }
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
    footer?: string;
    paymentMethod?: string;
    receiptTemplate?: string;
    customMessage?: string;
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

  const message = options?.customMessage?.trim()
    ? options.customMessage.trim().slice(0, 4000)
    : formatCustomerOrderReceipt(order, {
        storeName: options?.storeName,
        greeting: options?.greeting,
        footer: options?.footer,
        paymentMethod: options?.paymentMethod,
        receiptTemplate: options?.receiptTemplate,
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
