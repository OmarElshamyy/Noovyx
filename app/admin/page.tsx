"use client";

import {
  ChangeEvent,
  DragEvent,
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  getIdTokenResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "../../firebase";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { getDataBackendMode } from "../../lib/supabase/env";
import { uploadImageToSupabaseStorage } from "../../lib/supabase/storage";
import {
  deleteOrder,
  getAdminOrders,
  updateOrderStatus,
} from "../../orderService";
import { PRODUCT_CATEGORIES, formatCurrency, products as seedProducts } from "../../products";
import {
  deleteCategory,
  deleteProduct,
  getAdminProducts,
  getCategories,
  saveCategory,
  saveProduct,
  saveProductsBatch,
} from "../../productService";
import type { AdminOrder, CategoryRecord, OrderStatus, Product, ProductCategory, ProductVariant } from "../../types";
import {
  DEFAULT_STOREFRONT_CONFIG,
  loadStorefrontConfig,
   sanitizeImageSrc,
  saveStorefrontConfig,
  type StorefrontConfig,
} from "../../storefrontConfig";
import { AdminHomepageEditor } from "../components/AdminHomepageEditor";
import { AdminGscPanel } from "../components/AdminGscPanel";
import { buildWhatsAppUrl, renderWhatsAppReceipt } from "../../lib/whatsapp";

type AdminTab = "homepage" | "catalog" | "quick-add" | "bulk" | "orders" | "seo";

type ToastMessage = {
  type: "idle" | "success" | "error";
  text: string;
};

type CategoryPreset = {
  category: ProductCategory;
  label: string;
  icon: string;
  initials: string;
  defaultPrice: number;
  defaultSpecs: string[];
  defaultDescription: string;
  stock: number;
  lowAlert: number;
};

const CATEGORY_PRESETS: Record<string, CategoryPreset> = {
  IEMs: {
    category: "IEMs",
    label: "IEM Monitors",
    icon: "🎧",
    initials: "KZ",
    defaultPrice: 850,
    defaultSpecs: [
      "Dynamic driver architecture",
      "0.75mm 2-pin detachable cable",
      "Acoustic noise isolation",
      "3.5mm gold-plated jack",
    ],
    defaultDescription:
      "High-fidelity in-ear monitor tuned for clarity, strong staging, and immersive gaming audio.",
    stock: 18,
    lowAlert: 4,
  },
  Wireless: {
    category: "Wireless",
    label: "Wireless Gear",
    icon: "📡",
    initials: "WL",
    defaultPrice: 1250,
    defaultSpecs: [
      "Bluetooth 5.3 low-latency",
      "High-capacity charging case",
      "ENC clear voice pickup",
      "Ergonomic secure ear fit",
    ],
    defaultDescription:
      "True wireless audio solution engineered for low latency, clear calls, and long battery life.",
    stock: 15,
    lowAlert: 3,
  },
  Cables: {
    category: "Cables",
    label: "Upgrade Cables",
    icon: "🔌",
    initials: "CB",
    defaultPrice: 650,
    defaultSpecs: [
      "High-purity braided OFC conductors",
      "0.75mm / 0.78mm 2-pin fit",
      "3.5mm gold-plated plug",
      "Soft anti-tangle outer jacket",
    ],
    defaultDescription:
      "Audiophile braided upgrade cable designed for clean signal transmission and zero microphonics.",
    stock: 20,
    lowAlert: 4,
  },
  "Ear tips": {
    category: "Ear tips",
    label: "Acoustic Tips",
    icon: "🔘",
    initials: "ET",
    defaultPrice: 280,
    defaultSpecs: [
      "Medical-grade soft silicone",
      "S/M/L multi-size pack",
      "Enhanced acoustic seal",
      "Universal nozzle diameter",
    ],
    defaultDescription:
      "Premium replacement acoustic ear tips for enhanced comfort, sub-bass seal, and fatigue-free fit.",
    stock: 25,
    lowAlert: 5,
  },
  Cases: {
    category: "Cases",
    label: "Hard Cases",
    icon: "🧳",
    initials: "CS",
    defaultPrice: 380,
    defaultSpecs: [
      "Shockproof rigid protective shell",
      "Interior soft velvet lining",
      "Internal mesh cable organizer",
      "Compact pocket-friendly profile",
    ],
    defaultDescription:
      "Protective hard case engineered to keep in-ear monitors, cables, and adapters safe on the go.",
    stock: 15,
    lowAlert: 3,
  },
  DACs: {
    category: "DACs",
    label: "DAC Dongles",
    icon: "⚡",
    initials: "DC",
    defaultPrice: 950,
    defaultSpecs: [
      "High-performance decoding chipset",
      "32-bit / 384kHz PCM support",
      "Type-C universal input",
      "Low noise floor output",
    ],
    defaultDescription:
      "High-resolution portable DAC and headphone amplifier for powerful mobile audio decoding.",
    stock: 12,
    lowAlert: 3,
  },
};

const ADMIN_UIDS = (process.env.NEXT_PUBLIC_ADMIN_UIDS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const MAX_IMAGE_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);

const blankProduct: Product = {
  id: "",
  slug: "",
  name: "",
  category: "IEMs",
  price: 0,
  image: "KZ",
  imageUrl: "",
  imageUrls: [],
  description: "",
  specs: [],
  inStock: true,
  stockQuantity: 15,
  lowStockThreshold: 3,
  isActive: true,
  featured: false,
};

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function stockLabel(product: Product) {
  if (product.stockQuantity <= 0) return "Out";
  if (product.stockQuantity <= product.lowStockThreshold) return "Low";
  return "In";
}

function normalizeImagePath(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("http://")) {
    return "";
  }
  if (
    trimmed.startsWith("/") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:")
  ) {
    return sanitizeImageSrc(trimmed);
  }
  return sanitizeImageSrc(`/products/${trimmed}`);
}

async function hasValidImageMagicBytes(file: File): Promise<boolean> {
  try {
    const buffer = await file.slice(0, 12).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 4) return false;
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    const isPng =
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    // JPEG: FF D8 FF
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    // WEBP: "RIFF"...."WEBP"
    const isWebp =
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;

    return isPng || isJpeg || isWebp;
  } catch {
    return false;
  }
}

async function compressImageFile(file: File): Promise<string> {
  if (!ALLOWED_IMAGE_MIMES.has(file.type)) {
    throw new Error("Only PNG, JPEG, and WEBP raster images are allowed (SVG is blocked).");
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    throw new Error("Image file exceeds the 5 MB maximum size limit.");
  }
  const magicValid = await hasValidImageMagicBytes(file);
  if (!magicValid) {
    throw new Error("Invalid image file header (magic-byte verification failed).");
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const maxDimension = 900;
        let width = img.width;
        let height = img.height;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas context unavailable for safe image re-encoding."));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/png");
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error("Failed to load image file."));
      img.src = e.target?.result as string;
    };
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.readAsDataURL(file);
  });
}

type AdminSessionUser = {
  uid: string;
  email: string | null;
  provider: "supabase" | "firebase";
  firebaseUser?: User;
  appMetadata?: Record<string, unknown>;
};

