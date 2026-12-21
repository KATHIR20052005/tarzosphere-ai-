import {
  fetchCustomProducts,
  fetchCustomProductById,
  fetchCustomCategories,
} from './catalogDbService';
import {
  fetchStockAdjustments,
  applyStockAdjustmentToProduct,
} from './stockService';
import {
  FREE_SHIPPING_THRESHOLD_INR,
  STANDARD_SHIPPING_FEE_INR,
  calculateDeliveryChargeInr,
  getRemainingForFreeDeliveryInr,
} from '../config/deliveryConfig';

export {
  FREE_SHIPPING_THRESHOLD_INR,
  STANDARD_SHIPPING_FEE_INR,
  calculateDeliveryChargeInr,
  getRemainingForFreeDeliveryInr,
};

const BASE_URL = 'https://dummyjson.com';
const VARIANT_SELECTION_STORAGE_KEY = 'shopease_selected_variants';
const CACHE_TTL_MS = 5 * 60 * 1000;

let cachedApiProducts = null;
let cachedApiProductsExpiresAt = 0;
let cachedApiCategories = null;
let cachedApiCategoriesExpiresAt = 0;

/**
 * Legacy color label lookup retained only so older orders/wishlist documents
 * saved before migrating to DummyJSON continue to render color dots safely.
 */
const LEGACY_COLOR_HEX_MAP = {
  'deep navy': '#1E3A5F',
  'olive moss': '#4F6D52',
  'white & charcoal': '#E5E7EB',
  'midnight navy': '#0B132B',
  'khaki tan': '#C4A484',
  'slate blue': '#4A6FA5',
  'royal purple': '#5B2E6B',
  'burgundy wine': '#6D2832',
  'jet black': '#111827',
  'steel slate': '#3A506B',
  'aqua teal': '#5BC0BE',
  'ivory white': '#F5F5F0',
  'crimson red': '#B91C1C',
  'plum violet': '#6B3B6B',
  charcoal: '#2B2D42',
  'ivory cream': '#EAE4D8',
};

/**
 * Helper to fetch JSON from DummyJSON API with clear error handling.
 */
async function fetchFromApi(endpoint) {
  const response = await fetch(`${BASE_URL}${endpoint}`);
  if (!response.ok) {
    throw new Error(`Request failed (${response.status}): Unable to load store data.`);
  }
  return response.json();
}

/**
 * Normalize a DummyJSON product into the storefront's unified product shape.
 * Preserves authentic product images, stock counts, reviews, brand, and specs.
 */
export function normalizeProduct(rawProduct) {
  if (!rawProduct || !rawProduct.id) return rawProduct;

  const productId = Number(rawProduct.id);
  const rawImages = Array.isArray(rawProduct.images)
    ? rawProduct.images.filter((url) => typeof url === 'string' && url.trim().length > 0)
    : [];
  const thumbnail =
    typeof rawProduct.thumbnail === 'string' && rawProduct.thumbnail.trim()
      ? rawProduct.thumbnail.trim()
      : '';
  const legacyImage =
    typeof rawProduct.image === 'string' && rawProduct.image.trim()
      ? rawProduct.image.trim()
      : '';

  const primaryImage = thumbnail || legacyImage || rawImages[0] || '';
  const dedupedImages = [];
  const seen = new Set();
  for (const url of rawImages.length > 0 ? rawImages : primaryImage ? [primaryImage] : []) {
    const clean = url.trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      dedupedImages.push(clean);
    }
  }

  const rawReviews = Array.isArray(rawProduct.reviews) ? rawProduct.reviews : [];
  const normalizedRating =
    rawProduct.rating && typeof rawProduct.rating === 'object'
      ? {
          rate: Number(rawProduct.rating.rate) || 0,
          count: Number(rawProduct.rating.count) || rawReviews.length,
        }
      : {
          rate: Number(rawProduct.rating) || 0,
          count: rawReviews.length,
        };

  const stockCount = Math.max(
    0,
    Math.round(
      Number(rawProduct.stockCount !== undefined ? rawProduct.stockCount : rawProduct.stock ?? 0)
    )
  );
  const availabilityStatus = rawProduct.availabilityStatus || (stockCount > 0 ? 'In Stock' : 'Out of Stock');
  const inStock = stockCount > 0 && availabilityStatus !== 'Out of Stock';

  return {
    ...rawProduct,
    id: Number.isInteger(productId) && productId > 0 ? productId : rawProduct.id,
    title: String(rawProduct.title || ''),
    description: String(rawProduct.description || ''),
    category: String(rawProduct.category || 'general').toLowerCase(),
    brand: typeof rawProduct.brand === 'string' ? rawProduct.brand.trim() : '',
    price: Number(rawProduct.price) || 0,
    image: primaryImage,
    images: dedupedImages,
    rating: normalizedRating,
    reviews: rawReviews,
    stockCount,
    availabilityStatus,
    inStock,
    defaultVariantId: '',
    variants: [],
    source: rawProduct.source || 'dummyjson',
  };
}

