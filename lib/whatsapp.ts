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
