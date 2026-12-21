import { useState, useEffect } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import {
  Star,
  Heart,
  ShoppingCart,
  Zap,
  Minus,
  Plus,
  Truck,
  ShieldCheck,
  ArrowLeft,
  AlertCircle,
  Sparkles,
  ArrowLeftRight,
} from 'lucide-react';
import {
  getProductById,
  getProductsByCategory,
  formatCategoryName,
  formatPrice,
  getClothingColorVariants,
  getPersistedVariantForProduct,
  persistVariantSelection,
  resolveProductVariant,
  getProductVariantMedia,
  getProductSizes,
  FREE_SHIPPING_THRESHOLD_INR,
  STANDARD_SHIPPING_FEE_INR,
  formatInr,
} from '../services/productService';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useCompare } from '../context/CompareContext';
import { recordProductView } from '../services/historyService';
import ProductImage from '../components/ProductImage';
import ProductGrid from '../components/ProductGrid';
import ProductReviewsSection from '../components/ProductReviewsSection';
import SmartRecommendations from '../components/SmartRecommendations';
import Loader from '../components/Loader';

export default function ProductDetails() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedVariant = searchParams.get('variant') || '';
  const requestedColor = searchParams.get('color') || '';
  const requestedSize = searchParams.get('size') || '';

  const { user } = useAuth();
  const { addToCart } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const { toggleCompare, isInCompare } = useCompare();
  const navigate = useNavigate();

  const [product, setProduct] = useState(null);
  const [relatedProducts, setRelatedProducts] = useState([]);
  const [quantity, setQuantity] = useState(1);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [sizeError, setSizeError] = useState('');
  const [activeImageId, setActiveImageId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function fetchDetails() {
      setLoading(true);
      setError('');
      setQuantity(1);
      setSelectedVariantId('');
      setSelectedSize('');
      setSizeError('');
      setActiveImageId('');
      window.scrollTo({ top: 0, behavior: 'smooth' });

      try {
        const productData = await getProductById(id);
        if (!active) return;
        setProduct(productData);
        recordProductView(productData, user?.uid || null);

        const variants = getClothingColorVariants(productData);
        if (variants.length > 0) {
          const initialVariant =
            (requestedVariant && resolveProductVariant(productData, requestedVariant)) ||
            (requestedColor && resolveProductVariant(productData, requestedColor)) ||
            getPersistedVariantForProduct(productData) ||
            variants[0];

          setSelectedVariantId(initialVariant.variantId);
          setActiveImageId(initialVariant.images?.[0]?.imageId || '');
          persistVariantSelection(productData.id, initialVariant.variantId);
        } else {
          setSelectedVariantId('');
          setActiveImageId('');
        }

        const sizes = getProductSizes(productData);
        if (sizes.length > 0 && requestedSize) {
          const matchedSize = sizes.find(
            (s) => s.available && s.label.toLowerCase() === requestedSize.trim().toLowerCase()
          );
          setSelectedSize(matchedSize ? matchedSize.label : '');
        } else {
          setSelectedSize('');
        }

        const categoryItems = await getProductsByCategory(productData.category);
        if (!active) return;

        const related = categoryItems
          .filter((item) => item.id !== productData.id)
          .slice(0, 4);
        setRelatedProducts(related);
      } catch (err) {
        if (active) {
          setError(err.message || 'Unable to load product details.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchDetails();
    return () => {
      active = false;
    };
  }, [id]);

  // Keep variant selection synchronized if URL query parameters change on the same product
  useEffect(() => {
    if (!product || Number(product.id) !== Number(id)) return;
    const variants = getClothingColorVariants(product);
    if (variants.length === 0) return;

    const matched =
      (requestedVariant && resolveProductVariant(product, requestedVariant)) ||
      (requestedColor && resolveProductVariant(product, requestedColor));

    if (matched && matched.variantId !== selectedVariantId) {
      setSelectedVariantId(matched.variantId);
      setActiveImageId(matched.images?.[0]?.imageId || '');
      persistVariantSelection(product.id, matched.variantId);
    }
  }, [product, id, requestedVariant, requestedColor, selectedVariantId]);

  // Toggle mobile body spacing class when sticky PDP action bar is mounted
  useEffect(() => {
    if (!product) return undefined;
    document.body.classList.add('has-pdp-sticky-bar');
    return () => {
      document.body.classList.remove('has-pdp-sticky-bar');
    };
  }, [product]);

  // Inject dynamic SEO title, meta description, and Product + BreadcrumbList JSON-LD
  useEffect(() => {
    if (!product) return undefined;
    const siteOrigin = 'https://tarzoshub.netlify.app';
    const productUrl = `${siteOrigin}/products/${encodeURIComponent(String(product.id))}`;
    document.title = `${product.title} — TARZOSPHERE AI STORE`;
    const descEl = document.head.querySelector('meta[name="description"]');
    if (descEl) {
      descEl.setAttribute(
        'content',
        String(product.description || `Buy ${product.title} online at TARZOSPHERE AI STORE.`).slice(0, 155)
      );
    }

    const inrPrice = Math.round((Number(product.price) || 0) * 84);
    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Product',
          name: product.title,
          description: product.description,
          image: product.image ? [product.image] : undefined,
          sku: String(product.id),
          brand: product.brand ? { '@type': 'Brand', name: product.brand } : undefined,
          offers: {
            '@type': 'Offer',
            url: productUrl,
            priceCurrency: 'INR',
            price: inrPrice > 0 ? inrPrice : undefined,
            availability:
              product.inStock === false
                ? 'https://schema.org/OutOfStock'
                : 'https://schema.org/InStock',
          },
          aggregateRating:
            Number(product.rating?.count) > 0
              ? {
                  '@type': 'AggregateRating',
                  ratingValue: Number(product.rating?.rate || 0).toFixed(1),
                  reviewCount: Number(product.rating?.count),
                }
              : undefined,
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteOrigin}/` },
            { '@type': 'ListItem', position: 2, name: 'Products', item: `${siteOrigin}/products` },
            {
              '@type': 'ListItem',
              position: 3,
              name: formatCategoryName(product.category),
              item: `${siteOrigin}/products?category=${encodeURIComponent(product.category)}`,
            },
            { '@type': 'ListItem', position: 4, name: product.title, item: productUrl },
          ],
        },
      ],
    };

    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = 'product-jsonld';
    script.textContent = JSON.stringify(jsonLd);
    document.head.querySelector('#product-jsonld')?.remove();
    document.head.appendChild(script);

    return () => {
      document.head.querySelector('#product-jsonld')?.remove();
    };
  }, [product]);

  const handleSelectVariant = (variant) => {
    if (!product || !variant || Number(variant.productId) !== Number(product.id)) {
      return;
    }

    setSelectedVariantId(variant.variantId);
    setActiveImageId(variant.images?.[0]?.imageId || '');
    persistVariantSelection(product.id, variant.variantId);

    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('variant', variant.variantId);
    nextParams.set('color', variant.colorName);
    setSearchParams(nextParams, { replace: true });
  };

  const handleSelectSize = (sizeLabel) => {
    setSelectedSize(sizeLabel);
    if (sizeError) setSizeError('');
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('size', sizeLabel);
    setSearchParams(nextParams, { replace: true });
  };

  if (loading) {
    return (
      <section className="section">
        <div className="container">
          <Loader count={4} />
        </div>
      </section>
    );
  }

  if (error || !product) {
    return (
      <section className="section">
        <div className="container">
          <div className="state-box" role="alert">
            <div className="state-icon">
              <AlertCircle size={24} />
            </div>
            <h1 className="state-title">Product Unavailable</h1>
            <p className="state-message">
              {error || 'We could not find the requested product.'}
            </p>
            <Link to="/products" className="btn btn-primary">
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back to Products</span>
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const colorVariants = getClothingColorVariants(product);
  const resolvedVariant =
    colorVariants.length > 0
      ? resolveProductVariant(product, selectedVariantId) || colorVariants[0]
      : null;

  const selectedColor = resolvedVariant?.colorName || '';
  const variantMedia = getProductVariantMedia(
    product,
    resolvedVariant?.variantId || selectedColor,
    activeImageId
  );

  const sizeOptions = getProductSizes(product);
  const needsSizeSelection = sizeOptions.length > 0;
  const hasAnyAvailableSize = !needsSizeSelection || sizeOptions.some((s) => s.available);

  const wishlisted = isInWishlist(product.id);
  const compared = isInCompare(product.id);
  const activePrice = resolvedVariant?.price ?? product.price;
  const isVariantInStock = resolvedVariant
    ? resolvedVariant.inStock !== false
    : product.inStock !== false;
  const stockCount = resolvedVariant ? resolvedVariant.stockCount : product.stockCount ?? 15;
  const ratingValue = Number(product.rating?.rate) || 0;
  const ratingCount = Number(product.rating?.count) || 0;
  const rawDiscount = Number(product.discountPercentage) || 0;
  const roundedDiscount = rawDiscount >= 1 ? Math.round(rawDiscount) : 0;
  const hasRealDiscount = roundedDiscount >= 1 && roundedDiscount < 95 && activePrice > 0;
  const originalPrice = hasRealDiscount
    ? activePrice / (1 - rawDiscount / 100)
    : null;

  const handleAddToCartClick = () => {
    if (needsSizeSelection && !selectedSize) {
      setSizeError('Please select a size before adding this item to your cart.');
      return false;
    }
    setSizeError('');
    addToCart(
      { ...product, price: activePrice },
      quantity,
      selectedColor,
      selectedSize
    );
    return true;
  };

  const handleBuyNowClick = () => {
    if (handleAddToCartClick()) {
      navigate('/checkout');
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link to="/products">Products</Link>
            <span aria-hidden="true">/</span>
            <Link to={`/products?category=${encodeURIComponent(product.category)}`}>
              {formatCategoryName(product.category)}
            </Link>
            <span aria-hidden="true">/</span>
            <span>Item #{product.id}</span>
          </nav>
        </div>
      </div>

      <section className="section">
        <div className="container">
          <div className="pdp-shell-card">
          <div className="pdp-grid">
            <div className="pdp-gallery-wrap">
              <div className="pdp-gallery">
                <ProductImage
                  key={`${product.id}__${resolvedVariant?.variantId || 'default'}__${
                    variantMedia.activeImageId || 'main'
                  }`}
                  src={variantMedia.src}
                  alt={selectedColor ? `${product.title} — ${selectedColor}` : product.title}
                  missingColorLabel={variantMedia.missingColorLabel}
                  missingColorHex={resolvedVariant?.colorHex || ''}
                  eager
                />
              </div>

              {variantMedia.images.length > 1 && (
                <div
                  className="pdp-thumbs"
                  role="tablist"
                  aria-label={`Product views for ${selectedColor || product.title}`}
                >
                  {variantMedia.images.map((img) => {
                    const isActiveThumb = img.imageId === variantMedia.activeImageId;
                    return (
                      <button
                        key={img.imageId}
                        type="button"
                        role="tab"
                        aria-selected={isActiveThumb}
                        aria-label={img.label || 'Product angle'}
                        className={`pdp-thumb-btn ${isActiveThumb ? 'active' : ''}`}
                        onClick={() => setActiveImageId(img.imageId)}
                      >
                        <img
                          src={img.url}
                          alt={`${product.title} — ${img.label || selectedColor}`}
                          referrerPolicy="no-referrer"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pdp-purchase-module">
              <span className="pdp-category">
                {formatCategoryName(product.category)}
                {product.brand ? ` · ${product.brand}` : ''}
              </span>
              <h1 className="pdp-title">{product.title}</h1>

              <div className="pdp-rating-row">
                <span className="rating-badge-green" aria-label={`Rated ${ratingValue.toFixed(1)} out of 5 stars`}>
                  <span>{ratingValue.toFixed(1)}</span>
                  <Star size={12} className="star-icon-filled" aria-hidden="true" />
                </span>
                <span className="tabular-nums">
                  {ratingCount} ratings &amp; reviews
                </span>
                <button
                  type="button"
                  className="pdp-ai-jump-link"
                  onClick={() => {
                    document
                      .getElementById('reviews-section')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  <Sparkles size={13} aria-hidden="true" />
                  <span>AI Review Summary</span>
                </button>
              </div>

              <div className="pdp-price-stock-row">
                <div className="pdp-price">{formatPrice(activePrice)}</div>
                {hasRealDiscount && originalPrice && (
                  <>
                    <span className="pdp-price-original">{formatPrice(originalPrice)}</span>
                    <span className="pdp-discount-pct">{roundedDiscount}% off</span>
                  </>
                )}
                <span
                  className={`pdp-stock-badge ${
                    isVariantInStock ? 'in-stock' : 'out-of-stock'
                  }`}
                >
                  {isVariantInStock ? `In Stock (${stockCount} available)` : 'Out of Stock'}
                </span>
              </div>

              <p className="pdp-description">{product.description}</p>

              {Array.isArray(product.highlights) && product.highlights.length > 0 && (
                <ul className="pdp-highlights">
                  {product.highlights.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}

              {colorVariants.length > 0 && resolvedVariant && (
                <div className="pdp-color-section">
                  <div className="color-variant-label">
                    <span className="form-label">Color:</span>
                    <span
                      className="color-dot-inline"
                      style={{ backgroundColor: resolvedVariant.colorHex }}
                      aria-hidden="true"
                    />
                    <strong>{resolvedVariant.colorName}</strong>
                  </div>
                  <div
                    className="color-swatch-row"
                    role="radiogroup"
                    aria-label={`Select color for ${product.title}`}
                  >
                    {colorVariants.map((variant) => {
                      const isSelected = variant.variantId === resolvedVariant.variantId;
                      return (
                        <button
                          key={variant.variantId}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          aria-label={`Select color ${variant.colorName}`}
                          title={variant.colorName}
                          className={`color-swatch-btn lg ${isSelected ? 'active' : ''}`}
                          style={{ backgroundColor: variant.colorHex }}
                          onClick={() => handleSelectVariant(variant)}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {needsSizeSelection && (
                <div className="pdp-size-section">
                  <div className="size-variant-label">
                    <span className="form-label">Size:</span>
                    {selectedSize ? (
                      <strong>{selectedSize}</strong>
                    ) : (
                      <span className="size-prompt-muted">Please select a size</span>
                    )}
                  </div>
                  <div
                    className="size-options-grid"
                    role="radiogroup"
                    aria-label={`Select size for ${product.title}`}
                  >
                    {sizeOptions.map((option) => {
                      const isSelected = selectedSize === option.label;
                      return (
                        <button
                          key={option.label}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          aria-disabled={!option.available}
                          disabled={!option.available}
                          className={`size-option-btn ${isSelected ? 'active' : ''} ${
                            !option.available ? 'disabled' : ''
                          }`}
                          onClick={() => option.available && handleSelectSize(option.label)}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                  {sizeError && (
                    <p className="size-error-msg" role="alert">
                      {sizeError}
                    </p>
                  )}
                </div>
              )}

              <div className="pdp-qty-row">
                <span className="form-label">Quantity</span>
                <div className="qty-stepper">
                  <button
                    type="button"
                    className="qty-btn"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    aria-label="Decrease quantity"
                    disabled={quantity <= 1 || !isVariantInStock}
                  >
                    <Minus size={16} />
                  </button>
                  <span className="qty-value">{quantity}</span>
                  <button
                    type="button"
                    className="qty-btn"
                    onClick={() =>
                      setQuantity((q) => Math.min(Math.max(1, Math.min(20, stockCount)), q + 1))
                    }
                    aria-label="Increase quantity"
                    disabled={!isVariantInStock || quantity >= Math.min(20, stockCount)}
                  >
                    <Plus size={16} />
                  </button>
                </div>
              </div>

              <div className="pdp-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!isVariantInStock || !hasAnyAvailableSize}
                  onClick={handleAddToCartClick}
                >
                  <ShoppingCart size={16} aria-hidden="true" />
                  <span>
                    {!isVariantInStock || !hasAnyAvailableSize ? 'Out of Stock' : 'Add to Cart'}
                  </span>
                </button>

                <button
                  type="button"
                  className="btn btn-buy-now"
                  disabled={!isVariantInStock || !hasAnyAvailableSize}
                  onClick={handleBuyNowClick}
                >
                  <Zap size={16} aria-hidden="true" />
                  <span>Buy Now</span>
                </button>

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => toggleWishlist(product, selectedColor)}
                >
                  <Heart
                    size={16}
                    fill={wishlisted ? 'currentColor' : 'none'}
                    color={wishlisted ? '#b91c1c' : 'currentColor'}
                    aria-hidden="true"
                  />
                  <span>{wishlisted ? 'Saved in Wishlist' : 'Add to Wishlist'}</span>
                </button>

                <button
                  type="button"
                  className={`btn btn-secondary pdp-compare-btn ${compared ? 'active' : ''}`}
                  aria-pressed={compared}
                  onClick={() => toggleCompare({ ...product, price: activePrice })}
                >
                  <ArrowLeftRight size={16} aria-hidden="true" />
                  <span>{compared ? 'Added to Compare' : 'Compare'}</span>
                </button>
              </div>

              <div className="pdp-perks">
                <div className="pdp-perk-item">
                  <Truck size={18} className="pdp-perk-icon" aria-hidden="true" />
                  <div>
                    <strong>{product.shippingInformation || 'Complimentary Delivery'}</strong>
                    <div>
                      Free standard shipping on orders above {formatInr(FREE_SHIPPING_THRESHOLD_INR)}{' '}
                      ({formatInr(STANDARD_SHIPPING_FEE_INR)} below{' '}
                      {formatInr(FREE_SHIPPING_THRESHOLD_INR)}).
                    </div>
                  </div>
                </div>
                <div className="pdp-perk-item">
                  <ShieldCheck size={18} className="pdp-perk-icon" aria-hidden="true" />
                  <div>
                    <strong>{product.returnPolicy || '30-Day Easy Returns'}</strong>
                    <div>
                      {product.warrantyInformation || 'Quality inspected before dispatch.'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          </div>
        </div>
      </section>

      <ProductReviewsSection
        productId={product.id}
        productTitle={product.title}
        initialReviews={product.reviews}
      />

      <SmartRecommendations
        mode="together"
        currentProductId={product.id}
        kicker="Complete Your Order"
        title="Frequently Bought Together"
      />

      {relatedProducts.length > 0 && (
        <section className="section">
          <div className="container">
            <div className="section-header">
              <div>
                <span className="section-kicker">Similar Items</span>
                <h2 className="section-title">Related Products</h2>
              </div>
              <Link
                to={`/products?category=${encodeURIComponent(product.category)}`}
                className="section-link"
              >
                View more in {formatCategoryName(product.category)}
              </Link>
            </div>
            <ProductGrid products={relatedProducts} />
          </div>
        </section>
      )}

      {/* Mobile sticky Add to Cart / Buy Now bar */}
      <div className="pdp-mobile-sticky-bar" aria-label="Quick purchase actions">
        <div className="pdp-mobile-sticky-price tabular-nums">{formatPrice(activePrice)}</div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!isVariantInStock || !hasAnyAvailableSize}
          onClick={handleAddToCartClick}
        >
          <ShoppingCart size={15} aria-hidden="true" />
          <span>{!isVariantInStock || !hasAnyAvailableSize ? 'Out of Stock' : 'Add to Cart'}</span>
        </button>
        <button
          type="button"
          className="btn btn-buy-now"
          disabled={!isVariantInStock || !hasAnyAvailableSize}
          onClick={handleBuyNowClick}
        >
          <Zap size={15} aria-hidden="true" />
          <span>Buy Now</span>
        </button>
      </div>
    </>
  );
}
