import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  CheckCircle2,
  ArrowRight,
  ShoppingBag,
  Package,
  ShieldCheck,
} from 'lucide-react';
import { convertUsdToInr, formatInr } from '../services/productService';
import { fetchPaymentStatus, getPaymentStatusBadgeMeta } from '../services/paymentService';
import ProductImage from '../components/ProductImage';
import BrandLogo from '../components/BrandLogo';

export default function OrderSuccess() {
  const location = useLocation();

  const initialOrder = useMemo(() => {
    if (location.state && (location.state.orderId || location.state.orderReference)) {
      return location.state;
    }
    try {
      const saved = window.sessionStorage.getItem('shopease_last_order');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  }, [location.state]);

  const [order, setOrder] = useState(initialOrder);

  // Re-check server-verified status when opening a Razorpay order receipt
  useEffect(() => {
    const orderId = initialOrder?.orderId || initialOrder?.orderReference;
    if (!orderId || !initialOrder?.razorpayOrderId) return;

    let active = true;
    fetchPaymentStatus(orderId)
      .then((res) => {
        if (!active || !res?.order) return;
        const verified = res.order;
        setOrder((prev) => ({
          ...prev,
          ...verified,
          orderId: verified.internalOrderId,
          orderReference: verified.internalOrderId,
          status: verified.orderStatus || prev?.status,
          verifiedByServer: true,
        }));
      })
      .catch(() => {
        // Keep cached order receipt safely if offline
      });
    return () => {
      active = false;
    };
  }, [initialOrder?.orderId, initialOrder?.orderReference, initialOrder?.razorpayOrderId]);

  if (!order) {
    return (
      <section className="section">
        <div className="container">
          <div className="state-box">
            <div className="state-icon">
              <ShoppingBag size={24} />
            </div>
            <h1 className="state-title">No recent order found</h1>
            <p className="state-message">
              Place an order from your shopping cart or check your My Orders history.
            </p>
            <div className="pdp-actions" style={{ justifyContent: 'center' }}>
              <Link to="/orders" className="btn btn-primary">
                My Orders
              </Link>
              <Link to="/products" className="btn btn-secondary">
                Browse Products
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const orderRef = order.orderId || order.orderReference;
  const isPaidOnline =
    order.paymentStatus === 'SUCCESS' || Boolean(order.razorpayPaymentId);
  const paymentBadge = getPaymentStatusBadgeMeta(order.paymentStatus);
  const formattedTxDate = order.transactionDate
    ? new Date(order.transactionDate).toLocaleString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : order.placedAt || 'Just now';

  return (
    <section className="section">
      <div className="container">
        <div className="order-success-card">
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
            <BrandLogo variant="on-light" />
          </div>
          <div className="order-success-icon success-animated" aria-hidden="true">
            <CheckCircle2 size={32} />
          </div>

          <h1 className="page-title">
            {isPaidOnline
              ? 'Payment Successful!'
              : `Thank you, ${order.customer?.fullName || 'Customer'}!`}
          </h1>
          <p className="page-subtitle">
            {isPaidOnline
              ? `Your payment has been verified securely with Razorpay. Thank you for shopping with TarzoSphere, ${order.customer?.fullName || 'Customer'}.`
              : 'Your order has been saved to your account and queued for confirmation.'}
          </p>

          {isPaidOnline && (
            <div className="verified-payment-strip">
              <ShieldCheck size={16} aria-hidden="true" />
              <span>Server-verified via Razorpay HMAC SHA256 signature &amp; Payments API</span>
            </div>
          )}

          <div className="order-ref-box">
            <div>
              <div className="order-receipt-label">Order ID</div>
              <div className="order-ref-code">{orderRef}</div>
            </div>
            {order.razorpayPaymentId && (
              <div>
                <div className="order-receipt-label">Transaction ID</div>
                <div className="order-ref-code tabular-nums" style={{ fontSize: '14px' }}>
                  {order.razorpayPaymentId}
                </div>
              </div>
            )}
            <div>
              <div className="order-receipt-label">Status</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <strong>{order.status || 'Confirmed'}</strong>
                {paymentBadge && (
                  <span className={`pay-status-tag ${paymentBadge.className}`}>
                    {paymentBadge.label}
                  </span>
                )}
              </div>
            </div>
            <div>
              <div className="order-receipt-label">Transaction Date</div>
              <strong className="tabular-nums">{formattedTxDate}</strong>
            </div>
          </div>

          <div className="order-receipt-grid">
            <div>
              <div className="order-receipt-label">Delivery Address</div>
              <div>
                <strong>{order.customer?.fullName}</strong>
              </div>
              <div>{order.customer?.address}</div>
              <div>
                {order.customer?.city}, {order.customer?.state} {order.customer?.pincode}
              </div>
            </div>

            <div>
              <div className="order-receipt-label">Contact &amp; Payment</div>
              <div>{order.customer?.email}</div>
              <div>{order.customer?.phone}</div>
              <div style={{ marginTop: '8px' }}>
                <div className="order-receipt-label">Payment Method</div>
                <strong>{order.paymentMethod || 'Cash on Delivery'}</strong>
              </div>
            </div>
          </div>

          <div className="success-items-list">
            {(order.items || []).map((item, idx) => {
              const lineTotalInr =
                item.lineTotalInr !== undefined
                  ? item.lineTotalInr
                  : convertUsdToInr(item.priceUsd ?? item.price) * item.quantity;
              return (
                <div
                  key={`${item.id}-${item.selectedColor || ''}-${item.selectedSize || idx}`}
                  className="checkout-mini-item"
                >
                  <div className="checkout-mini-thumb">
                    <ProductImage src={item.image} alt={item.title} />
                  </div>
                  <div className="checkout-mini-meta">
                    <div className="checkout-mini-title">{item.title}</div>
                    <div className="checkout-mini-qty tabular-nums">
                      Qty: {item.quantity}
                      {item.selectedColor ? ` · ${item.selectedColor}` : ''}
                      {item.selectedSize ? ` · Size: ${item.selectedSize}` : ''}
                    </div>
                  </div>
                  <div className="checkout-mini-price tabular-nums">{formatInr(lineTotalInr)}</div>
                </div>
              );
            })}
          </div>

          <div className="summary-rows">
            <div className="summary-row">
              <span>Subtotal</span>
              <strong>{formatInr(order.subtotalInr ?? order.finalTotalInr)}</strong>
            </div>
            <div className="summary-row">
              <span>Delivery Charge</span>
              <strong>
                {(order.deliveryChargeInr ?? order.deliveryCharge) === 0
                  ? 'Free'
                  : formatInr(order.deliveryChargeInr ?? order.deliveryCharge)}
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
            <span>{isPaidOnline ? 'Total Paid' : 'Order Total'}</span>
            <span>{formatInr(order.finalTotalInr ?? order.finalTotal)}</span>
          </div>

          <div className="pdp-actions">
            <Link
              to={`/track-order/${encodeURIComponent(orderRef)}`}
              className="btn btn-primary btn-lg"
            >
              <Package size={17} aria-hidden="true" />
              <span>Track Order</span>
            </Link>
            <Link to="/orders" className="btn btn-secondary btn-lg">
              View My Orders
            </Link>
            <Link to="/products" className="btn btn-ghost btn-lg">
              <span>Continue Shopping</span>
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
