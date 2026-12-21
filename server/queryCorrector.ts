import type { ServerProduct } from './catalog.ts';

export interface QueryCorrection {
  from: string;
  to: string;
}

export interface ConversationMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ActiveFiltersSummary {
  categories: string[];
  brands: string[];
  minPriceInr: number | null;
  maxPriceInr: number | null;
  minRating: number | null;
  inStockOnly: boolean;
  sortIntent: 'default' | 'price-asc' | 'price-desc' | 'rating-desc';
}

export interface AnalyzedQuery {
  originalQuery: string;
  correctedQuery: string;
  wasCorrected: boolean;
  corrections: QueryCorrection[];
  keywords: string[];
  detectedCategories: string[];
  detectedBrands: string[];
  minPriceInr: number | null;
  maxPriceInr: number | null;
  minRating: number | null;
  sortIntent: 'default' | 'price-asc' | 'price-desc' | 'rating-desc';
  inStockOnly: boolean;
  isCompareIntent: boolean;
  isSimilarIntent: boolean;
  isGreeting: boolean;
  isRefinement: boolean;
  supportIntent: 'refund_return' | 'delivery_shipping' | 'order_tracking' | 'payment_info' | 'warranty_support' | null;
  requestedSize: string;
  carriedContextSummary: string[];
  matchType: 'exact' | 'similar' | 'none';
  exactMatches: ServerProduct[];
  similarMatches: ServerProduct[];
  cheapestInCategory: ServerProduct[];
  topRatedInCategory: ServerProduct[];
  categoryMatchCount: number;
  activeFilters: ActiveFiltersSummary;
}

export interface CatalogSearchParams {
  q?: string;
  category?: string;
  brand?: string;
  minPrice?: number | null;
  maxPrice?: number | null;
  minRating?: number | null;
  inStock?: boolean;
  sort?: 'default' | 'price-asc' | 'price-desc' | 'rating-desc';
  limit?: number;
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'for', 'of', 'to', 'in', 'on', 'at', 'with',
  'me', 'my', 'i', 'want', 'need', 'show', 'find', 'give', 'tell', 'about', 'can', 'could',
  'you', 'please', 'pls', 'any', 'some', 'all', 'get', 'buy', 'looking', 'search', 'list',
  'and', 'or', 'that', 'this', 'these', 'those', 'good', 'great', 'nice', 'best', 'top',
  'rated', 'rating', 'ratings', 'star', 'stars', 'popular', 'recommended', 'recommend',
  'suggest', 'under', 'below', 'less', 'than', 'within', 'upto', 'up', 'max', 'budget',
  'above', 'over', 'more', 'min', 'minimum', 'maximum', 'between', 'from', 'around', 'near',
  'rs', 'inr', 'rupees', 'rupee', 'price', 'priced', 'cost', 'cheap', 'cheapest',
  'affordable', 'low', 'lowest', 'budgetfriendly', 'expensive', 'high', 'highest', 'stock',
  'available', 'availability', 'instock', 'option', 'options', 'item', 'items', 'product',
  'products', 'compare', 'comparison', 'difference', 'versus', 'vs', 'which', 'what',
  'have', 'has', 'do', 'does', 'lakh', 'lakhs', 'lac', 'lacs', 'crore', 'crores',
  'thousand', 'hundred', 'only', 'just', 'like', 'similar', 'alternative', 'alternatives',
  'two', 'three', 'one', 'first', 'second', 'other', 'else', 'better', 'really', 'very',
  'new', 'old', 'latest', 'color', 'colors', 'size', 'sizes', 'detail', 'details', 'info',
  'hi', 'hello', 'hey', 'who', 'your', 'name', 'help', 'ready', 'ship', 'check', 'there',
  // Tanglish & conversational fillers
  'venum', 'vendum', 'veno', 'venu', 'enakku', 'enaku', 'enaka', 'kaattu', 'kattu', 'kaatu',
  'sollu', 'sollunga', 'evlo', 'evvalavu', 'evalo', 'enna', 'oru', 'konjam', 'kudunga',
  'thanga', 'paakanum', 'pakanum', 'pakkalam', 'poda', 'bro', 'machan', 'boss', 'sir',
  'ku', 'la', 'ah', 'nu', 'da', 'di', 'pa', 'laa', 'kku', 'irundhu', 'vara', 'varai',
  'epdi', 'eppadi', 'crt', 'panni', 'pannu', 'tha', 'thaa', 'kidaikuma', 'kidaikkuma',
  'chahiye', 'mujhe', 'dikhao', 'batao', 'kitna', 'hai', 'ka', 'ke', 'ki', 'se', 'tak',
  'rate',
]);

// Normalize Tamil Unicode product & budget words to searchable English terms
const TAMIL_TERM_MAP: Array<[RegExp, string]> = [
  [/மொபைல்\w*|செல்போன்\w*|போன்\w*/g, ' mobile '],
  [/லேப்டாப்\w*|மடிக்கணினி\w*/g, ' laptop '],
  [/டேப்லெட்\w*/g, ' tablet '],
  [/ஹெட்போன்\w*|இயர்போன்\w*|இயர்பட்\w*/g, ' headphones '],
  [/வாட்ச்\w*|கடிகாரம்\w*/g, ' watch '],
  [/ஷூ\w*|காலணி\w*/g, ' shoes '],
  [/சட்டை\w*|ஷர்ட்\w*/g, ' shirt '],
  [/டிரஸ்\w*|உடை\w*/g, ' dress '],
  [/பேக்\w*|பை\b/g, ' bag '],
  [/கண்ணாடி\w*/g, ' sunglasses '],
  [/பெர்ஃப்யூம்\w*|வாசனை\w*/g, ' perfume '],
  [/எலுமிச்சை\w*/g, ' lemon '],
  [/கிரோசரி\w*|மளிகை\w*/g, ' groceries '],
  [/பர்னிச்சர்\w*|நாற்காலி\w*|மேசை\w*/g, ' furniture '],
  [/கீழ்|உள்ள|குள்ள/g, ' under '],
  [/மேல்|மேல/g, ' above '],
  [/விலை|ரேட்/g, ' price '],
  [/கம்மி|குறைந்த/g, ' cheap '],
  [/நல்ல|சிறந்த/g, ' best '],
  [/ரீபண்ட்|திரும்பப்?\s*பெற/g, ' refund '],
  [/ரிட்டர்ன்|திருப்பி/g, ' return '],
  [/ரத்து|கேன்சல்/g, ' cancel '],
  [/டெலிவரி|விநியோகம்/g, ' delivery '],
  [/கட்டணம்|சார்ஜ்/g, ' charge '],
  [/பேமெண்ட்|பணம்/g, ' payment '],
  [/ட்ராக்|நிலை/g, ' track '],
  [/வாரண்டி|உத்தரவாதம்/g, ' warranty '],
];

