export interface ServerProductReview {
  rating: number;
  comment: string;
  reviewerName: string;
  date: string;
}

export interface ServerProduct {
  id: number | string;
  title: string;
  description: string;
  category: string;
  brand?: string;
  priceUsd: number;
  priceInr: number;
  originalPriceInr?: number;
  discountPercentage?: number;
  rating: { rate: number; count: number };
  stockCount: number;
  inStock: boolean;
  image: string;
  images?: string[];
  colors: string[];
  warrantyInformation?: string;
  shippingInformation?: string;
  returnPolicy?: string;
  reviews?: ServerProductReview[];
  source: 'dummyjson' | 'firestore';
}

const USD_TO_INR_RATE = 84;
const CACHE_TTL_MS = 5 * 60 * 1000;
const DUMMY_JSON_PRODUCTS_URL = 'https://dummyjson.com/products?limit=0';

let cachedProducts: ServerProduct[] = [];
let cacheExpiresAt = 0;

interface DummyJsonProduct {
  id: number;
  title?: string;
  description?: string;
  category?: string;
  brand?: string;
  price?: number;
  discountPercentage?: number;
  rating?: number;
  stock?: number;
  availabilityStatus?: string;
  warrantyInformation?: string;
  shippingInformation?: string;
  returnPolicy?: string;
  thumbnail?: string;
  images?: string[];
  reviews?: Array<{ rating?: number; comment?: string; reviewerName?: string; date?: string }>;
}

/**
 * Fetch and cache the full DummyJSON product catalog (194 items) server-side so
 * Gemini AI responses and recommendations are strictly grounded in live records.
 */
export async function getBaseCatalogProducts(): Promise<ServerProduct[]> {
  if (cachedProducts.length > 0 && Date.now() < cacheExpiresAt) {
    return cachedProducts;
  }

  try {
    const response = await fetch(DUMMY_JSON_PRODUCTS_URL);
    if (!response.ok) {
      throw new Error(`DummyJSON API returned ${response.status}`);
    }
    const payload = (await response.json()) as { products?: DummyJsonProduct[] };
    const rawItems = Array.isArray(payload?.products) ? payload.products : [];

    cachedProducts = rawItems.map((item) => {
      const priceUsd = Number(item.price) || 0;
      const priceInr = Math.round(priceUsd * USD_TO_INR_RATE);
      const rawDiscount = Number(item.discountPercentage) || 0;
      const discountPercentage =
        rawDiscount > 0 && rawDiscount < 95 ? Number(rawDiscount.toFixed(1)) : 0;
      const originalPriceInr =
        discountPercentage > 0
          ? Math.round(priceInr / (1 - discountPercentage / 100))
          : undefined;
      const numId = Number(item.id);
      const stockCount = Math.max(0, Math.round(Number(item.stock ?? 0)));
      const images = Array.isArray(item.images)
        ? item.images.filter((url): url is string => typeof url === 'string' && url.trim().length > 0)
        : [];
      const thumbnail = typeof item.thumbnail === 'string' ? item.thumbnail.trim() : '';
      const reviews: ServerProductReview[] = Array.isArray(item.reviews)
        ? item.reviews.slice(0, 12).map((r) => ({
            rating: Number(r.rating) || 0,
            comment: String(r.comment || '').slice(0, 400),
            reviewerName: String(r.reviewerName || 'Customer').slice(0, 80),
            date: String(r.date || ''),
          }))
        : [];

      return {
        id: numId,
        title: String(item.title || ''),
        description: String(item.description || ''),
        category: String(item.category || 'general'),
        brand: typeof item.brand === 'string' ? item.brand.trim() : undefined,
        priceUsd,
        priceInr,
        ...(originalPriceInr ? { originalPriceInr } : {}),
        ...(discountPercentage > 0 ? { discountPercentage } : {}),
        rating: {
          rate: Number(item.rating) || 0,
          count: reviews.length,
        },
        stockCount,
        inStock: stockCount > 0 && item.availabilityStatus !== 'Out of Stock',
        image: thumbnail || images[0] || '',
        images: images.length > 0 ? images : thumbnail ? [thumbnail] : [],
        colors: [],
        ...(item.warrantyInformation ? { warrantyInformation: String(item.warrantyInformation).slice(0, 120) } : {}),
        ...(item.shippingInformation ? { shippingInformation: String(item.shippingInformation).slice(0, 120) } : {}),
        ...(item.returnPolicy ? { returnPolicy: String(item.returnPolicy).slice(0, 120) } : {}),
        reviews,
        source: 'dummyjson' as const,
      };
    });
    cacheExpiresAt = Date.now() + CACHE_TTL_MS;
    return cachedProducts;
  } catch (err) {
    console.error('Failed to fetch DummyJSON catalog server-side:', err);
    return cachedProducts;
  }
}