/**
 * Backward-compatible alias used by older imports.
 */
export function enrichProductWithVariants(rawProduct) {
  return normalizeProduct(rawProduct);
}

async function fetchCachedDummyProducts() {
  if (cachedApiProducts && Date.now() < cachedApiProductsExpiresAt) {
    return cachedApiProducts;
  }
  const data = await fetchFromApi('/products?limit=0');
  const items = Array.isArray(data?.products) ? data.products : [];
  cachedApiProducts = items.map(normalizeProduct);
  cachedApiProductsExpiresAt = Date.now() + CACHE_TTL_MS;
  return cachedApiProducts;
}

/**
 * Fetch all products from DummyJSON (limit=0) merged with custom Firestore inventory
 * and adjusted by real cumulative order quantities.
 */
export async function getAllProducts() {
  const [apiItems, customItems, soldMap] = await Promise.all([
    fetchCachedDummyProducts(),
    fetchCustomProducts(),
    fetchStockAdjustments(),
  ]);
  const normalizedCustom = customItems.map((item) =>
    applyStockAdjustmentToProduct(normalizeProduct({ ...item, source: 'firestore' }), soldMap)
  );
  const adjustedApi = apiItems.map((item) => applyStockAdjustmentToProduct(item, soldMap));
  return [...normalizedCustom, ...adjustedApi];
}

/**
 * Fetch a single product by ID (checks Firestore custom catalog first for IDs >= 1000)
 * and applies live remaining stock count.
 */
export async function getProductById(id) {
  if (!id) {
    throw new Error('Product ID is required.');
  }
  const numId = Number(id);
  const soldMap = await fetchStockAdjustments();
  if (!Number.isInteger(numId) || numId >= 1000) {
    const customDoc = await fetchCustomProductById(id);
    if (customDoc) {
      return applyStockAdjustmentToProduct(
        normalizeProduct({ ...customDoc, source: 'firestore' }),
        soldMap
      );
    }
  }
  const data = await fetchFromApi(`/products/${encodeURIComponent(id)}`);
  if (!data || !data.id) {
    const fallbackCustom = await fetchCustomProductById(id);
    if (fallbackCustom) {
      return applyStockAdjustmentToProduct(
        normalizeProduct({ ...fallbackCustom, source: 'firestore' }),
        soldMap
      );
    }
    throw new Error('Product not found.');
  }
  return applyStockAdjustmentToProduct(normalizeProduct(data), soldMap);
}

/**
 * Fetch all available product categories from DummyJSON merged with admin categories.
 */
export async function getCategories() {
  const fetchApiCats = async () => {
    if (cachedApiCategories && Date.now() < cachedApiCategoriesExpiresAt) {
      return cachedApiCategories;
    }
    const list = await fetchFromApi('/products/category-list');
    cachedApiCategories = Array.isArray(list) ? list : [];
    cachedApiCategoriesExpiresAt = Date.now() + CACHE_TTL_MS;
    return cachedApiCategories;
  };

  const [apiCategories, customCategories] = await Promise.all([
    fetchApiCats(),
    fetchCustomCategories(),
  ]);
  const combined = new Set(Array.isArray(apiCategories) ? apiCategories : []);
  customCategories.forEach((cat) => {
    const name = String(cat.name || cat.slug || '').trim().toLowerCase();
    if (name) combined.add(name);
  });
  return Array.from(combined);
}

/**
 * Fetch products belonging to a specific category merged with custom Firestore items
 * and live remaining stock counts.
 */
export async function getProductsByCategory(category) {
  if (!category || category === 'all') {
    return getAllProducts();
  }
  const normalizedTarget = category.trim().toLowerCase();
  const [apiPayload, customItems, soldMap] = await Promise.all([
    fetchFromApi(`/products/category/${encodeURIComponent(category)}?limit=0`).catch(() => ({
      products: [],
    })),
    fetchCustomProducts(),
    fetchStockAdjustments(),
  ]);
  const matchingCustom = customItems
    .filter((item) => String(item.category || '').trim().toLowerCase() === normalizedTarget)
    .map((item) =>
      applyStockAdjustmentToProduct(normalizeProduct({ ...item, source: 'firestore' }), soldMap)
    );
  const rawApiList = Array.isArray(apiPayload?.products) ? apiPayload.products : [];
  const normalizedApi = rawApiList.map((item) =>
    applyStockAdjustmentToProduct(normalizeProduct(item), soldMap)
  );
  return [...matchingCustom, ...normalizedApi];
}

