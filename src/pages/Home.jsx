import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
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
} from 'lucide-react';
import {
  getLimitedProducts,
  getAllProducts,
  getCategories,
  formatCategoryName,
} from '../services/productService';
import ProductGrid from '../components/ProductGrid';
import Loader from '../components/Loader';
import ProductImage from '../components/ProductImage';
import SmartRecommendations from '../components/SmartRecommendations';

const HERO_IMAGE = '/src/assets/images/hero_shopease_showcase_1795412832626.jpg';
const PROMO_IMAGE = '/src/assets/images/promo_seasonal_collection_1795412834007.jpg';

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

  const [featuredProducts, setFeaturedProducts] = useState([]);
  const [bestSellers, setBestSellers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Newsletter state
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState({ type: '', text: '' });

  const loadHomeData = async () => {
    setLoading(true);
    setError('');
    try {
      const [limitedData, allData, categoriesData] = await Promise.all([
        getLimitedProducts(8),
        getAllProducts(),
        getCategories(),
      ]);

      setFeaturedProducts(limitedData);
      setCategories(categoriesData);

      // Select top 4 highest-rated products with strong review counts
      const rankedBestSellers = [...allData]
        .sort((a, b) => {
          const scoreA = (a.rating?.rate || 0) * 10 + Math.min(a.rating?.count || 0, 200) * 0.05;
          const scoreB = (b.rating?.rate || 0) * 10 + Math.min(b.rating?.count || 0, 200) * 0.05;
          return scoreB - scoreA;
        })
        .slice(0, 4);

      setBestSellers(rankedBestSellers);
    } catch (err) {
      setError(err.message || 'Unable to load products right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHomeData();
  }, []);

  // Scroll smoothly to Categories when navigated via /#categories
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
      text: `Subscribed ${trimmed} to TARZOSPHERE AI updates.`,
    });
    setNewsletterEmail('');
  };

  return (
    <>
      {/* Hero Banner */}
      <section className="hero-section">
        <div className="container">
          <div className="hero-grid">
            <div className="hero-content">
              <span className="hero-eyebrow">TARZOSPHERE AI</span>
              <h1 className="hero-title">Shop Smarter. Discover Better.</h1>
              <p className="hero-description">
                Discover smartphones, laptops, beauty, fragrances, furniture, watches, and
                everyday essentials sourced with live ratings and verified stock.
              </p>

              <div className="hero-actions">
                <Link to="/products" className="btn btn-primary btn-lg">
                  <span>Shop Now</span>
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <a href="#categories" className="btn btn-secondary btn-lg">
                  Browse Categories
                </a>
              </div>

              <div className="hero-trust-row">
                <div>
                  <div className="hero-trust-value">Free Delivery</div>
                  <div className="hero-trust-label">On orders over ₹2,000</div>
                </div>
                <div>
                  <div className="hero-trust-value">30-Day Returns</div>
                  <div className="hero-trust-label">Hassle-free exchanges</div>
                </div>
                <div>
                  <div className="hero-trust-value tabular-nums">4.8 / 5 Rating</div>
                  <div className="hero-trust-label">Verified buyer reviews</div>
                </div>
              </div>
            </div>

            <div className="hero-media">
              <ProductImage
                src={HERO_IMAGE}
                alt="Curated TARZOSPHERE AI collection featuring wireless headphones, leather tote, timepiece, and wool outerwear"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Shop by Category */}
      <section id="categories" className="section section-subtle">
        <div className="container">
          <div className="section-header">
            <div>
              <span className="section-kicker">Departments</span>
              <h2 className="section-title">Shop by Category</h2>
              <p className="section-subtitle">
                Explore curated departments tailored for work, travel, and everyday style.
              </p>
            </div>
            <Link to="/products" className="section-link">
              <span>View all products</span>
              <ArrowRight size={16} aria-hidden="true" />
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
                      <IconComponent size={22} aria-hidden="true" />
                    </div>
                    <h3 className="category-name">{formatCategoryName(category)}</h3>
                    <p className="category-desc">{meta.description}</p>
                  </div>
                  <span className="category-cta">
                    <span>Explore collection</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Featured Products */}
      <section className="section">
        <div className="container">
          <div className="section-header">
            <div>
              <span className="section-kicker">Curated Highlights</span>
              <h2 className="section-title">Featured Products</h2>
              <p className="section-subtitle">
                Popular selections pulled live from our catalog with verified ratings.
              </p>
            </div>
            <Link to="/products" className="section-link">
              <span>Shop full catalog</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <Loader count={8} />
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
            <ProductGrid products={featuredProducts} />
          )}
        </div>
      </section>

      {/* Personalized Smart Recommendations */}
      <SmartRecommendations
        mode="personalized"
        kicker="AI-Curated For You"
        title="Recommended for You"
      />

      {/* Promotional Split Banner */}
      <section className="section section-subtle">
        <div className="container">
          <div className="promo-card">
            <div className="promo-body">
              <span className="section-kicker">Seasonal Showcase</span>
              <h2 className="promo-title">Upgrade your daily carry and wardrobe.</h2>
              <p className="promo-text">
                Enjoy complimentary standard delivery on every order over ₹1,000 across electronics,
                outerwear, and minimalist accessories.
              </p>
              <div>
                <Link to="/products" className="btn btn-primary">
                  <span>Explore Seasonal Picks</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </div>
            <div className="promo-media">
              <ProductImage
                src={PROMO_IMAGE}
                alt="Seasonal flat-lay collection of backpacks, audio headphones, knitwear, and jewelry"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Best Sellers */}
      <section className="section">
        <div className="container">
          <div className="section-header">
            <div>
              <span className="section-kicker">Customer Favorites</span>
              <h2 className="section-title">Best Sellers</h2>
              <p className="section-subtitle">
                Highest-rated items across our storefront based on verified buyer reviews.
              </p>
            </div>
            <Link to="/products" className="section-link">
              <span>Browse all</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <Loader count={4} />
          ) : !error ? (
            <ProductGrid products={bestSellers} />
          ) : null}
        </div>
      </section>

      {/* Newsletter Subscription */}
      <section className="section section-subtle">
        <div className="container">
          <div className="newsletter-box">
            <div>
              <span className="section-kicker">Stay Informed</span>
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
          </div>
        </div>
      </section>
    </>
  );
}