// Non-product English/Tanglish support, policy, and action words that MUST NEVER be fuzzy-corrected to brands (e.g. "apply" -> "apple")
const PROTECTED_NON_PRODUCT_WORDS = new Set([
  'apply', 'applying', 'applied', 'request', 'claim', 'process', 'procedure', 'steps',
  'refund', 'refunds', 'refunded', 'return', 'returns', 'returned', 'returning',
  'cancel', 'cancelled', 'canceled', 'cancellation', 'exchange', 'replace', 'replacement',
  'damaged', 'broken', 'defective', 'wrong', 'missing', 'issue', 'problem', 'complaint',
  'track', 'tracking', 'status', 'where', 'when', 'how', 'why', 'what', 'which',
  'order', 'orders', 'ordered', 'ordering', 'delivery', 'deliver', 'delivered', 'deliveries',
  'shipping', 'ship', 'shipped', 'dispatch', 'dispatched', 'courier', 'free', 'charge',
  'charges', 'fee', 'fees', 'payment', 'payments', 'pay', 'paid', 'paying', 'upi', 'cod',
  'cash', 'razorpay', 'card', 'cards', 'debit', 'credit', 'netbanking', 'wallet', 'wallets',
  'bank', 'money', 'back', 'warranty', 'guarantee', 'policy', 'policies', 'support',
  'contact', 'customer', 'care', 'service', 'help', 'helpdesk', 'email', 'phone', 'address',
  'account', 'login', 'logout', 'signin', 'signup', 'password', 'change', 'update', 'edit',
  'days', 'day', 'week', 'weeks', 'time', 'long', 'hours', 'size', 'sizes', 'small',
  'medium', 'large', 'extra', 'fit', 'chart', 'pannurathu', 'panrathu', 'pannanum',
  'pananum', 'pannalam', 'pannu', 'epdi', 'eppadi', 'epadi', 'kedaikum', 'kidaikum',
  'varum', 'varuthu', 'poitu', 'mudiyuma', 'mudiyum', 'venam', 'vendaam', 'ilaya', 'illai',
  'athu', 'ithu', 'ethu', 'ennoda', 'enakku', 'kku', 'la', 'tha', 'irundha', 'iruntha',
  'thirumba', 'thara', 'vanga', 'vaanga', 'kudukka', 'kudukanum', 'aprm', 'appuram',
]);

const TANGLISH_SUPPRESSED_CORRECTIONS = new Set([
  'kulla', 'kula', 'ulla', 'ulley', 'mela', 'melae', 'kammi', 'kami', 'kuraivu',
  'sasti', 'sasta', 'nalla', 'nallathu', 'semma', 'irukka', 'iruka', 'irukkura',
  'irukura', 'iruku', 'irukku',
]);

// Common spelling fixes for shopping intent / query structure words
const COMMON_INTENT_FIXES: Record<string, string> = {
  undr: 'under',
  undar: 'under',
  uder: 'under',
  unfer: 'under',
  underr: 'under',
  belw: 'below',
  belwo: 'below',
  blw: 'below',
  btween: 'between',
  betwn: 'between',
  abve: 'above',
  abv: 'above',
  kulla: 'under',
  kula: 'under',
  ulla: 'under',
  ulley: 'under',
  mela: 'above',
  melae: 'above',
  kammi: 'cheap',
  kami: 'cheap',
  kuraivu: 'cheap',
  sasti: 'cheap',
  sasta: 'cheap',
  cheep: 'cheap',
  chep: 'cheap',
  chepest: 'cheapest',
  cheepest: 'cheapest',
  afordable: 'affordable',
  afforable: 'affordable',
  nalla: 'best',
  nallathu: 'best',
  semma: 'best',
  super: 'best',
  bst: 'best',
  bset: 'best',
  sugest: 'suggest',
  recomend: 'recommend',
  reccomend: 'recommend',
  availble: 'available',
  avalable: 'available',
  irukka: 'available',
  iruka: 'available',
  irukkura: 'available',
  irukura: 'available',
  iruku: 'available',
  irukku: 'available',
  stok: 'stock',
  pric: 'price',
  prise: 'price',
  rateing: 'rating',
  ratng: 'rating',
  ratngs: 'ratings',
  higest: 'highest',
  lowst: 'lowest',
  compar: 'compare',
  gft: 'gift',
  gif: 'gift',
  phn: 'phone',
  phns: 'phones',
  fone: 'phone',
  fones: 'phones',
  mob: 'mobile',
  mobs: 'mobiles',
  mobl: 'mobile',
  moble: 'mobile',
  mobil: 'mobile',
  moblie: 'mobile',
  moblies: 'mobiles',
  smartphn: 'smartphone',
  smartphns: 'smartphones',
  smartfone: 'smartphone',
  lap: 'laptop',
  lappy: 'laptop',
  laptp: 'laptop',
  laptpo: 'laptop',
  laptps: 'laptops',
  labtop: 'laptop',
  labtops: 'laptops',
  tablt: 'tablet',
  perfme: 'perfume',
  perfum: 'perfume',
  perfm: 'perfume',
  fragnce: 'fragrance',
  fragrence: 'fragrance',
  shose: 'shoes',
  shooes: 'shoes',
  sho: 'shoe',
  watc: 'watch',
  wtach: 'watch',
  samsng: 'samsung',
  samung: 'samsung',
  samsug: 'samsung',
  iphne: 'iphone',
  iphnoe: 'iphone',
  iphn: 'iphone',
  aple: 'apple',
  headphn: 'headphones',
  headphne: 'headphones',
  headphns: 'headphones',
  hedphn: 'headphones',
  hedphone: 'headphones',
  headset: 'headphones',
  earphn: 'earphones',
  earbud: 'earbuds',
  earbd: 'earbuds',
  lemn: 'lemon',
  lmon: 'lemon',
  grocry: 'groceries',
  grocries: 'groceries',
  sunglasss: 'sunglasses',
  goggle: 'sunglasses',
  furnitr: 'furniture',
  chait: 'chair',
  jewlry: 'jewellery',
  jwel: 'jewellery',
  jwellery: 'jewellery',
};