export default function AdminPage() {
  const backendMode = getDataBackendMode();
  const [user, setUser] = useState<AdminSessionUser | null>(null);
  const [adminState, setAdminState] = useState<"checking" | "claim" | "document" | "unknown">("checking");
  const [activeTab, setActiveTab] = useState<AdminTab>("homepage");
  const [cmsConfig, setCmsConfig] = useState<StorefrontConfig>(DEFAULT_STOREFRONT_CONFIG);
  const [isSavingCms, setIsSavingCms] = useState(false);
  const [isSyncingSeed, setIsSyncingSeed] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [categoryDraftLabels, setCategoryDraftLabels] = useState<Record<string, string>>({});
  const [newCategoryLabel, setNewCategoryLabel] = useState("");
  const [isSavingCategory, setIsSavingCategory] = useState(false);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [editingProduct, setEditingProduct] = useState<Product>(blankProduct);
  const [editingOriginalId, setEditingOriginalId] = useState<string | null>(null);
  const [specText, setSpecText] = useState("");
  const [urlDraft, setUrlDraft] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"All" | ProductCategory>("All");
  const [stockFilter, setStockFilter] = useState<"All" | "Visible" | "Hidden" | "Featured" | "Low" | "Out">("All");
  const [orderFilter, setOrderFilter] = useState<"All" | OrderStatus>("All");
  const [orderSearch, setOrderSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState<ToastMessage>({ type: "idle", text: "" });
  const [isDragging, setIsDragging] = useState(false);

  // Bulk state
  const [bulkText, setBulkText] = useState("");
  const [bulkParsed, setBulkParsed] = useState<Product[]>([]);
  const [isBulkUploading, setIsBulkUploading] = useState(false);

  // Top Banner Manager State
  const [bannerImages, setBannerImages] = useState<string[]>([
    "/products/kz-castor-bass.png",
    "/products/kz-zsn-pro-x.png",
    "/products/kz-zs10-pro-2.png",
    "/products/kz-az09-wireless.png",
    "/products/kz-am02-dac.png",
  ]);
  const [bannerTitles, setBannerTitles] = useState<string[]>([
    "KZ Castor Bass Edition",
    "KZ ZSN Pro X",
    "KZ ZS10 Pro 2",
    "KZ AZ09 Wireless",
    "KZ AM02 DAC",
  ]);
  const [bannerImage, setBannerImage] = useState<string>("/products/kz-castor-bass.png");
  const [bannerProductName, setBannerProductName] = useState<string>("KZ Castor Bass Edition");
  const [activePreviewIdx, setActivePreviewIdx] = useState<number>(0);
  const [isShuffleEnabled, setIsShuffleEnabled] = useState<boolean>(true);
  const [shuffleIntervalSec, setShuffleIntervalSec] = useState<number>(5);
  const [customBannerUrl, setCustomBannerUrl] = useState<string>("");
  const [bannerSearch, setBannerSearch] = useState<string>("");
  const [isPublishingBanner, setIsPublishingBanner] = useState<boolean>(false);
  const [failedLoginCount, setFailedLoginCount] = useState<number>(0);
  const [loginLockedUntil, setLoginLockedUntil] = useState<number>(0);
  const [loginError, setLoginError] = useState<string>("");
  const [variantUrlDrafts, setVariantUrlDrafts] = useState<Record<number, string>>({});
  const [previewVariantIdx, setPreviewVariantIdx] = useState<number>(0);
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [receiptModalOrder, setReceiptModalOrder] = useState<AdminOrder | null>(null);
  const [receiptModalText, setReceiptModalText] = useState<string>("");
  const [isSendingCustomReceipt, setIsSendingCustomReceipt] = useState<boolean>(false);
  const [cmsSubTabRequest, setCmsSubTabRequest] = useState<{ tab: "whatsapp"; nonce: number } | null>(null);

  const hasAdminAccess = adminState === "claim" || adminState === "document";

  // Load full Homepage CMS configuration only after admin authorization
  useEffect(() => {
    if (!user || !hasAdminAccess) return;
    loadStorefrontConfig()
      .then((loaded) => {
        setCmsConfig(loaded);
      })
      .catch(() => {});
  }, [backendMode, hasAdminAccess, user]);

  async function handleSaveCmsConfig(nextConfig?: StorefrontConfig) {
    if (!hasAdminAccess) {
      showToast("error", "Unauthorized: Admin privileges required.");
      return;
    }
    const toSave = nextConfig || cmsConfig;
    setIsSavingCms(true);
    try {
      await saveStorefrontConfig(toSave);
      showToast("success", "Published all Homepage settings & content to Live Store!");
    } catch (error) {
      showToast(
        "error",
        error instanceof Error ? error.message : "Saved locally, but Firestore sync failed."
      );
    } finally {
      setIsSavingCms(false);
    }
  }

  // Load Top Banner settings and playlist only after admin authorization
  useEffect(() => {
    if (!user || !hasAdminAccess) return;
    if (typeof window !== "undefined") {
      const savedHero = localStorage.getItem("kz_hero_image");
      const savedTitle = localStorage.getItem("kz_hero_title");
      if (savedHero) setBannerImage(savedHero);
      if (savedTitle) setBannerProductName(savedTitle);
    }
    if (backendMode === "firebase" && db) {
      getDoc(doc(db, "settings", "storefront"))
        .then((snap) => {
          if (snap.exists()) {
            const data = snap.data();
            if (Array.isArray(data.heroImages) && data.heroImages.length > 0) {
              setBannerImages(data.heroImages);
              if (Array.isArray(data.heroTitles) && data.heroTitles.length === data.heroImages.length) {
                setBannerTitles(data.heroTitles);
              }
            } else if (data.heroImage) {
              setBannerImages([data.heroImage]);
              setBannerTitles([data.heroProductName || "Featured Hardware"]);
            }
            if (typeof data.shuffle === "boolean") {
              setIsShuffleEnabled(data.shuffle);
            }
            if (typeof data.intervalSeconds === "number") {
              setShuffleIntervalSec(data.intervalSeconds);
            }
            if (data.heroImage) setBannerImage(data.heroImage);
            if (data.heroProductName) setBannerProductName(data.heroProductName);
          }
        })
        .catch(() => {});
    }
  }, [backendMode, hasAdminAccess, user]);

  // Admin banner preview slideshow rotation
  useEffect(() => {
    if (!isShuffleEnabled || bannerImages.length <= 1) return;
    const timer = setInterval(() => {
      setActivePreviewIdx((prev) => (prev + 1) % bannerImages.length);
    }, shuffleIntervalSec * 1000);
    return () => clearInterval(timer);
  }, [isShuffleEnabled, bannerImages.length, shuffleIntervalSec]);

  function addImageToBanner(url: string, name?: string) {
    const trimmed = url.trim();
    if (!trimmed) return;
    const label = name || "Hardware Showcase";
    if (bannerImages.includes(trimmed)) {
      showToast("error", `"${label}" is already in the banner playlist.`);
      return;
    }
    setBannerImages((prev) => [...prev, trimmed]);
    setBannerTitles((prev) => [...prev, label]);
    showToast("success", `Added "${label}" to banner playlist.`);
  }

  function removeImageFromBanner(index: number) {
    if (bannerImages.length <= 1) {
      showToast("error", "The banner must have at least one image.");
      return;
    }
    setBannerImages((prev) => prev.filter((_, i) => i !== index));
    setBannerTitles((prev) => prev.filter((_, i) => i !== index));
    setActivePreviewIdx(0);
    showToast("success", "Removed image from banner playlist.");
  }

  function moveBannerImage(index: number, direction: "up" | "down") {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= bannerImages.length) return;
    const newImages = [...bannerImages];
    const newTitles = [...bannerTitles];
    const tempImg = newImages[index];
    const tempTitle = newTitles[index];
    newImages[index] = newImages[targetIndex];
    newTitles[index] = newTitles[targetIndex];
    newImages[targetIndex] = tempImg;
    newTitles[targetIndex] = tempTitle;
    setBannerImages(newImages);
    setBannerTitles(newTitles);
    setActivePreviewIdx(targetIndex);
  }

  async function handlePublishBannerPlaylist() {
    if (bannerImages.length === 0) {
      showToast("error", "Please add at least one image to the banner.");
      return;
    }
    setIsPublishingBanner(true);
    try {
      const primaryImage = bannerImages[0];
      const primaryTitle = bannerTitles[0] || "Flagship Showcase";
      if (typeof window !== "undefined") {
        localStorage.setItem("kz_hero_image", primaryImage);
        localStorage.setItem("kz_hero_title", primaryTitle);
      }
      if (backendMode === "firebase" && db) {
        await setDoc(
          doc(db, "settings", "storefront"),
          {
            heroImages: bannerImages,
            heroTitles: bannerTitles,
            heroImage: primaryImage,
            heroProductName: primaryTitle,
            shuffle: isShuffleEnabled,
            intervalSeconds: shuffleIntervalSec,
            updatedAt: new Date().toISOString(),
          },
          { merge: true },
        );
      }
      showToast("success", `Published ${bannerImages.length} banner images with shuffle to live store!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to publish banner settings";
      showToast("error", msg);
    } finally {
      setIsPublishingBanner(false);
    }
  }

  const fileInputRef = useRef<HTMLInputElement>(null);
  const bulkFileRef = useRef<HTMLInputElement>(null);
  const cmsAutoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function handleCmsConfigChange(nextConfig: StorefrontConfig) {
    const isVisibilityToggle =
      cmsConfig.announcement.enabled !== nextConfig.announcement.enabled ||
      cmsConfig.hero.enabled !== nextConfig.hero.enabled ||
      cmsConfig.bestSellers.enabled !== nextConfig.bestSellers.enabled ||
      cmsConfig.soundFinder.enabled !== nextConfig.soundFinder.enabled ||
      cmsConfig.newReleases.enabled !== nextConfig.newReleases.enabled ||
      cmsConfig.catalogSection.enabled !== nextConfig.catalogSection.enabled ||
      cmsConfig.reviews.enabled !== nextConfig.reviews.enabled ||
      cmsConfig.trust.enabled !== nextConfig.trust.enabled ||
      cmsConfig.blog.enabled !== nextConfig.blog.enabled ||
      cmsConfig.supportStrip.enabled !== nextConfig.supportStrip.enabled ||
      (cmsConfig.recentlyViewed?.enabled !== false) !== (nextConfig.recentlyViewed?.enabled !== false) ||
      cmsConfig.finalCta.enabled !== nextConfig.finalCta.enabled ||
      (cmsConfig.footer.enabled !== false) !== (nextConfig.footer.enabled !== false) ||
      (cmsConfig.header.showSearch !== false) !== (nextConfig.header.showSearch !== false) ||
      JSON.stringify(cmsConfig.header.navLinks) !== JSON.stringify(nextConfig.header.navLinks) ||
      JSON.stringify(cmsConfig.header.drawerCategories) !== JSON.stringify(nextConfig.header.drawerCategories) ||
      JSON.stringify(cmsConfig.catalogSection.categories) !== JSON.stringify(nextConfig.catalogSection.categories) ||
      cmsConfig.announcement.messages.length !== nextConfig.announcement.messages.length ||
      cmsConfig.hero.slides.length !== nextConfig.hero.slides.length ||
      cmsConfig.hero.trustBadges.length !== nextConfig.hero.trustBadges.length ||
      cmsConfig.soundFinder.styles.length !== nextConfig.soundFinder.styles.length ||
      cmsConfig.reviews.items.length !== nextConfig.reviews.items.length ||
      cmsConfig.trust.items.length !== nextConfig.trust.items.length ||
      cmsConfig.blog.articles.length !== nextConfig.blog.articles.length ||
      (cmsConfig.faq?.enabled !== false) !== (nextConfig.faq?.enabled !== false) ||
      (cmsConfig.faq?.items?.length || 0) !== (nextConfig.faq?.items?.length || 0) ||
      (cmsConfig.whatsappOrder?.enabled !== false) !== (nextConfig.whatsappOrder?.enabled !== false) ||
      (cmsConfig.whatsappOrder?.showProductButton !== false) !== (nextConfig.whatsappOrder?.showProductButton !== false) ||
      (cmsConfig.whatsappOrder?.showCheckoutButton !== false) !== (nextConfig.whatsappOrder?.showCheckoutButton !== false) ||
      Boolean(cmsConfig.whatsappOrder?.autoOpenAfterOrder) !== Boolean(nextConfig.whatsappOrder?.autoOpenAfterOrder) ||
      cmsConfig.supportStrip.items.length !== nextConfig.supportStrip.items.length;

    setCmsConfig(nextConfig);
    if (cmsAutoSaveTimerRef.current) {
      clearTimeout(cmsAutoSaveTimerRef.current);
    }

    if (isVisibilityToggle) {
      saveStorefrontConfig(nextConfig)
        .then(() => {
          showToast("success", "Section visibility saved & published to Live Store!");
        })
        .catch((err) => {
          showToast("error", err instanceof Error ? err.message : "Failed to sync section visibility.");
        });
    } else {
      cmsAutoSaveTimerRef.current = setTimeout(() => {
        saveStorefrontConfig(nextConfig).catch((err) => {
          showToast("error", err instanceof Error ? err.message : "Failed to sync storefront changes.");
        });
      }, 300);
    }
  }

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev.text === text ? { type: "idle", text: "" } : prev));
    }, 4000);
  }, []);

  const stats = useMemo(
    () => ({
      total: products.length,
      active: products.filter((p) => p.isActive).length,
      low: products.filter((p) => p.stockQuantity > 0 && p.stockQuantity <= p.lowStockThreshold).length,
      out: products.filter((p) => p.stockQuantity <= 0).length,
    }),
    [products],
  );

  const orderStats = useMemo(
    () => ({
      total: orders.length,
      new: orders.filter((o) => o.status === "new").length,
      confirmed: orders.filter((o) => o.status === "confirmed").length,
      fulfilled: orders.filter((o) => o.status === "fulfilled").length,
      cancelled: orders.filter((o) => o.status === "cancelled").length,
      revenue: orders
        .filter((o) => o.status !== "cancelled")
        .reduce((sum, o) => sum + (o.subtotal || 0), 0),
    }),
    [orders],
  );

  const filteredProducts = useMemo(() => {
    const search = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      const matchSearch =
        !search ||
        p.name.toLowerCase().includes(search) ||
        p.slug.toLowerCase().includes(search) ||
        p.category.toLowerCase().includes(search);
      const matchCat = categoryFilter === "All" || p.category === categoryFilter;
      const matchStock =
        stockFilter === "All" ||
        (stockFilter === "Visible" && p.isActive) ||
        (stockFilter === "Hidden" && !p.isActive) ||
        (stockFilter === "Featured" && p.featured) ||
        (stockFilter === "Low" && p.stockQuantity > 0 && p.stockQuantity <= p.lowStockThreshold) ||
        (stockFilter === "Out" && p.stockQuantity <= 0);

      return matchSearch && matchCat && matchStock;
    });
  }, [categoryFilter, productSearch, products, stockFilter]);

  const filteredOrders = useMemo(() => {
    const search = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      const matchFilter = orderFilter === "All" || o.status === orderFilter;
      const matchSearch =
        !search ||
        o.customerName.toLowerCase().includes(search) ||
        o.contact.toLowerCase().includes(search) ||
        o.address.toLowerCase().includes(search) ||
        o.items.some((i) => i.name.toLowerCase().includes(search));
      return matchFilter && matchSearch;
    });
  }, [orderFilter, orderSearch, orders]);

  const availableCategories = useMemo(() => {
    const fromDb = categories.map((c) => c.label).filter(Boolean);
    const base = fromDb.length > 0 ? fromDb : [...PRODUCT_CATEGORIES];
    const fromProducts = products.map((p) => p.category).filter(Boolean);
    const current = editingProduct.category ? [editingProduct.category] : [];
    return Array.from(new Set([...base, ...fromProducts, ...current]));
  }, [categories, editingProduct.category, products]);

  const refreshCategories = useCallback(async () => {
    try {
      const loaded = await getCategories();
      setCategories(loaded);
      setCategoryDraftLabels(Object.fromEntries(loaded.map((c) => [c.id, c.label])));
    } catch {
      // Fallback to default PRODUCT_CATEGORIES when table is unavailable
    }
  }, []);

  const refreshProducts = useCallback(async () => {
    try {
      const loadedProducts = await getAdminProducts();
      if (loadedProducts.length > 0) {
        setProducts(loadedProducts);
      } else {
        setProducts(seedProducts);
      }
    } catch (error) {
      setProducts(seedProducts);
      showToast(
        "error",
        error instanceof Error ? error.message : "Loaded local catalog fallback.",
      );
    }
  }, [showToast]);

  async function handleSyncSeedCatalog() {
    if (!window.confirm("Sync all current catalog products & visibility settings to Firestore?")) return;
    setIsSyncingSeed(true);
    try {
      const listToSync = products.length > 0 ? products : seedProducts;
      await saveProductsBatch(listToSync);
      for (const item of listToSync) {
        await saveProduct(item);
      }
      await refreshProducts();
      showToast("success", `Synced ${listToSync.length} products to live store!`);
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Failed to sync catalog.");
    } finally {
      setIsSyncingSeed(false);
    }
  }

  async function handleBulkVisibility(makeActive: boolean) {
    const targets = filteredProducts.filter((p) => p.isActive !== makeActive);
    if (targets.length === 0) {
      showToast("success", `All listed products are already ${makeActive ? "visible" : "hidden"}.`);
      return;
    }
    const updatedList = targets.map((p) => ({ ...p, isActive: makeActive }));
    const targetIds = new Set(targets.map((p) => p.id));
    setProducts((prev) =>
      prev.map((p) => (targetIds.has(p.id) ? { ...p, isActive: makeActive } : p)),
    );
    try {
      await saveProductsBatch(updatedList);
      showToast(
        "success",
        `${makeActive ? "Shown" : "Hidden"} ${updatedList.length} product(s) on the website homepage.`,
      );
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to update visibility.");
    }
  }

  const refreshOrders = useCallback(async () => {
    try {
      const loadedOrders = await getAdminOrders();
      setOrders(loadedOrders);
    } catch (error) {
      showToast(
        "error",
        error instanceof Error ? error.message : "Could not load orders. Check permissions.",
      );
    }
  }, [showToast]);

  const refreshAdminData = useCallback(async () => {
    await Promise.all([refreshProducts(), refreshOrders(), refreshCategories()]);
  }, [refreshCategories, refreshOrders, refreshProducts]);

  async function handleCreateCategory(e?: FormEvent) {
    if (e) e.preventDefault();
    const label = newCategoryLabel.trim();
    if (!label) {
      showToast("error", "Enter a category name first.");
      return;
    }
    setIsSavingCategory(true);
    try {
      await saveCategory({
        label,
        sortOrder: categories.length,
        isVisible: true,
      });
      await refreshCategories();
      setNewCategoryLabel("");
      showToast("success", `Added category "${label}".`);
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not add category.");
    } finally {
      setIsSavingCategory(false);
    }
  }

  async function handleRenameCategory(cat: CategoryRecord) {
    const nextLabel = (categoryDraftLabels[cat.id] ?? cat.label).trim();
    if (!nextLabel) {
      showToast("error", "Category name cannot be empty.");
      return;
    }
    if (nextLabel === cat.label) return;
    setIsSavingCategory(true);
    try {
      await saveCategory({
        ...cat,
        label: nextLabel,
      });
      if (editingProduct.category === cat.label) {
        setEditingProduct((prev) => ({ ...prev, category: nextLabel }));
      }
      if (categoryFilter === cat.label) {
        setCategoryFilter(nextLabel);
      }
      await Promise.all([refreshCategories(), refreshProducts()]);
      showToast("success", `Renamed category "${cat.label}" to "${nextLabel}".`);
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not rename category.");
    } finally {
      setIsSavingCategory(false);
    }
  }

  async function handleDeleteCategory(cat: CategoryRecord) {
    if (!window.confirm(`Delete category "${cat.label}"? Categories with active products cannot be deleted until products are moved.`)) {
      return;
    }
    setIsSavingCategory(true);
    try {
      await deleteCategory(cat.id);
      if (categoryFilter === cat.label) {
        setCategoryFilter("All");
      }
      await refreshCategories();
      showToast("success", `Deleted category "${cat.label}".`);
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not delete category.");
    } finally {
      setIsSavingCategory(false);
    }
  }

  const refreshAdminState = useCallback(async (currentUser: AdminSessionUser) => {
    try {
      if (currentUser.provider === "supabase") {
        const meta = currentUser.appMetadata || {};
        if (meta.role === "admin" || meta.is_admin === true) {
          setAdminState("claim");
        } else {
          setAdminState("unknown");
        }
        return;
      }

      if (!currentUser.firebaseUser) {
        setAdminState("unknown");
        return;
      }
      const token = await getIdTokenResult(currentUser.firebaseUser, true);
      if (token.claims.admin === true) {
        setAdminState("claim");
        return;
      }
      if (ADMIN_UIDS.includes(currentUser.uid)) {
        setAdminState("document");
        return;
      }
      if (db) {
        const adminDoc = await getDoc(doc(db, "admins", currentUser.uid));
        setAdminState(adminDoc.exists() ? "document" : "unknown");
        return;
      }
      setAdminState("unknown");
    } catch {
      setAdminState("unknown");
    }
  }, []);

  useEffect(() => {
    if (backendMode === "supabase" || backendMode === "hybrid") {
      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        let active = true;
        supabase.auth
          .getUser()
          .then(({ data }) => {
            if (!active) return;
            if (data.user) {
              const mapped: AdminSessionUser = {
                uid: data.user.id,
                email: data.user.email ?? null,
                provider: "supabase",
                appMetadata: (data.user.app_metadata || {}) as Record<string, unknown>,
              };
              setUser(mapped);
              void refreshAdminState(mapped);
            } else {
              setUser(null);
              setAdminState("checking");
            }
            setIsLoading(false);
          })
          .catch(() => {
            if (active) setIsLoading(false);
          });

        const {
          data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, session) => {
          if (!active) return;
          if (session?.user) {
            const mapped: AdminSessionUser = {
              uid: session.user.id,
              email: session.user.email ?? null,
              provider: "supabase",
              appMetadata: (session.user.app_metadata || {}) as Record<string, unknown>,
            };
            setUser(mapped);
            void refreshAdminState(mapped);
          } else {
            setUser(null);
            setAdminState("checking");
          }
        });

        return () => {
          active = false;
          subscription.unsubscribe();
        };
      }
      if (backendMode === "supabase") {
        setIsLoading(false);
        showToast("error", "Supabase Auth is not configured.");
        return;
      }
    }

    if (!auth) {
      setIsLoading(false);
      showToast("error", "Firebase Auth is not configured.");
      return;
    }

    return onAuthStateChanged(auth, (nextUser) => {
      if (nextUser) {
        const mapped: AdminSessionUser = {
          uid: nextUser.uid,
          email: nextUser.email,
          provider: "firebase",
          firebaseUser: nextUser,
        };
        setUser(mapped);
        void refreshAdminState(mapped);
      } else {
        setUser(null);
        setAdminState("checking");
      }
      setIsLoading(false);
    });
  }, [backendMode, refreshAdminState, showToast]);

  useEffect(() => {
    if (!user || !hasAdminAccess) return;
    refreshAdminData();
  }, [hasAdminAccess, refreshAdminData, user]);

  // Real-time incoming order feed via Supabase Realtime when active
  useEffect(() => {
    if (!user || !hasAdminAccess || user.provider !== "supabase") return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    const channel = supabase
      .channel("admin-orders-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders" },
        () => {
          void refreshOrders();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [hasAdminAccess, refreshOrders, user]);

  async function handleAdminSignOut() {
    try {
      await fetch("/api/admin-gate", { method: "DELETE" });
    } catch {}
    if (backendMode === "supabase" || backendMode === "hybrid") {
      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        await supabase.auth.signOut();
      }
    }
    if (auth) {
      await signOut(auth);
    }
    window.location.href = "/";
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginError("");

    const now = Date.now();
    if (loginLockedUntil > now) {
      const waitSec = Math.ceil((loginLockedUntil - now) / 1000);
      const msg = `Too many failed attempts. Please wait ${waitSec}s before trying again.`;
      setLoginError(msg);
      showToast("error", msg);
      return;
    }

    try {
      if (backendMode === "supabase" || backendMode === "hybrid") {
        const supabase = getSupabaseBrowserClient();
        if (!supabase) {
          throw new Error("Supabase is not configured.");
        }
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          throw error;
        }
      } else {
        if (!auth) return;
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
      setPassword("");
      setLoginError("");
      setFailedLoginCount(0);
      setLoginLockedUntil(0);
      showToast("success", "Signed in successfully.");
    } catch (err) {
      const nextCount = failedLoginCount + 1;
      setFailedLoginCount(nextCount);
      const rawMessage = err instanceof Error ? err.message : String(err || "");
      const isCredentialError = /invalid login credentials|wrong-password|user-not-found|invalid-credential/i.test(
        rawMessage,
      );
      if (nextCount >= 5) {
        setLoginLockedUntil(Date.now() + 60_000);
        const msg = "Too many failed sign-in attempts. Locked for 60 seconds.";
        setLoginError(msg);
        showToast("error", msg);
      } else {
        const msg = isCredentialError || !rawMessage
          ? "Invalid email or password."
          : `Sign-in error: ${rawMessage}`;
        setLoginError(msg);
        showToast("error", msg);
      }
    }
  }

  // --- Product Editing & Quick Add helpers ---

  function getCategoryPreset(category: ProductCategory): CategoryPreset {
    if (CATEGORY_PRESETS[category]) {
      return CATEGORY_PRESETS[category];
    }
    const clean = category.trim() || "Product";
    return {
      category: clean,
      label: clean,
      icon: "🏷️",
      initials: clean.slice(0, 2).toUpperCase() || "NX",
      defaultPrice: 650,
      defaultSpecs: ["Verified authentic gear", "1-year local warranty"],
      defaultDescription: `Premium ${clean} engineered for reliable performance.`,
      stock: 15,
      lowAlert: 3,
    };
  }

  function applyPreset(category: ProductCategory) {
    const preset = CATEGORY_PRESETS[category];

    setEditingProduct((prev) => ({
      ...prev,
      category,
      image: !editingOriginalId && preset ? preset.initials : prev.image || category.slice(0, 2).toUpperCase(),
      price: prev.price > 0 ? prev.price : preset?.defaultPrice ?? prev.price,
      stockQuantity: prev.stockQuantity > 0 ? prev.stockQuantity : preset?.stock ?? prev.stockQuantity,
      lowStockThreshold: prev.lowStockThreshold > 0 ? prev.lowStockThreshold : preset?.lowAlert ?? 3,
      description: prev.description || preset?.defaultDescription || "",
      specs: prev.specs.length > 0 ? prev.specs : preset?.defaultSpecs ?? [],
    }));

    if (specText.trim() === "" && preset) {
      setSpecText(preset.defaultSpecs.join("\n"));
    }
  }

  function startNewProduct(category: ProductCategory = "IEMs") {
    const preset = getCategoryPreset(category);
    setEditingOriginalId(null);
    setEditingProduct({
      ...blankProduct,
      category,
      image: preset.initials,
      price: preset.defaultPrice,
      stockQuantity: preset.stock,
      lowStockThreshold: preset.lowAlert,
      description: preset.defaultDescription,
      specs: preset.defaultSpecs,
    });
    setSpecText(preset.defaultSpecs.join("\n"));
    setUrlDraft("");
    setVariantUrlDrafts({});
    setPreviewVariantIdx(0);
    setActiveTab("quick-add");
  }

  function cloneProduct(product: Product) {
    const copyName = `${product.name} (Copy)`;
    const copySlug = slugify(`${product.slug}-copy-${Date.now().toString().slice(-4)}`);
    const clonedVariants = (product.variants || []).map((v, idx) => ({
      ...v,
      id: "",
      productId: copySlug,
      sku: undefined,
      position: idx,
    }));
    setEditingOriginalId(null);
    setEditingProduct({
      ...product,
      id: copySlug,
      slug: copySlug,
      name: copyName,
      stockQuantity: Math.max(1, product.stockQuantity),
      variants: clonedVariants,
      hasVariants: clonedVariants.length > 0,
      featured: false,
    });
    setSpecText(product.specs.join("\n"));
    setUrlDraft("");
    setVariantUrlDrafts({});
    setPreviewVariantIdx(0);
    setActiveTab("quick-add");
    showToast("success", `Cloned "${product.name}". Edit details and click Save.`);
  }

  function selectForEdit(product: Product) {
    setEditingOriginalId(product.id);
    setEditingProduct({
      ...product,
      variants: (product.variants || []).map((v) => ({
        ...v,
        imageUrls: Array.isArray(v.imageUrls) ? [...v.imageUrls] : [],
      })),
    });
    setSpecText(product.specs.join("\n"));
    setUrlDraft("");
    setVariantUrlDrafts({});
    setPreviewVariantIdx(0);
    setActiveTab("quick-add");
  }

  function updateField<K extends keyof Product>(field: K, value: Product[K]) {
    setEditingProduct((current) => {
      const next = { ...current, [field]: value };
      // Only auto-generate id/slug from the name while creating a new product.
      // When editing an existing product, preserve its id/slug so renaming updates the same record.
      if (field === "name" && !editingOriginalId && (!current.id || current.id === current.slug)) {
        next.slug = slugify(String(value));
        next.id = next.slug;
      }
      return next;
    });
  }

  // --- Image Handling ---

  async function handleFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    try {
      const newUrls: string[] = [];
      const folder = editingProduct.id || editingProduct.slug || slugify(editingProduct.name) || "catalog";
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.type.startsWith("image/")) continue;
        if (backendMode === "supabase" || backendMode === "hybrid") {
          const { publicUrl } = await uploadImageToSupabaseStorage(file, {
            bucket: "product-images",
            folder,
          });
          newUrls.push(publicUrl);
        } else {
          const dataUrl = await compressImageFile(file);
          newUrls.push(dataUrl);
        }
      }

      if (newUrls.length > 0) {
        setEditingProduct((prev) => {
          const combined = Array.from(new Set([...prev.imageUrls, ...newUrls])).slice(0, 8);
          return {
            ...prev,
            imageUrl: prev.imageUrl || combined[0] || "",
            imageUrls: combined,
          };
        });
        showToast(
          "success",
          backendMode === "supabase"
            ? `Uploaded ${newUrls.length} image(s) to Supabase Storage.`
            : `Added ${newUrls.length} image(s).`,
        );
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Error processing image file.");
    }
  }

  async function handleCmsImageUpload(file: File): Promise<string> {
    if (backendMode === "supabase" || backendMode === "hybrid") {
      const { publicUrl } = await uploadImageToSupabaseStorage(file, {
        bucket: "cms-assets",
        folder: "storefront",
      });
      return publicUrl;
    }
    return compressImageFile(file);
  }

  function addUrlImage() {
    const normalized = normalizeImagePath(urlDraft);
    if (!normalized) return;

    setEditingProduct((prev) => {
      const combined = Array.from(new Set([...prev.imageUrls, normalized])).slice(0, 8);
      return {
        ...prev,
        imageUrl: prev.imageUrl || normalized,
        imageUrls: combined,
      };
    });

    setUrlDraft("");
    showToast("success", "Image URL added.");
  }

  function setMainImage(url: string) {
    setEditingProduct((prev) => {
      const filtered = prev.imageUrls.filter((u) => u !== url);
      return {
        ...prev,
        imageUrl: url,
        imageUrls: [url, ...filtered],
      };
    });
  }

  function removeImage(url: string) {
    setEditingProduct((prev) => {
      const nextUrls = prev.imageUrls.filter((u) => u !== url);
      return {
        ...prev,
        imageUrl: prev.imageUrl === url ? nextUrls[0] || "" : prev.imageUrl,
        imageUrls: nextUrls,
      };
    });
  }

  // --- Product Versions / Variants Helpers ---

  function addProductVersion(presetTitle = "") {
    setEditingProduct((prev) => {
      const list = Array.isArray(prev.variants) ? [...prev.variants] : [];
      const nextIdx = list.length;
      const defaultTitle = presetTitle || `Version ${nextIdx + 1}`;
      const newVariant: ProductVariant = {
        id: "",
        productId: prev.id || prev.slug || "",
        title: defaultTitle,
        options: { version: defaultTitle },
        priceOverride: prev.price > 0 ? prev.price : 0,
        imageUrls: [],
        stockQuantity: Math.max(1, prev.stockQuantity || 5),
        inStock: true,
        isActive: true,
        position: nextIdx,
      };
      const nextList = [...list, newVariant];
      setPreviewVariantIdx(nextList.length - 1);
      return {
        ...prev,
        hasVariants: true,
        variants: nextList,
      };
    });
  }

  function updateProductVersion(index: number, patch: Partial<ProductVariant>) {
    setEditingProduct((prev) => {
      const list = Array.isArray(prev.variants) ? [...prev.variants] : [];
      if (!list[index]) return prev;
      const updated: ProductVariant = {
        ...list[index],
        ...patch,
      };
      if (patch.title !== undefined) {
        updated.options = { ...(updated.options || {}), version: patch.title };
      }
      if (patch.stockQuantity !== undefined) {
        updated.stockQuantity = Math.max(0, Math.trunc(Number(patch.stockQuantity) || 0));
        updated.inStock = updated.stockQuantity > 0;
      }
      list[index] = updated;
      return {
        ...prev,
        hasVariants: list.length > 0,
        variants: list,
      };
    });
  }

  function removeProductVersion(index: number) {
    setEditingProduct((prev) => {
      const list = Array.isArray(prev.variants) ? [...prev.variants] : [];
      const nextList = list
        .filter((_, idx) => idx !== index)
        .map((v, idx) => ({ ...v, position: idx }));
      setPreviewVariantIdx((curr) => Math.max(0, Math.min(curr, nextList.length - 1)));
      return {
        ...prev,
        hasVariants: nextList.length > 0,
        variants: nextList,
      };
    });
  }

  function moveProductVersion(index: number, dir: "up" | "down") {
    setEditingProduct((prev) => {
      const list = Array.isArray(prev.variants) ? [...prev.variants] : [];
      const target = dir === "up" ? index - 1 : index + 1;
      if (target < 0 || target >= list.length) return prev;
      const temp = list[index];
      list[index] = list[target];
      list[target] = temp;
      return {
        ...prev,
        variants: list.map((v, idx) => ({ ...v, position: idx })),
      };
    });
  }

  async function handleVariantFilesSelected(index: number, files: FileList | null) {
    if (!files || files.length === 0) return;
    try {
      const newUrls: string[] = [];
      const folder = `${editingProduct.id || editingProduct.slug || slugify(editingProduct.name) || "catalog"}/versions`;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.type.startsWith("image/")) continue;
        if (backendMode === "supabase" || backendMode === "hybrid") {
          const { publicUrl } = await uploadImageToSupabaseStorage(file, {
            bucket: "product-images",
            folder,
          });
          newUrls.push(publicUrl);
        } else {
          const dataUrl = await compressImageFile(file);
          newUrls.push(dataUrl);
        }
      }
      if (newUrls.length > 0) {
        setEditingProduct((prev) => {
          const list = Array.isArray(prev.variants) ? [...prev.variants] : [];
          const target = list[index];
          if (!target) return prev;
          const combined = Array.from(new Set([...(target.imageUrls || []), ...newUrls])).slice(0, 8);
          list[index] = { ...target, imageUrls: combined };
          return { ...prev, variants: list };
        });
        showToast("success", `Uploaded ${newUrls.length} version image(s).`);
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Error uploading version image.");
    }
  }

  function addVariantUrlImage(index: number) {
    const normalized = normalizeImagePath(variantUrlDrafts[index] || "");
    if (!normalized) return;
    setEditingProduct((prev) => {
      const list = Array.isArray(prev.variants) ? [...prev.variants] : [];
      const target = list[index];
      if (!target) return prev;
      const combined = Array.from(new Set([...(target.imageUrls || []), normalized])).slice(0, 8);
      list[index] = { ...target, imageUrls: combined };
      return { ...prev, variants: list };
    });
    setVariantUrlDrafts((prev) => ({ ...prev, [index]: "" }));
    showToast("success", "Version image URL added.");
  }

  function setVariantMainImage(index: number, url: string) {
    setEditingProduct((prev) => {
      const list = Array.isArray(prev.variants) ? [...prev.variants] : [];
      const target = list[index];
      if (!target) return prev;
      const filtered = (target.imageUrls || []).filter((u) => u !== url);
      list[index] = { ...target, imageUrls: [url, ...filtered] };
      return { ...prev, variants: list };
    });
  }

  function removeVariantImage(index: number, url: string) {
    setEditingProduct((prev) => {
      const list = Array.isArray(prev.variants) ? [...prev.variants] : [];
      const target = list[index];
      if (!target) return prev;
      list[index] = { ...target, imageUrls: (target.imageUrls || []).filter((u) => u !== url) };
      return { ...prev, variants: list };
    });
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave() {
    setIsDragging(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    handleFilesSelected(e.dataTransfer.files);
  }

  // --- Save & Delete ---

  async function handleSaveProduct(e?: FormEvent) {
    if (e) e.preventDefault();
    const productId = editingOriginalId || editingProduct.id || slugify(editingProduct.slug || editingProduct.name);
    const productSlug = editingOriginalId ? (editingProduct.slug || editingOriginalId) : productId;

    if (!productId || !editingProduct.name.trim()) {
      showToast("error", "Product name and slug are required.");
      return;
    }

    try {
      setIsSaving(true);
      const parsedSpecs = specText.split("\n").map((s) => s.trim()).filter(Boolean);
      const finalImage = editingProduct.imageUrl || editingProduct.imageUrls[0] || "";
      const baseUrls = editingProduct.imageUrls.length > 0 ? editingProduct.imageUrls : finalImage ? [finalImage] : [];
      // Persist the selected main image at position 0 (Supabase derives the main image from gallery order)
      const finalUrls = finalImage && baseUrls.includes(finalImage)
        ? [finalImage, ...baseUrls.filter((u) => u !== finalImage)]
        : baseUrls;

      const cleanedVariants: ProductVariant[] = (editingProduct.variants || [])
        .filter((v) => v && v.title.trim().length > 0)
        .map((v, idx) => ({
          ...v,
          productId,
          title: v.title.trim(),
          options: { ...(v.options || {}), version: v.title.trim() },
          priceOverride:
            v.priceOverride !== null && v.priceOverride !== undefined && Number.isFinite(Number(v.priceOverride))
              ? Math.max(0, Math.round(Number(v.priceOverride)))
              : Math.max(0, Math.round(Number(editingProduct.price) || 0)),
          imageUrls: (v.imageUrls || []).filter(Boolean).slice(0, 8),
          stockQuantity: Math.max(0, Math.trunc(Number(v.stockQuantity) || 0)),
          inStock: Math.max(0, Math.trunc(Number(v.stockQuantity) || 0)) > 0,
          isActive: v.isActive !== false,
          position: idx,
        }));

      const activeVariants = cleanedVariants.filter((v) => v.isActive);
      const totalVariantStock = activeVariants.reduce((sum, v) => sum + v.stockQuantity, 0);
      const activeVariantPrices = activeVariants
        .map((v) => Number(v.priceOverride))
        .filter((n) => Number.isFinite(n) && n > 0);
      const effectivePrice =
        activeVariantPrices.length > 0
          ? Math.min(...activeVariantPrices)
          : Math.max(0, Number(editingProduct.price));
      const effectiveStock =
        cleanedVariants.length > 0
          ? totalVariantStock
          : Math.max(0, Math.trunc(editingProduct.stockQuantity));

      const payload: Product = {
        ...editingProduct,
        id: productId,
        slug: productSlug,
        name: editingProduct.name.trim(),
        price: effectivePrice,
        stockQuantity: effectiveStock,
        lowStockThreshold: Math.max(0, Math.trunc(editingProduct.lowStockThreshold || 3)),
        inStock: effectiveStock > 0,
        imageUrl: finalImage,
        imageUrls: finalUrls,
        specs: parsedSpecs,
        hasVariants: cleanedVariants.length > 0,
        variants: cleanedVariants,
      };

      await saveProduct(payload);
      setEditingOriginalId(productId);
      setEditingProduct(payload);
      await Promise.all([refreshProducts(), refreshCategories()]);
      setIsSaving(false);
      showToast("success", `Saved "${payload.name}" successfully.`);
      setActiveTab("catalog");
    } catch (error) {
      setIsSaving(false);
      showToast("error", error instanceof Error ? error.message : "Could not save product.");
    }
  }

  async function handleDeleteProduct(productId: string, productName: string) {
    if (!window.confirm(`Delete "${productName}"? This cannot be undone.`)) return;

    try {
      await deleteProduct(productId);
      await refreshProducts();
      showToast("success", `Deleted "${productName}".`);
      if (editingProduct.id === productId) {
        startNewProduct();
      }
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not delete product.");
    }
  }

  // In-table quick updates
  async function toggleActive(product: Product) {
    const nextActive = !product.isActive;
    const updated: Product = { ...product, isActive: nextActive };
    // Optimistically update state so UI responds immediately
    setProducts((prev) =>
      prev.map((p) => (p.id === product.id ? updated : p)),
    );
    if (editingProduct.id === product.id) {
      setEditingProduct((prev) => ({ ...prev, isActive: nextActive }));
    }
    try {
      await saveProduct(updated);
      showToast(
        "success",
        `"${product.name}" is now ${nextActive ? "VISIBLE on the website" : "HIDDEN from the website"}.`,
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Saved locally, but cloud sync encountered an error.",
      );
    }
  }

  async function toggleFeatured(product: Product) {
    const nextFeatured = !product.featured;
    const updated: Product = { ...product, featured: nextFeatured };
    setProducts((prev) =>
      prev.map((p) => (p.id === product.id ? updated : p)),
    );
    if (editingProduct.id === product.id) {
      setEditingProduct((prev) => ({ ...prev, featured: nextFeatured }));
    }
    try {
      await saveProduct(updated);
      showToast(
        "success",
        `"${product.name}" ${nextFeatured ? "added to Best Sellers (Featured)" : "set to Normal (removed from Best Sellers)"}.`,
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Saved locally, but cloud sync encountered an error.",
      );
    }
  }

  async function adjustStock(product: Product, delta: number) {
    const nextStock = Math.max(0, product.stockQuantity + delta);
    try {
      await saveProduct({
        ...product,
        stockQuantity: nextStock,
        inStock: nextStock > 0,
      });
      setProducts((prev) =>
        prev.map((p) =>
          p.id === product.id ? { ...p, stockQuantity: nextStock, inStock: nextStock > 0 } : p,
        ),
      );
    } catch {
      showToast("error", "Failed to update stock.");
    }
  }

  // --- Orders helpers ---

  function buildOrderReceiptFromTemplate(order: AdminOrder): string {
    return renderWhatsAppReceipt(
      {
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        contact: order.contact,
        address: order.address,
        notes: order.notes,
        status: order.status,
        subtotal: order.subtotal,
        shippingFee: order.shippingFee,
        codFee: order.codFee,
        discountAmount: order.discountAmount,
        grandTotal: order.grandTotal,
        items: order.items.map((item) => ({
          name: item.name,
          variantTitle: item.variantTitle,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
      },
      {
        storeName: cmsConfig.header.brandTitle || "NOOVYX",
        greeting: cmsConfig.whatsappOrder?.greetingTemplate,
        footer: cmsConfig.whatsappOrder?.footerTemplate,
        paymentMethod: cmsConfig.whatsappOrder?.paymentMethodLabel,
        receiptTemplate: cmsConfig.whatsappOrder?.receiptTemplate,
      },
    );
  }

  function openOrderReceiptModal(order: AdminOrder) {
    setReceiptModalOrder(order);
    setReceiptModalText(buildOrderReceiptFromTemplate(order));
  }

  async function handleSendEditedOrderReceipt() {
    if (!receiptModalOrder || isSendingCustomReceipt) return;
    if (!receiptModalText.trim()) {
      showToast("error", "Receipt message cannot be empty.");
      return;
    }
    setIsSendingCustomReceipt(true);
    try {
      const res = await fetch("/api/admin/orders/send-receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: receiptModalOrder.id,
          customMessage: receiptModalText,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        provider?: string;
        status?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        const hint =
          data.status === "not_configured"
            ? ' Use "Open in WhatsApp App" below or configure a WhatsApp provider in Homepage CMS.'
            : "";
        showToast("error", `${data.error || "Could not send WhatsApp receipt."}${hint}`);
        return;
      }
      showToast(
        "success",
        `Edited WhatsApp receipt sent to ${receiptModalOrder.customerName} via ${data.provider}!`,
      );
      setReceiptModalOrder(null);
    } catch {
      showToast("error", "Network error while sending WhatsApp receipt.");
    } finally {
      setIsSendingCustomReceipt(false);
    }
  }

  useEffect(() => {
    if (!receiptModalOrder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setReceiptModalOrder(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [receiptModalOrder]);

  async function handleOrderStatus(orderId: string, status: OrderStatus) {
    const previousOrder = orders.find((o) => o.id === orderId);
    const shouldRefreshStock =
      previousOrder &&
      previousOrder.status !== status &&
      (previousOrder.status === "cancelled" || status === "cancelled");
    try {
      await updateOrderStatus(orderId, status);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status } : o)));
      if (shouldRefreshStock) {
        await refreshProducts();
      }
      showToast("success", `Order status updated to ${status}.`);
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not update order.");
    }
  }

  async function handleCancelOrder(orderId: string) {
    if (!window.confirm("Cancel this order and restore item stock? Order history will be preserved.")) return;
    setCancellingOrderId(orderId);
    try {
      await updateOrderStatus(orderId, "cancelled", "Cancelled from Admin Panel");
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: "cancelled" } : o)));
      await refreshProducts();
      showToast("success", "Order cancelled & inventory restored.");
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not cancel order.");
    } finally {
      setCancellingOrderId(null);
    }
  }

  async function handleDeleteOrder(order: AdminOrder) {
    const restoreStock = order.status !== "cancelled";
    const displayId = order.orderNumber || order.id;
    const confirmMsg = restoreStock
      ? `Permanently delete order #${displayId} (${order.customerName})?\n\nItem stock will be restored automatically and an audit snapshot will be saved. This cannot be undone.`
      : `Permanently delete cancelled order #${displayId} (${order.customerName})?\n\nAn audit snapshot will be saved. This cannot be undone.`;
    if (!window.confirm(confirmMsg)) return;
    setDeletingOrderId(order.id);
    try {
      await deleteOrder(order.id, restoreStock);
      setOrders((prev) => prev.filter((o) => o.id !== order.id));
      if (receiptModalOrder?.id === order.id) {
        setReceiptModalOrder(null);
      }
      if (restoreStock) {
        await refreshProducts();
      }
      showToast(
        "success",
        restoreStock
          ? `Order #${displayId} deleted & inventory restored.`
          : `Order #${displayId} deleted.`,
      );
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not delete order.");
    } finally {
      setDeletingOrderId(null);
    }
  }

  function exportBrowserLocalStorageSnapshot() {
    if (typeof window === "undefined") return;
    const keys = [
      "noovyx_catalog_state_v2",
      "noovyx_catalog_state_v1",
      "noovyx_storefront_cms_config_v2",
      "kz_storefront_cms_config_v1",
      "noovyx_storefront_cms_updated_at_v2",
      "kz_hero_image",
      "kz_hero_title",
      "kz_recently_viewed",
    ];
    const entries: Record<string, unknown> = {};
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        try {
          entries[key] = JSON.parse(raw);
        } catch {
          entries[key] = raw;
        }
      }
    }
    const payload = {
      exportedAt: new Date().toISOString(),
      origin: window.location.origin,
      entries,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `browser-localstorage-export-${Date.now()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("success", "Exported browser localStorage snapshot for ETL reconciliation.");
  }

  function copyToClipboard(text: string, label: string) {
    navigator.clipboard.writeText(text);
    showToast("success", `${label} copied to clipboard.`);
  }

  // --- Bulk Import & Export ---

  function sanitizeCsvCell(value: string): string {
    const clean = value.replace(/"/g, '""');
    const trimmed = clean.trimStart();
    if (/^[=+\-@\t\r]/.test(trimmed)) {
      return `"'${clean}"`;
    }
    return `"${clean}"`;
  }

  function parseBulkContent(text: string) {
    if (text.length > 500_000) {
      showToast("error", "Bulk input exceeds maximum size of 500 KB.");
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) {
      setBulkParsed([]);
      return;
    }

    // Try parsing as JSON first
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const raw = JSON.parse(trimmed);
        if (Array.isArray(raw)) {
          const items: Product[] = raw.slice(0, 200).map((item, idx) => {
            const name = String(item.name || `Item ${idx + 1}`).trim().slice(0, 160);
            const slug = slugify(item.slug || name).slice(0, 100);
            const rawCat = typeof item.category === "string" ? item.category.trim().slice(0, 60) : "";
            const category: ProductCategory = rawCat || "IEMs";
            const price = Math.max(0, Math.round(Number(item.price) || 0));
            const stock = Math.max(0, Math.trunc(Number(item.stockQuantity) || 15));
            const img = normalizeImagePath(String(item.imageUrl || item.imageUrls?.[0] || ""));
            const safeUrls = Array.isArray(item.imageUrls)
              ? item.imageUrls.map((u: unknown) => normalizeImagePath(String(u))).filter(Boolean).slice(0, 8)
              : img
                ? [img]
                : [];
            return {
              id: slug,
              slug,
              name,
              category,
              price,
              image: String(item.image || "KZ").slice(0, 4).toUpperCase(),
              imageUrl: img,
              imageUrls: safeUrls,
              description: String(item.description || "").trim().slice(0, 2000),
              specs: Array.isArray(item.specs)
                ? item.specs.map((s: unknown) => String(s).trim().slice(0, 200)).filter(Boolean).slice(0, 8)
                : [],
              inStock: stock > 0,
              stockQuantity: stock,
              lowStockThreshold: Math.max(0, Math.trunc(Number(item.lowStockThreshold) || 3)),
              isActive: item.isActive !== false,
              featured: Boolean(item.featured),
            };
          });
          setBulkParsed(items);
          showToast("success", `Parsed ${items.length} product(s) from JSON.`);
          return;
        }
      } catch {
        // Fall through to CSV parser
      }
    }

    // Parse as CSV: Name, Category, Price, Stock, ImageUrl, Description, Specs
    const lines = trimmed.split(/\r?\n/).filter(Boolean).slice(0, 201);
    const parsed: Product[] = [];

    // Check if line 0 is a header
    const startIndex = lines[0]?.toLowerCase().includes("name") ? 1 : 0;

    for (let i = startIndex; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      // Handle quoted CSV fields
      const matches = line.match(/(".*?"|[^",\t]+)(?=\s*[,\\t]|\s*$)/g) || line.split(",");
      const cleanCols = matches.map((m) => m.replace(/^"(.*)"$/, "$1").trim());

      const name = (cleanCols[0] || `Imported Product ${i}`).slice(0, 160);
      const catInput = (cleanCols[1] || "IEMs").trim().slice(0, 60);
      const category: ProductCategory = catInput || "IEMs";
      const price = Math.max(0, Math.round(Number(cleanCols[2]) || 500));
      const stock = Math.max(0, Math.trunc(Number(cleanCols[3]) || 15));
      const imgUrl = normalizeImagePath(cleanCols[4] || "");
      const desc = (cleanCols[5] || `High-performance ${name} audio equipment.`).slice(0, 2000);
      const rawSpecs = cleanCols[6]
        ? cleanCols[6].split(";").map((s) => s.trim().slice(0, 200)).filter(Boolean).slice(0, 8)
        : [];

      const slug = slugify(name).slice(0, 100);
      parsed.push({
        id: slug,
        slug,
        name,
        category,
        price,
        image: category.slice(0, 2).toUpperCase(),
        imageUrl: imgUrl,
        imageUrls: imgUrl ? [imgUrl] : [],
        description: desc,
        specs: rawSpecs.length > 0 ? rawSpecs : getCategoryPreset(category).defaultSpecs,
        inStock: stock > 0,
        stockQuantity: stock,
        lowStockThreshold: 3,
        isActive: true,
        featured: false,
      });
    }

    setBulkParsed(parsed);
    if (parsed.length > 0) {
      showToast("success", `Parsed ${parsed.length} product(s) from CSV.`);
    } else {
      showToast("error", "No valid products found in pasted text.");
    }
  }

  function handleBulkFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast("error", "Bulk import file exceeds the 2 MB maximum size limit.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      setBulkText(text);
      parseBulkContent(text);
    };
    reader.readAsText(file);
  }

  async function executeBulkUpload() {
    if (bulkParsed.length === 0) {
      showToast("error", "No parsed products to upload.");
      return;
    }

    try {
      setIsBulkUploading(true);
      let count = 0;
      for (const prod of bulkParsed) {
        await saveProduct(prod);
        count++;
      }
      await refreshProducts();
      setIsBulkUploading(false);
      setBulkParsed([]);
      setBulkText("");
      showToast("success", `Successfully uploaded ${count} products to Firestore!`);
      setActiveTab("catalog");
    } catch (error) {
      setIsBulkUploading(false);
      showToast("error", error instanceof Error ? error.message : "Error during bulk upload.");
    }
  }

  function downloadCsvTemplate() {
    const header = "Name,Category,Price,Stock,ImageUrl,Description,Specs";
    const sampleRows = [
      '"KZ Castor Pro","IEMs",850,15,"https://example.com/castor.jpg","Dual dynamic driver monitor with tuning switches","Dual dynamic drivers; 4 tuning switches; 0.75mm 2-pin"',
      '"KZ AZ15 Wireless Hooks","Wireless",1450,10,"https://example.com/az15.jpg","Qualcomm aptX Adaptive Bluetooth earhooks","Bluetooth 5.2; aptX Adaptive; 30h battery"',
      '"KZ 8-Core Silver Cable","Cables",450,20,"https://example.com/cable.jpg","High-purity silver-plated braided replacement cable","8-core silver-plated; 3.5mm plug; 0.75mm 2-pin"',
    ];
    const csvContent = [header, ...sampleRows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "products_import_template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("success", "Downloaded sample CSV template.");
  }

  function exportCatalogCsv() {
    const header = "Name,Category,Price,Stock,ImageUrl,Description,Specs";
    const rows = products.map((p) => {
      const cleanName = sanitizeCsvCell(p.name);
      const cleanDesc = sanitizeCsvCell(p.description);
      const cleanSpecs = sanitizeCsvCell(p.specs.join("; "));
      const cleanImg = sanitizeCsvCell(p.imageUrl || "");
      return [cleanName, p.category, p.price, p.stockQuantity, cleanImg, cleanDesc, cleanSpecs].join(
        ",",
      );
    });
    const csvContent = [header, ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `catalog_export_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("success", `Exported ${products.length} products to CSV.`);
  }

  function exportCatalogJson() {
    const jsonStr = JSON.stringify(products, null, 2);
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `catalog_export_${Date.now()}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("success", `Exported ${products.length} products to JSON.`);
  }

  // --- Auth Guards ---

  if (isLoading) {
    return <main className="admin-shell">Loading admin...</main>;
  }

  if (!user) {
    return (
      <main className="admin-login">
        {toast.type !== "idle" && (
          <aside className={`admin-toast ${toast.type}`} role="status" aria-live="polite">
            <span>{toast.type === "success" ? "✓" : "⚠"}</span>
            <span>{toast.text}</span>
          </aside>
        )}
        <section className="admin-login-panel">
          <p className="category-label">Noovyx Admin</p>
          <h1>Noovyx Command Center</h1>
          <form className="admin-form" noValidate onSubmit={handleLogin}>
            <label>
              Email
              <input
                autoComplete="email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (loginError) setLoginError("");
                }}
                required
              />
            </label>
            <label>
              Password
              <input
                autoComplete="current-password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (loginError) setLoginError("");
                }}
                required
              />
            </label>
            {loginError ? (
              <p
                role="alert"
                style={{
                  margin: "0 0 12px",
                  padding: "10px 12px",
                  borderRadius: "8px",
                  background: "rgba(239, 68, 68, 0.14)",
                  border: "1px solid rgba(239, 68, 68, 0.4)",
                  color: "#fecaca",
                  fontSize: "0.875rem",
                }}
              >
                {loginError}
              </p>
            ) : null}
            <button className="primary-button wide" type="submit">
              Sign In
            </button>
          </form>
        </section>
      </main>
    );
  }

  if (adminState === "checking") {
    return <main className="admin-shell">Verifying administrator privileges...</main>;
  }

  if (!hasAdminAccess) {
    return (
      <main className="admin-login">
        <section className="admin-login-panel">
          <p className="category-label">403 // Access Denied</p>
          <h1>Insufficient Privileges</h1>
          <p className="table-muted" style={{ marginBottom: "16px" }}>
            Signed in as <strong>{user.email}</strong>, but this account does not have administrator privileges.
          </p>
          <button
            className="primary-button wide"
            type="button"
            onClick={handleAdminSignOut}
          >
            Sign Out
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="admin-shell">
      {/* Toast Notification */}
      {toast.type !== "idle" && (
        <aside className={`admin-toast ${toast.type}`} role="status" aria-live="polite">
          <span>{toast.type === "success" ? "✓" : "⚠"}</span>
          <span>{toast.text}</span>
        </aside>
      )}

      {/* Header */}
      <header className="admin-header">
        <div className="admin-header-info">
          <div className="admin-header-eyebrow">
            <span className="admin-status-pill">
              <span className="admin-status-dot" aria-hidden="true" />
              Live Control Center
            </span>
            <span className="admin-role-pill">
              {adminState === "claim" ? "Verified Admin" : "Admin Document"}
            </span>
          </div>
          <h1>Noovyx Storefront, Catalog &amp; Orders</h1>
          <p className="admin-user-meta">{user.email}</p>
        </div>
        <div className="admin-header-actions">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="ghost-button admin-icon-btn"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <polyline points="15 3 21 3 21 9" />
              <line x1="10" y1="14" x2="21" y2="3" />
            </svg>
            <span>Live Store</span>
          </a>
          <button
            className="ghost-button admin-icon-btn"
            type="button"
            onClick={() => startNewProduct("IEMs")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>Quick Add</span>
          </button>
          <button className="ghost-button admin-icon-btn" type="button" onClick={exportBrowserLocalStorageSnapshot}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>Export Snapshot</span>
          </button>
          <button className="ghost-button admin-icon-btn" type="button" onClick={refreshAdminData}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="23 4 23 10 17 10" />
              <polyline points="1 20 1 14 7 14" />
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
            </svg>
            <span>Refresh</span>
          </button>
          <button className="primary-button admin-icon-btn" type="button" onClick={handleAdminSignOut}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Sign out</span>
          </button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className="admin-nav-tabs" aria-label="Admin panels">
        <button
          className={`admin-nav-tab ${activeTab === "homepage" ? "active" : ""}`}
          type="button"
          onClick={() => setActiveTab("homepage")}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <line x1="3" y1="9" x2="21" y2="9" />
            <line x1="9" y1="21" x2="9" y2="9" />
          </svg>
          <span>Homepage &amp; CMS</span>
        </button>
        <button
          className={`admin-nav-tab ${activeTab === "catalog" ? "active" : ""}`}
          type="button"
          onClick={() => setActiveTab("catalog")}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
            <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
            <line x1="12" y1="22.08" x2="12" y2="12" />
          </svg>
          <span>Catalog Inventory</span>
          <span className="tab-badge">{stats.total}</span>
        </button>
        <button
          className={`admin-nav-tab ${activeTab === "quick-add" ? "active" : ""}`}
          type="button"
          onClick={() => setActiveTab("quick-add")}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="16" />
            <line x1="8" y1="12" x2="16" y2="12" />
          </svg>
          <span>{editingOriginalId ? "Edit Product" : "Quick Add"}</span>
        </button>
        <button
          className={`admin-nav-tab ${activeTab === "bulk" ? "active" : ""}`}
          type="button"
          onClick={() => setActiveTab("bulk")}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          <span>Bulk CSV / JSON</span>
        </button>
        <button
          className={`admin-nav-tab ${activeTab === "orders" ? "active" : ""}`}
          type="button"
          onClick={() => setActiveTab("orders")}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
            <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
          </svg>
          <span>Orders</span>
          <span className="tab-badge">{orderStats.new > 0 ? `${orderStats.new} new` : orderStats.total}</span>
        </button>
        <button
          className={`admin-nav-tab ${activeTab === "seo" ? "active" : ""}`}
          type="button"
          onClick={() => setActiveTab("seo")}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <span>SEO &amp; Google</span>
        </button>
      </nav>

      {/* Stats Ribbon */}
      <section className="admin-stats">
        {activeTab === "orders" ? (
          <>
            <div>
              <span>Total Orders</span>
              <strong>{orderStats.total}</strong>
            </div>
            <div>
              <span>New</span>
              <strong>{orderStats.new}</strong>
            </div>
            <div>
              <span>Confirmed</span>
              <strong>{orderStats.confirmed}</strong>
            </div>
            <div>
              <span>Fulfilled Revenue</span>
              <strong>{formatCurrency(orderStats.revenue)}</strong>
            </div>
          </>
        ) : (
          <>
            <div>
              <span>Total Products</span>
              <strong>{stats.total}</strong>
            </div>
            <div>
              <span>Active</span>
              <strong>{stats.active}</strong>
            </div>
            <div>
              <span>Low Stock</span>
              <strong>{stats.low}</strong>
            </div>
            <div>
              <span>Out of Stock</span>
              <strong>{stats.out}</strong>
            </div>
          </>
        )}
      </section>

      {/* TAB 1: CATALOG INVENTORY */}
      {activeTab === "catalog" && (
        <section className="admin-table-wrap">
          {/* Product Categories Manager */}
          <div
            style={{
              padding: "16px",
              marginBottom: "18px",
              borderRadius: "12px",
              background: "rgba(10, 16, 30, 0.72)",
              border: "1px solid rgba(0, 229, 255, 0.18)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}>
              <div>
                <p className="category-label" style={{ marginBottom: "4px" }}>Catalog Categories</p>
                <h3 style={{ margin: 0, fontSize: "1rem", color: "#f8fafc" }}>
                  Manage Product Categories ({categories.length || availableCategories.length})
                </h3>
                <p className="field-help" style={{ margin: "4px 0 0" }}>
                  Rename existing categories, add new ones (e.g. Keycaps, Gaming), or delete unused categories. Renaming updates every assigned product automatically.
                </p>
              </div>
              <form onSubmit={handleCreateCategory} style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                <input
                  value={newCategoryLabel}
                  onChange={(e) => setNewCategoryLabel(e.target.value)}
                  placeholder="New category name..."
                  style={{
                    padding: "8px 12px",
                    borderRadius: "8px",
                    background: "rgba(5, 7, 13, 0.9)",
                    border: "1px solid rgba(0, 229, 255, 0.25)",
                    color: "#f8fafc",
                    fontSize: "0.86rem",
                    minWidth: "180px",
                  }}
                />
                <button
                  className="primary-button"
                  type="submit"
                  disabled={isSavingCategory}
                  style={{ padding: "8px 14px", fontSize: "0.82rem" }}
                >
                  + Add Category
                </button>
              </form>
            </div>

            {categories.length > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: "8px" }}>
                {categories.map((cat) => {
                  const draft = categoryDraftLabels[cat.id] ?? cat.label;
                  const isDirty = draft.trim() !== "" && draft.trim() !== cat.label;
                  const prodCount = products.filter((p) => p.category === cat.label).length;
                  return (
                    <div
                      key={cat.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "8px 10px",
                        borderRadius: "8px",
                        background: "rgba(15, 23, 42, 0.78)",
                        border: "1px solid rgba(148, 163, 184, 0.16)",
                      }}
                    >
                      <input
                        value={draft}
                        onChange={(e) =>
                          setCategoryDraftLabels((prev) => ({ ...prev, [cat.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && isDirty) {
                            e.preventDefault();
                            void handleRenameCategory(cat);
                          }
                        }}
                        aria-label={`Category name for ${cat.label}`}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: "6px 8px",
                          borderRadius: "6px",
                          background: "rgba(5, 7, 13, 0.85)",
                          border: isDirty
                            ? "1px solid rgba(0, 229, 255, 0.65)"
                            : "1px solid rgba(148, 163, 184, 0.2)",
                          color: "#f8fafc",
                          fontSize: "0.84rem",
                        }}
                      />
                      <span
                        title={`${prodCount} product(s) in ${cat.label}`}
                        style={{ fontSize: "0.72rem", color: "#94a3b8", whiteSpace: "nowrap" }}
                      >
                        ({prodCount})
                      </span>
                      <button
                        type="button"
                        className="copy-mini-btn"
                        disabled={!isDirty || isSavingCategory}
                        onClick={() => void handleRenameCategory(cat)}
                        style={{
                          color: isDirty ? "#00e5ff" : "#64748b",
                          borderColor: isDirty ? "rgba(0, 229, 255, 0.45)" : undefined,
                          padding: "5px 8px",
                        }}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="copy-mini-btn"
                        disabled={isSavingCategory}
                        onClick={() => void handleDeleteCategory(cat)}
                        style={{ color: "#f87171", padding: "5px 8px" }}
                        title={prodCount > 0 ? "Move products out of this category before deleting" : `Delete ${cat.label}`}
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="admin-toolbar">
            <label>
              Search Catalog
              <input
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search name, category, or slug..."
              />
            </label>
            <label>
              Category
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as typeof categoryFilter)}
              >
                <option value="All">All Categories</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Visibility &amp; Stock Filter
              <select
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value as typeof stockFilter)}
              >
                <option value="All">All Products ({products.length})</option>
                <option value="Visible">Visible on Website ({stats.active})</option>
                <option value="Hidden">Hidden from Website ({products.length - stats.active})</option>
                <option value="Featured">Featured (Best Sellers)</option>
                <option value="Low">Low Stock Alerts</option>
                <option value="Out">Out of Stock</option>
              </select>
            </label>
            <div className="admin-toolbar-actions">
              <button
                className="ghost-button"
                type="button"
                onClick={() => handleBulkVisibility(true)}
                title="Show all currently filtered products on the website"
              >
                Show Filtered
              </button>
              <button
                className="ghost-button"
                type="button"
                onClick={() => handleBulkVisibility(false)}
                title="Hide all currently filtered products from the website"
                style={{ color: "#f87171" }}
              >
                Hide Filtered
              </button>
              <button
                className="ghost-button"
                type="button"
                disabled={isSyncingSeed}
                onClick={handleSyncSeedCatalog}
                title="Push all catalog products and visibility settings to Supabase"
              >
                {isSyncingSeed ? "Syncing..." : "Sync Catalog to DB"}
              </button>
            </div>
          </div>

          {/* Quick Visibility Filter Pills */}
          <div className="admin-filter-pills">
            {(
              [
                { id: "All", label: `All (${products.length})` },
                { id: "Visible", label: `Visible (${stats.active})` },
                { id: "Hidden", label: `Hidden (${products.length - stats.active})` },
                { id: "Featured", label: `Featured (${products.filter((p) => p.featured).length})` },
              ] as const
            ).map((pill) => {
              const active = stockFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  className={`order-filter-pill ${active ? "active" : ""}`}
                  onClick={() => setStockFilter(pill.id)}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          <table className="admin-table admin-catalog-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>Stock</th>
                <th>Price</th>
                <th>Website Visibility</th>
                <th>Best Sellers</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.length > 0 ? (
                filteredProducts.map((product) => (
                  <tr
                    key={product.id}
                    className={product.isActive ? "" : "is-row-dimmed"}
                  >
                    <td data-label="Product" className="admin-td-primary">
                      <div className="table-product-row">
                        {product.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img alt="" className="table-product-thumb" src={product.imageUrl} />
                        ) : (
                          <span className="table-product-avatar">{product.image}</span>
                        )}
                        <div className="table-product-info">
                          <strong className="table-product-name">{product.name}</strong>
                          <span className="table-product-slug">
                            {product.slug}
                            {(product.variants?.filter((v) => v.isActive).length || 0) > 0 ? (
                              <span className="admin-versions-count-pill">
                                {product.variants!.filter((v) => v.isActive).length} versions
                              </span>
                            ) : null}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td data-label="Category">{product.category}</td>
                    <td data-label="Stock">
                      {product.hasVariants && (product.variants?.length || 0) > 0 ? (
                        <button
                          type="button"
                          className="table-quick-toggle"
                          onClick={() => selectForEdit(product)}
                          title="Manage stock per version in Edit Product"
                        >
                          <span className={`stock-chip ${stockLabel(product).toLowerCase()}`}>
                            {product.stockQuantity} total
                          </span>
                        </button>
                      ) : (
                        <div className="table-stock-stepper">
                          <button
                            type="button"
                            onClick={() => adjustStock(product, -1)}
                            aria-label={`Reduce stock for ${product.name}`}
                            title="Reduce stock by 1"
                          >
                            -
                          </button>
                          <span className={`stock-chip ${stockLabel(product).toLowerCase()}`}>
                            {product.stockQuantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustStock(product, 1)}
                            aria-label={`Increase stock for ${product.name}`}
                            title="Increase stock by 1"
                          >
                            +
                          </button>
                        </div>
                      )}
                    </td>
                    <td data-label="Price" className="admin-price-cell">
                      {(() => {
                        const activeVars = (product.variants || []).filter((v) => v.isActive);
                        if (activeVars.length > 1) {
                          const prices = activeVars.map((v) => v.priceOverride ?? product.price);
                          const minP = Math.min(...prices);
                          const maxP = Math.max(...prices);
                          return minP !== maxP
                            ? `${formatCurrency(minP)} – ${formatCurrency(maxP)}`
                            : formatCurrency(minP);
                        }
                        return formatCurrency(product.price);
                      })()}
                    </td>
                    <td data-label="Visibility">
                      <button
                        className={`table-quick-toggle ${product.isActive ? "is-active" : "is-hidden"}`}
                        type="button"
                        onClick={() => toggleActive(product)}
                        title={product.isActive ? "Click to HIDE this product from the website" : "Click to SHOW this product on the website"}
                      >
                        {product.isActive ? "Visible" : "Hidden"}
                      </button>
                    </td>
                    <td data-label="Best Sellers">
                      <button
                        className={`table-quick-toggle ${product.featured ? "is-featured" : ""}`}
                        type="button"
                        onClick={() => toggleFeatured(product)}
                        title={product.featured ? "Click to remove from Best Sellers (set to Normal)" : "Click to feature in Best Sellers"}
                      >
                        {product.featured ? "★ Featured" : "Normal"}
                      </button>
                    </td>
                    <td data-label="Actions">
                      <div className="table-actions-cell">
                        <button
                          className="table-clone-btn"
                          type="button"
                          onClick={() => toggleActive(product)}
                          title={product.isActive ? "Hide product from website" : "Show product on website"}
                          style={{
                            color: product.isActive ? "#fbbf24" : "#34d399",
                            borderColor: product.isActive ? "rgba(251, 191, 36, 0.35)" : "rgba(52, 211, 153, 0.35)",
                          }}
                        >
                          {product.isActive ? "Hide" : "Show"}
                        </button>
                        <button
                          className="table-edit-btn"
                          type="button"
                          onClick={() => selectForEdit(product)}
                          title="Edit product details"
                        >
                          Edit
                        </button>
                        <button
                          className="table-clone-btn"
                          type="button"
                          onClick={() => cloneProduct(product)}
                          title="Clone as new product"
                        >
                          Clone
                        </button>
                        <button
                          className="table-delete-btn"
                          type="button"
                          onClick={() => handleDeleteProduct(product.id, product.name)}
                          title="Delete product"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7}>
                    <span className="table-muted">No products match these filters.</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      {/* TAB 2: QUICK ADD & SMART FORM */}
      {activeTab === "quick-add" && (
        <section className="quick-add-grid">
          <div className="admin-card">
            <div className="editor-heading" style={{ marginBottom: "18px" }}>
              <div>
                <p className="category-label">Product Creator</p>
                <h2>{editingOriginalId ? `Edit: ${editingProduct.name}` : "Fast Product Creator"}</h2>
              </div>
              <button
                className="ghost-button"
                type="button"
                onClick={() => startNewProduct("IEMs")}
              >
                Reset to Blank
              </button>
            </div>

            {/* Smart Category Presets */}
            <p className="field-help" style={{ marginBottom: "8px" }}>
              Select a category to pre-fill smart audio specs and attributes:
            </p>
            <div className="preset-selector">
              {availableCategories.map((cat) => {
                const preset = getCategoryPreset(cat);
                return (
                  <button
                    key={cat}
                    className={`preset-chip ${editingProduct.category === cat ? "active" : ""}`}
                    type="button"
                    onClick={() => applyPreset(cat)}
                  >
                    <span className="preset-icon">{preset.icon}</span>
                    <span className="preset-title">{preset.label}</span>
                    <span className="preset-sub">~{formatCurrency(preset.defaultPrice)}</span>
                  </button>
                );
              })}
            </div>

            <form className="admin-form" noValidate onSubmit={handleSaveProduct}>
              {/* Product Core Info */}
              <div className="form-row">
                <label className="form-field-wide">
                  Product Name
                  <input
                    value={editingProduct.name}
                    onChange={(e) => updateField("name", e.target.value)}
                    placeholder="e.g. KZ Castor Pro"
                    required
                  />
                </label>
                <label>
                  Price in EGP
                  <input
                    min="0"
                    step="1"
                    type="number"
                    value={editingProduct.price}
                    onChange={(e) => updateField("price", Number(e.target.value))}
                    required
                  />
                </label>
              </div>

              <div className="form-row">
                <label>
                  Category
                  <select
                    value={editingProduct.category}
                    onChange={(e) => applyPreset(e.target.value as ProductCategory)}
                  >
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Stock Quantity
                  {(editingProduct.variants || []).length > 0 ? (
                    <input
                      type="text"
                      readOnly
                      value={`${(editingProduct.variants || []).filter((v) => v.isActive).reduce((s, v) => s + (v.stockQuantity || 0), 0)} (from versions)`}
                      title="Stock is automatically summed from the versions below"
                    />
                  ) : (
                    <input
                      min="0"
                      type="number"
                      value={editingProduct.stockQuantity}
                      onChange={(e) => updateField("stockQuantity", Number(e.target.value))}
                      required
                    />
                  )}
                </label>
                <label>
                  Low Stock Alert
                  <input
                    min="0"
                    type="number"
                    value={editingProduct.lowStockThreshold}
                    onChange={(e) => updateField("lowStockThreshold", Number(e.target.value))}
                    required
                  />
                </label>
              </div>

              {/* Simplified Image Uploader / Dropzone */}
              <div>
                <label style={{ marginBottom: "8px" }}>Product Images</label>
                <div
                  className={`image-dropzone ${isDragging ? "drag-active" : ""}`}
                  onDragLeave={handleDragLeave}
                  onDragOver={handleDragOver}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <span className="dropzone-icon">📷</span>
                  <span className="dropzone-title">Drop image files here, or click to browse</span>
                  <span className="dropzone-sub">
                    Accepts PNG, JPG, WEBP. Local images are automatically compressed.
                  </span>
                  <input
                    ref={fileInputRef}
                    accept="image/*"
                    multiple
                    style={{ display: "none" }}
                    type="file"
                    onChange={(e) => handleFilesSelected(e.target.files)}
                  />
                </div>

                {/* Paste URL Option */}
                <div className="image-url-row">
                  <input
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                    placeholder="Or paste an image URL (https://...)"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addUrlImage();
                      }
                    }}
                  />
                  <button className="ghost-button" type="button" onClick={addUrlImage}>
                    Add URL
                  </button>
                </div>

                {/* Visual Image Cards */}
                {editingProduct.imageUrls.length > 0 && (
                  <div className="images-preview-strip">
                    {editingProduct.imageUrls.map((url, idx) => {
                      const isMain = url === editingProduct.imageUrl || (idx === 0 && !editingProduct.imageUrl);
                      return (
                        <div key={url} className={`image-preview-card ${isMain ? "is-main" : ""}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img alt="" src={url} />
                          {isMain && <span className="badge-main">Main</span>}
                          <div className="preview-actions">
                            {!isMain && (
                              <button
                                className="ghost-button"
                                type="button"
                                onClick={() => setMainImage(url)}
                              >
                                Set Main
                              </button>
                            )}
                            <button
                              className="text-button"
                              style={{ color: "#fca5a5" }}
                              type="button"
                              onClick={() => removeImage(url)}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Product Versions / Editions Manager (Type-C, Bluetooth, Cable, etc.) */}
              <div className="admin-versions-section">
                <div className="admin-versions-header">
                  <div>
                    <p className="category-label" style={{ marginBottom: "4px" }}>Multi-Version Product</p>
                    <h3 style={{ margin: 0, fontSize: "1.02rem", color: "#f8fafc" }}>
                      Product Versions ({(editingProduct.variants || []).length})
                    </h3>
                    <p className="field-help" style={{ margin: "4px 0 0" }}>
                      Add versions like Type-C, Bluetooth, or 3.5mm Cable with separate prices, stock, and photos — all shown inside one storefront product card.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => addProductVersion()}
                  >
                    + Add Version
                  </button>
                </div>

                <div className="admin-version-presets">
                  {["3.5mm Cable", "Type-C", "Bluetooth", "With Mic", "No Mic"].map((presetName) => (
                    <button
                      key={presetName}
                      type="button"
                      className="copy-mini-btn"
                      onClick={() => addProductVersion(presetName)}
                    >
                      + {presetName}
                    </button>
                  ))}
                </div>

                {(editingProduct.variants || []).length > 0 ? (
                  <div className="admin-versions-list">
                    {(editingProduct.variants || []).map((variant, vIdx) => {
                      const vImages = variant.imageUrls || [];
                      return (
                        <div
                          key={variant.id || `draft-v-${vIdx}`}
                          className={`admin-version-card ${variant.isActive ? "" : "is-inactive"}`}
                        >
                          <div className="admin-version-card-head">
                            <span className="admin-version-badge">Version {vIdx + 1}</span>
                            <div className="admin-version-card-controls">
                              <label className="admin-version-active-toggle">
                                <input
                                  type="checkbox"
                                  checked={variant.isActive !== false}
                                  onChange={(e) => updateProductVersion(vIdx, { isActive: e.target.checked })}
                                />
                                <span>Active</span>
                              </label>
                              <button
                                type="button"
                                className="copy-mini-btn"
                                disabled={vIdx === 0}
                                onClick={() => moveProductVersion(vIdx, "up")}
                                title="Move up"
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                className="copy-mini-btn"
                                disabled={vIdx === (editingProduct.variants || []).length - 1}
                                onClick={() => moveProductVersion(vIdx, "down")}
                                title="Move down"
                              >
                                ↓
                              </button>
                              <button
                                type="button"
                                className="table-delete-btn"
                                onClick={() => removeProductVersion(vIdx)}
                              >
                                Remove
                              </button>
                            </div>
                          </div>

                          <div className="admin-version-fields">
                            <label>
                              Version Name (e.g. Type-C, Bluetooth, 3.5mm Cable)
                              <input
                                type="text"
                                value={variant.title}
                                onChange={(e) => updateProductVersion(vIdx, { title: e.target.value })}
                                placeholder="e.g. Type-C Edition"
                                required
                              />
                            </label>
                            <label>
                              Version Price (EGP)
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={variant.priceOverride ?? editingProduct.price ?? 0}
                                onChange={(e) =>
                                  updateProductVersion(vIdx, {
                                    priceOverride: Math.max(0, Number(e.target.value)),
                                  })
                                }
                                required
                              />
                            </label>
                            <label>
                              Stock
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={variant.stockQuantity}
                                onChange={(e) =>
                                  updateProductVersion(vIdx, {
                                    stockQuantity: Math.max(0, Math.trunc(Number(e.target.value) || 0)),
                                  })
                                }
                                required
                              />
                            </label>
                          </div>

                          <div className="admin-version-images-block">
                            <div className="admin-version-images-bar">
                              <span className="field-help" style={{ margin: 0 }}>
                                Version Photos ({vImages.length}) — falls back to main product photos if empty
                              </span>
                              <label className="ghost-button admin-version-upload-btn">
                                Upload Photos
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  style={{ display: "none" }}
                                  onChange={(e) => handleVariantFilesSelected(vIdx, e.target.files)}
                                />
                              </label>
                            </div>

                            <div className="image-url-row" style={{ marginTop: "8px" }}>
                              <input
                                value={variantUrlDrafts[vIdx] || ""}
                                onChange={(e) =>
                                  setVariantUrlDrafts((prev) => ({ ...prev, [vIdx]: e.target.value }))
                                }
                                placeholder="Or paste version image URL (https://...)"
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    addVariantUrlImage(vIdx);
                                  }
                                }}
                              />
                              <button
                                className="ghost-button"
                                type="button"
                                onClick={() => addVariantUrlImage(vIdx)}
                              >
                                Add URL
                              </button>
                            </div>

                            {vImages.length > 0 && (
                              <div className="images-preview-strip">
                                {vImages.map((vUrl, imgIdx) => (
                                  <div
                                    key={vUrl}
                                    className={`image-preview-card ${imgIdx === 0 ? "is-main" : ""}`}
                                  >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img alt="" src={vUrl} />
                                    {imgIdx === 0 && <span className="badge-main">Main</span>}
                                    <div className="preview-actions">
                                      {imgIdx !== 0 && (
                                        <button
                                          className="ghost-button"
                                          type="button"
                                          onClick={() => setVariantMainImage(vIdx, vUrl)}
                                        >
                                          Set Main
                                        </button>
                                      )}
                                      <button
                                        className="text-button"
                                        style={{ color: "#fca5a5" }}
                                        type="button"
                                        onClick={() => removeVariantImage(vIdx, vUrl)}
                                      >
                                        Remove
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              {/* Description & Specs */}
              <label>
                Description (Simple & Sharp)
                <textarea
                  className="resize-none"
                  rows={2}
                  value={editingProduct.description}
                  onChange={(e) => updateField("description", e.target.value)}
                  placeholder="One concise line describing acoustic performance..."
                  required
                />
              </label>

              <label>
                Specs (One bullet per line)
                <textarea
                  className="resize-none"
                  rows={3}
                  value={specText}
                  onChange={(e) => {
                    setSpecText(e.target.value);
                    updateField(
                      "specs",
                      e.target.value.split("\n").map((s) => s.trim()).filter(Boolean),
                    );
                  }}
                  placeholder={"Dual dynamic drivers\n4 tuning switches\n0.75mm 2-pin"}
                />
              </label>

              <div className="toggle-row">
                <label>
                  <input
                    checked={editingProduct.isActive}
                    type="checkbox"
                    onChange={(e) => updateField("isActive", e.target.checked)}
                  />
                  Active on Storefront
                </label>
                <label>
                  <input
                    checked={editingProduct.featured}
                    type="checkbox"
                    onChange={(e) => updateField("featured", e.target.checked)}
                  />
                  Featured in Hero Showcase
                </label>
              </div>

              <button className="primary-button wide" disabled={isSaving} type="submit">
                {isSaving ? "Saving to Store..." : editingOriginalId ? "Update Product" : "Save Product to Store"}
              </button>
            </form>
          </div>

          {/* Realtime Live Store Preview Card */}
          <aside className="live-mockup-card">
            {(() => {
              const previewVariants = (editingProduct.variants || []).filter((v) => v.isActive && v.title.trim());
              const safeIdx = Math.min(previewVariantIdx, Math.max(0, previewVariants.length - 1));
              const activeVar = previewVariants[safeIdx];
              const previewImg =
                (activeVar?.imageUrls && activeVar.imageUrls[0]) ||
                editingProduct.imageUrl ||
                editingProduct.imageUrls[0] ||
                "";
              const previewPrice = activeVar?.priceOverride ?? editingProduct.price ?? 0;
              const previewStock = activeVar ? activeVar.stockQuantity : editingProduct.stockQuantity;
              const previewStockClass =
                previewStock <= 0 ? "out" : previewStock <= editingProduct.lowStockThreshold ? "low" : "in";
              const previewStockText =
                previewStock <= 0 ? "Out of stock" : previewStock <= editingProduct.lowStockThreshold ? "Low stock" : "In stock";

              return (
                <>
                  <span className="live-mockup-badge">✦ Live Store Preview</span>
                  <div className="mockup-image-frame">
                    {previewImg ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img alt={editingProduct.name} src={previewImg} />
                    ) : (
                      <span>{editingProduct.image || "KZ"}</span>
                    )}
                  </div>
                  <div className="mockup-details">
                    <span className="category-label">{editingProduct.category}</span>
                    <h3>{editingProduct.name || "Product Name"}</h3>
                    {previewVariants.length > 0 && (
                      <div className="kz-card-versions" style={{ marginTop: "4px" }}>
                        {previewVariants.map((v, idx) => (
                          <button
                            key={v.id || `${v.title}-${idx}`}
                            type="button"
                            className={`kz-version-pill ${idx === safeIdx ? "active" : ""}`}
                            onClick={() => setPreviewVariantIdx(idx)}
                          >
                            {v.title}
                          </button>
                        ))}
                      </div>
                    )}
                    <span className="mockup-price">{formatCurrency(previewPrice)}</span>
                    <p>{editingProduct.description || "Product description preview will appear here."}</p>
                  </div>
                  <span className={`stock-chip ${previewStockClass}`}>
                    {previewStockText}: {previewStock} in stock
                  </span>
                </>
              );
            })()}
          </aside>
        </section>
      )}

      {/* TAB 3: BULK IMPORT & EXPORT */}
      {activeTab === "bulk" && (
        <section className="admin-card bulk-panel">
          <div className="bulk-actions-bar">
            <div>
              <h2>Bulk Upload & Catalog Tools</h2>
              <p className="field-help">
                Quickly add 10, 20, or 50 products at once using CSV or JSON.
              </p>
            </div>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                className="bulk-template-btn"
                type="button"
                onClick={downloadCsvTemplate}
              >
                ⬇ Download CSV Template
              </button>
              <button className="ghost-button" type="button" onClick={exportCatalogCsv}>
                Export Catalog (CSV)
              </button>
              <button className="ghost-button" type="button" onClick={exportCatalogJson}>
                Export Catalog (JSON)
              </button>
            </div>
          </div>

          <div>
            <label style={{ marginBottom: "8px" }}>
              Option A: Upload a CSV or JSON file
            </label>
            <input
              ref={bulkFileRef}
              accept=".csv, .json, .txt"
              type="file"
              onChange={handleBulkFile}
            />
          </div>

          <div>
            <label style={{ marginBottom: "8px" }}>
              Option B: Paste CSV or JSON directly
            </label>
            <textarea
              className="resize-none"
              rows={6}
              value={bulkText}
              onChange={(e) => {
                setBulkText(e.target.value);
                parseBulkContent(e.target.value);
              }}
              placeholder={
                'Name, Category, Price, Stock, ImageUrl, Description, Specs\n"KZ Castor Pro","IEMs",850,15,"https://...","Dual dynamic driver IEM with tuning switches","Dual dynamic drivers; 0.75mm 2-pin"\n"KZ AZ15","Wireless",1450,10,"https://...","Wireless Bluetooth earhooks","aptX; 30h battery"'
              }
            />
          </div>

          {bulkParsed.length > 0 && (
            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  margin: "12px 0",
                }}
              >
                <strong>Preview: {bulkParsed.length} product(s) detected</strong>
                <button
                  className="primary-button"
                  disabled={isBulkUploading}
                  type="button"
                  onClick={executeBulkUpload}
                >
                  {isBulkUploading
                    ? "Uploading batch..."
                    : `Upload All ${bulkParsed.length} Products`}
                </button>
              </div>

              <div className="bulk-preview-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Category</th>
                      <th>Price</th>
                      <th>Stock</th>
                      <th>Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bulkParsed.map((p, idx) => (
                      <tr key={`bulk-${idx}`}>
                        <td data-label="Product" className="admin-td-primary">
                          <strong>{p.name}</strong>
                          <span className="table-muted">{p.slug}</span>
                        </td>
                        <td data-label="Category">{p.category}</td>
                        <td data-label="Price" className="admin-price-cell">{formatCurrency(p.price)}</td>
                        <td data-label="Stock">{p.stockQuantity}</td>
                        <td data-label="Description">{p.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 4: ORDERS MANAGEMENT */}
      {activeTab === "orders" && (
        <section className="admin-table-wrap">
          <div className="admin-toolbar admin-orders-toolbar">
            <label>
              Search Orders
              <input
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search customer, phone, address, or item..."
              />
            </label>
            <div className="order-filter-bar" style={{ margin: "0", alignSelf: "end" }}>
              {(["All", "new", "confirmed", "fulfilled", "cancelled"] as const).map((st) => (
                <button
                  key={st}
                  className={`order-filter-pill ${orderFilter === st ? "active" : ""}`}
                  type="button"
                  onClick={() => setOrderFilter(st)}
                >
                  {st.toUpperCase()}{" "}
                  {st !== "All" && (
                    <span>
                      ({orders.filter((o) => o.status === st).length})
                    </span>
                  )}
                </button>
              ))}
              <button
                type="button"
                className="ghost-button"
                style={{
                  padding: "6px 12px",
                  fontSize: "0.78rem",
                  borderColor: "rgba(52, 211, 153, 0.45)",
                  color: "#34d399",
                }}
                onClick={() => {
                  setCmsSubTabRequest({ tab: "whatsapp", nonce: Date.now() });
                  setActiveTab("homepage");
                }}
              >
                Edit Receipt Template
              </button>
            </div>
          </div>

          <table className="admin-table orders-table">
            <thead>
              <tr>
                <th>Customer &amp; Delivery</th>
                <th>Items Ordered</th>
                <th>Total</th>
                <th>Status</th>
                <th>Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.length > 0 ? (
                filteredOrders.map((order) => (
                  <tr key={order.id}>
                    <td data-label="Customer" className="admin-td-primary">
                      <strong>{order.customerName}</strong>
                      <span className="table-muted">
                        Phone: {order.contact}
                        <button
                          className="copy-mini-btn"
                          type="button"
                          onClick={() => copyToClipboard(order.contact, "Phone")}
                        >
                          Copy
                        </button>
                      </span>
                      <span className="table-muted">
                        Address: {order.address}
                        <button
                          className="copy-mini-btn"
                          type="button"
                          onClick={() => copyToClipboard(order.address, "Address")}
                        >
                          Copy
                        </button>
                      </span>
                      {order.notes && (
                        <span className="table-muted">Note: {order.notes}</span>
                      )}
                    </td>
                    <td data-label="Items">
                      <ul className="order-items">
                        {order.items.map((item, idx) => (
                          <li key={`${order.id}-${item.productId}-${item.variantId || idx}`}>
                            {item.quantity} × {item.name}
                            {item.variantTitle ? (
                              <span className="admin-versions-count-pill">{item.variantTitle}</span>
                            ) : null}{" "}
                            ({formatCurrency(item.unitPrice)})
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td data-label="Total">
                      <strong style={{ color: "var(--cyan)", fontSize: "1.05rem" }}>
                        {formatCurrency(order.grandTotal ?? order.subtotal)}
                      </strong>
                      {order.orderNumber ? (
                        <span className="table-muted">{order.orderNumber}</span>
                      ) : null}
                      {order.isLegacyImport ? (
                        <span
                          className="table-muted"
                          title={`Unrecoverable historical fields: ${(order.legacyUnrecoverableFields || []).join(", ")}`}
                        >
                          Legacy import (subtotal only)
                        </span>
                      ) : null}
                    </td>
                    <td data-label="Status">
                      <select
                        className="status-select"
                        aria-label={`Order status for ${order.customerName}`}
                        value={order.status}
                        onChange={(e) =>
                          handleOrderStatus(order.id, e.target.value as OrderStatus)
                        }
                      >
                        <option value="new">New</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="fulfilled">Fulfilled</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </td>
                    <td data-label="Date">
                      {order.createdAt
                        ? order.createdAt.toLocaleDateString(undefined, {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })
                        : "Recent"}
                    </td>
                    <td data-label="Actions">
                      <div className="table-actions-cell">
                        <button
                          className="table-clone-btn"
                          type="button"
                          onClick={() => openOrderReceiptModal(order)}
                          style={{ color: "#34d399", borderColor: "rgba(52, 211, 153, 0.4)" }}
                          title={`Edit and send WhatsApp receipt to ${order.customerName}`}
                        >
                          Edit Receipt
                        </button>
                        <button
                          className="text-button"
                          type="button"
                          disabled={order.status === "cancelled" || cancellingOrderId === order.id}
                          onClick={() => handleCancelOrder(order.id)}
                        >
                          {cancellingOrderId === order.id
                            ? "Cancelling..."
                            : order.status === "cancelled"
                              ? "Cancelled"
                              : "Cancel Order"}
                        </button>
                        <button
                          className="table-delete-btn"
                          type="button"
                          disabled={deletingOrderId === order.id}
                          onClick={() => handleDeleteOrder(order)}
                        >
                          {deletingOrderId === order.id ? "Deleting..." : "Delete"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6}>
                    <span className="table-muted">No orders match these criteria.</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}
      {/* TAB: FULL HOMEPAGE BUILDER & CMS */}
      {activeTab === "homepage" && (
        <AdminHomepageEditor
          config={cmsConfig}
          onChange={handleCmsConfigChange}
          onSave={(cfg) => handleSaveCmsConfig(cfg || cmsConfig)}
          isSaving={isSavingCms}
          products={products}
          categories={availableCategories}
          onToggleProductFeatured={toggleFeatured}
          onToggleProductActive={toggleActive}
          onCompressImage={handleCmsImageUpload}
          showToast={showToast}
          requestedSubTab={cmsSubTabRequest}
        />
      )}

      {/* TAB: GOOGLE SEARCH CONSOLE & INDEXNOW AUTOMATION */}
      {activeTab === "seo" && (
        <AdminGscPanel products={products} showToast={showToast} />
      )}

      {/* MODAL: EDIT & SEND WHATSAPP RECEIPT FOR ORDER */}
      {receiptModalOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit and Send WhatsApp Receipt"
          onClick={() => setReceiptModalOrder(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(2, 6, 23, 0.84)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "620px",
              maxHeight: "92vh",
              overflowY: "auto",
              background: "#0a101e",
              border: "1px solid rgba(0, 229, 255, 0.28)",
              borderRadius: "12px",
              padding: "22px",
              boxShadow: "0 24px 60px rgba(0, 0, 0, 0.65)",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
              <div>
                <h3 style={{ margin: 0, color: "#f4f8ff", fontSize: "1.1rem" }}>
                  Edit &amp; Send WhatsApp Receipt
                </h3>
                <p style={{ margin: "4px 0 0", color: "#9fb0cf", fontSize: "0.84rem" }}>
                  #{receiptModalOrder.orderNumber || receiptModalOrder.id} · {receiptModalOrder.customerName} · {receiptModalOrder.contact}
                </p>
              </div>
              <button
                type="button"
                className="ghost-button"
                onClick={() => setReceiptModalOrder(null)}
                aria-label="Close receipt editor"
                style={{ padding: "4px 10px" }}
              >
                ✕
              </button>
            </div>

            <textarea
              rows={13}
              value={receiptModalText}
              onChange={(e) => setReceiptModalText(e.target.value)}
              maxLength={4000}
              style={{
                width: "100%",
                padding: "12px",
                borderRadius: "8px",
                border: "1px solid rgba(0, 229, 255, 0.25)",
                background: "#05070d",
                color: "#e5eefc",
                fontSize: "0.86rem",
                lineHeight: 1.55,
                fontFamily: "inherit",
                resize: "vertical",
              }}
            />

            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                <button
                  type="button"
                  className="primary-button"
                  disabled={isSendingCustomReceipt || !receiptModalText.trim()}
                  onClick={() => void handleSendEditedOrderReceipt()}
                  style={{ padding: "8px 14px", fontSize: "0.84rem" }}
                >
                  {isSendingCustomReceipt ? "Sending..." : "Send via WhatsApp API"}
                </button>
                <a
                  className="table-clone-btn"
                  href={buildWhatsAppUrl(receiptModalOrder.contact, receiptModalText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    color: "#34d399",
                    borderColor: "rgba(52, 211, 153, 0.45)",
                    textDecoration: "none",
                    padding: "8px 12px",
                    display: "inline-flex",
                    alignItems: "center",
                  }}
                >
                  Open in WhatsApp App
                </a>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                <button
                  type="button"
                  className="ghost-button"
                  style={{ padding: "8px 12px", fontSize: "0.82rem" }}
                  onClick={() => copyToClipboard(receiptModalText, "Receipt text")}
                >
                  Copy Text
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  style={{ padding: "8px 12px", fontSize: "0.82rem" }}
                  onClick={() => setReceiptModalText(buildOrderReceiptFromTemplate(receiptModalOrder))}
                >
                  Reset to Template
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  style={{ padding: "8px 12px", fontSize: "0.82rem" }}
                  onClick={() => setReceiptModalOrder(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
