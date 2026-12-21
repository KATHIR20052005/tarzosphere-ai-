import { getAllProducts, formatInr, getProductSizes } from './productService';
import {
  FREE_SHIPPING_THRESHOLD_INR,
  STANDARD_SHIPPING_FEE_INR,
  RETURN_WINDOW_DAYS,
} from '../config/deliveryConfig';

const USD_TO_INR_RATE = 84;

// Normalize Tamil Unicode product words to searchable English terms
const TAMIL_TERM_MAP = [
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

// Common spelling fixes + Tanglish shorthand
const SPELLING_AND_TANGLISH_FIXES = {
  // Budget / intent typos & Tanglish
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
  // Product typos & shorthand
  phn: 'phone',
  phns: 'phones',
  fone: 'phone',
  fones: 'phones',
  mob: 'mobile',
  mobs: 'mobiles',
  mobl: 'mobile',
  moble: 'mobile',
  moblie: 'mobile',
  moblies: 'mobiles',
  mobil: 'mobile',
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

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'for', 'of', 'to', 'in', 'on', 'at', 'with',
  'me', 'my', 'i', 'want', 'need', 'show', 'find', 'give', 'tell', 'about', 'can', 'could',
  'you', 'please', 'pls', 'any', 'some', 'all', 'get', 'buy', 'looking', 'search', 'list',
  'and', 'or', 'that', 'this', 'these', 'those', 'good', 'great', 'nice', 'best', 'top',
  'rated', 'rating', 'ratings', 'star', 'stars', 'popular', 'recommended', 'recommend',
  'suggest', 'under', 'below', 'less', 'than', 'within', 'upto', 'up', 'max', 'budget',
  'above', 'over', 'more', 'min', 'minimum', 'maximum', 'between', 'from', 'around', 'near',
  'rs', 'inr', 'rupees', 'rupee', 'price', 'priced', 'cost', 'rate', 'cheap', 'cheapest',
  'affordable', 'low', 'lowest', 'budgetfriendly', 'expensive', 'high', 'highest', 'stock',
  'available', 'availability', 'instock', 'option', 'options', 'item', 'items', 'product',
  'products', 'compare', 'comparison', 'difference', 'versus', 'vs', 'which', 'what',
  'have', 'has', 'do', 'does', 'lakh', 'lakhs', 'lac', 'lacs', 'crore', 'crores',
  'thousand', 'hundred', 'only', 'just', 'like', 'similar', 'alternative', 'alternatives',
  'two', 'three', 'one', 'first', 'second', 'other', 'else', 'better', 'really', 'very',
  'new', 'old', 'latest', 'color', 'colors', 'size', 'sizes', 'detail', 'details', 'info',
  'hi', 'hello', 'hey', 'who', 'your', 'name', 'help', 'ready', 'ship', 'check', 'there',
  // Tanglish conversational fillers
  'venum', 'vendum', 'veno', 'venu', 'enakku', 'enaku', 'enaka', 'kaattu', 'kattu', 'kaatu',
  'sollu', 'sollunga', 'evlo', 'evvalavu', 'evalo', 'enna', 'oru', 'konjam', 'kudunga',
  'thanga', 'paakanum', 'pakanum', 'pakkalam', 'poda', 'bro', 'machan', 'boss', 'sir',
  'ku', 'la', 'ah', 'nu', 'da', 'di', 'pa', 'laa', 'kku', 'irundhu', 'vara', 'varai',
  'epdi', 'eppadi', 'crt', 'panni', 'pannu', 'tha', 'thaa', 'kidaikuma', 'kidaikkuma',
  'chahiye', 'mujhe', 'dikhao', 'batao', 'kitna', 'hai', 'ka', 'ke', 'ki', 'se', 'tak',
]);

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