// Domain synonyms mapped to exact DummyJSON category slugs
const CATEGORY_SYNONYMS: Record<string, string[]> = {
  smartphones: [
    'smartphone', 'smartphones', 'mobile', 'mobiles', 'mob', 'phone', 'phones',
    'phn', 'cellphone', 'cell', 'handset', 'android', 'iphone', '5g', 'oppo', 'vivo',
    'realme', 'samsung',
  ],
  'mobile-accessories': [
    'accessory', 'accessories', 'earphone', 'earphones', 'earbud', 'earbuds',
    'airpod', 'airpods', 'headphone', 'headphones', 'headset', 'charger', 'cable',
    'powerbank', 'selfie', 'beats', 'speaker', 'speakers', 'watchband', 'audio',
  ],
  laptops: ['laptop', 'laptops', 'lappy', 'notebook', 'macbook', 'ultrabook', 'pc', 'chromebook'],
  tablets: ['tablet', 'tablets', 'ipad', 'tab'],
  fragrances: [
    'fragrance', 'fragrances', 'perfume', 'perfumes', 'scent', 'cologne', 'parfum',
    'deo', 'deodorant', 'attar', 'spray',
  ],
  beauty: [
    'beauty', 'makeup', 'cosmetic', 'cosmetics', 'mascara', 'lipstick', 'eyeshadow',
    'powder', 'palette', 'nail', 'polish', 'foundation', 'liner',
  ],
  'skin-care': [
    'skincare', 'skin', 'care', 'cream', 'lotion', 'moisturizer', 'serum',
    'cleanser', 'sunscreen', 'soap', 'wash',
  ],
  furniture: [
    'furniture', 'sofa', 'couch', 'chair', 'table', 'bed', 'desk', 'cabinet',
    'wardrobe', 'drawer', 'stool', 'bench',
  ],
  'home-decoration': [
    'decor', 'decoration', 'home', 'lamp', 'vase', 'plant', 'mirror', 'frame',
    'candle', 'showpiece', 'swing',
  ],
  'kitchen-accessories': [
    'kitchen', 'cookware', 'pan', 'knife', 'knives', 'bowl', 'mug', 'cup',
    'plate', 'blender', 'mixer', 'bottle', 'jar', 'utensil', 'spoon', 'fork',
  ],
  groceries: [
    'grocery', 'groceries', 'food', 'snack', 'snacks', 'fruit', 'fruits', 'apple',
    'lemon', 'lemons', 'kiwi', 'strawberry', 'coffee', 'tea', 'honey', 'milk',
    'egg', 'eggs', 'meat', 'fish', 'rice', 'juice', 'drink', 'cooking', 'oil',
    'vegetable', 'vegetables', 'cucumber', 'onion', 'potato', 'tomato', 'pepper',
    'chocolate', 'icecream', 'protein', 'water',
  ],
  'mens-shirts': ['shirt', 'shirts', 'tshirt', 'tshirts', 'tee', 'polo', 'topwear'],
  'mens-shoes': ['shoe', 'shoes', 'sneaker', 'sneakers', 'boot', 'boots', 'footwear', 'trainer'],
  'mens-watches': ['watch', 'watches', 'timepiece', 'chronograph', 'rolex', 'wristwatch'],
  'womens-watches': ['watch', 'watches', 'timepiece', 'wristwatch'],
  'womens-dresses': ['dress', 'dresses', 'frock', 'gown', 'outfit', 'kurti'],
  'womens-shoes': ['heels', 'heel', 'sandals', 'sandal', 'flats', 'shoe', 'shoes', 'footwear'],
  'womens-bags': ['bag', 'bags', 'purse', 'handbag', 'tote', 'clutch', 'backpack'],
  'womens-jewellery': [
    'jewellery', 'jewelry', 'jewel', 'ring', 'rings', 'necklace', 'earring',
    'earrings', 'bracelet', 'pendant', 'gold', 'silver', 'diamond',
  ],
  tops: ['top', 'tops', 'blouse', 'tunic'],
  sunglasses: ['sunglass', 'sunglasses', 'shades', 'goggles', 'eyewear', 'glasses'],
  'sports-accessories': [
    'sport', 'sports', 'cricket', 'football', 'basketball', 'baseball', 'tennis',
    'badminton', 'volleyball', 'golf', 'bat', 'ball', 'racket', 'gym', 'fitness',
  ],
  motorcycle: ['motorcycle', 'motorbike', 'bike', 'scooter', 'helmet'],
  vehicle: ['vehicle', 'car', 'cars', 'suv', 'sedan', 'auto'],
};

// Direct product-word hints for tighter exact matching
const DIRECT_AUDIO_KEYWORDS = new Set([
  'headphone', 'headphones', 'headset', 'earphone', 'earphones', 'earbud', 'earbuds',
  'airpod', 'airpods', 'beats', 'speaker', 'speakers', 'audio',
]);

// Words representing a specific product name inside a broad category (e.g. "lemon", "kiwi")
const SPECIFIC_ITEM_HINTS = new Set([
  'lemon', 'lemons', 'kiwi', 'apple', 'honey', 'coffee', 'milk', 'egg', 'eggs',
  'rice', 'juice', 'water', 'oil', 'onion', 'potato', 'tomato', 'cucumber',
  'strawberry', 'chicken', 'beef', 'fish', 'protein', 'icecream', 'chocolate',
  'lipstick', 'mascara', 'eyeshadow', 'iphone', 'macbook', 'rolex', 'ipad', 'airpods',
]);

const ALL_DOMAIN_WORDS: Set<string> = new Set([
  ...Object.keys(COMMON_INTENT_FIXES),
  ...Object.values(COMMON_INTENT_FIXES),
  ...Object.values(CATEGORY_SYNONYMS).flat(),
]);

function normalizeInputText(raw: string): string {
  let text = String(raw || '').trim();
  for (const [rx, replacement] of TAMIL_TERM_MAP) {
    text = text.replace(rx, replacement);
  }
  // Insert space between joined budget words (including typos) and numbers: "under20000" -> "under 20000", "undr20k" -> "undr 20k"
  text = text.replace(
    /\b(under|undr|undar|uder|unfer|underr|below|belw|belwo|blw|within|upto|max|budget|above|abve|abv|over|min|rs|inr)(\d)/gi,
    '$1 $2'
  );
  // Handle "20000rs" / "20krs"
  text = text.replace(/(\d)(rs\.?|inr)\b/gi, '$1 $2');
  return text.replace(/\s+/g, ' ').trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 3) return 4;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[m][n];
}

function buildCatalogVocabulary(products: ServerProduct[]): string[] {
  const vocab = new Set<string>(ALL_DOMAIN_WORDS);
  for (const p of products) {
    const tokens = [p.title, p.brand || '', p.category.replace(/-/g, ' ')]
      .join(' ')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3);
    for (const tok of tokens) vocab.add(tok);
  }
  for (const typo of Object.keys(COMMON_INTENT_FIXES)) {
    vocab.delete(typo);
  }
  return Array.from(vocab);
}

function parseIndianNumber(raw: string, suffix?: string): number {
  const cleaned = raw.replace(/,/g, '').trim();
  const base = Number(cleaned);
  if (!Number.isFinite(base) || base <= 0) return 0;
  const s = (suffix || '').toLowerCase();
  if (s === 'k' || s === 'thousand') return Math.round(base * 1000);
  if (s === 'l' || s === 'lac' || s === 'lakh' || s === 'lakhs') return Math.round(base * 100000);
  return Math.round(base);
}

function extractMinRating(text: string): number | null {
  const low = text.toLowerCase();

  // Matches "4+ rating", "4.5+ stars", "4 star", "at least 4 rating", "above 4.2 rating", "rating >= 4"
  const patterns = [
    /(?:rating|rated|ratings|star|stars)\s*(?:>=?|above|over|at\s+least|min|minimum|of)?\s*([1-5](?:\.\d+)?)\s*\+?/i,
    /([1-5](?:\.\d+)?)\s*\+\s*(?:rating|rated|ratings|star|stars)/i,
    /(?:above|over|at\s+least|min|minimum|>=?)\s*([1-5](?:\.\d+)?)\s*(?:rating|rated|ratings|star|stars)/i,
    /\b([1-5](?:\.\d+)?)\s*(?:star|stars)\b/i,
  ];

  for (const rx of patterns) {
    const m = low.match(rx);
    if (m) {
      const value = Number(m[1]);
      if (Number.isFinite(value) && value >= 1 && value <= 5) {
        return value;
      }
    }
  }

  return null;
}