/**
 * Merge verified server catalog with any sanitized custom products passed from client
 * (admin-added Firestore products) so Gemini can recommend newly created items too.
 */
export async function mergeCatalogProducts(
  extraProducts: Array<Record<string, unknown>> = [],
  stockAdjustments: Record<string, number> = {}
): Promise<ServerProduct[]> {
  const base = await getBaseCatalogProducts();
  const byId = new Map<string, ServerProduct>();

  for (const item of base) {
    byId.set(String(item.id), { ...item });
  }

  for (const raw of extraProducts.slice(0, 100)) {
    if (!raw || raw.id === undefined || raw.id === null) continue;
    const idStr = String(raw.id);
    if (byId.has(idStr)) continue;
    const priceUsd = Number(raw.price) || 0;
    const priceInr =
      typeof raw.priceInr === 'number' && raw.priceInr > 0
        ? Math.round(raw.priceInr)
        : Math.round(priceUsd * USD_TO_INR_RATE);
    const stockCount =
      typeof raw.stockCount === 'number' ? Math.max(0, Math.round(raw.stockCount)) : 10;

    byId.set(idStr, {
      id: idStr,
      title: String(raw.title || '').slice(0, 200),
      description: String(raw.description || '').slice(0, 1200),
      category: String(raw.category || 'general').slice(0, 80),
      brand: typeof raw.brand === 'string' ? raw.brand.slice(0, 80) : undefined,
      priceUsd,
      priceInr,
      rating: {
        rate: Number((raw.rating as { rate?: number } | undefined)?.rate) || 4.5,
        count: Number((raw.rating as { count?: number } | undefined)?.count) || 0,
      },
      stockCount,
      inStock: stockCount > 0,
      image: String(raw.image || '').slice(0, 500),
      colors: Array.isArray(raw.colors)
        ? raw.colors.map((c) => String(c).slice(0, 40)).slice(0, 8)
        : [],
      source: 'firestore',
    });
  }

  // Subtract live sold counts from orders so JR always quotes accurate remaining stock.
  if (stockAdjustments && typeof stockAdjustments === 'object') {
    for (const [idKey, rawSold] of Object.entries(stockAdjustments)) {
      const product = byId.get(String(idKey));
      if (!product) continue;
      const sold = Math.max(0, Math.round(Number(rawSold) || 0));
      if (sold > 0) {
        const remaining = Math.max(0, product.stockCount - sold);
        product.stockCount = remaining;
        product.inStock = remaining > 0;
      }
    }
  }

  return Array.from(byId.values());
}

/**
 * Compact JSON summary passed to Gemini so all 194+ products remain grounded
 * in real IDs, brands, stock status, and INR prices without overflowing prompt size.
 */
export function serializeCatalogForPrompt(products: ServerProduct[]): string {
  return JSON.stringify(
    products.map((p) => ({
      id: p.id,
      title: p.title,
      category: p.category,
      ...(p.brand ? { brand: p.brand } : {}),
      priceInr: p.priceInr,
      rating: p.rating.rate,
      inStock: p.inStock,
      stockCount: p.stockCount,
    }))
  );
}