const CATEGORY_SYNONYMS = {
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

const DIRECT_AUDIO_KEYWORDS = new Set([
  'headphone', 'headphones', 'headset', 'earphone', 'earphones', 'earbud', 'earbuds',
  'airpod', 'airpods', 'beats', 'speaker', 'speakers', 'audio',
]);

// Words that represent a specific product name inside a broad category (e.g. "lemon", "kiwi")
const SPECIFIC_ITEM_HINTS = new Set([
  'lemon', 'lemons', 'kiwi', 'apple', 'honey', 'coffee', 'milk', 'egg', 'eggs',
  'rice', 'juice', 'water', 'oil', 'onion', 'potato', 'tomato', 'cucumber',
  'strawberry', 'chicken', 'beef', 'fish', 'protein', 'icecream', 'chocolate',
  'lipstick', 'mascara', 'eyeshadow', 'iphone', 'macbook', 'rolex', 'ipad', 'airpods',
]);

const ALL_DOMAIN_WORDS = new Set([
  ...Object.values(SPELLING_AND_TANGLISH_FIXES),
  ...Object.values(CATEGORY_SYNONYMS).flat(),
]);

function normalizeInputText(raw) {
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

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 3) return 4;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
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

function parseIndianNumber(raw, suffix) {
  const cleaned = String(raw || '').replace(/,/g, '').trim();
  const base = Number(cleaned);
  if (!Number.isFinite(base) || base <= 0) return 0;
  const s = String(suffix || '').toLowerCase();
  if (s === 'k' || s === 'thousand') return Math.round(base * 1000);
  if (s === 'l' || s === 'lac' || s === 'lakh' || s === 'lakhs') return Math.round(base * 100000);
  return Math.round(base);
}

function extractMinRating(text) {
  const low = String(text || '').toLowerCase();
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
      if (Number.isFinite(value) && value >= 1 && value <= 5) return value;
    }
  }
  return null;
}

function extractBudget(text) {
  const cleaned = String(text || '')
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

  const rangeMatch = cleaned.match(
    /(?:between|from)\s+(\d[\d,]*(?:\.\d+)?)\s*(k|l|lac|lakhs?|thousand)?\s*(?:and|to|-)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|l|lac|lakhs?|thousand)?/i
  );
  if (rangeMatch) {
    const a = parseIndianNumber(rangeMatch[1], rangeMatch[2]);
    const b = parseIndianNumber(rangeMatch[3], rangeMatch[4]);
    if (a > 0 && b > 0) {
      return { minPriceInr: Math.min(a, b), maxPriceInr: Math.max(a, b) };
    }
  }

  let minPriceInr = null;
  let maxPriceInr = null;

  const maxMatch = cleaned.match(
    /(?:under|below|less\s+than|within|upto|up\s+to|max|maximum|budget|<=?)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|l|lac|lakhs?|thousand)?\b/i
  );
  if (maxMatch) {
    const val = parseIndianNumber(maxMatch[1], maxMatch[2]);
    if (val > 0) maxPriceInr = val;
  }

  // Tanglish postfix pattern: "20000 kulla" / "15k ulla" / "20000 ku ulla"
  if (maxPriceInr === null) {
    const postfixMax = cleaned.match(
      /(\d[\d,]*(?:\.\d+)?)\s*(k|l|lac|lakhs?|thousand)?\s*(?:ku\s*)?(?:under|kulla|kula|ulla|ulley|tak|below)/i
    );
    if (postfixMax) {
      const val = parseIndianNumber(postfixMax[1], postfixMax[2]);
      if (val > 0) maxPriceInr = val;
    }
  }

  const minMatch = cleaned.match(
    /(?:above|over|more\s+than|at\s+least|min|minimum|>=?)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|l|lac|lakhs?|thousand)?\b/i
  );
  if (minMatch) {
    const val = parseIndianNumber(minMatch[1], minMatch[2]);
    if (val > 0) minPriceInr = val;
  }

  // Tanglish postfix min: "20000 mela"
  if (minPriceInr === null) {
    const postfixMin = cleaned.match(
      /(\d[\d,]*(?:\.\d+)?)\s*(k|l|lac|lakhs?|thousand)?\s*(?:ku\s*)?(?:mela|melae|above)/i
    );
    if (postfixMin) {
      const val = parseIndianNumber(postfixMin[1], postfixMin[2]);
      if (val > 0) minPriceInr = val;
    }
  }

  // Bare single budget number (e.g. user types "20000" or "mobile 20000" or "20k")
  if (maxPriceInr === null && minPriceInr === null) {
    const bareMatch = cleaned.match(/\b(\d{3,7}(?:,\d{2,3})*|\d+(?:\.\d+)?)\s*(k|l|lac|lakhs?)?\b/i);
    if (bareMatch) {
      const val = parseIndianNumber(bareMatch[1], bareMatch[2]);
      if (val >= 50) maxPriceInr = val;
    }
  }

  return { minPriceInr, maxPriceInr };
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesWordOrPrefix(text, keyword) {
  if (!text || !keyword) return false;
  if (keyword.length <= 3) {
    return new RegExp(`\\b${escapeRegex(keyword)}\\b`, 'i').test(text);
  }
  return text.includes(keyword);
}