function extractBudget(text: string): { minPriceInr: number | null; maxPriceInr: number | null } {
  // Strip rating phrases first so "above 4 rating" is never misinterpreted as price >= ₹4
  const cleanedForBudget = text
    .toLowerCase()
    .replace(
      /(?:rating|rated|ratings|star|stars)\s*(?:>=?|above|over|at\s+least|min|minimum|of)?\s*[1-5](?:\.\d+)?\s*\+?/gi,
      ' '
    )
    .replace(
      /(?:above|over|at\s+least|min|minimum|>=?)?\s*[1-5](?:\.\d+)?\s*\+?\s*(?:rating|rated|ratings|star|stars)/gi,
      ' '
    )
    .replace(/₹|rs\.?|inr/g, ' ');

  const rangeMatch = cleanedForBudget.match(
    /(?:between|from)\s+(\d[\d,]*(?:\.\d+)?)\s*(k|l|lac|lakhs?|thousand)?\s*(?:and|to|-)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|l|lac|lakhs?|thousand)?/i
  );
  if (rangeMatch) {
    const a = parseIndianNumber(rangeMatch[1], rangeMatch[2]);
    const b = parseIndianNumber(rangeMatch[3], rangeMatch[4]);
    if (a > 0 && b > 0) {
      return {
        minPriceInr: Math.min(a, b),
        maxPriceInr: Math.max(a, b),
      };
    }
  }

  let minPriceInr: number | null = null;
  let maxPriceInr: number | null = null;

  const maxMatch = cleanedForBudget.match(
    /(?:under|below|less\s+than|within|upto|up\s+to|max|maximum|budget|<=?)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|l|lac|lakhs?|thousand)?\b/i
  );
  if (maxMatch) {
    const val = parseIndianNumber(maxMatch[1], maxMatch[2]);
    if (val > 0) maxPriceInr = val;
  }

  // Tanglish postfix max: "20000 kulla" / "15k ulla" / "20000 ku ulla" / "20000 under"
  if (maxPriceInr === null) {
    const postfixMax = cleanedForBudget.match(
      /(\d[\d,]*(?:\.\d+)?)\s*(k|l|lac|lakhs?|thousand)?\s*(?:ku\s*)?(?:under|kulla|kula|ulla|ulley|tak|below)/i
    );
    if (postfixMax) {
      const val = parseIndianNumber(postfixMax[1], postfixMax[2]);
      if (val > 0) maxPriceInr = val;
    }
  }

  const minMatch = cleanedForBudget.match(
    /(?:above|over|more\s+than|at\s+least|min|minimum|>=?)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|l|lac|lakhs?|thousand)?\b/i
  );
  if (minMatch) {
    const val = parseIndianNumber(minMatch[1], minMatch[2]);
    if (val > 0) minPriceInr = val;
  }

  // Tanglish postfix min: "20000 mela" / "20000 above"
  if (minPriceInr === null) {
    const postfixMin = cleanedForBudget.match(
      /(\d[\d,]*(?:\.\d+)?)\s*(k|l|lac|lakhs?|thousand)?\s*(?:ku\s*)?(?:mela|melae|above)/i
    );
    if (postfixMin) {
      const val = parseIndianNumber(postfixMin[1], postfixMin[2]);
      if (val > 0) minPriceInr = val;
    }
  }

  // Bare single budget number (e.g. "20000" or "mobile 20000" or "20k")
  if (maxPriceInr === null && minPriceInr === null) {
    const bareMatch = cleanedForBudget.match(/\b(\d{3,7}(?:,\d{2,3})*|\d+(?:\.\d+)?)\s*(k|l|lac|lakhs?)?\b/i);
    if (bareMatch) {
      const val = parseIndianNumber(bareMatch[1], bareMatch[2]);
      if (val >= 50) maxPriceInr = val;
    }
  }

  return { minPriceInr, maxPriceInr };
}

function correctSingleToken(
  token: string,
  vocab: string[],
  vocabSet: Set<string>
): { corrected: string; changed: boolean } {
  const lower = token.toLowerCase();

  if (COMMON_INTENT_FIXES[lower]) {
    return { corrected: COMMON_INTENT_FIXES[lower], changed: true };
  }

  // Keep numbers, decimals, currency strings, short tokens, STOP_WORDS, protected policy/action words, and already-valid words untouched
  if (
    lower.length < 3 ||
    /^\d/.test(lower) ||
    /^₹/.test(lower) ||
    STOP_WORDS.has(lower) ||
    PROTECTED_NON_PRODUCT_WORDS.has(lower) ||
    vocabSet.has(lower)
  ) {
    return { corrected: lower, changed: false };
  }

  // Avoid mutating very unusual/random strings into unrelated catalog words (prevents fake hits)
  if (lower.length > 14 || /\d/.test(lower)) {
    return { corrected: lower, changed: false };
  }

  const maxAllowedDist = lower.length <= 5 ? 1 : 2;
  let bestCandidate = lower;
  let bestDist = maxAllowedDist + 1;

  for (const candidate of vocab) {
    if (candidate.length < 3 || Math.abs(candidate.length - lower.length) > maxAllowedDist) {
      continue;
    }
    const dist = levenshtein(lower, candidate);
    if (dist < bestDist) {
      bestDist = dist;
      bestCandidate = candidate;
      if (dist === 1 && candidate[0] === lower[0]) {
        break;
      }
    }
  }

  // Require matching first letter for edit-distance 2 to avoid turning nonsense into random products
  if (
    bestDist <= maxAllowedDist &&
    bestCandidate !== lower &&
    (bestDist === 1 || bestCandidate[0] === lower[0])
  ) {
    return { corrected: bestCandidate, changed: true };
  }

  return { corrected: lower, changed: false };
}

function detectBrandsInText(normalizedText: string, products: ServerProduct[]): string[] {
  const brandMap = new Map<string, string>();
  for (const p of products) {
    const b = (p.brand || '').trim();
    if (b.length >= 2) {
      brandMap.set(b.toLowerCase(), b);
    }
  }

  const matched: string[] = [];
  for (const [lowBrand, canonical] of brandMap.entries()) {
    const escaped = lowBrand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`\\b${escaped}\\b`, 'i');
    if (rx.test(normalizedText)) {
      matched.push(canonical);
    }
  }
  return Array.from(new Set(matched));
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesWordOrPrefix(text: string, keyword: string): boolean {
  if (!text || !keyword) return false;
  if (keyword.length <= 3) {
    return new RegExp(`\\b${escapeRegex(keyword)}\\b`, 'i').test(text);
  }
  return text.includes(keyword);
}

