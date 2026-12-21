import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, AlertCircle, Package, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { subscribeToOrder, formatOrderDate } from '../services/orderService';
import {
  convertUsdToInr,
  formatInr,
  formatCategoryName,
  getColorHex,
  getProductVariantMedia,
} from '../services/productService';
import { getOrderStatusMeta } from './Orders';
import { getPaymentStatusBadgeMeta } from '../services/paymentService';
import ProductImage from '../components/ProductImage';

const STATUS_TIMELINE = ['Pending', 'Confirmed', 'Shipped', 'Delivered'];

export default function OrderDetails() {
  const { orderId } = useParams();
  const { user, isAdmin } = useAuth();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user?.uid || !orderId) return;
    setLoading(true);
    setError('');

    const unsubscribe = subscribeToOrder(
      orderId,
      user.uid,
      isAdmin,
      (result) => {
        if (!result) {
          setOrder(null);
          setError('Order not found or you do not have permission to view this order.');
        } else {
          setOrder(result);
          setError('');
        }
        setLoading(false);
      },
      () => {
        setOrder(null);
        setError('Order not found or access restricted.');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [orderId, user?.uid, isAdmin]);

  if (loading) {
    return (
      <section className="section">
        <div className="container">
          <div className="order-success-card" aria-busy="true">
            <div className="skeleton-box skeleton-line short" />
            <div className="skeleton-box skeleton-line medium" style={{ marginTop: '14px' }} />
            <div className="skeleton-box skeleton-line tall" style={{ marginTop: '24px' }} />
          </div>
        </div>
      </section>
    );
  }

  if (error || !order) {
    return (
      <section className="section">
        <div className="container">
          <div className="state-box" role="alert">
            <div className="state-icon">
              <AlertCircle size={24} />
            </div>
            <h1 className="state-title">Order Unavailable</h1>
            <p className="state-message">
              {error || 'We could not find this order in your account.'}
            </p>
            <Link to="/orders" className="btn btn-primary">
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back to My Orders</span>
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const statusMeta = getOrderStatusMeta(order.status);
  const StatusIcon = statusMeta.icon;
  const activeStepIndex = STATUS_TIMELINE.indexOf(order.status);

  return (
    <>
      <div className="page-header">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link to="/orders">My Orders</Link>
            <span aria-hidden="true">/</span>
            <span>{order.orderId}</span>
          </nav>
          <div className="page-header-row">
            <div>
              <h1 className="page-title">Order Details</h1>
              <p className="page-subtitle tabular-nums">
                Reference: {order.orderId} · Placed {formatOrderDate(order.createdAt)}
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div className={`order-status-indicator ${statusMeta.className}`}>
                <StatusIcon size={16} aria-hidden="true" />
                <span>{statusMeta.label}</span>
              </div>
              <Link
                to={`/track-order/${encodeURIComponent(order.orderId)}`}
                className="btn btn-primary btn-sm"
              >
                <Truck size={15} aria-hidden="true" />
                <span>Live Tracking</span>
              </Link>
            </div>
          </div>
        </div>
      </div>

      <section className="section">
        <div className="container">
          {order.status !== 'Cancelled' && (
            <div className="order-timeline" aria-label="Order fulfillment progress">
              {STATUS_TIMELINE.map((step, index) => {
                const isReached = activeStepIndex >= index;
                return (
                  <div
                    key={step}
                    className={`timeline-step ${isReached ? 'reached' : ''}`}
                  >
                    <div className="timeline-marker">
                      <Package size={14} aria-hidden="true" />
                    </div>
                    <span>{step}</span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="cart-layout">
            <div className="cart-items-list">
              {(order.items || []).map((item, idx) => {
                const unitInr = convertUsdToInr(item.price);
                const variantMedia = getProductVariantMedia(item, item.selectedColor);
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
                  <article
                    key={`${item.id}-${item.selectedColor || ''}-${item.selectedSize || idx}`}
                    className="cart-item-card"
                  >
                    <Link to={detailUrl} className="cart-item-thumb">
                      <ProductImage
                        key={`${item.id}__${item.selectedColor || ''}__${item.selectedSize || idx}`}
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
                      {item.selectedSize && (
                        <div className="cart-size-row">
                          <span className="cart-size-badge">Size: {item.selectedSize}</span>
                        </div>
                      )}
                      <div className="cart-item-unit-price">
                        {formatInr(unitInr)} &times; {item.quantity}
                      </div>
                    </div>

                    <div className="cart-item-controls">
                      <div className="cart-item-total">
                        {formatInr(unitInr * item.quantity)}
                      </div>
                    </div>
                  </article>
                );
              })}

              <div className="cart-toolbar-bottom">
                <Link to="/orders" className="btn btn-secondary">
                  <ArrowLeft size={16} aria-hidden="true" />
                  <span>Back to My Orders</span>
                </Link>
              </div>
            </div>

            <aside className="summary-card">
              <h2 className="summary-title">Order Summary</h2>

              <div className="order-receipt-grid" style={{ borderTop: 'none', paddingTop: 0 }}>
                <div>
                  <div className="order-receipt-label">Shipping Address</div>
                  <div>
                    <strong>{order.customer?.fullName}</strong>
                  </div>
                  <div>{order.customer?.address}</div>
                  <div>
                    {order.customer?.city}, {order.customer?.state} {order.customer?.pincode}
                  </div>
                </div>

                <div>
                  <div className="order-receipt-label">Contact</div>
                  <div>{order.customer?.email}</div>
                  <div>{order.customer?.phone}</div>
                </div>
              </div>

              <div className="summary-rows">
                <div className="summary-row">
                  <span>Items</span>
                  <strong>{order.totalItems}</strong>
                </div>
                <div className="summary-row">
                  <span>Payment Method</span>
                  <strong>{order.paymentMethod}</strong>
                </div>
                {order.paymentStatus && (() => {
                  const payBadge = getPaymentStatusBadgeMeta(order.paymentStatus);
                  return payBadge ? (
                    <div className="summary-row">
                      <span>Payment Status</span>
                      <span className={`pay-status-tag ${payBadge.className}`}>
                        {payBadge.label}
                      </span>
                    </div>
                  ) : null;
                })()}
                {order.razorpayPaymentId && (
                  <div className="summary-row">
                    <span>Transaction ID</span>
                    <strong className="tabular-nums" style={{ fontSize: '12.5px' }}>
                      {order.razorpayPaymentId}
                    </strong>
                  </div>
                )}
                <div className="summary-row">
                  <span>Subtotal</span>
                  <strong>{formatInr(order.subtotalInr)}</strong>
                </div>
                <div className="summary-row">
                  <span>Delivery Charge</span>
                  <strong>
                    {order.deliveryChargeInr === 0
                      ? 'Free'
                      : formatInr(order.deliveryChargeInr)}
                  </strong>
                </div>
                {Number(order.discountInr) > 0 && (
                  <div className="summary-row">
                    <span>Discount</span>
                    <strong>−{formatInr(order.discountInr)}</strong>
                  </div>
                )}
              </div>

              <div className="summary-total-row">
                <span>Total</span>
                <span>{formatInr(order.finalTotalInr)}</span>
              </div>
            </aside>
          </div>
        </div>
      </section>
    </>
  );
}