function buildCatalogVocabulary(products) {
  const vocab = new Set(ALL_DOMAIN_WORDS);
  for (const p of products) {
    const tokens = [p.title, p.brand || '', (p.category || '').replace(/-/g, ' ')]
      .join(' ')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3);
    for (const tok of tokens) vocab.add(tok);
  }
  for (const typo of Object.keys(SPELLING_AND_TANGLISH_FIXES)) {
    vocab.delete(typo);
  }
  return Array.from(vocab);
}

function correctSingleToken(token, vocab, vocabSet) {
  const lower = String(token || '').toLowerCase();
  if (SPELLING_AND_TANGLISH_FIXES[lower]) {
    return { corrected: SPELLING_AND_TANGLISH_FIXES[lower], changed: true };
  }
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
      if (dist === 1 && candidate[0] === lower[0]) break;
    }
  }

  if (
    bestDist <= maxAllowedDist &&
    bestCandidate !== lower &&
    (bestDist === 1 || bestCandidate[0] === lower[0])
  ) {
    return { corrected: bestCandidate, changed: true };
  }
  return { corrected: lower, changed: false };
}

function toJrProductShape(p) {
  const priceUsd =
    typeof p.priceUsd === 'number' && p.priceUsd > 0
      ? p.priceUsd
      : Number(p.price) || 0;
  const priceInr =
    typeof p.priceInr === 'number' && p.priceInr > 0
      ? Math.round(p.priceInr)
      : Math.round(priceUsd * USD_TO_INR_RATE);
  const stockCount = Math.max(0, Math.round(Number(p.stockCount ?? p.stock ?? 0)));
  const inStock = p.inStock !== false && stockCount > 0;
  const ratingObj =
    p.rating && typeof p.rating === 'object'
      ? { rate: Number(p.rating.rate) || 0, count: Number(p.rating.count) || 0 }
      : { rate: Number(p.rating) || 0, count: 0 };

  return {
    id: p.id,
    title: String(p.title || ''),
    description: String(p.description || ''),
    category: String(p.category || 'general').toLowerCase(),
    brand: typeof p.brand === 'string' ? p.brand.trim() : '',
    priceUsd,
    priceInr,
    rating: ratingObj,
    stockCount,
    inStock,
    image: String(p.image || p.thumbnail || ''),
    images: Array.isArray(p.images) ? p.images : p.image ? [p.image] : [],
  };
}

function detectBrandsInText(normalizedText, products) {
  const brandMap = new Map();
  for (const p of products) {
    const b = (p.brand || '').trim();
    if (b.length >= 2) brandMap.set(b.toLowerCase(), b);
  }
  const matched = [];
  for (const [lowBrand, canonical] of brandMap.entries()) {
    const rx = new RegExp(`\\b${escapeRegex(lowBrand)}\\b`, 'i');
    if (rx.test(normalizedText)) matched.push(canonical);
  }
  return Array.from(new Set(matched));
}