function rankAndScoreProducts({
  products,
  keywords,
  detectedCategories,
  detectedBrands,
  minPriceInr,
  maxPriceInr,
  minRating,
  inStockOnly,
  sortIntent,
  isCompareIntent,
}: {
  products: ServerProduct[];
  keywords: string[];
  detectedCategories: string[];
  detectedBrands: string[];
  minPriceInr: number | null;
  maxPriceInr: number | null;
  minRating: number | null;
  inStockOnly: boolean;
  sortIntent: AnalyzedQuery['sortIntent'];
  isCompareIntent: boolean;
}): {
  exactMatches: ServerProduct[];
  similarMatches: ServerProduct[];
  cheapestInCategory: ServerProduct[];
  topRatedInCategory: ServerProduct[];
  categoryMatchCount: number;
} {
  const detectedCategorySet = new Set(detectedCategories.map((c) => c.toLowerCase()));
  const detectedBrandSet = new Set(detectedBrands.map((b) => b.toLowerCase()));

  // Distinguish product-specific words from category/brand words so "gaming laptop" or "available headphones" behave precisely
  const nonCategoryKeywords = keywords.filter((kw) => {
    if (detectedBrandSet.has(kw)) return false;
    for (const cat of detectedCategorySet) {
      if (cat.split('-').includes(kw)) return false;
      const syns = CATEGORY_SYNONYMS[cat] || [];
      if (syns.includes(kw)) return false;
    }
    return true;
  });

  const audioIntent = keywords.some((kw) => DIRECT_AUDIO_KEYWORDS.has(kw));
  const specificItemKeywords = keywords.filter((kw) => SPECIFIC_ITEM_HINTS.has(kw));
  const hasSpecificConstraint =
    minPriceInr !== null ||
    maxPriceInr !== null ||
    minRating !== null ||
    inStockOnly ||
    detectedBrands.length > 0 ||
    detectedCategories.length > 0 ||
    keywords.length > 0;

  const scoreProduct = (p: ServerProduct): { score: number; keywordHits: number; exactTitleHit: boolean; audioHit: boolean } => {
    const titleLow = p.title.toLowerCase();
    const brandLow = (p.brand || '').toLowerCase();
    const catLow = p.category.toLowerCase();
    const descLow = p.description.toLowerCase();

    let score = 0;
    let keywordHits = 0;
    let exactTitleHit = false;
    let audioHit = false;

    const brandMatched = brandLow && detectedBrandSet.has(brandLow);
    if (brandMatched) {
      score += 24;
    }

    if (detectedCategorySet.has(catLow)) {
      score += 14;
    }

    for (const kw of keywords) {
      const exactTitleWord = new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i').test(titleLow);
      const titleHit = exactTitleWord || matchesWordOrPrefix(titleLow, kw);
      const brandHit = brandLow && matchesWordOrPrefix(brandLow, kw);
      const catHit = matchesWordOrPrefix(catLow, kw);
      const descHit = matchesWordOrPrefix(descLow, kw);

      if (titleHit) {
        score += exactTitleWord ? 22 : 14;
        if (exactTitleWord) exactTitleHit = true;
        keywordHits += 1;
      } else if (brandHit) {
        score += 18;
        keywordHits += 1;
      } else if (catHit) {
        score += 8;
        keywordHits += 1;
      } else if (descHit) {
        score += 3;
        keywordHits += 1;
      }
    }

    if (audioIntent) {
      const textBlob = `${titleLow} ${descLow}`;
      if (
        /\b(headphone|headphones|earphone|earphones|earbud|earbuds|airpod|airpods|beats|speaker|audio|wireless)\b/i.test(
          textBlob
        )
      ) {
        score += 18;
        audioHit = true;
      }
    }

    // Bonus for very short direct title match like "Lemon"
    if (
      keywords.length === 1 &&
      (titleLow === keywords[0] || titleLow.startsWith(`${keywords[0]} `))
    ) {
      score += 30;
      exactTitleHit = true;
    }

    return { score, keywordHits, exactTitleHit, audioHit };
  };

  // Apply hard filters first
  const filteredPool = products.filter((p) => {
    if (inStockOnly && !p.inStock) return false;
    if (minPriceInr !== null && p.priceInr < minPriceInr) return false;
    if (maxPriceInr !== null && p.priceInr > maxPriceInr) return false;
    if (minRating !== null && p.rating.rate < minRating) return false;
    if (detectedBrands.length > 0) {
      const pBrand = (p.brand || '').toLowerCase();
      if (!detectedBrandSet.has(pBrand)) return false;
    }
    return true;
  });

  const scoredExact = filteredPool
    .map((p) => {
      const s = scoreProduct(p);
      let finalScore = s.score;

      // Pure filter query (e.g. "4+ rating", "under ₹5000", "compare two products", "in stock")
      if (keywords.length === 0 && detectedCategories.length === 0 && detectedBrands.length === 0) {
        if (hasSpecificConstraint || isCompareIntent) {
          finalScore = (p.inStock ? 6 : 1) + p.rating.rate;
        }
      } else {
        // Reject items that matched ONLY via category when user explicitly searched for an audio item like "headphones"
        if (audioIntent && !s.audioHit && s.keywordHits === 0) {
          return { product: p, score: 0, exactTitleHit: false, keywordHits: 0 };
        }
        // Reject unrelated items when user asked for specific non-category product words (e.g. "xyznonexistentgadget999" or "gaming laptop")
        if (detectedCategories.length === 0 && detectedBrands.length === 0 && s.keywordHits === 0) {
          return { product: p, score: 0, exactTitleHit: false, keywordHits: 0 };
        }
        // When both category AND extra non-category keywords exist (e.g. "gaming laptop"), still prefer category matches heavily
        if (detectedCategories.length > 0 && !detectedCategorySet.has(p.category.toLowerCase())) {
          // Allow cross-category ONLY if title/brand explicitly matched a keyword
          if (!s.exactTitleHit && !(p.brand && detectedBrandSet.has(p.brand.toLowerCase()))) {
            return { product: p, score: 0, exactTitleHit: false, keywordHits: 0 };
          }
        }
        if (nonCategoryKeywords.length > 0 && finalScore > 0) {
          const textBlob = `${p.title} ${p.brand || ''} ${p.category} ${p.description}`.toLowerCase();
          const matchedExtra = nonCategoryKeywords.filter((kw) => matchesWordOrPrefix(textBlob, kw));
          if (matchedExtra.length > 0) {
            finalScore += matchedExtra.length * 10;
          } else if (detectedCategories.length === 0) {
            return { product: p, score: 0, exactTitleHit: false, keywordHits: 0 };
          }
        }
        // If user asked for a specific item like "lemon" or "kiwi", prioritize direct title matches
        if (specificItemKeywords.length > 0) {
          const pTitleLow = p.title.toLowerCase();
          const hitsSpecific = specificItemKeywords.some((kw) =>
            new RegExp(`\\b${escapeRegex(kw.replace(/s$/, ''))}`, 'i').test(pTitleLow)
          );
          if (hitsSpecific) {
            finalScore += 40;
            s.exactTitleHit = true;
          }
        }
        finalScore += p.rating.rate * 0.4 + (p.inStock ? 1.5 : 0);
      }

      return { product: p, score: finalScore, exactTitleHit: s.exactTitleHit, keywordHits: s.keywordHits };
    })
    .filter((entry) => entry.score > 0);

  // If user searched for a specific item (e.g. "lemon") and exact title hits exist, return only exact title hits
  const specificFiltered =
    specificItemKeywords.length > 0 && scoredExact.some((e) => e.exactTitleHit)
      ? scoredExact.filter((e) => e.exactTitleHit)
      : scoredExact;

  // If user asked for a specific word like "headphones" and we have genuine audio matches, keep those on top
  const effectiveExact =
    audioIntent && specificFiltered.some((e) => DIRECT_AUDIO_KEYWORDS.has('headphones') && e.keywordHits > 0)
      ? specificFiltered.filter((e) => {
          const blob = `${e.product.title} ${e.product.description}`.toLowerCase();
          return (
            /\b(headphone|headphones|earphone|earphones|earbud|earbuds|airpod|airpods|beats|speaker|audio)\b/i.test(
              blob
            ) || e.product.category === 'mobile-accessories'
          );
        })
      : specificFiltered;

  const sortEntries = (list: typeof effectiveExact) => {
    list.sort((a, b) => {
      if (sortIntent === 'price-asc') {
        return a.product.priceInr - b.product.priceInr || b.score - a.score;
      }
      if (sortIntent === 'price-desc') {
        return b.product.priceInr - a.product.priceInr || b.score - a.score;
      }
      if (sortIntent === 'rating-desc') {
        const diff = Math.abs(b.score - a.score);
        if (diff > 18) return b.score - a.score;
        return b.product.rating.rate - a.product.rating.rate || b.score - a.score;
      }
      if (a.exactTitleHit !== b.exactTitleHit) {
        return a.exactTitleHit ? -1 : 1;
      }
      return b.score - a.score || b.product.rating.rate - a.product.rating.rate;
    });
  };

  sortEntries(effectiveExact);

  // Ground-truth category / brand pool ignoring budget & rating so we can suggest closest REAL alternatives honestly
  const fallbackPool =
    detectedCategories.length > 0
      ? products.filter((p) => detectedCategorySet.has(p.category.toLowerCase()))
      : detectedBrands.length > 0
        ? products.filter((p) => detectedBrandSet.has((p.brand || '').toLowerCase()))
        : [];

  const cheapestInCategory = fallbackPool
    .filter((p) => p.inStock)
    .sort((a, b) => a.priceInr - b.priceInr)
    .slice(0, 6);

  const topRatedInCategory = fallbackPool
    .filter((p) => p.inStock)
    .sort((a, b) => b.rating.rate - a.rating.rate || a.priceInr - b.priceInr)
    .slice(0, 6);

  // Similar alternatives only when exact match is empty AND we have genuine related category/brand items
  let similarMatches: ServerProduct[] = [];
  if (effectiveExact.length === 0) {
    if (audioIntent) {
      similarMatches = products
        .filter((p) => p.category === 'mobile-accessories' && p.inStock)
        .sort((a, b) => b.rating.rate - a.rating.rate)
        .slice(0, 4);
    } else if (cheapestInCategory.length > 0) {
      similarMatches = (
        sortIntent === 'rating-desc' || minRating !== null ? topRatedInCategory : cheapestInCategory
      ).slice(0, 4);
    }
  }

  return {
    exactMatches: effectiveExact.map((e) => e.product).slice(0, 24),
    similarMatches,
    cheapestInCategory,
    topRatedInCategory,
    categoryMatchCount: fallbackPool.length,
  };
}

