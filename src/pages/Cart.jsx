import { Link } from 'react-router-dom';
import {
  Minus,
  Plus,
  Trash2,
  ShoppingBag,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import { useCart, getCartItemKey } from '../context/CartContext';
import {
  formatCategoryName,
  formatPrice,
  convertUsdToInr,
  formatInr,
  getColorHex,
  getProductVariantMedia,
  getProductSizes,
  FREE_SHIPPING_THRESHOLD_INR,
  calculateDeliveryChargeInr,
  getRemainingForFreeDeliveryInr,
} from '../services/productService';
import ProductImage from '../components/ProductImage';

export default function Cart() {
  const {
    cartItems,
    totalItems,
    increaseQuantity,
    decreaseQuantity,
    changeCartItemSize,
    removeFromCart,
    clearCart,
  } = useCart();

  const subtotalInr = cartItems.reduce(
    (sum, item) => sum + convertUsdToInr(item.price) * item.quantity,
    0
  );

  const deliveryChargeInr = calculateDeliveryChargeInr(subtotalInr);
  const remainingForFreeInr = getRemainingForFreeDeliveryInr(subtotalInr);
  const freeProgressPct = Math.min(
    100,
    Math.round((subtotalInr / FREE_SHIPPING_THRESHOLD_INR) * 100)
  );
  const orderTotalInr = subtotalInr + deliveryChargeInr;

  return (
    <>
      <div className="page-header">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <span>Shopping Cart</span>
          </nav>
          <div className="page-header-row">
            <div>
              <h1 className="page-title">Shopping Cart</h1>
              <p className="page-subtitle tabular-nums">
                {totalItems === 0
                  ? 'Your shopping cart is currently empty.'
                  : `You have ${totalItems} ${totalItems === 1 ? 'item' : 'items'} in your cart.`}
              </p>
            </div>
          </div>
        </div>
      </div>

      <section className="section">
        <div className="container">
          {cartItems.length === 0 ? (
            <div className="state-box">
              <div className="state-icon">
                <ShoppingBag size={24} />
              </div>
              <h2 className="state-title">Your cart is empty</h2>
              <p className="state-message">
                Explore our catalog of electronics, jewelry, and fashion to add items to your cart.
              </p>
              <Link to="/products" className="btn btn-primary">
                <span>Browse Products</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <div className="cart-layout">
              <div>
                <div className="cart-items-list">
                  {cartItems.map((item) => {
                    const unitInr = convertUsdToInr(item.price);
                    const itemKey = getCartItemKey(item);
                    const variantMedia = getProductVariantMedia(item, item.selectedColor);
                    const sizeOptions = getProductSizes(item);
                    const queryParts = [];
                    if (variantMedia.variant) {
                      queryParts.push(`variant=${encodeURIComponent(variantMedia.variant.variantId)}`);
                      queryParts.push(`color=${encodeURIComponent(variantMedia.variant.colorName)}`);
                    } else if (item.selectedColor) {
                      queryParts.push(`color=${encodeURIComponent(item.selectedColor)}`);
                    }
                    if (item.selectedSize) {
                      queryParts.push(`size=${encodeURIComponent(item.selectedSize)}`);
                    }
                    const detailUrl =
                      queryParts.length > 0
                        ? `/products/${item.id}?${queryParts.join('&')}`
                        : `/products/${item.id}`;

                    return (
                      <article key={itemKey} className="cart-item-card">
                        <Link to={detailUrl} className="cart-item-thumb">
                          <ProductImage
                            key={itemKey}
                            src={variantMedia.src}
                            alt={
                              item.selectedColor
                                ? `${item.title} — ${item.selectedColor}`
                                : item.title
                            }
                            missingColorLabel={variantMedia.missingColorLabel}
                            missingColorHex={
                              item.selectedColor ? getColorHex(item.selectedColor) : ''
                            }
                          />
                        </Link>

                        <div className="cart-item-info">
                          <div className="cart-item-category">
                            {formatCategoryName(item.category)}
                          </div>
                          <h2 className="cart-item-title">
                            <Link to={detailUrl}>{item.title}</Link>
                          </h2>
                          {item.selectedColor && (
                            <div className="color-inline-meta">
                              <span
                                className="color-dot-inline"
                                style={{ backgroundColor: getColorHex(item.selectedColor) }}
                                aria-hidden="true"
                              />
                              <span>Color: {item.selectedColor}</span>
                            </div>
                          )}
                          {(sizeOptions.length > 0 || item.selectedSize) && (
                            <div className="cart-size-row">
                              {sizeOptions.length > 0 ? (
                                <label className="cart-size-label">
                                  <span>Size:</span>
                                  <select
                                    className="cart-size-select"
                                    value={item.selectedSize || ''}
                                    aria-label={`Change size for ${item.title}`}
                                    onChange={(e) => changeCartItemSize(itemKey, e.target.value)}
                                  >
                                    {!item.selectedSize && (
                                      <option value="" disabled>
                                        Select size
                                      </option>
                                    )}
                                    {sizeOptions.map((opt) => (
                                      <option
                                        key={opt.label}
                                        value={opt.label}
                                        disabled={!opt.available}
                                      >
                                        {opt.label}
                                        {!opt.available ? ' (Out of stock)' : ''}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              ) : (
                                <span className="cart-size-badge">Size: {item.selectedSize}</span>
                              )}
                            </div>
                          )}
                          <div className="cart-item-unit-price">
                            {formatPrice(item.price)} each
                          </div>
                        </div>

                        <div className="cart-item-controls">
                          <div className="cart-item-total">
                            {formatInr(unitInr * item.quantity)}
                          </div>

                          <div className="cart-item-actions-row">
                            <div className="qty-stepper">
                              <button
                                type="button"
                                className="qty-btn"
                                onClick={() => decreaseQuantity(itemKey)}
                                aria-label={`Decrease quantity of ${item.title}`}
                              >
                                <Minus size={14} />
                              </button>
                              <span className="qty-value">{item.quantity}</span>
                              <button
                                type="button"
                                className="qty-btn"
                                onClick={() => increaseQuantity(itemKey)}
                                aria-label={`Increase quantity of ${item.title}`}
                              >
                                <Plus size={14} />
                              </button>
                            </div>

                            <button
                              type="button"
                              className="icon-remove-btn"
                              onClick={() => removeFromCart(itemKey)}
                              aria-label={`Remove ${item.title} from cart`}
                              title="Remove item"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className="cart-toolbar-bottom">
                  <Link to="/products" className="btn btn-secondary">
                    <ArrowLeft size={16} aria-hidden="true" />
                    <span>Continue Shopping</span>
                  </Link>

                  <button
                    type="button"
                    className="btn btn-danger-outline"
                    onClick={() => clearCart(false)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    <span>Clear Cart</span>
                  </button>
                </div>
              </div>

              <aside className="summary-card" aria-label="Order summary">
                <h2 className="summary-title">Order Summary</h2>

                <div className="summary-rows">
                  <div className="summary-row">
                    <span>Total Quantity</span>
                    <strong>{totalItems}</strong>
                  </div>
                  <div className="summary-row">
                    <span>Subtotal</span>
                    <strong>{formatInr(subtotalInr)}</strong>
                  </div>
                  <div className="summary-row">
                    <span>Delivery Charge</span>
                    <strong>
                      {deliveryChargeInr === 0 ? 'Free' : formatInr(deliveryChargeInr)}
                    </strong>
                  </div>
                </div>

                <div className="summary-total-row">
                  <span>Order Total</span>
                  <span>{formatInr(orderTotalInr)}</span>
                </div>

                <Link to="/checkout" className="btn btn-primary btn-lg btn-full">
                  <span>Proceed to Checkout</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>

                <div className="free-delivery-meter" role="status" aria-live="polite">
                  <div className="free-delivery-meter-bar">
                    <div
                      className={`free-delivery-meter-fill ${remainingForFreeInr === 0 ? 'unlocked' : ''}`}
                      style={{ width: `${freeProgressPct}%` }}
                    />
                  </div>
                  <p className="summary-note">
                    {remainingForFreeInr === 0
                      ? `Free delivery unlocked on your order (above ${formatInr(FREE_SHIPPING_THRESHOLD_INR)})!`
                      : `Add ${formatInr(remainingForFreeInr)} more to qualify for free delivery (orders above ${formatInr(FREE_SHIPPING_THRESHOLD_INR)}).`}
                  </p>
                </div>
              </aside>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