/**
 * Fetch a limited subset of products for homepage highlights with live stock applied.
 */
export async function getLimitedProducts(limit = 8) {
  const [data, soldMap] = await Promise.all([
    fetchFromApi(`/products?limit=${Math.max(1, Number(limit) || 8)}`),
    fetchStockAdjustments(),
  ]);
  const items = Array.isArray(data?.products) ? data.products : [];
  return items.map((item) => applyStockAdjustmentToProduct(normalizeProduct(item), soldMap));
}

/**
 * Format raw category slug (e.g. "mens-shirts", "home-decoration") into title case.
 */
export function formatCategoryName(category) {
  if (!category) return '';
  return String(category)
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export const USD_TO_INR_RATE = 84;

const APPAREL_SIZE_CATEGORIES = new Set(['mens-shirts', 'tops', 'womens-dresses']);
const FOOTWEAR_SIZE_CATEGORIES = new Set(['mens-shoes', 'womens-shoes']);
const DEFAULT_APPAREL_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const DEFAULT_FOOTWEAR_SIZES = ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'];

/**
 * Return structured available sizes for size-based products (apparel/footwear or explicit product.sizes).
 * Returns [] for non-size categories (smartphones, laptops, groceries, fragrances, furniture, etc.).
 */
export function getProductSizes(product) {
  if (!product) return [];

  if (Array.isArray(product.sizes) && product.sizes.length > 0) {
    return product.sizes
      .map((entry) => {
        if (typeof entry === 'string') {
          const label = entry.trim();
          return label ? { label, available: true } : null;
        }
        if (entry && typeof entry === 'object') {
          const label = String(entry.label || entry.size || entry.value || '').trim();
          if (!label) return null;
          const stockNum = entry.stock !== undefined ? Number(entry.stock) : undefined;
          const available =
            entry.available === false || (stockNum !== undefined && stockNum <= 0)
              ? false
              : true;
          return { label, available };
        }
        return null;
      })
      .filter(Boolean);
  }

  const category = String(product.category || '').trim().toLowerCase();
  const stockCount =
    product.stockCount !== undefined
      ? Math.max(0, Math.round(Number(product.stockCount) || 0))
      : product.stock !== undefined
        ? Math.max(0, Math.round(Number(product.stock) || 0))
        : 10;

  const isOut = product.inStock === false || stockCount <= 0;

  if (APPAREL_SIZE_CATEGORIES.has(category)) {
    return DEFAULT_APPAREL_SIZES.map((label) => ({
      label,
      available: !isOut,
    }));
  }

  if (FOOTWEAR_SIZE_CATEGORIES.has(category)) {
    return DEFAULT_FOOTWEAR_SIZES.map((label) => ({
      label,
      available: !isOut,
    }));
  }

  return [];
}

/**
 * Whether the product requires selecting a size before adding to cart.
 */
export function requiresSizeSelection(product) {
  return getProductSizes(product).length > 0;
}

/**
 * Convert API USD price to rounded INR amount.
 */
export function convertUsdToInr(usdAmount) {
  const numeric = Number(usdAmount) || 0;
  return Math.round(numeric * USD_TO_INR_RATE);
}

/**
 * Format an already-converted INR amount using Indian numbering (₹).
 */
export function formatInr(inrAmount) {
  const numeric = Math.round(Number(inrAmount) || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(numeric);
}

/**
 * Convert API product price and format as Indian Rupees (₹).
 */
export function formatPrice(amount) {
  return formatInr(convertUsdToInr(amount));
}

/**
 * Determine whether a product belongs to a category supporting color variants.
 * DummyJSON products do not carry per-color variant images, so this returns false
 * unless explicit validated variants exist on the product record.
 */
export function isClothingProduct(product) {
  return Array.isArray(product?.variants) && product.variants.length > 0;
}

/**
 * Return validated product-specific color variants, or [] when none exist.
 */
export function getClothingColorVariants(product) {
  if (!product || !product.id) return [];
  const productId = Number(product.id);
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    return product.variants.filter((v) => Number(v.productId) === productId);
  }
  return [];
}

/**
 * Resolve a variant strictly within a specific product by variantId or colorName.
 */
export function resolveProductVariant(product, variantIdOrColor = '') {
  if (!product || !product.id) return null;
  const productId = Number(product.id);
  const variants = getClothingColorVariants(product);
  if (variants.length === 0) return null;

  const query = typeof variantIdOrColor === 'string' ? variantIdOrColor.trim() : '';
  if (!query) {
    return variants[0];
  }

  const normalized = query.toLowerCase();
  return (
    variants.find(
      (v) =>
        Number(v.productId) === productId &&
        (v.variantId.toLowerCase() === normalized || v.colorName.toLowerCase() === normalized)
    ) || null
  );
}

function readPersistedVariantMap() {
  try {
    const raw = window.sessionStorage.getItem(VARIANT_SELECTION_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function getPersistedVariantForProduct(product) {
  if (!product || !product.id) return null;
  const variants = getClothingColorVariants(product);
  if (variants.length === 0) return null;

  const storedMap = readPersistedVariantMap();
  const storedVariantId = storedMap[String(Number(product.id))];
  if (storedVariantId) {
    const matched = resolveProductVariant(product, storedVariantId);
    if (matched) return matched;
  }
  return variants[0];
}

export function persistVariantSelection(productId, variantId) {
  const numId = Number(productId);
  if (!Number.isInteger(numId) || numId <= 0 || !variantId) return;
  try {
    const current = readPersistedVariantMap();
    current[String(numId)] = String(variantId);
    window.sessionStorage.setItem(VARIANT_SELECTION_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors safely
  }
}

/**
 * Look up display hex code for legacy saved color variant labels.
 */
export function getColorHex(colorName) {
  if (!colorName || typeof colorName !== 'string') return '';
  return LEGACY_COLOR_HEX_MAP[colorName.trim().toLowerCase()] || '#3A506B';
}

/**
 * Return authentic gallery images for a product (or validated variant images if present).
 * Supports multi-image DummyJSON product galleries natively on the Product Details page.
 */
export function getProductVariantMedia(product, variantIdOrColor = '', preferredImageId = '') {
  if (!product || !product.id) {
    return {
      src: '',
      activeImageId: '',
      images: [],
      variant: null,
      imgStyle: undefined,
      missingVariantImage: true,
      missingColorLabel: variantIdOrColor || '',
    };
  }

  const productId = product.id;
  const variants = getClothingColorVariants(product);

  if (variants.length === 0) {
    const galleryUrls = [];
    const seen = new Set();

    if (Array.isArray(product.images)) {
      product.images.forEach((url) => {
        if (typeof url === 'string' && url.trim() && !seen.has(url.trim())) {
          seen.add(url.trim());
          galleryUrls.push(url.trim());
        }
      });
    }

    const fallbackUrl =
      (typeof product.thumbnail === 'string' && product.thumbnail.trim()) ||
      (typeof product.image === 'string' && product.image.trim()) ||
      '';
    if (galleryUrls.length === 0 && fallbackUrl) {
      galleryUrls.push(fallbackUrl);
    }

    const imageEntries = galleryUrls.map((url, idx) => ({
      imageId: `p${productId}-img-${idx + 1}`,
      url,
      label: galleryUrls.length > 1 ? `View ${idx + 1}` : 'Product view',
    }));

    const active =
      (preferredImageId && imageEntries.find((img) => img.imageId === preferredImageId)) ||
      imageEntries[0] ||
      null;

    return {
      src: active ? active.url : '',
      activeImageId: active ? active.imageId : '',
      images: imageEntries,
      variant: null,
      imgStyle: undefined,
      missingVariantImage: !active,
      missingColorLabel: '',
    };
  }

  const resolvedVariant = resolveProductVariant(product, variantIdOrColor);
  if (!resolvedVariant || Number(resolvedVariant.productId) !== Number(productId)) {
    return {
      src: '',
      activeImageId: '',
      images: [],
      variant: null,
      imgStyle: undefined,
      missingVariantImage: true,
      missingColorLabel: variantIdOrColor || 'Selected color',
    };
  }

  const validImages = Array.isArray(resolvedVariant.images)
    ? resolvedVariant.images.filter((img) => Boolean(img && img.url))
    : [];

  if (validImages.length === 0) {
    return {
      src: '',
      activeImageId: '',
      images: [],
      variant: resolvedVariant,
      imgStyle: undefined,
      missingVariantImage: true,
      missingColorLabel: resolvedVariant.colorName,
    };
  }

  const selectedImage =
    (preferredImageId && validImages.find((img) => img.imageId === preferredImageId)) ||
    validImages[0];

  return {
    src: selectedImage.url,
    activeImageId: selectedImage.imageId,
    images: validImages,
    variant: resolvedVariant,
    imgStyle: undefined,
    missingVariantImage: false,
    missingColorLabel: '',
  };
}