function detectIsRefinement({
  normalizedCorrected,
  keywords,
  detectedCategories,
  detectedBrands,
  minPriceInr,
  maxPriceInr,
  minRating,
  inStockOnly,
  sortIntent,
  isCompareIntent,
}: {
  normalizedCorrected: string;
  keywords: string[];
  detectedCategories: string[];
  detectedBrands: string[];
  minPriceInr: number | null;
  maxPriceInr: number | null;
  minRating: number | null;
  inStockOnly: boolean;
  sortIntent: AnalyzedQuery['sortIntent'];
  isCompareIntent: boolean;
}): boolean {
  if (detectedCategories.length > 0) return false;

  const hasFilterAdjustment =
    minPriceInr !== null ||
    maxPriceInr !== null ||
    minRating !== null ||
    inStockOnly ||
    sortIntent !== 'default' ||
    detectedBrands.length > 0 ||
    isCompareIntent;

  if (!hasFilterAdjustment) return false;

  // Messages like "under ₹20000", "Samsung only", "4+ rating", "in stock", "compare these two"
  const brandOnlyKeywords = keywords.filter(
    (kw) => !detectedBrands.some((b) => b.toLowerCase() === kw)
  );
  if (brandOnlyKeywords.length === 0) return true;
  if (/\b(only|them|these|those|same|filter|narrow|instead)\b/.test(normalizedCorrected)) {
    return true;
  }
  return false;
}

function extractRequestedSizeServer(rawText: string): string {
  const text = String(rawText || '').trim();
  const ukMatch = text.match(/\b(?:size\s*)?(uk\s*(?:[6-9]|1[0-2]))\b/i);
  if (ukMatch) {
    return `UK ${ukMatch[1].replace(/[^0-9]/g, '')}`;
  }
  const explicitMatch = text.match(/\bsize\s*[:=-]?\s*(xs|s|m|l|xl|xxl|2xl)\b/i);
  if (explicitMatch) {
    const val = explicitMatch[1].toUpperCase();
    return val === '2XL' ? 'XXL' : val;
  }
  const trailingMatch = text.match(/\b(xs|xl|xxl|2xl)\b/i);
  if (trailingMatch) {
    const val = trailingMatch[1].toUpperCase();
    return val === '2XL' ? 'XXL' : val;
  }
  return '';
}

function detectSupportIntentServer(
  rawText: string
): AnalyzedQuery['supportIntent'] {
  const low = String(rawText || '').toLowerCase();
  if (
    /\b(refund|refunds|money\s+back|return\s+policy|how\s+to\s+return|return\s+(?:my|an?|this)\s+order|apply\s+for\s+refund|cancel\s+(?:my|an?|this)?\s*order|cancellation|exchange\s+(?:my|an?|this)?\s*(?:order|item|product)|damaged\s+item|wrong\s+item|missing\s+item|replace\s+(?:my|an?|this)?\s*(?:order|item|product))\b/.test(low) ||
    (/\b(refund|return|cancel|exchange|replace)\b/.test(low) && /\b(how|apply|eppadi|epdi|pannurathu|panrathu|pannanum|policy|days|process|steps|status|order)\b/.test(low))
  ) {
    return 'refund_return';
  }
  if (
    /\b(free\s+delivery|free\s+shipping|delivery\s+charge|delivery\s+charges|delivery\s+fee|shipping\s+charge|shipping\s+charges|shipping\s+fee|delivery\s+time|how\s+long.*deliver|when\s+will.*deliver|delivery\s+policy|shipping\s+policy|delivery\s+cost)\b/.test(low) ||
    (/\b(delivery|shipping)\b/.test(low) && /\b(evlo|evalo|cost|charge|fee|free|threshold|minimum|min|days|time|how|epdi|eppadi)\b/.test(low))
  ) {
    return 'delivery_shipping';
  }
  if (
    /\b(track\s+(?:my\s+)?order|where\s+is\s+my\s+order|order\s+status|order\s+tracking|track\s+package|track\s+delivery)\b/.test(low)
  ) {
    return 'order_tracking';
  }
  if (
    /\b(payment\s+(?:method|methods|option|options|failed|issue|error)|how\s+to\s+pay|cash\s+on\s+delivery|cod\s+available|razorpay|upi\s+available|gpay|phonepe|paytm|net\s*banking)\b/.test(low)
  ) {
    return 'payment_info';
  }
  if (
    /\b(warranty|guarantee|contact\s+support|customer\s+(?:care|service|support)|help\s+desk|talk\s+to\s+support|complaint)\b/.test(low)
  ) {
    return 'warranty_support';
  }
  return null;
}

/**
 * Analyze a single standalone query against the live catalog.
 */
