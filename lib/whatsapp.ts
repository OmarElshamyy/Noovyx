import { formatCurrency } from "../products";
import type { AdminOrder, CartItem, Product, ProductVariant } from "../types";

/**
 * Normalizes a phone number into digits suitable for https://wa.me/<digits>.
 * Handles Egyptian local numbers like "01012345678" -> "201012345678",
 * international "+20 10 1234 5678" -> "201012345678", and "0020..." -> "20...".
 */
export function normalizeWhatsAppNumber(raw: string | null | undefined): string {
  if (!raw) return "";
  let digits = String(raw).replace(/[^0-9]/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }
  // Egyptian mobile numbers: 010 / 011 / 012 / 015 (11 digits starting with 01)
  if (/^01[0125]\d{8}$/.test(digits)) {
    return `20${digits.slice(1)}`;
  }
  return digits;
}

export function buildWhatsAppUrl(phoneNumber: string | null | undefined, message: string): string {
  const digits = normalizeWhatsAppNumber(phoneNumber);
  const encoded = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function formatProductWhatsAppMessage({
  product,
  variant,
  quantity,
  unitPrice,
  greeting = "Hello Noovyx! I would like to order this product:",
}: {
  product: Product;
  variant?: ProductVariant;
  quantity: number;
  unitPrice: number;
  greeting?: string;
}): string {
  const safeQty = Math.max(1, Math.trunc(quantity || 1));
  const total = unitPrice * safeQty;
  const lines = [
    greeting.trim() || "Hello Noovyx! I would like to order:",
    "",
    `• Product: ${product.name}`,
    ...(variant?.title ? [`• Version: ${variant.title}`] : []),
    `• Category: ${product.category}`,
    `• Quantity: ${safeQty}`,
    `• Unit Price: ${formatCurrency(unitPrice)}`,
    `• Total: ${formatCurrency(total)}`,
    `• Payment: Cash on Delivery (COD)`,
  ];

  if (typeof window !== "undefined") {
    const slug = encodeURIComponent(product.slug || product.id);
    lines.push(`• Link: ${window.location.origin}/products/${slug}`);
  }

  lines.push("", "Please confirm availability and delivery details.");
  return lines.join("\n");
}

export function formatCheckoutOrderWhatsAppMessage({
  orderId,
  items,
  subtotal,
  customerName,
  contact,
  address,
  notes,
  greeting = "Hello Noovyx! Here are my order details:",
}: {
  orderId?: string;
  items: CartItem[];
  subtotal: number;
  customerName?: string;
  contact?: string;
  address?: string;
  notes?: string;
  greeting?: string;
}): string {
  const lines: string[] = [
    greeting.trim() || "Hello Noovyx! Here are my order details:",
    "",
  ];

  if (orderId) {
    lines.push(`Order ID: #${orderId}`);
  }

  lines.push("Items:");
  items.forEach((item, idx) => {
    const unitPrice = item.variant?.priceOverride ?? item.product.price;
    const versionSuffix = item.variant?.title ? ` (${item.variant.title})` : "";
    lines.push(
      `${idx + 1}. ${item.quantity}x ${item.product.name}${versionSuffix} — ${formatCurrency(unitPrice * item.quantity)}`,
    );
  });

  lines.push("", `Subtotal: ${formatCurrency(subtotal)}`);
  lines.push("Payment: Cash on Delivery (COD)");

  const cleanName = customerName?.trim();
  const cleanContact = contact?.trim();
  const cleanAddress = address?.trim();
  const cleanNotes = notes?.trim();

  if (cleanName || cleanContact || cleanAddress) {
    lines.push("", "Delivery Details:");
    if (cleanName) lines.push(`• Name: ${cleanName}`);
    if (cleanContact) lines.push(`• Phone: ${cleanContact}`);
    if (cleanAddress) lines.push(`• Address: ${cleanAddress}`);
  }

  if (cleanNotes) {
    lines.push(`• Notes: ${cleanNotes}`);
  }

  lines.push("", "Please confirm my order and delivery timing.");
  return lines.join("\n");
}

export const DEFAULT_WHATSAPP_RECEIPT_GREETING =
  "Thank you for your order! Here is your official Noovyx order receipt:";

export const DEFAULT_WHATSAPP_RECEIPT_FOOTER =
  "Our team will confirm stock and delivery timing with you shortly. Thank you for shopping with Noovyx!";

export const DEFAULT_WHATSAPP_PAYMENT_METHOD = "Cash on Delivery (COD)";

export const DEFAULT_WHATSAPP_RECEIPT_TEMPLATE = `*{{store_name}} — Order Receipt*
Order ID: *#{{order_id}}*

{{greeting}}

*Order Summary:*
{{items}}

{{totals}}
Payment Method: {{payment_method}}

*Delivery Details:*
Name: {{customer_name}}
Address: {{address}}{{notes_block}}

{{footer}}`;

export const WHATSAPP_RECEIPT_PLACEHOLDERS: { token: string; label: string }[] = [
  { token: "{{store_name}}", label: "Store name" },
  { token: "{{order_id}}", label: "Order ID" },
  { token: "{{customer_name}}", label: "Customer name" },
  { token: "{{phone}}", label: "Phone" },
  { token: "{{greeting}}", label: "Greeting" },
  { token: "{{items}}", label: "Items list" },
  { token: "{{subtotal}}", label: "Subtotal" },
  { token: "{{total}}", label: "Total" },
  { token: "{{totals}}", label: "Totals block" },
  { token: "{{payment_method}}", label: "Payment method" },
  { token: "{{address}}", label: "Address" },
  { token: "{{notes}}", label: "Notes" },
  { token: "{{notes_block}}", label: "Notes line" },
  { token: "{{status}}", label: "Order status" },
  { token: "{{footer}}", label: "Footer" },
];

export type WhatsAppReceiptData = {
  orderId: string;
  orderNumber?: string;
  customerName: string;
  contact: string;
  address: string;
  notes?: string;
  status?: string;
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

export const SAMPLE_WHATSAPP_RECEIPT_ORDER: WhatsAppReceiptData = {
  orderId: "NX-1042",
  orderNumber: "NX-1042",
  customerName: "Ahmed Hassan",
  contact: "01012345678",
  address: "Cairo - Nasr City",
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
};

export function renderWhatsAppReceipt(
  order: WhatsAppReceiptData,
  options?: {
    storeName?: string;
    greeting?: string;
    footer?: string;
    paymentMethod?: string;
    receiptTemplate?: string;
  },
): string {
  const storeName = (options?.storeName || "NOOVYX").trim();
  const displayId = (order.orderNumber || order.orderId || "").trim();
  const total = order.grandTotal ?? order.subtotal;
  const greeting =
    options?.greeting?.trim() || DEFAULT_WHATSAPP_RECEIPT_GREETING;
  const footer =
    options?.footer !== undefined
      ? options.footer.trim()
      : DEFAULT_WHATSAPP_RECEIPT_FOOTER;
  const paymentMethod =
    options?.paymentMethod?.trim() || DEFAULT_WHATSAPP_PAYMENT_METHOD;
  const template =
    options?.receiptTemplate?.trim() || DEFAULT_WHATSAPP_RECEIPT_TEMPLATE;

  const itemsText = order.items
    .map((item, idx) => {
      const versionPart = item.variantTitle ? ` (${item.variantTitle})` : "";
      return `${idx + 1}. ${item.quantity}× ${item.name}${versionPart} — ${formatCurrency(item.unitPrice * item.quantity)}`;
    })
    .join("\n");

  const totalsLines: string[] = [`Subtotal: ${formatCurrency(order.subtotal)}`];
  if (typeof order.discountAmount === "number" && order.discountAmount > 0) {
    totalsLines.push(`Discount: -${formatCurrency(order.discountAmount)}`);
  }
  if (typeof order.shippingFee === "number" && order.shippingFee > 0) {
    totalsLines.push(`Shipping: ${formatCurrency(order.shippingFee)}`);
  }
  if (typeof order.codFee === "number" && order.codFee > 0) {
    totalsLines.push(`COD Fee: ${formatCurrency(order.codFee)}`);
  }
  totalsLines.push(`*Total: ${formatCurrency(total)}*`);
  const totalsText = totalsLines.join("\n");

  const cleanNotes = order.notes?.trim() || "";
  const notesBlock = cleanNotes ? `\nNotes: ${cleanNotes}` : "";

  const replacements: Record<string, string> = {
    "{{store_name}}": storeName,
    "{{order_id}}": displayId,
    "{{customer_name}}": order.customerName,
    "{{phone}}": order.contact,
    "{{greeting}}": greeting,
    "{{items}}": itemsText,
    "{{subtotal}}": formatCurrency(order.subtotal),
    "{{total}}": formatCurrency(total),
    "{{totals}}": totalsText,
    "{{payment_method}}": paymentMethod,
    "{{address}}": order.address,
    "{{notes}}": cleanNotes,
    "{{notes_block}}": notesBlock,
    "{{status}}": (order.status || "new").toUpperCase(),
    "{{footer}}": footer,
  };

  let rendered = template;
  for (const [token, value] of Object.entries(replacements)) {
    rendered = rendered.split(token).join(value);
  }

  return rendered.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function formatAdminOrderWhatsAppMessage(order: AdminOrder): string {
  const displayId = order.orderNumber || order.id;
  const itemLines = order.items.map((item, idx) => {
    const versionSuffix = item.variantTitle ? ` (${item.variantTitle})` : "";
    return `${idx + 1}. ${item.quantity}x ${item.name}${versionSuffix} — ${formatCurrency(item.unitPrice * item.quantity)}`;
  });

  const lines = [
    `Hello ${order.customerName}, this is Noovyx confirming your order #${displayId}:`,
    "",
    ...itemLines,
    "",
    `Total: ${formatCurrency(order.grandTotal ?? order.subtotal)} (Cash on Delivery)`,
    `Delivery Address: ${order.address}`,
    `Current Status: ${order.status.toUpperCase()}`,
    "",
    "Please reply to confirm your order and preferred delivery time.",
  ];

  return lines.join("\n");
}
