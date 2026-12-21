import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingCart, Star, Eye, ArrowLeftRight } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useCompare } from '../context/CompareContext';
import {
  formatCategoryName,
  formatPrice,
  getClothingColorVariants,
  getPersistedVariantForProduct,
  persistVariantSelection,
  resolveProductVariant,
  getProductVariantMedia,
} from '../services/productService';
import ProductImage from './ProductImage';

/**
 * Clean white e-commerce product card with consistent image framing, green star rating badge,
 * authentic discount strikethrough (computed only when real discountPercentage > 0),
 * Add to Cart, Wishlist, Compare, and color variant swatches.
 */
export default function ProductCard({ product }) {
  const { addToCart, isInCart } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const { toggleCompare, isInCompare } = useCompare();

  const colorVariants = getClothingColorVariants(product);
  const [selectedVariantId, setSelectedVariantId] = useState(
    () => getPersistedVariantForProduct(product)?.variantId || ''
  );

  useEffect(() => {
    const persisted = getPersistedVariantForProduct(product);
    setSelectedVariantId(persisted?.variantId || '');
  }, [product?.id]);

  const resolvedVariant =
    colorVariants.length > 0
      ? resolveProductVariant(product, selectedVariantId) || colorVariants[0]
      : null;

  const selectedColor = resolvedVariant?.colorName || '';
  const variantMedia = getProductVariantMedia(
    product,
    resolvedVariant?.variantId || selectedColor
  );

  const handleSelectVariant = (variant) => {
    if (!variant || Number(variant.productId) !== Number(product.id) || !variant.variantId) {
      return;
    }
    setSelectedVariantId(variant.variantId);
    persistVariantSelection(product.id, variant.variantId);
  };

  const wishlisted = isInWishlist(product.id);
  const compared = isInCompare(product.id);
  const inCart = isInCart(product.id, selectedColor);
  const activePrice = resolvedVariant?.price ?? product.price;
  const isVariantInStock = resolvedVariant
    ? resolvedVariant.inStock !== false
    : product.inStock !== false;
  const rate = Number(product.rating?.rate) || 0;
  const count = Number(product.rating?.count) || 0;

  // Derive original price mathematically only from genuine API discountPercentage > 0
  const rawDiscount = Number(product.discountPercentage) || 0;
  const roundedDiscount = rawDiscount >= 1 ? Math.round(rawDiscount) : 0;
  const hasRealDiscount = roundedDiscount >= 1 && roundedDiscount < 95 && activePrice > 0;
  const originalPrice = hasRealDiscount
    ? activePrice / (1 - rawDiscount / 100)
    : null;

  const detailUrl = resolvedVariant
    ? `/products/${product.id}?variant=${encodeURIComponent(
        resolvedVariant.variantId
      )}&color=${encodeURIComponent(resolvedVariant.colorName)}`
    : `/products/${product.id}`;

  const imageAlt = selectedColor ? `${product.title} — ${selectedColor}` : product.title;

  return (
    <article className="product-card">
      <div className="product-image-stage">
        <Link
          to={detailUrl}
          className="product-image-link"
          aria-label={`View details for ${product.title}`}
        >
          <ProductImage
            key={`${product.id}__${resolvedVariant?.variantId || 'default'}`}
            src={variantMedia.src}
            alt={imageAlt}
            missingColorLabel={variantMedia.missingColorLabel}
            missingColorHex={resolvedVariant?.colorHex || ''}
          />
        </Link>

        <button
          type="button"
          className={`wishlist-float-btn ${wishlisted ? 'active' : ''}`}
          onClick={() => toggleWishlist(product, selectedColor)}
          aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
          title={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
        >
          <Heart
            size={15}
            fill={wishlisted ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          className={`compare-float-btn ${compared ? 'active' : ''}`}
          onClick={() => toggleCompare({ ...product, price: activePrice })}
          aria-pressed={compared}
          aria-label={compared ? 'Remove from comparison' : 'Add to comparison'}
          title={compared ? 'Added to compare (click to remove)' : 'Compare product'}
        >
          <ArrowLeftRight size={14} aria-hidden="true" />
        </button>
      </div>

      <div className="product-card-body">
        <div className="product-meta-line">
          <span className="product-category-text">
            {product.brand || formatCategoryName(product.category)}
          </span>
        </div>

        <h3 className="product-title">
          <Link to={detailUrl}>{product.title}</Link>
        </h3>

        <div className="product-rating-row" aria-label={`Rated ${rate.toFixed(1)} out of 5`}>
          <span className="rating-badge-green">
            <span>{rate.toFixed(1)}</span>
            <Star size={10} className="star-icon-filled" aria-hidden="true" />
          </span>
          <span className="product-rating-count">({count})</span>
        </div>

        {colorVariants.length > 0 && resolvedVariant && (
          <div className="color-variant-block">
            <div className="color-variant-label">
              <span>Color:</span>
              <strong>{resolvedVariant.colorName}</strong>
            </div>
            <div
              className="color-swatch-row"
              role="radiogroup"
              aria-label={`Color options for ${product.title}`}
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
                    className={`color-swatch-btn ${isSelected ? 'active' : ''}`}
                    style={{ backgroundColor: variant.colorHex }}
                    onClick={() => handleSelectVariant(variant)}
                  />
                );
              })}
            </div>
          </div>
        )}

        <div className="product-price-row">
          <span className="product-price">{formatPrice(activePrice)}</span>
          {hasRealDiscount && originalPrice && (
            <>
              <span className="product-price-original">{formatPrice(originalPrice)}</span>
              <span className="product-discount-pct">{roundedDiscount}% off</span>
            </>
          )}
        </div>

        <div className="product-card-actions">
          <button
            type="button"
            className={`btn btn-sm add-cart-compact ${inCart ? 'btn-secondary' : 'btn-primary'}`}
            onClick={() => addToCart({ ...product, price: activePrice }, 1, selectedColor)}
            disabled={!isVariantInStock}
          >
            <ShoppingCart size={13} aria-hidden="true" />
            <span className="cart-btn-label-full">
              {!isVariantInStock ? 'Out of Stock' : inCart ? 'Add More' : 'Add to Cart'}
            </span>
            <span className="cart-btn-label-short">
              {!isVariantInStock ? 'Sold Out' : inCart ? '+1' : 'Add'}
            </span>
          </button>

          <Link
            to={detailUrl}
            className="btn btn-sm btn-secondary"
            aria-label={`View details for ${product.title}`}
            title="View Details"
          >
            <Eye size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
