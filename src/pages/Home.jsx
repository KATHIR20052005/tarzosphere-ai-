import { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Cpu,
  Smartphone,
  Watch,
  Shirt,
  Sparkles,
  Sofa,
  ShoppingBasket,
  Flower2,
  RefreshCw,
  AlertCircle,
  Truck,
  RotateCcw,
  ShieldCheck,
  Tag,
  Footprints,
  LayoutGrid,
} from 'lucide-react';
import {
  getAllProducts,
  getCategories,
  formatCategoryName,
  FREE_SHIPPING_THRESHOLD_INR,
  formatInr,
} from '../services/productService';
import { getBrowsingHistoryIds } from '../services/historyService';
import { useAuth } from '../context/AuthContext';
import ProductGrid from '../components/ProductGrid';
import Loader from '../components/Loader';
import SmartRecommendations from '../components/SmartRecommendations';
import heroElectronicsBlue from '../assets/images/hero_electronics_blue_1797867202779.jpg';
import heroFashionYellow from '../assets/images/hero_fashion_yellow_1797867202154.jpg';
import promoHomeDeals from '../assets/images/promo_home_deals_1797867203097.jpg';

const HERO_SLIDES = [
  {
    id: 'electronics',
    eyebrow: 'TarzoSphere Flagship Tech',
    title: 'Upgrade Your Tech. Shop Smart.',
    description:
      'Flagship smartphones, performance laptops, audio, and daily essentials with live ratings and verified stock.',
    primaryLabel: 'Shop Electronics',
    primaryTo: '/products?category=smartphones',
    secondaryLabel: 'All Products',
    secondaryTo: '/products',
    image: heroElectronicsBlue,
    alt: 'Smartphones, laptop, wireless headphones, and smartwatch displayed on a cobalt blue studio backdrop',
    theme: 'blue',
  },
  {
    id: 'fashion',
    eyebrow: 'Style & Everyday Carry',
    title: 'Fresh Looks for Every Season.',
    description:
      'Sneakers, watches, shirts, bags, and accessories curated across top-rated brands with easy 30-day returns.',
    primaryLabel: 'Explore Fashion',
    primaryTo: '/products?category=mens-shirts',
    secondaryLabel: "Today's Deals",
    secondaryTo: '#todays-deals',
    image: heroFashionYellow,
    alt: 'White sneakers, leather bag, sunglasses, and wristwatch arranged on a blue and yellow stage',
    theme: 'yellow',
  },
  {
    id: 'home-care',
    eyebrow: 'Home, Beauty & Living',
    title: 'Elevate Your Everyday Space.',
    description: `Enjoy complimentary standard delivery on orders above ${formatInr(
      FREE_SHIPPING_THRESHOLD_INR
    )} across furniture, fragrances, and skincare.`,
    primaryLabel: 'Shop Home & Living',
    primaryTo: '/products?category=furniture',
    secondaryLabel: 'Beauty & Care',
    secondaryTo: '/products?category=beauty',
    image: promoHomeDeals,
    alt: 'Ceramic lamp, skincare bottles, perfume flacon, and desk chair in soft studio daylight',
    theme: 'light',
  },
];

const QUICK_CATEGORY_STRIP = [
  { label: 'All Deals', to: '/products', icon: LayoutGrid },
  { label: 'Mobiles', to: '/products?category=smartphones', icon: Smartphone },
  { label: 'Laptops', to: '/products?category=laptops', icon: Cpu },
  { label: 'Fashion', to: '/products?category=mens-shirts', icon: Shirt },
  { label: 'Footwear', to: '/products?category=mens-shoes', icon: Footprints },
  { label: 'Beauty', to: '/products?category=beauty', icon: Sparkles },
  { label: 'Fragrances', to: '/products?category=fragrances', icon: Flower2 },
  { label: 'Furniture', to: '/products?category=furniture', icon: Sofa },
  { label: 'Watches', to: '/products?category=mens-watches', icon: Watch },
  { label: 'Groceries', to: '/products?category=groceries', icon: ShoppingBasket },
];

