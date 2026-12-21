import { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useParams, Link } from 'react-router-dom';
import {
  AlertCircle,
  RefreshCw,
  RotateCcw,
  PackageSearch,
  Sparkles,
  Loader2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  getCategories,
  getProductsByCategory,
  getAllProducts,
  formatInr,
} from '../services/productService';
import { runAiSmartSearchRequest } from '../services/aiService';
import {
  buildClientVocabulary,
  autoCorrectSearchText,
  scoreProductMatch,
} from '../utils/spellCorrect';
import SearchBar from '../components/SearchBar';
import CategoryFilter from '../components/CategoryFilter';
import ProductGrid from '../components/ProductGrid';
import Loader from '../components/Loader';

export default function Products() {
  const { slug: routeCategorySlug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialCategory = routeCategorySlug || searchParams.get('category') || 'all';
  const initialSearch = searchParams.get('search') || '';
  const initialSortParam = searchParams.get('sort') || 'default';
  const normalizedInitialSort = initialSortParam === 'rating' ? 'rating-desc' : initialSortParam;

  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [debouncedQuery, setDebouncedQuery] = useState(initialSearch);
  const [sortBy, setSortBy] = useState(normalizedInitialSort);
  const [minRating, setMinRating] = useState('0');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // AI Smart Search state
  const [aiSearchMode, setAiSearchMode] = useState(false);
  const [aiSearching, setAiSearching] = useState(false);
  const [aiSearchError, setAiSearchError] = useState('');
  const [aiSearchResult, setAiSearchResult] = useState(null);
  const [disableAutoCorrect, setDisableAutoCorrect] = useState(false);

  useEffect(() => {
    const paramCat = routeCategorySlug || searchParams.get('category') || 'all';
    const paramSearch = searchParams.get('search') || '';
    const paramSort = searchParams.get('sort');
    setSelectedCategory(paramCat);
    setSearchQuery(paramSearch);
    setDebouncedQuery(paramSearch);
    if (paramSort) {
      setSortBy(paramSort === 'rating' ? 'rating-desc' : paramSort);
    }
  }, [searchParams, routeCategorySlug]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 160);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    let active = true;
    getCategories()
      .then((data) => {
        if (active) setCategories(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const loadProducts = async (categoryToLoad = selectedCategory) => {
    setLoading(true);
    setError('');
    try {
      const data = await getProductsByCategory(categoryToLoad);
      setProducts(data);
    } catch (err) {
      setError(err.message || 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts(selectedCategory);
  }, [selectedCategory]);

  const handleSelectCategory = (category) => {
    setSelectedCategory(category);
    setAiSearchResult(null);
    const nextParams = new URLSearchParams(searchParams);
    if (category === 'all') {
      nextParams.delete('category');
    } else {
      nextParams.set('category', category);
    }
    setSearchParams(nextParams);
  };

  const handleSearchChange = (value) => {
    setSearchQuery(value);
    setDisableAutoCorrect(false);
    if (!value.trim()) {
      setAiSearchResult(null);
      setAiSearchError('');
    }
    const nextParams = new URLSearchParams(searchParams);
    if (value.trim()) {
      nextParams.set('search', value);
    } else {
      nextParams.delete('search');
    }
    setSearchParams(nextParams, { replace: true });
  };

  const executeAiSearch = async (queryText = searchQuery) => {
    const trimmed = String(queryText || '').trim();
    if (trimmed.length < 2) {
      setAiSearchError('Please enter at least 2 characters for AI Smart Search.');
      return;
    }

    setAiSearching(true);
    setAiSearchError('');
    try {
      const allCatalog = await getAllProducts();
      setProducts(allCatalog);
      setSelectedCategory('all');
      const customProducts = allCatalog.filter((p) => p.source === 'firestore');
      const result = await runAiSmartSearchRequest({
        query: trimmed,
        customProducts,
      });
      setAiSearchResult(result);
      if (result.sortBy && result.sortBy !== 'default') {
        setSortBy(result.sortBy);
      }
    } catch (err) {
      setAiSearchError(err.message || 'AI Smart Search failed. Please try again.');
    } finally {
      setAiSearching(false);
    }
  };

  const handleSearchSubmit = (queryText) => {
    if (aiSearchMode) {
      executeAiSearch(queryText);
    }
  };

  const handleClearFilters = () => {
    setSelectedCategory('all');
    setSearchQuery('');
    setSortBy('default');
    setMinRating('0');
    setAiSearchResult(null);
    setAiSearchError('');
    setSearchParams({});
  };

  const hasActiveFilters =
    selectedCategory !== 'all' ||
    searchQuery.trim() !== '' ||
    sortBy !== 'default' ||
    minRating !== '0' ||
    aiSearchResult !== null;

  const vocabulary = useMemo(() => buildClientVocabulary(products), [products]);

  const keywordCorrection = useMemo(() => {
    if (aiSearchMode || aiSearchResult || disableAutoCorrect || !debouncedQuery.trim()) {
      return { correctedQuery: debouncedQuery.trim(), wasCorrected: false };
    }
    return autoCorrectSearchText(debouncedQuery, vocabulary);
  }, [debouncedQuery, vocabulary, aiSearchMode, aiSearchResult, disableAutoCorrect]);

  const filteredProducts = useMemo(() => {
    const minRateNum = Number(minRating);
    let filtered = products;
    let relevanceScores = null;

    if (aiSearchResult) {
      const idOrder = new Map(
        (aiSearchResult.matchedProductIds || []).map((id, idx) => [String(id), idx])
      );
      filtered = products
        .filter((p) => idOrder.has(String(p.id)))
        .filter((p) => (p.rating?.rate || 0) >= minRateNum);

      if (sortBy === 'default') {
        return [...filtered].sort(
          (a, b) => (idOrder.get(String(a.id)) ?? 999) - (idOrder.get(String(b.id)) ?? 999)
        );
      }
    } else {
      const effectiveQuery = keywordCorrection.wasCorrected
        ? keywordCorrection.correctedQuery
        : debouncedQuery.trim();

      if (effectiveQuery) {
        relevanceScores = new Map();
        filtered = products.filter((product) => {
          const score = scoreProductMatch(product, effectiveQuery);
          const matchesRating = (product.rating?.rate || 0) >= minRateNum;
          if (score > 0 && matchesRating) {
            relevanceScores.set(String(product.id), score);
            return true;
          }
          return false;
        });
      } else {
        filtered = products.filter((product) => (product.rating?.rate || 0) >= minRateNum);
      }
    }

    const sorted = [...filtered];
    if (sortBy === 'price-asc') {
      sorted.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price-desc') {
      sorted.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'alpha-asc') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === 'rating-desc') {
      sorted.sort((a, b) => (b.rating?.rate || 0) - (a.rating?.rate || 0));
    } else if (relevanceScores) {
      sorted.sort(
        (a, b) =>
          (relevanceScores.get(String(b.id)) ?? 0) - (relevanceScores.get(String(a.id)) ?? 0) ||
          (b.rating?.rate || 0) - (a.rating?.rate || 0)
      );
    }

    return sorted;
  }, [products, debouncedQuery, keywordCorrection, minRating, sortBy, aiSearchResult]);

  return (
    <>
      <div className="page-header">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <span>Products</span>
          </nav>
          <div className="page-header-row">
            <div>
              <h1 className="page-title">All Products</h1>
              <p className="page-subtitle">
                Browse the catalog with keyword filters or switch to Gemini AI Smart Search for natural-language queries.
              </p>
            </div>
          </div>
        </div>
      </div>

      <section className="section">
        <div className="container">
          <div className="products-toolbar">
            <div className="mobile-filter-toggle-row">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ minHeight: '44px' }}
                aria-expanded={mobileFiltersOpen}
                onClick={() => setMobileFiltersOpen((prev) => !prev)}
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
                <span>{mobileFiltersOpen ? 'Hide Filters & Sort' : 'Filters & Sort'}</span>
              </button>
              {hasActiveFilters && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ minHeight: '44px' }}
                  onClick={handleClearFilters}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className={`toolbar-collapsible ${mobileFiltersOpen ? 'open' : ''}`}>
              <div className="toolbar-top-row">
                <div className="toolbar-search-wrap">
                  <SearchBar
                    value={searchQuery}
                    onChange={handleSearchChange}
                    onSubmit={handleSearchSubmit}
                    onClear={() => handleSearchChange('')}
                    placeholder={
                      aiSearchMode
                        ? 'Try: "fragrance under 8000" or "laptop with high rating"...'
                        : 'Search by product name, brand, or category...'
                    }
                    wide
                  />
                </div>

                <div className="ai-search-toggle-row">
                  <button
                    type="button"
                    className={`ai-mode-btn ${aiSearchMode ? 'active' : ''}`}
                    onClick={() => {
                      setAiSearchMode((prev) => !prev);
                      setAiSearchError('');
                      if (aiSearchMode) setAiSearchResult(null);
                    }}
                  >
                    <Sparkles size={15} aria-hidden="true" />
                    <span>AI Smart Search</span>
                  </button>

                  {aiSearchMode && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => executeAiSearch(searchQuery)}
                      disabled={aiSearching || searchQuery.trim().length < 2}
                    >
                      {aiSearching ? (
                        <>
                          <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                          <span>Searching...</span>
                        </>
                      ) : (
                        <span>Search with AI</span>
                      )}
                    </button>
                  )}
                </div>

                <div className="toolbar-controls">
                  <select
                    className="toolbar-select"
                    value={minRating}
                    onChange={(e) => setMinRating(e.target.value)}
                    aria-label="Filter by minimum rating"
                  >
                    <option value="0">All Ratings</option>
                    <option value="4">4.0 Stars &amp; Up</option>
                    <option value="3">3.0 Stars &amp; Up</option>
                    <option value="2">2.0 Stars &amp; Up</option>
                  </select>

                  <select
                    className="toolbar-select"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    aria-label="Sort products"
                  >
                    <option value="default">Sort: Featured</option>
                    <option value="price-asc">Price: Low to High</option>
                    <option value="price-desc">Price: High to Low</option>
                    <option value="alpha-asc">Alphabetical: A to Z</option>
                    <option value="rating-desc">Highest Rated</option>
                  </select>

                  {hasActiveFilters && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleClearFilters}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      <span>Clear Filters</span>
                    </button>
                  )}
                </div>
              </div>

              <CategoryFilter
                categories={categories}
                selectedCategory={selectedCategory}
                onSelectCategory={handleSelectCategory}
              />
            </div>
          </div>

          {aiSearchError && (
            <div className="alert-banner error" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <span>{aiSearchError}</span>
            </div>
          )}

          {!aiSearchResult && keywordCorrection.wasCorrected && (
            <div className="ai-search-banner" role="status">
              <div>
                <strong>
                  <Sparkles size={15} color="var(--palette-teal)" aria-hidden="true" />
                  <span>Auto-corrected search</span>
                </strong>
                <div style={{ marginTop: '4px' }}>
                  Showing results for <strong>&ldquo;{keywordCorrection.correctedQuery}&rdquo;</strong>{' '}
                  instead of &ldquo;{searchQuery.trim()}&rdquo;.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setDisableAutoCorrect(true)}
              >
                Search exact text
              </button>
            </div>
          )}

          {aiSearchResult && (
            <div className="ai-search-banner" role="status">
              <div>
                <strong>
                  <Sparkles size={15} color="var(--palette-teal)" aria-hidden="true" />
                  <span>AI Search Insight</span>
                </strong>
                <div style={{ marginTop: '4px' }}>
                  {aiSearchResult.wasCorrected && aiSearchResult.correctedQuery && (
                    <div style={{ marginBottom: '2px', fontSize: '12.5px' }}>
                      Auto-corrected &ldquo;{aiSearchResult.originalQuery}&rdquo; →{' '}
                      <strong>&ldquo;{aiSearchResult.correctedQuery}&rdquo;</strong>
                    </div>
                  )}
                  {aiSearchResult.summary}
                  {aiSearchResult.maxPriceInr
                    ? ` · Max budget: ${formatInr(aiSearchResult.maxPriceInr)}`
                    : ''}
                  {aiSearchResult.minPriceInr
                    ? ` · Min budget: ${formatInr(aiSearchResult.minPriceInr)}`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setAiSearchResult(null)}
                aria-label="Clear AI search"
              >
                <X size={14} aria-hidden="true" />
                <span>Clear</span>
              </button>
            </div>
          )}

          {!loading && !error && (
            <div className="results-bar">
              <span className="tabular-nums">
                Showing <strong>{filteredProducts.length}</strong>{' '}
                {filteredProducts.length === 1 ? 'product' : 'products'}
              </span>
            </div>
          )}

          {loading || aiSearching ? (
            <Loader count={8} />
          ) : error ? (
            <div className="state-box" role="alert">
              <div className="state-icon">
                <AlertCircle size={24} />
              </div>
              <h2 className="state-title">Could not load catalog</h2>
              <p className="state-message">{error}</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => loadProducts(selectedCategory)}
              >
                <RefreshCw size={16} aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="state-box">
              <div className="state-icon">
                <PackageSearch size={24} />
              </div>
              <h2 className="state-title">No matching products found</h2>
              <p className="state-message">
                Try adjusting your search keywords, budget, rating filter, or selected category.
              </p>
              <button type="button" className="btn btn-primary" onClick={handleClearFilters}>
                Clear All Filters
              </button>
            </div>
          ) : (
            <ProductGrid products={filteredProducts} />
          )}
        </div>
      </section>
    </>
  );
}
