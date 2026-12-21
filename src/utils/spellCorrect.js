/**
 * Client-side typo auto-correct and relevance ranking for the Products search bar.
 * Builds its vocabulary dynamically from the live catalog (titles, brands, categories, tags).
 */

const COMMON_SEARCH_FIXES = {
  moblie: 'mobile',
  moblies: 'mobiles',
  moble: 'mobile',
  smartphn: 'smartphone',
  smartphne: 'smartphone',
  phn: 'phone',
  samsng: 'samsung',
  samung: 'samsung',
  iphne: 'iphone',
  iphnoe: 'iphone',
  aple: 'apple',
  laptp: 'laptop',
  laptpo: 'laptop',
  lappy: 'laptop',
  perfme: 'perfume',
  perfum: 'perfume',
  fragnce: 'fragrance',
  fragrence: 'fragrance',
  shose: 'shoes',
  shooes: 'shoes',
  snekers: 'sneakers',
  watc: 'watch',
  wtach: 'watch',
  sunglas: 'sunglasses',
  beaut: 'beauty',
  makup: 'makeup',
  jewelery: 'jewellery',
  jewelry: 'jewellery',
  jwellery: 'jewellery',
  furnitur: 'furniture',
  kitchan: 'kitchen',
  grocry: 'grocery',
  grocries: 'groceries',
  tshrt: 'shirt',
  drss: 'dress',
  bik: 'bike',
};

const CATEGORY_ALIASES = {
  mobile: ['smartphones', 'mobile-accessories'],
  mobiles: ['smartphones', 'mobile-accessories'],
  phone: ['smartphones'],
  phones: ['smartphones'],
  smartphone: ['smartphones'],
  perfume: ['fragrances'],
  perfumes: ['fragrances'],
  scent: ['fragrances'],
  makeup: ['beauty'],
  cosmetics: ['beauty'],
  skincare: ['skin-care'],
  shoe: ['mens-shoes', 'womens-shoes'],
  shoes: ['mens-shoes', 'womens-shoes'],
  watch: ['mens-watches', 'womens-watches'],
  watches: ['mens-watches', 'womens-watches'],
  jewellery: ['womens-jewellery'],
  bag: ['womens-bags'],
  bags: ['womens-bags'],
  decor: ['home-decoration'],
  kitchen: ['kitchen-accessories'],
  grocery: ['groceries'],
  bike: ['motorcycle'],
  car: ['vehicle'],
};

function damerauLevenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 2) return 3;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[m][n];
}

export function buildClientVocabulary(products = []) {
  const vocab = new Set([...Object.values(COMMON_SEARCH_FIXES), ...Object.keys(CATEGORY_ALIASES)]);
  for (const p of products) {
    const pieces = [
      p.title || '',
      p.brand || '',
      (p.category || '').replace(/-/g, ' '),
      Array.isArray(p.tags) ? p.tags.join(' ') : '',
    ];
    pieces
      .join(' ')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((tok) => tok.length >= 3)
      .forEach((tok) => vocab.add(tok));
  }
  return Array.from(vocab);
}

export function autoCorrectSearchText(rawQuery, vocab = []) {
  const trimmed = String(rawQuery || '').trim();
  if (trimmed.length < 3 || vocab.length === 0) {
    return { correctedQuery: trimmed, wasCorrected: false };
  }

  const vocabSet = new Set(vocab);
  let wasCorrected = false;

  const correctedTokens = trimmed.split(/\s+/).map((tok) => {
    const lower = tok.toLowerCase();
    if (lower.length < 3 || /^\d/.test(lower) || vocabSet.has(lower)) {
      return lower;
    }
    if (COMMON_SEARCH_FIXES[lower]) {
      wasCorrected = true;
      return COMMON_SEARCH_FIXES[lower];
    }

    const maxDist = lower.length <= 4 ? 1 : 2;
    let best = lower;
    let bestDist = maxDist + 1;

    for (const candidate of vocab) {
      if (Math.abs(candidate.length - lower.length) > maxDist) continue;
      const dist = damerauLevenshtein(lower, candidate);
      if (dist < bestDist) {
        bestDist = dist;
        best = candidate;
        if (dist === 1 && candidate[0] === lower[0]) break;
      }
    }

    if (bestDist <= maxDist && best !== lower) {
      wasCorrected = true;
      return best;
    }
    return lower;
  });

  return {
    correctedQuery: correctedTokens.join(' '),
    wasCorrected,
  };
}

export function scoreProductMatch(product, queryText) {
  const query = String(queryText || '').trim().toLowerCase();
  if (!query) return 1;

  const title = (product.title || '').toLowerCase();
  const brand = (product.brand || '').toLowerCase();
  const category = (product.category || '').toLowerCase();
  const tags = Array.isArray(product.tags) ? product.tags.join(' ').toLowerCase() : '';
  const desc = (product.description || '').toLowerCase();

  let score = 0;
  if (title.includes(query)) score += 15;
  if (brand && brand.includes(query)) score += 12;

  const tokens = query.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
  let matchedTokenCount = 0;

  for (const tok of tokens) {
    let tokenMatched = false;
    const aliasCats = CATEGORY_ALIASES[tok] || [];

    if (brand && brand.includes(tok)) {
      score += 10;
      tokenMatched = true;
    }
    if (title.includes(tok)) {
      score += 8;
      tokenMatched = true;
    }
    if (category.includes(tok) || aliasCats.includes(category)) {
      score += 6;
      tokenMatched = true;
    }
    if (tags.includes(tok)) {
      score += 5;
      tokenMatched = true;
    }
    if (desc.includes(tok)) {
      score += 2;
      tokenMatched = true;
    }
    if (tokenMatched) matchedTokenCount += 1;
  }

  // Require at least half the tokens to match when multi-word search is entered
  if (tokens.length > 0 && matchedTokenCount < Math.ceil(tokens.length * 0.6)) {
    return 0;
  }
  return score;
}