export function analyzeCatalogQuery(rawQuery: string, products: ServerProduct[]): AnalyzedQuery {
  const originalQuery = String(rawQuery || '').trim();
  const normalizedRaw = normalizeInputText(originalQuery);
  const vocab = buildCatalogVocabulary(products);
  const vocabSet = new Set(vocab);

  const rawTokens = normalizedRaw.split(/\s+/).filter(Boolean);
  const corrections: QueryCorrection[] = [];
  const correctedTokens: string[] = [];

  for (const rawTok of rawTokens) {
    const match = rawTok.match(/^([^a-zA-Z0-9₹]*)(.*?)([^a-zA-Z0-9]*)$/);
    const prefix = match?.[1] || '';
    const core = match?.[2] || rawTok;
    const suffix = match?.[3] || '';

    const { corrected, changed } = correctSingleToken(core, vocab, vocabSet);
    if (changed && !TANGLISH_SUPPRESSED_CORRECTIONS.has(core.toLowerCase())) {
      corrections.push({ from: core, to: corrected });
    }
    correctedTokens.push(`${prefix}${corrected}${suffix}`);
  }

  const correctedQuery = correctedTokens.join(' ');
  const wasCorrected = corrections.length > 0;
  const normalizedCorrected = correctedQuery.toLowerCase();

  const minRating = extractMinRating(normalizedCorrected) ?? extractMinRating(normalizedRaw);
  const primaryBudget = extractBudget(normalizedCorrected);
  const fallbackBudget =
    primaryBudget.minPriceInr === null && primaryBudget.maxPriceInr === null
      ? extractBudget(normalizedRaw.toLowerCase())
      : primaryBudget;
  const { minPriceInr, maxPriceInr } =
    primaryBudget.minPriceInr !== null || primaryBudget.maxPriceInr !== null
      ? primaryBudget
      : fallbackBudget;

  let sortIntent: AnalyzedQuery['sortIntent'] = 'default';
  if (/\b(cheap|cheapest|lowest|budget|affordable|low\s+to\s+high)\b/.test(normalizedCorrected)) {
    sortIntent = 'price-asc';
  } else if (/\b(expensive|premium|costly|high\s+to\s+low|luxury)\b/.test(normalizedCorrected)) {
    sortIntent = 'price-desc';
  } else if (
    /\b(best|top|highest|rated|rating|ratings|popular|review|reviews)\b/.test(normalizedCorrected) ||
    minRating !== null
  ) {
    sortIntent = 'rating-desc';
  }

  const inStockOnly = /\b(in\s*stock|available|ready\s+to\s+ship)\b/.test(normalizedCorrected);
  const isCompareIntent = /\b(compare|comparison|vs\.?|versus|difference\s+between|which\s+is\s+better)\b/.test(
    normalizedCorrected
  );
  const isSimilarIntent = /\b(similar|alternatives?|like\s+this|comparable)\b/.test(
    normalizedCorrected
  );

  // Extract meaningful search keywords (excluding stopwords, rating numbers, and pure budget numbers)
  const keywords = normalizedCorrected
    .replace(/₹|rs\.?|inr/g, ' ')
    .replace(/[1-5](?:\.\d+)?\s*\+?\s*(?:star|stars|rating|rated|ratings)/gi, ' ')
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok) && !/^\d+(k|l)?$/.test(tok));

  const detectedCategorySet = new Set<string>();
  const availableCategories = new Set(products.map((p) => p.category.toLowerCase()));

  for (const [slug, synonyms] of Object.entries(CATEGORY_SYNONYMS)) {
    if (!availableCategories.has(slug)) continue;
    if (keywords.some((kw) => synonyms.includes(kw) || slug === kw)) {
      detectedCategorySet.add(slug);
    }
  }
  const detectedCategories = Array.from(detectedCategorySet);
  const detectedBrands = detectBrandsInText(normalizedCorrected, products);

  const supportIntent =
    detectSupportIntentServer(normalizedCorrected) || detectSupportIntentServer(normalizedRaw);
  const requestedSize =
    extractRequestedSizeServer(normalizedCorrected) || extractRequestedSizeServer(originalQuery);

  const isGreeting =
    !supportIntent &&
    /\b(who\s+are\s+you|your\s+name|hi|hello|hey|vanakkam|good\s+(?:morning|afternoon|evening)|help\s+me)\b/.test(
      normalizedCorrected
    ) &&
    detectedCategories.length === 0 &&
    detectedBrands.length === 0 &&
    minPriceInr === null &&
    maxPriceInr === null &&
    minRating === null &&
    keywords.length === 0;

  const isRefinement =
    !supportIntent &&
    detectIsRefinement({
      normalizedCorrected,
      keywords,
      detectedCategories,
      detectedBrands,
      minPriceInr,
      maxPriceInr,
      minRating,
      inStockOnly,
      sortIntent,
      isCompareIntent,
    });

  const ranked =
    isGreeting || supportIntent
      ? {
          exactMatches: [],
          similarMatches: [],
          cheapestInCategory: [],
          topRatedInCategory: [],
          categoryMatchCount: 0,
        }
      : rankAndScoreProducts({
          products,
          keywords,
          detectedCategories,
          detectedBrands,
          minPriceInr,
          maxPriceInr,
          minRating,
          inStockOnly,
          sortIntent,
          isCompareIntent,
        });

  const matchType: AnalyzedQuery['matchType'] =
    ranked.exactMatches.length > 0
      ? 'exact'
      : ranked.similarMatches.length > 0
        ? 'similar'
        : 'none';

  return {
    originalQuery,
    correctedQuery: supportIntent ? originalQuery : correctedQuery,
    wasCorrected: supportIntent ? false : wasCorrected,
    corrections: supportIntent ? [] : corrections,
    keywords,
    detectedCategories,
    detectedBrands,
    minPriceInr,
    maxPriceInr,
    minRating,
    sortIntent,
    inStockOnly,
    isCompareIntent,
    isSimilarIntent,
    isGreeting,
    isRefinement,
    supportIntent,
    requestedSize,
    carriedContextSummary: [],
    matchType,
    exactMatches: ranked.exactMatches,
    similarMatches: ranked.similarMatches,
    cheapestInCategory: ranked.cheapestInCategory,
    topRatedInCategory: ranked.topRatedInCategory,
    categoryMatchCount: ranked.categoryMatchCount,
    activeFilters: {
      categories: detectedCategories,
      brands: detectedBrands,
      minPriceInr,
      maxPriceInr,
      minRating,
      inStockOnly,
      sortIntent,
    },
  };
}

/**
 * Conversation-aware query analysis: inherits category, brand, budget, rating, and stock
 * filters from prior user messages when the customer sends a follow-up refinement
 * (e.g. "Show me smartphones" -> "Under ₹20000" -> "Samsung only").
 */