function extractRequestedSize(rawText) {
  const text = String(rawText || '').trim();
  const ukMatch = text.match(/\b(?:size\s*)?(uk\s*(?:[6-9]|1[0-2]))\b/i);
  if (ukMatch) {
    const digits = ukMatch[1].replace(/[^0-9]/g, '');
    return `UK ${digits}`;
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

function detectSupportIntent(rawText) {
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

function buildSupportReply(supportIntent, originalQuery) {
  const freeLabel = formatInr(FREE_SHIPPING_THRESHOLD_INR);
  const feeLabel = formatInr(STANDARD_SHIPPING_FEE_INR);

  const map = {
    refund_return: {
      reply:
        `To apply for a refund or return on TARZOSPHERE AI: (1) Open My Orders and locate your order ID. ` +
        `(2) Visit Contact Support with your order ID and reason (damaged, wrong item, or return). ` +
        `Eligible orders qualify under our ${RETURN_WINDOW_DAYS}-day return window, and our care team reviews and processes verified refunds directly.`,
      actionLinks: [
        { label: 'My Orders', to: '/orders' },
        { label: 'Contact Support', to: '/contact' },
      ],
      followUpSuggestions: [
        'Track my order',
        'What is the free delivery limit?',
        'Payment methods available',
      ],
    },
    delivery_shipping: {
      reply:
        `Standard delivery is FREE on all orders above ${freeLabel}. ` +
        `For orders below ${freeLabel}, a flat ${feeLabel} delivery charge applies. ` +
        `You can always track live dispatch updates from the Track Order page.`,
      actionLinks: [
        { label: 'View Cart', to: '/cart' },
        { label: 'Track Order', to: '/track-order' },
      ],
      followUpSuggestions: [
        'How to apply for refund',
        'Payment methods available',
        'I need mobile under 20000',
      ],
    },
    order_tracking: {
      reply:
        `You can check live fulfillment status (Placed → Confirmed → Shipped → Delivered) anytime on the Track Order page or inside My Orders.`,
      actionLinks: [
        { label: 'Track Order', to: '/track-order' },
        { label: 'My Orders', to: '/orders' },
      ],
      followUpSuggestions: [
        'How to apply for refund',
        'What is the free delivery limit?',
        'Contact support',
      ],
    },
    payment_info: {
      reply:
        `TARZOSPHERE AI supports UPI (GPay, PhonePe, Paytm), Credit & Debit Cards, Net Banking, and Wallets via secure Razorpay Checkout, plus Cash on Delivery (COD).`,
      actionLinks: [
        { label: 'Go to Cart', to: '/cart' },
        { label: 'Browse Products', to: '/products' },
      ],
      followUpSuggestions: [
        'What is the free delivery limit?',
        'How to apply for refund',
        'Track my order',
      ],
    },
    warranty_support: {
      reply:
        `Every eligible order includes our ${RETURN_WINDOW_DAYS}-day return window, and product-specific warranty details appear on each product page. For help with an order, warranty claim, or replacement, reach out via Contact Support with your order ID.`,
      actionLinks: [
        { label: 'Contact Support', to: '/contact' },
        { label: 'My Orders', to: '/orders' },
      ],
      followUpSuggestions: [
        'How to apply for refund',
        'Track my order',
        'What is the free delivery limit?',
      ],
    },
  };

  const entry = map[supportIntent];
  const workflowMap = {
    refund_return: 'refund_flow',
    order_tracking: 'track_order_flow',
    payment_info: 'payment_support_flow',
    warranty_support: 'support_ticket_flow',
  };
  return {
    reply: entry.reply,
    originalQuery,
    correctedQuery: originalQuery,
    wasCorrected: false,
    corrections: [],
    matchType: 'exact',
    supportIntent,
    workflow: workflowMap[supportIntent] || null,
    actionLinks: entry.actionLinks,
    activeFilters: {
      categories: [],
      brands: [],
      minPriceInr: null,
      maxPriceInr: null,
      minRating: null,
      inStockOnly: false,
      sortIntent: 'default',
    },
    assistantMode: 'live_catalog',
    recommendedProductIds: [],
    recommendedProducts: [],
    cardReasons: {},
    followUpSuggestions: entry.followUpSuggestions,
  };
}

function analyzeSingleQuery(rawQuery, products) {
  const originalQuery = String(rawQuery || '').trim();
  const normalizedRaw = normalizeInputText(originalQuery);
  const vocab = buildCatalogVocabulary(products);
  const vocabSet = new Set(vocab);

  const rawTokens = normalizedRaw.split(/\s+/).filter(Boolean);
  const corrections = [];
  const correctedTokens = [];

  for (const rawTok of rawTokens) {
    const match = rawTok.match(/^([^a-zA-Z0-9₹]*)(.*?)([^a-zA-Z0-9]*)$/);
    const prefix = match?.[1] || '';
    const core = match?.[2] || rawTok;
    const suffix = match?.[3] || '';
    const { corrected, changed } = correctSingleToken(core, vocab, vocabSet);
    if (changed && !['kulla', 'kula', 'ulla', 'mela', 'kammi', 'nalla', 'irukka'].includes(core.toLowerCase())) {
      corrections.push({ from: core, to: corrected });
    }
    correctedTokens.push(`${prefix}${corrected}${suffix}`);
  }

  const correctedQuery = correctedTokens.join(' ');
  const normalizedCorrected = correctedQuery.toLowerCase();

  const minRating = extractMinRating(normalizedCorrected) ?? extractMinRating(normalizedRaw);
  const { minPriceInr, maxPriceInr } = extractBudget(normalizedCorrected);

  let sortIntent = 'default';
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

  const keywords = normalizedCorrected
    .replace(/₹|rs\.?|inr/g, ' ')
    .replace(/[1-5](?:\.\d+)?\s*\+?\s*(?:star|stars|rating|rated|ratings)/gi, ' ')
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok) && !/^\d+(k|l)?$/.test(tok));

  const detectedCategorySet = new Set();
  const availableCategories = new Set(products.map((p) => p.category.toLowerCase()));
  for (const [slug, synonyms] of Object.entries(CATEGORY_SYNONYMS)) {
    if (!availableCategories.has(slug)) continue;
    if (keywords.some((kw) => synonyms.includes(kw) || slug === kw)) {
      detectedCategorySet.add(slug);
    }
  }
  const detectedCategories = Array.from(detectedCategorySet);
  const detectedBrands = detectBrandsInText(normalizedCorrected, products);

  const requestedSize = extractRequestedSize(normalizedCorrected) || extractRequestedSize(originalQuery);
  const supportIntent = detectSupportIntent(normalizedCorrected) || detectSupportIntent(normalizedRaw);

  const isGreeting =
    !supportIntent &&
    /\b(who\s+are\s+you|your\s+name|hi|hello|hey|vanakkam|good\s+(?:morning|afternoon|evening))\b/.test(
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
    detectedCategories.length === 0 &&
    (minPriceInr !== null ||
      maxPriceInr !== null ||
      minRating !== null ||
      inStockOnly ||
      sortIntent !== 'default' ||
      detectedBrands.length > 0 ||
      isCompareIntent) &&
    keywords.filter((kw) => !detectedBrands.some((b) => b.toLowerCase() === kw)).length === 0;

  return {
    originalQuery,
    correctedQuery,
    wasCorrected: supportIntent ? false : corrections.length > 0,
    corrections: supportIntent ? [] : corrections,
    keywords,
    detectedCategories,
    detectedBrands,
    minPriceInr,
    maxPriceInr,
    minRating,
    requestedSize,
    inStockOnly,
    sortIntent,
    isCompareIntent,
    supportIntent,
    isGreeting,
    isRefinement,
  };
}

function rankProducts(state, products) {
  const {
    keywords,
    detectedCategories,
    detectedBrands,
    minPriceInr,
    maxPriceInr,
    minRating,
    inStockOnly,
    sortIntent,
    isCompareIntent,
  } = state;

  const detectedCategorySet = new Set(detectedCategories.map((c) => c.toLowerCase()));
  const detectedBrandSet = new Set(detectedBrands.map((b) => b.toLowerCase()));
  const audioIntent = keywords.some((kw) => DIRECT_AUDIO_KEYWORDS.has(kw));
  const specificItemKeywords = keywords.filter((kw) => SPECIFIC_ITEM_HINTS.has(kw));

  const hasConstraint =
    minPriceInr !== null ||
    maxPriceInr !== null ||
    minRating !== null ||
    inStockOnly ||
    detectedBrands.length > 0 ||
    detectedCategories.length > 0 ||
    keywords.length > 0;

  const filteredPool = products.filter((p) => {
    if (inStockOnly && !p.inStock) return false;
    if (minPriceInr !== null && p.priceInr < minPriceInr) return false;
    if (maxPriceInr !== null && p.priceInr > maxPriceInr) return false;
    if (minRating !== null && p.rating.rate < minRating) return false;
    if (detectedBrands.length > 0 && !detectedBrandSet.has((p.brand || '').toLowerCase())) {
      return false;
    }
    return true;
  });

  const scored = filteredPool
    .map((p) => {
      const titleLow = p.title.toLowerCase();
      const brandLow = (p.brand || '').toLowerCase();
      const catLow = p.category.toLowerCase();
      const descLow = p.description.toLowerCase();

      let score = 0;
      let keywordHits = 0;
      let exactTitleHit = false;
      let audioHit = false;

      if (brandLow && detectedBrandSet.has(brandLow)) score += 24;
      if (detectedCategorySet.has(catLow)) score += 14;

      for (const kw of keywords) {
        const exactTitleWord = new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i').test(titleLow);
        const titleHit = exactTitleWord || matchesWordOrPrefix(titleLow, kw);
        const brandHit = brandLow && matchesWordOrPrefix(brandLow, kw);
        const catHit = matchesWordOrPrefix(catLow, kw);
        const descHit = matchesWordOrPrefix(descLow, kw);

        if (titleHit) {
          score += exactTitleWord ? 26 : 16;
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
        const blob = `${titleLow} ${descLow}`;
        if (/\b(headphone|headphones|earphone|earphones|earbud|earbuds|airpod|airpods|beats|speaker|audio|wireless)\b/i.test(blob)) {
          score += 18;
          audioHit = true;
        }
      }

      if (keywords.length === 0 && detectedCategories.length === 0 && detectedBrands.length === 0) {
        if (hasConstraint || isCompareIntent) {
          score = (p.inStock ? 6 : 1) + p.rating.rate;
        }
      } else {
        if (audioIntent && !audioHit && keywordHits === 0) return { product: p, score: 0, exactTitleHit: false };
        if (detectedCategories.length === 0 && detectedBrands.length === 0 && keywordHits === 0) {
          return { product: p, score: 0, exactTitleHit: false };
        }
        // If user asked for a specific item like "lemon" or "kiwi", prioritize direct title matches
        if (specificItemKeywords.length > 0) {
          const hitsSpecific = specificItemKeywords.some((kw) =>
            new RegExp(`\\b${escapeRegex(kw.replace(/s$/, ''))}`, 'i').test(titleLow)
          );
          if (hitsSpecific) {
            score += 40;
            exactTitleHit = true;
          }
        }
        if (detectedCategories.length > 0 && !detectedCategorySet.has(catLow) && !exactTitleHit && !(brandLow && detectedBrandSet.has(brandLow))) {
          return { product: p, score: 0, exactTitleHit: false };
        }
        score += p.rating.rate * 0.4 + (p.inStock ? 1.5 : 0);
      }

      return { product: p, score, exactTitleHit };
    })
    .filter((entry) => entry.score > 0);

  // If user searched specifically for an item like "lemon" and exact title hits exist, keep only exact title hits
  const finalExactEntries =
    specificItemKeywords.length > 0 && scored.some((e) => e.exactTitleHit)
      ? scored.filter((e) => e.exactTitleHit)
      : scored;

  finalExactEntries.sort((a, b) => {
    if (sortIntent === 'price-asc') return a.product.priceInr - b.product.priceInr || b.score - a.score;
    if (sortIntent === 'price-desc') return b.product.priceInr - a.product.priceInr || b.score - a.score;
    if (sortIntent === 'rating-desc') {
      if (Math.abs(b.score - a.score) > 18) return b.score - a.score;
      return b.product.rating.rate - a.product.rating.rate || b.score - a.score;
    }
    if (a.exactTitleHit !== b.exactTitleHit) return a.exactTitleHit ? -1 : 1;
    return b.score - a.score || b.product.rating.rate - a.product.rating.rate;
  });

  const fallbackPool =
    detectedCategories.length > 0
      ? products.filter((p) => detectedCategorySet.has(p.category.toLowerCase()))
      : detectedBrands.length > 0
        ? products.filter((p) => detectedBrandSet.has((p.brand || '').toLowerCase()))
        : [];

  const cheapestInCategory = fallbackPool
    .filter((p) => p.inStock)
    .sort((a, b) => a.priceInr - b.priceInr)
    .slice(0, 4);

  const topRatedInCategory = fallbackPool
    .filter((p) => p.inStock)
    .sort((a, b) => b.rating.rate - a.rating.rate || a.priceInr - b.priceInr)
    .slice(0, 4);

  const exactMatches = finalExactEntries.map((e) => e.product);
  const similarMatches =
    exactMatches.length === 0
      ? audioIntent
        ? products
            .filter((p) => p.category === 'mobile-accessories' && p.inStock)
            .sort((a, b) => b.rating.rate - a.rating.rate)
            .slice(0, 4)
        : (sortIntent === 'rating-desc' || minRating !== null ? topRatedInCategory : cheapestInCategory)
      : [];

  return { exactMatches, similarMatches };
}

/**
 * Run JR AI Shopping Assistant directly in the browser using the live DummyJSON + Firestore catalog.
 * Works identically on Netlify static hosting (tarzoshub.netlify.app), mobile networks, or when /api/* is unavailable.
 */
export async function runLocalJrAssistant({ message, history = [] }) {
  const rawList = await getAllProducts();
  const products = rawList.map(toJrProductShape);
  const current = analyzeSingleQuery(message, products);

  if (current.supportIntent) {
    return buildSupportReply(current.supportIntent, current.originalQuery);
  }

  const carriedContext = [];
  let merged = { ...current };

  if (!current.isGreeting && current.isRefinement && Array.isArray(history) && history.length > 0) {
    const priorUserMsgs = history
      .filter((m) => m.role === 'user' && String(m.content || '').trim().length > 0)
      .map((m) => String(m.content).trim());
    if (
      priorUserMsgs.length > 0 &&
      priorUserMsgs[priorUserMsgs.length - 1].toLowerCase() === String(message || '').trim().toLowerCase()
    ) {
      priorUserMsgs.pop();
    }
    for (let i = priorUserMsgs.length - 1; i >= Math.max(0, priorUserMsgs.length - 4); i--) {
      const prev = analyzeSingleQuery(priorUserMsgs[i], products);
      if (prev.isGreeting) continue;
      if (merged.detectedCategories.length === 0 && prev.detectedCategories.length > 0) {
        merged.detectedCategories = [...prev.detectedCategories];
        carriedContext.push(`category: ${merged.detectedCategories.join(', ')}`);
      }
      if (merged.detectedBrands.length === 0 && prev.detectedBrands.length > 0) {
        merged.detectedBrands = [...prev.detectedBrands];
        carriedContext.push(`brand: ${merged.detectedBrands.join(', ')}`);
      }
      if (merged.minPriceInr === null && merged.maxPriceInr === null) {
        if (prev.minPriceInr !== null) {
          merged.minPriceInr = prev.minPriceInr;
          carriedContext.push(`above ${formatInr(merged.minPriceInr)}`);
        }
        if (prev.maxPriceInr !== null) {
          merged.maxPriceInr = prev.maxPriceInr;
          carriedContext.push(`under ${formatInr(merged.maxPriceInr)}`);
        }
      }
      if (merged.minRating === null && prev.minRating !== null) {
        merged.minRating = prev.minRating;
        carriedContext.push(`${merged.minRating}+ rating`);
      }
      if (!merged.inStockOnly && prev.inStockOnly) {
        merged.inStockOnly = true;
        carriedContext.push('in stock');
      }
      if (merged.sortIntent === 'default' && prev.sortIntent !== 'default') {
        merged.sortIntent = prev.sortIntent;
      }
      if (prev.detectedCategories.length > 0 && !prev.isRefinement) break;
    }
  }

  const summarize = (p) =>
    `${p.title} (${formatInr(p.priceInr)}, ★ ${p.rating.rate.toFixed(1)}, ${
      p.inStock ? `${p.stockCount} in stock` : 'Out of stock'
    })`;

  if (merged.isGreeting) {
    return {
      reply:
        "Hi! I'm JR, your shopping assistant at TARZOSPHERE AI. Ask me in English or Tanglish — e.g. \"mobile under 20000\", \"laptop venum\", \"Samsung products\", \"4+ rating\", or \"lemon irukka\"!",
      originalQuery: current.originalQuery,
      correctedQuery: current.correctedQuery,
      wasCorrected: false,
      corrections: [],
      matchType: 'exact',
      activeFilters: {
        categories: [],
        brands: [],
        minPriceInr: null,
        maxPriceInr: null,
        minRating: null,
        inStockOnly: false,
        sortIntent: 'default',
      },
      assistantMode: 'live_catalog',
      recommendedProductIds: [],
      recommendedProducts: [],
      followUpSuggestions: ['I need mobile under 20000', 'Show me laptops', 'Show products with 4+ ratings'],
    };
  }

  const { exactMatches, similarMatches } = rankProducts(merged, products);
  const matchType = exactMatches.length > 0 ? 'exact' : similarMatches.length > 0 ? 'similar' : 'none';
  const displayProducts = (exactMatches.length > 0 ? exactMatches : similarMatches)
    .slice(0, 4)
    .map((p) => {
      const sizes = getProductSizes(p);
      const validRequested =
        merged.requestedSize &&
        sizes.some((s) => s.available && s.label.toLowerCase() === merged.requestedSize.toLowerCase())
          ? sizes.find((s) => s.available && s.label.toLowerCase() === merged.requestedSize.toLowerCase()).label
          : '';
      return {
        ...p,
        ...(sizes.length > 0 ? { sizes } : {}),
        ...(validRequested ? { requestedSize: validRequested } : {}),
      };
    });

  const carriedNote = carriedContext.length > 0 ? ` (keeping ${carriedContext.join(', ')})` : '';
  let reply = '';

  if (merged.isCompareIntent && displayProducts.length >= 2) {
    const [a, b] = displayProducts;
    const cheaper = a.priceInr <= b.priceInr ? a : b;
    const higherRated = a.rating.rate >= b.rating.rate ? a : b;
    const diff = Math.abs(a.priceInr - b.priceInr);
    reply =
      `Comparing ${summarize(a)} vs ${summarize(b)}: ` +
      `${cheaper.title} is ${formatInr(diff)} cheaper, and ${higherRated.title} has the higher rating (★ ${higherRated.rating.rate.toFixed(1)}).`;
  } else if (exactMatches.length > 0) {
    const sizeNote = merged.requestedSize ? ` (Size ${merged.requestedSize})` : '';
    const topText = exactMatches.slice(0, 3).map(summarize).join('; ');
    reply = `Found ${exactMatches.length} live ${exactMatches.length === 1 ? 'match' : 'matches'} for "${current.correctedQuery}"${sizeNote}${carriedNote}: ${topText}.`;
  } else if (similarMatches.length > 0) {
    const filters = [];
    if (merged.maxPriceInr !== null) filters.push(`under ${formatInr(merged.maxPriceInr)}`);
    if (merged.minPriceInr !== null) filters.push(`above ${formatInr(merged.minPriceInr)}`);
    if (merged.minRating !== null) filters.push(`${merged.minRating}+ rating`);
    if (merged.detectedBrands.length > 0) filters.push(merged.detectedBrands.join(', '));
    const filterText = filters.length > 0 ? ` ${filters.join(', ')}` : '';
    reply = `No exact match found${filterText}${carriedNote} in our live catalog. Closest real in-stock options: ${similarMatches
      .slice(0, 3)
      .map(summarize)
      .join('; ')}.`;
  } else {
    reply = `I searched our live catalog for "${current.correctedQuery}"${carriedNote}, and we don't currently have a matching product available. Try searching for mobiles, laptops, groceries, fragrances, watches, or ask about refunds, delivery, or order tracking.`;
  }

  const cat = merged.detectedCategories[0];
  const followUpSuggestions = cat
    ? [
        `Cheapest ${cat.replace(/-/g, ' ')} in stock`,
        `Show ${cat.replace(/-/g, ' ')} with 4+ rating`,
        'Compare two products',
      ]
    : ['I need mobile under 20000', 'Show me laptops', 'How to apply for refund'];

  return {
    reply,
    originalQuery: current.originalQuery,
    correctedQuery: current.correctedQuery,
    wasCorrected: current.wasCorrected,
    corrections: current.corrections,
    matchType,
    activeFilters: {
      categories: merged.detectedCategories,
      brands: merged.detectedBrands,
      minPriceInr: merged.minPriceInr,
      maxPriceInr: merged.maxPriceInr,
      minRating: merged.minRating,
      requestedSize: merged.requestedSize || null,
      inStockOnly: merged.inStockOnly,
      sortIntent: merged.sortIntent,
    },
    assistantMode: 'live_catalog',
    recommendedProductIds: displayProducts.map((p) => String(p.id)),
    recommendedProducts: displayProducts,
    followUpSuggestions,
  };
}

/**
 * Browser-side Smart Search fallback for static deployments (e.g. Netlify).
 */
export async function runLocalSmartSearch({ query }) {
  const rawList = await getAllProducts();
  const products = rawList.map(toJrProductShape);
  const analyzed = analyzeSingleQuery(query, products);
  const { exactMatches } = rankProducts(analyzed, products);

  return {
    originalQuery: analyzed.originalQuery,
    correctedQuery: analyzed.correctedQuery,
    wasCorrected: analyzed.wasCorrected,
    corrections: analyzed.corrections,
    summary:
      exactMatches.length > 0
        ? `Showing ${exactMatches.length} live catalog ${exactMatches.length === 1 ? 'match' : 'matches'} for "${analyzed.correctedQuery}".`
        : `No exact matches found for "${analyzed.correctedQuery}".`,
    category: analyzed.detectedCategories[0] || 'all',
    minPriceInr: analyzed.minPriceInr,
    maxPriceInr: analyzed.maxPriceInr,
    minRating: analyzed.minRating,
    keywords: analyzed.keywords.slice(0, 8),
    sortBy: analyzed.sortIntent,
    matchedProductIds: exactMatches.map((p) => String(p.id)),
  };
}