const CATEGORY_META = {
  smartphones: {
    icon: Smartphone,
    description: 'Latest mobile devices, flagship cameras, and fast chargers.',
  },
  laptops: {
    icon: Cpu,
    description: 'Workstation laptops, ultrabooks, and everyday performance.',
  },
  beauty: {
    icon: Sparkles,
    description: 'Makeup essentials, palettes, and long-wear daily favorites.',
  },
  fragrances: {
    icon: Flower2,
    description: 'Signature scents, eau de parfum, and giftable classics.',
  },
  furniture: {
    icon: Sofa,
    description: 'Modern seating, tables, and living space upgrades.',
  },
  'mens-shirts': {
    icon: Shirt,
    description: 'Everyday shirts, crisp casual layers, and tailored fits.',
  },
  'mens-watches': {
    icon: Watch,
    description: 'Classic chronographs, leather straps, and modern dials.',
  },
  groceries: {
    icon: ShoppingBasket,
    description: 'Pantry staples, fresh essentials, and everyday goods.',
  },
};

const FEATURED_CATEGORY_SLUGS = [
  'smartphones',
  'laptops',
  'beauty',
  'fragrances',
  'furniture',
  'mens-shirts',
  'mens-watches',
  'groceries',
];

export default function Home() {
  const location = useLocation();
  const { user } = useAuth();

  const [activeSlide, setActiveSlide] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  });
  const touchStartXRef = useRef(null);

  const [todaysDeals, setTodaysDeals] = useState([]);
  const [bestSellers, setBestSellers] = useState([]);
  const [trendingProducts, setTrendingProducts] = useState([]);
  const [newArrivals, setNewArrivals] = useState([]);
  const [recentlyViewed, setRecentlyViewed] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Newsletter state
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState({ type: '', text: '' });

  // Auto-advance hero banner carousel every 6 seconds unless paused
  useEffect(() => {
    if (carouselPaused) return undefined;
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [carouselPaused]);

  const handleHeroTouchStart = (event) => {
    touchStartXRef.current = event.touches?.[0]?.clientX ?? null;
  };

  const handleHeroTouchEnd = (event) => {
    const startX = touchStartXRef.current;
    const endX = event.changedTouches?.[0]?.clientX ?? null;
    touchStartXRef.current = null;
    if (startX == null || endX == null) return;
    const delta = endX - startX;
    if (Math.abs(delta) < 40) return;
    if (delta < 0) {
      setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    } else {
      setActiveSlide((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
    }
  };

  const loadHomeData = async () => {
    setLoading(true);
    setError('');
    try {
      const [allData, categoriesData, historyIds] = await Promise.all([
        getAllProducts(),
        getCategories(),
        getBrowsingHistoryIds(user?.uid || null),
      ]);

      setCategories(categoriesData);

      // Today's Deals: top 10 products sorted by genuine API discountPercentage
      const rankedDeals = [...allData]
        .filter((item) => (Number(item.discountPercentage) || 0) > 0)
        .sort((a, b) => (Number(b.discountPercentage) || 0) - (Number(a.discountPercentage) || 0))
        .slice(0, 10);
      setTodaysDeals(rankedDeals.length >= 5 ? rankedDeals : allData.slice(0, 10));

      // Best Selling Products: top 10 highest-rated products with strong review counts
      const rankedBestSellers = [...allData]
        .sort((a, b) => {
          const scoreA = (a.rating?.rate || 0) * 10 + Math.min(a.rating?.count || 0, 200) * 0.05;
          const scoreB = (b.rating?.rate || 0) * 10 + Math.min(b.rating?.count || 0, 200) * 0.05;
          return scoreB - scoreA;
        })
        .slice(0, 10);
      setBestSellers(rankedBestSellers);

      // Trending Products: top 6 most reviewed real catalog items not already leading Today's Deals
      const dealIds = new Set(rankedDeals.slice(0, 6).map((d) => String(d.id)));
      const rankedTrending = [...allData]
        .filter((item) => !dealIds.has(String(item.id)))
        .sort((a, b) => (b.rating?.count || 0) - (a.rating?.count || 0))
        .slice(0, 6);
      setTrendingProducts(rankedTrending.length > 0 ? rankedTrending : allData.slice(0, 6));

      // New Arrivals: newest Firestore additions first, then highest catalog IDs
      const rankedNew = [...allData]
        .sort((a, b) => {
          const aCustom = a.source === 'firestore' ? 1 : 0;
          const bCustom = b.source === 'firestore' ? 1 : 0;
          if (aCustom !== bCustom) return bCustom - aCustom;
          return (Number(b.id) || 0) - (Number(a.id) || 0);
        })
        .slice(0, 6);
      setNewArrivals(rankedNew);

      // Recently Viewed Products: pulled directly from real browsing history
      if (Array.isArray(historyIds) && historyIds.length > 0) {
        const byId = new Map(allData.map((p) => [String(p.id), p]));
        const recentProducts = historyIds
          .map((hid) => byId.get(String(hid)))
          .filter(Boolean)
          .slice(0, 5);
        setRecentlyViewed(recentProducts);
      } else {
        setRecentlyViewed([]);
      }
    } catch (err) {
      setError(err.message || 'Unable to load products right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHomeData();
  }, [user?.uid]);

  useEffect(() => {
    if (location.hash === '#categories') {
      const section = document.getElementById('categories');
      if (section) {
        section.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [location.hash, loading]);

  const handleNewsletterSubmit = (event) => {
    event.preventDefault();
    const trimmed = newsletterEmail.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(trimmed)) {
      setNewsletterStatus({
        type: 'error',
        text: 'Please enter a valid email address.',
      });
      return;
    }

    setNewsletterStatus({
      type: 'success',
      text: `Subscribed ${trimmed} to TarzoSphere updates.`,
    });
    setNewsletterEmail('');
  };

  const slide = HERO_SLIDES[activeSlide];

  return (
    <>
      {/* 2. Horizontal Category Icon Strip */}
      <section className="category-strip-card" aria-label="Quick categories">
        <div className="container">
          <div className="category-strip-scroll">
            {QUICK_CATEGORY_STRIP.map((cat) => {
              const IconComp = cat.icon;
              return (
                <Link key={cat.label} to={cat.to} className="category-strip-item">
                  <span className="category-strip-icon" aria-hidden="true">
                    <IconComp size={22} />
                  </span>
                  <span className="category-strip-label">{cat.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <div className="container home-page-stack">
        {/* 3. Large Promotional Hero Banner Carousel */}
        <section
          className="hero-banner-shell"
          aria-label="Featured promotions"
          onTouchStart={handleHeroTouchStart}
          onTouchEnd={handleHeroTouchEnd}
        >
          <div className={`hero-slide theme-${slide.theme}`}>
            <img
              src={slide.image}
              alt={slide.alt}
              className="hero-slide-bg"
              loading={activeSlide === 0 ? 'eager' : 'lazy'}
              decoding="async"
              fetchPriority={activeSlide === 0 ? 'high' : 'auto'}
            />
            <div className="hero-slide-scrim" aria-hidden="true" />
            <div className="hero-slide-content">
              <span className="hero-eyebrow">{slide.eyebrow}</span>
              <h1 className="hero-title">{slide.title}</h1>
              <p className="hero-description">{slide.description}</p>
              <div className="hero-actions">
                <Link to={slide.primaryTo} className="btn btn-buy-now btn-lg">
                  <span>{slide.primaryLabel}</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                {slide.secondaryTo.startsWith('#') ? (
                  <a href={slide.secondaryTo} className="btn hero-cta-secondary btn-lg">
                    {slide.secondaryLabel}
                  </a>
                ) : (
                  <Link to={slide.secondaryTo} className="btn hero-cta-secondary btn-lg">
                    {slide.secondaryLabel}
                  </Link>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="hero-carousel-arrow prev"
            aria-label="Previous promotion"
            onClick={() =>
              setActiveSlide((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)
            }
          >
            <ChevronLeft size={22} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="hero-carousel-arrow next"
            aria-label="Next promotion"
            onClick={() => setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length)}
          >
            <ChevronRight size={22} aria-hidden="true" />
          </button>

          <div className="hero-carousel-dots" role="tablist" aria-label="Banner slides">
            {HERO_SLIDES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={idx === activeSlide}
                aria-label={`View slide ${idx + 1}: ${s.title}`}
                className={`hero-dot ${idx === activeSlide ? 'active' : ''}`}
                onClick={() => setActiveSlide(idx)}
              />
            ))}
            <button
              type="button"
              className="hero-pause-btn"
              aria-label={carouselPaused ? 'Play banner rotation' : 'Pause banner rotation'}
              onClick={() => setCarouselPaused((prev) => !prev)}
            >
              {carouselPaused ? <Play size={11} aria-hidden="true" /> : <Pause size={11} aria-hidden="true" />}
            </button>
          </div>
        </section>

        {/* Trust strip */}
        <section className="trust-strip-grid" aria-label="Store guarantees">
          <div className="trust-strip-item">
            <span className="trust-strip-icon" aria-hidden="true">
              <Truck size={18} />
            </span>
            <div>
              <div className="trust-strip-title">
                Free Delivery Above {formatInr(FREE_SHIPPING_THRESHOLD_INR)}
              </div>
              <div className="trust-strip-sub">Fast nationwide dispatch</div>
            </div>
          </div>
          <div className="trust-strip-item">
            <span className="trust-strip-icon" aria-hidden="true">
              <Tag size={18} />
            </span>
            <div>
              <div className="trust-strip-title">Verified Discounts</div>
              <div className="trust-strip-sub">Transparent live catalog prices</div>
            </div>
          </div>
          <div className="trust-strip-item">
            <span className="trust-strip-icon" aria-hidden="true">
              <RotateCcw size={18} />
            </span>
            <div>
              <div className="trust-strip-title">30-Day Easy Returns</div>
              <div className="trust-strip-sub">Hassle-free exchanges</div>
            </div>
          </div>
          <div className="trust-strip-item">
            <span className="trust-strip-icon" aria-hidden="true">
              <ShieldCheck size={18} />
            </span>
            <div>
              <div className="trust-strip-title">Razorpay & Cash on Delivery</div>
              <div className="trust-strip-sub">Protected encrypted checkout</div>
            </div>
          </div>
        </section>

        {/* 4. Today's Deals Section */}
        <section id="todays-deals" className="shelf-card">
          <div className="shelf-header">
            <div className="shelf-header-left">
              <span className="shelf-kicker">Top Value Picks</span>
              <h2 className="shelf-title">Today&apos;s Deals</h2>
              <p className="shelf-subtitle">
                Highest real discounts live across our catalog right now.
              </p>
            </div>
            <Link to="/products" className="shelf-view-all">
              <span>View All</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <Loader count={5} />
          ) : error ? (
            <div className="state-box" role="alert">
              <div className="state-icon">
                <AlertCircle size={24} />
              </div>
              <h3 className="state-title">Unable to load products</h3>
              <p className="state-message">{error}</p>
              <button type="button" className="btn btn-primary" onClick={loadHomeData}>
                <RefreshCw size={16} aria-hidden="true" />
                <span>Try Again</span>
              </button>
            </div>
          ) : (
            <ProductGrid products={todaysDeals} />
          )}
        </section>

        {/* 5. Best Selling Products Section */}
        <section className="shelf-card">
          <div className="shelf-header">
            <div className="shelf-header-left">
              <span className="shelf-kicker">Customer Favorites</span>
              <h2 className="shelf-title">Best Selling Products</h2>
              <p className="shelf-subtitle">
                Top-rated items backed by verified buyer reviews.
              </p>
            </div>
            <Link to="/products?sort=rating" className="shelf-view-all">
              <span>View All</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {loading ? <Loader count={5} /> : !error ? <ProductGrid products={bestSellers} /> : null}
        </section>

        {/* 5b. Trending Products (real review volume) */}
        {!error && (loading || trendingProducts.length > 0) && (
          <section className="shelf-card">
            <div className="shelf-header">
              <div className="shelf-header-left">
                <span className="shelf-kicker">Popular Right Now</span>
                <h2 className="shelf-title">Trending Products</h2>
                <p className="shelf-subtitle">
                  Most reviewed items shoppers are exploring across departments.
                </p>
              </div>
              <Link to="/products?sort=rating" className="shelf-view-all">
                <span>View All</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
            {loading ? <Loader count={6} /> : <ProductGrid products={trendingProducts} />}
          </section>
        )}

        {/* 5c. New Arrivals (latest catalog entries) */}
        {!error && (loading || newArrivals.length > 0) && (
          <section className="shelf-card">
            <div className="shelf-header">
              <div className="shelf-header-left">
                <span className="shelf-kicker">Just Landed</span>
                <h2 className="shelf-title">New Arrivals</h2>
                <p className="shelf-subtitle">
                  Latest additions to the TarzoSphere catalog.
                </p>
              </div>
              <Link to="/products" className="shelf-view-all">
                <span>Explore Store</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
            {loading ? <Loader count={6} /> : <ProductGrid products={newArrivals} />}
          </section>
        )}

        {/* 6. Featured Categories */}
        <section id="categories" className="shelf-card">
          <div className="shelf-header">
            <div className="shelf-header-left">
              <span className="shelf-kicker">Departments</span>
              <h2 className="shelf-title">Featured Categories</h2>
              <p className="shelf-subtitle">
                Explore curated departments for tech, style, home, and daily essentials.
              </p>
            </div>
            <Link to="/products" className="shelf-view-all">
              <span>All Products</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          <div className="category-grid">
            {FEATURED_CATEGORY_SLUGS.filter(
              (slug) => categories.length === 0 || categories.includes(slug)
            ).map((category) => {
              const meta = CATEGORY_META[category] || {
                icon: Sparkles,
                description: 'Browse curated products in this department.',
              };
              const IconComponent = meta.icon;

              return (
                <Link
                  key={category}
                  to={`/products?category=${encodeURIComponent(category)}`}
                  className="category-card"
                >
                  <div>
                    <div className="category-icon-box">
                      <IconComponent size={20} aria-hidden="true" />
                    </div>
                    <h3 className="category-name">{formatCategoryName(category)}</h3>
                    <p className="category-desc">{meta.description}</p>
                  </div>
                  <span className="category-cta">
                    <span>Shop now</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      </div>

      {/* 7. Recommended Products (reuses existing AI SmartRecommendations) */}
      <SmartRecommendations
        mode="personalized"
        kicker="Personalized Picks"
        title="Recommended Products"
      />

      <div className="container home-page-stack">
        {/* 8. Special Offers & Promotional Banners */}
        <section className="promo-tiles-grid" aria-label="Special offers">
          <Link to="/products?category=smartphones" className="promo-tile blue">
            <div>
              <div className="promo-tile-kicker">Tech Upgrades</div>
              <h3 className="promo-tile-title">Smartphones &amp; Laptops</h3>
              <p className="promo-tile-sub">Compare specs side-by-side with live stock.</p>
            </div>
            <span className="promo-tile-link">
              <span>Shop Tech</span>
              <ArrowRight size={14} aria-hidden="true" />
            </span>
          </Link>

          <Link to="/products" className="promo-tile yellow">
            <div>
              <div className="promo-tile-kicker">Delivery Offer</div>
              <h3 className="promo-tile-title">
                Free Delivery Above {formatInr(FREE_SHIPPING_THRESHOLD_INR)}
              </h3>
              <p className="promo-tile-sub">
                Apply automatically at cart &amp; checkout. 30-day returns.
              </p>
            </div>
            <span className="promo-tile-link">
              <span>Start Shopping</span>
              <ArrowRight size={14} aria-hidden="true" />
            </span>
          </Link>

          <Link to="/products?category=beauty" className="promo-tile white">
            <div>
              <div className="promo-tile-kicker">Everyday Essentials</div>
              <h3 className="promo-tile-title">Beauty, Fragrance &amp; Home</h3>
              <p className="promo-tile-sub">Verified ratings &amp; AI review summaries.</p>
            </div>
            <span className="promo-tile-link" style={{ color: 'var(--brand-blue)' }}>
              <span>Explore Now</span>
              <ArrowRight size={14} aria-hidden="true" />
            </span>
          </Link>
        </section>

        <section className="promo-card">
          <div className="promo-body">
            <span className="section-kicker">Seasonal Showcase</span>
            <h2 className="promo-title">Upgrade your everyday home &amp; style essentials.</h2>
            <p className="promo-text">
              Enjoy free standard delivery on orders over {formatInr(FREE_SHIPPING_THRESHOLD_INR)}{' '}
              with secure Razorpay online checkout and Cash on Delivery available nationwide.
            </p>
            <div>
              <Link to="/products" className="btn btn-primary">
                <span>Shop Seasonal Picks</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </div>
          <div className="promo-media">
            <img
              src={promoHomeDeals}
              alt="Curated home living lamp, fragrance bottle, skincare, and office seating"
              loading="lazy"
              decoding="async"
            />
          </div>
        </section>

        {/* 9. Recently Viewed Products (hidden cleanly when empty) */}
        {!loading && recentlyViewed.length > 0 && (
          <section className="shelf-card">
            <div className="shelf-header">
              <div className="shelf-header-left">
                <span className="shelf-kicker">Your History</span>
                <h2 className="shelf-title">Recently Viewed Products</h2>
                <p className="shelf-subtitle">Pick up right where you left off.</p>
              </div>
              <Link to="/products" className="shelf-view-all">
                <span>Browse More</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
            <ProductGrid products={recentlyViewed} />
          </section>
        )}

        {/* Newsletter Subscription */}
        <section className="newsletter-box">
          <div>
            <span className="section-kicker">Stay Updated</span>
            <h2 className="section-title">Get product updates and seasonal offers.</h2>
            <p className="section-subtitle">
              Receive curated restock notices and new arrival announcements once a week.
            </p>
          </div>

          <div>
            <form className="newsletter-form" onSubmit={handleNewsletterSubmit} noValidate>
              <input
                type="email"
                className="newsletter-input"
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder="Enter your email address"
                aria-label="Email address for newsletter"
              />
              <button type="submit" className="btn btn-primary">
                Subscribe
              </button>
            </form>
            {newsletterStatus.text && (
              <p className={`newsletter-feedback ${newsletterStatus.type}`}>
                {newsletterStatus.text}
              </p>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
