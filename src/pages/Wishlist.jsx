import { Link } from 'react-router-dom';
import { Heart, ShoppingBag, Trash2, ArrowRight, Star } from 'lucide-react';
import { useWishlist } from '../context/WishlistContext';
import { useCart } from '../context/CartContext';
import {
  formatCategoryName,
  formatPrice,
  getColorHex,
  getProductVariantMedia,
} from '../services/productService';
import ProductImage from '../components/ProductImage';

export default function Wishlist() {
  const { wishlistItems, removeFromWishlist, clearWishlist } = useWishlist();
  const { addToCart } = useCart();

  const handleMoveToCart = (product) => {
    addToCart(product, 1, product.selectedColor || '');
    removeFromWishlist(product.id);
  };

  return (
    <>
      <div className="page-header">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <span>Wishlist</span>
          </nav>
          <div className="page-header-row">
            <div>
              <h1 className="page-title">Saved Wishlist</h1>
              <p className="page-subtitle tabular-nums">
                {wishlistItems.length === 0
                  ? 'Save items you want to revisit or purchase later.'
                  : `${wishlistItems.length} saved ${wishlistItems.length === 1 ? 'item' : 'items'} in your wishlist.`}
              </p>
            </div>
            {wishlistItems.length > 0 && (
              <button
                type="button"
                className="btn btn-danger-outline btn-sm"
                onClick={clearWishlist}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>Clear Wishlist</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <section className="section">
        <div className="container">
          {wishlistItems.length === 0 ? (
            <div className="state-box">
              <div className="state-icon">
                <Heart size={24} />
              </div>
              <h2 className="state-title">Your wishlist is empty</h2>
              <p className="state-message">
                Tap the heart icon on any product to bookmark it here for easy comparison.
              </p>
              <Link to="/products" className="btn btn-primary">
                <span>Discover Products</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <div className="product-grid">
              {wishlistItems.map((product) => {
                const variantMedia = getProductVariantMedia(product, product.selectedColor);
                const detailUrl = variantMedia.variant
                  ? `/products/${product.id}?variant=${encodeURIComponent(
                      variantMedia.variant.variantId
                    )}&color=${encodeURIComponent(variantMedia.variant.colorName)}`
                  : product.selectedColor
                    ? `/products/${product.id}?color=${encodeURIComponent(product.selectedColor)}`
                    : `/products/${product.id}`;

                return (
                  <article key={product.id} className="product-card">
                    <div className="product-image-stage">
                      <Link to={detailUrl} className="product-image-link">
                        <ProductImage
                          key={`${product.id}__${
                            variantMedia.variant?.variantId || product.selectedColor || 'default'
                          }`}
                          src={variantMedia.src}
                          alt={
                            product.selectedColor
                              ? `${product.title} — ${product.selectedColor}`
                              : product.title
                          }
                          missingColorLabel={variantMedia.missingColorLabel}
                          missingColorHex={
                            product.selectedColor ? getColorHex(product.selectedColor) : ''
                          }
                        />
                      </Link>

                      <button
                        type="button"
                        className="wishlist-float-btn active"
                        onClick={() => removeFromWishlist(product.id)}
                        aria-label={`Remove ${product.title} from wishlist`}
                        title="Remove from wishlist"
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>

                    <div className="product-card-body">
                      <div className="product-meta-line">
                        <span className="product-category-text">
                          {formatCategoryName(product.category)}
                        </span>
                        {product.rating && (
                          <span className="product-rating-inline">
                            <Star size={13} className="star-icon-filled" aria-hidden="true" />
                            <span>{Number(product.rating.rate).toFixed(1)}</span>
                          </span>
                        )}
                      </div>

                      <h2 className="product-title">
                        <Link to={detailUrl}>{product.title}</Link>
                      </h2>

                      {product.selectedColor && (
                        <div className="color-inline-meta">
                          <span
                            className="color-dot-inline"
                            style={{ backgroundColor: getColorHex(product.selectedColor) }}
                            aria-hidden="true"
                          />
                          <span>Color: {product.selectedColor}</span>
                        </div>
                      )}

                      <div className="product-price-row">
                        <span className="product-price">{formatPrice(product.price)}</span>
                      </div>

                      <div className="product-card-actions">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm add-cart-compact"
                          onClick={() => handleMoveToCart(product)}
                        >
                          <ShoppingBag size={14} aria-hidden="true" />
                          <span>Move to Cart</span>
                        </button>

                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => removeFromWishlist(product.id)}
                          aria-label={`Remove ${product.title}`}
                          title="Remove"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