export function analyzeConversationQuery(
  rawMessage: string,
  history: ConversationMessage[],
  products: ServerProduct[]
): AnalyzedQuery {
  const current = analyzeCatalogQuery(rawMessage, products);
  if (current.isGreeting || current.supportIntent || !current.isRefinement) {
    return current;
  }

  // Collect previous user messages excluding an exact duplicate of the current turn
  const priorUserMessages = (history || [])
    .filter((m) => m.role === 'user' && m.content.trim().length > 0)
    .map((m) => m.content.trim());

  if (
    priorUserMessages.length > 0 &&
    priorUserMessages[priorUserMessages.length - 1].toLowerCase() ===
      rawMessage.trim().toLowerCase()
  ) {
    priorUserMessages.pop();
  }

  if (priorUserMessages.length === 0) {
    return current;
  }

  let mergedCategories = [...current.detectedCategories];
  let mergedBrands = [...current.detectedBrands];
  let mergedMinPrice = current.minPriceInr;
  let mergedMaxPrice = current.maxPriceInr;
  let mergedMinRating = current.minRating;
  let mergedInStock = current.inStockOnly;
  let mergedSort = current.sortIntent;
  const mergedKeywords = [...current.keywords];
  const carriedContextSummary: string[] = [];

  // Walk backwards from most recent prior turn up to the start of the active search context
  for (let i = priorUserMessages.length - 1; i >= Math.max(0, priorUserMessages.length - 4); i--) {
    const prev = analyzeCatalogQuery(priorUserMessages[i], products);
    if (prev.isGreeting) continue;

    if (mergedCategories.length === 0 && prev.detectedCategories.length > 0) {
      mergedCategories = [...prev.detectedCategories];
      carriedContextSummary.push(`category: ${mergedCategories.join(', ')}`);
    }
    if (mergedBrands.length === 0 && prev.detectedBrands.length > 0) {
      mergedBrands = [...prev.detectedBrands];
      carriedContextSummary.push(`brand: ${mergedBrands.join(', ')}`);
    }
    if (mergedMinPrice === null && mergedMaxPrice === null) {
      if (prev.minPriceInr !== null) {
        mergedMinPrice = prev.minPriceInr;
        carriedContextSummary.push(`min ₹${mergedMinPrice.toLocaleString('en-IN')}`);
      }
      if (prev.maxPriceInr !== null) {
        mergedMaxPrice = prev.maxPriceInr;
        carriedContextSummary.push(`under ₹${mergedMaxPrice.toLocaleString('en-IN')}`);
      }
    }
    if (mergedMinRating === null && prev.minRating !== null) {
      mergedMinRating = prev.minRating;
      carriedContextSummary.push(`${mergedMinRating}+ rating`);
    }
    if (!mergedInStock && prev.inStockOnly) {
      mergedInStock = true;
      carriedContextSummary.push('in stock only');
    }
    if (mergedSort === 'default' && prev.sortIntent !== 'default') {
      mergedSort = prev.sortIntent;
    }

    // Stop walking once we reach the base product/category turn
    if (prev.detectedCategories.length > 0 && !prev.isRefinement) {
      break;
    }
  }

  if (carriedContextSummary.length === 0) {
    return current;
  }

  const ranked = rankAndScoreProducts({
    products,
    keywords: Array.from(new Set(mergedKeywords)),
    detectedCategories: mergedCategories,
    detectedBrands: mergedBrands,
    minPriceInr: mergedMinPrice,
    maxPriceInr: mergedMaxPrice,
    minRating: mergedMinRating,
    inStockOnly: mergedInStock,
    sortIntent: mergedSort,
    isCompareIntent: current.isCompareIntent,
  });

  const matchType: AnalyzedQuery['matchType'] =
    ranked.exactMatches.length > 0
      ? 'exact'
      : ranked.similarMatches.length > 0
        ? 'similar'
        : 'none';

  return {
    ...current,
    detectedCategories: mergedCategories,
    detectedBrands: mergedBrands,
    minPriceInr: mergedMinPrice,
    maxPriceInr: mergedMaxPrice,
    minRating: mergedMinRating,
    inStockOnly: mergedInStock,
    sortIntent: mergedSort,
    carriedContextSummary,
    matchType,
    exactMatches: ranked.exactMatches,
    similarMatches: ranked.similarMatches,
    cheapestInCategory: ranked.cheapestInCategory,
    topRatedInCategory: ranked.topRatedInCategory,
    categoryMatchCount: ranked.categoryMatchCount,
    activeFilters: {
      categories: mergedCategories,
      brands: mergedBrands,
      minPriceInr: mergedMinPrice,
      maxPriceInr: mergedMaxPrice,
      minRating: mergedMinRating,
      inStockOnly: mergedInStock,
      sortIntent: mergedSort,
    },
  };
}

/**
 * Parameterized live-catalog search for GET /api/products/search.
 */
export function searchCatalogProducts(
  params: CatalogSearchParams,
  products: ServerProduct[]
): {
  query: string;
  correctedQuery: string;
  wasCorrected: boolean;
  matchType: 'exact' | 'similar' | 'none';
  totalMatches: number;
  filtersApplied: ActiveFiltersSummary;
  products: ServerProduct[];
  similarProducts: ServerProduct[];
} {
  const limit = Math.max(1, Math.min(50, Math.round(Number(params.limit) || 20)));
  const rawQuery = String(params.q || '').trim();
  const analyzed = rawQuery ? analyzeCatalogQuery(rawQuery, products) : null;

  const explicitCategory = params.category?.trim().toLowerCase();
  const explicitBrand = params.brand?.trim().toLowerCase();
  const minPriceInr =
    typeof params.minPrice === 'number' && Number.isFinite(params.minPrice) && params.minPrice > 0
      ? params.minPrice
      : analyzed?.minPriceInr ?? null;
  const maxPriceInr =
    typeof params.maxPrice === 'number' && Number.isFinite(params.maxPrice) && params.maxPrice > 0
      ? params.maxPrice
      : analyzed?.maxPriceInr ?? null;
  const minRating =
    typeof params.minRating === 'number' &&
    Number.isFinite(params.minRating) &&
    params.minRating >= 1 &&
    params.minRating <= 5
      ? params.minRating
      : analyzed?.minRating ?? null;
  const inStockOnly = Boolean(params.inStock) || Boolean(analyzed?.inStockOnly);
  const sortIntent = params.sort && params.sort !== 'default' ? params.sort : analyzed?.sortIntent || 'default';

  const detectedCategories = explicitCategory
    ? [explicitCategory]
    : analyzed?.detectedCategories || [];
  const detectedBrands = explicitBrand
    ? [params.brand!.trim()]
    : analyzed?.detectedBrands || [];

  const ranked = rankAndScoreProducts({
    products,
    keywords: analyzed?.keywords || [],
    detectedCategories,
    detectedBrands,
    minPriceInr,
    maxPriceInr,
    minRating,
    inStockOnly,
    sortIntent,
    isCompareIntent: false,
  });

  // Empty query returns filtered live catalog
  const isBareList = !rawQuery && !explicitCategory && !explicitBrand && minPriceInr === null && maxPriceInr === null && minRating === null && !inStockOnly;
  const finalExact = isBareList
    ? products.slice().sort((a, b) => b.rating.rate - a.rating.rate)
    : ranked.exactMatches;

  const matchType: 'exact' | 'similar' | 'none' =
    finalExact.length > 0
      ? 'exact'
      : ranked.similarMatches.length > 0
        ? 'similar'
        : 'none';

  return {
    query: rawQuery,
    correctedQuery: analyzed?.correctedQuery || rawQuery,
    wasCorrected: Boolean(analyzed?.wasCorrected),
    matchType,
    totalMatches: finalExact.length,
    filtersApplied: {
      categories: detectedCategories,
      brands: detectedBrands,
      minPriceInr,
      maxPriceInr,
      minRating,
      inStockOnly,
      sortIntent,
    },
    products: finalExact.slice(0, limit),
    similarProducts: ranked.similarMatches.slice(0, 6),
  };
}
