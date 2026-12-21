import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Search,
  Package,
  ClipboardCheck,
  Truck,
  Home,
  Check,
  XCircle,
  AlertCircle,
  MapPin,
  ArrowRight,
  ArrowLeft,
  CalendarClock,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  DELIVERY_STAGES,
  subscribeToOrder,
  subscribeToUserOrders,
  formatOrderDate,
  getEstimatedDeliveryText,
} from '../services/orderService';
import {
  convertUsdToInr,
  formatInr,
  getColorHex,
  getProductVariantMedia,
} from '../services/productService';
import { getOrderStatusMeta } from './Orders';
import ProductImage from '../components/ProductImage';

const STAGE_ICONS = {
  Pending: Package,
  Confirmed: ClipboardCheck,
  Shipped: Truck,
  Delivered: Home,
};

export default function TrackOrder() {
  const { orderId: routeOrderId } = useParams();
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();

  const [lookupInput, setLookupInput] = useState(routeOrderId || '');
  const [recentOrders, setRecentOrders] = useState([]);
  const [recentLoading, setRecentLoading] = useState(true);

  const [trackedOrder, setTrackedOrder] = useState(null);
  const [trackingLoading, setTrackingLoading] = useState(Boolean(routeOrderId));
  const [trackingError, setTrackingError] = useState('');

  // Keep previous status to toast only on genuine live updates (not initial load)
  const lastStatusRef = useRef({ orderId: '', status: '' });

  useEffect(() => {
    setLookupInput(routeOrderId || '');
  }, [routeOrderId]);

  // Subscribe to the signed-in user's recent orders for quick selection
  useEffect(() => {
    if (!user?.uid) return;
    setRecentLoading(true);
    const unsubscribe = subscribeToUserOrders(
      user.uid,
      (orders) => {
        setRecentOrders(orders);
        setRecentLoading(false);
      },
      () => {
        setRecentLoading(false);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

  // Real-time Firestore listener for the selected order
  useEffect(() => {
    if (!user?.uid || !routeOrderId) {
      setTrackedOrder(null);
      setTrackingLoading(false);
      setTrackingError('');
      lastStatusRef.current = { orderId: '', status: '' };
      return;
    }

    const cleanId = routeOrderId.trim();
    setTrackingLoading(true);
    setTrackingError('');

    const unsubscribe = subscribeToOrder(
      cleanId,
      user.uid,
      isAdmin,
      (orderData) => {
        setTrackingLoading(false);
        if (!orderData) {
          setTrackedOrder(null);
          setTrackingError(
            `No order found for "${cleanId}", or you do not have access to view it.`
          );
          return;
        }

        if (
          lastStatusRef.current.orderId === orderData.orderId &&
          lastStatusRef.current.status &&
          lastStatusRef.current.status !== orderData.status
        ) {
          showToast(
            `Live update: Order ${orderData.orderId} is now ${orderData.status}`,
            'success'
          );
        }

        lastStatusRef.current = {
          orderId: orderData.orderId,
          status: orderData.status,
        };
        setTrackedOrder(orderData);
        setTrackingError('');
      },
      () => {
        setTrackingLoading(false);
        setTrackedOrder(null);
        setTrackingError(
          'Unable to connect to live order updates. Verify the order ID and your account access.'
        );
      }
    );

    return () => unsubscribe();
  }, [routeOrderId, user?.uid, isAdmin, showToast]);

  const handleLookupSubmit = (event) => {
    event.preventDefault();
    const cleaned = lookupInput.trim();
    if (!cleaned) return;
    navigate(`/track-order/${encodeURIComponent(cleaned)}`);
  };

  const activeStageIndex = trackedOrder
    ? DELIVERY_STAGES.findIndex((s) => s.key === trackedOrder.status)
    : -1;
  const progressPercent =
    activeStageIndex >= 0
      ? Math.round((activeStageIndex / (DELIVERY_STAGES.length - 1)) * 100)
      : 0;
  const statusMeta = trackedOrder ? getOrderStatusMeta(trackedOrder.status) : null;
  const StatusIcon = statusMeta?.icon || Package;

  return (
    <>
      <div className="page-header">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link to="/orders">My Orders</Link>
            <span aria-hidden="true">/</span>
            <span>Track Order</span>
          </nav>
          <div className="page-header-row">
            <div>
              <h1 className="page-title">Track Your Order</h1>
              <p className="page-subtitle">
                Enter your order reference ID or choose a recent order to follow live fulfillment
                and delivery stages.
              </p>
            </div>
            <Link to="/orders" className="btn btn-secondary btn-sm">
              <ArrowLeft size={15} aria-hidden="true" />
              <span>My Orders</span>
            </Link>
          </div>
        </div>
      </div>

      <section className="section">
        <div className="container">
          {/* Order Reference Lookup Form */}
          <div className="track-lookup-card">
            <form onSubmit={handleLookupSubmit} className="track-lookup-form">
              <div className="track-input-wrap">
                <Search size={18} className="search-icon" aria-hidden="true" />
                <input
                  type="search"
                  className="search-input"
                  value={lookupInput}
                  onChange={(e) => setLookupInput(e.target.value)}
                  placeholder="Enter Order ID (e.g. SE-2026-123456-ABCD)"
                  aria-label="Order reference ID"
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!lookupInput.trim()}
              >
                <Truck size={16} aria-hidden="true" />
                <span>Track Order</span>
              </button>
            </form>

            {!recentLoading && recentOrders.length > 0 && (
              <div className="track-quick-picks">
                <span className="track-quick-label">Your recent orders:</span>
                <div className="track-quick-list">
                  {recentOrders.slice(0, 6).map((ord) => {
                    const isSelected = routeOrderId === ord.orderId;
                    return (
                      <button
                        key={ord.orderId}
                        type="button"
                        className={`track-order-chip ${isSelected ? 'active' : ''}`}
                        onClick={() =>
                          navigate(`/track-order/${encodeURIComponent(ord.orderId)}`)
                        }
                      >
                        <span className="tabular-nums">{ord.orderId}</span>
                        <small>{ord.status}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Empty state when no order selected yet */}
          {!routeOrderId && !trackingLoading && (
            <div className="state-box" style={{ marginTop: '24px' }}>
              <div className="state-icon">
                <Truck size={24} />
              </div>
              <h2 className="state-title">
                {recentOrders.length > 0
                  ? 'Select an order to track'
                  : 'No orders to track yet'}
              </h2>
              <p className="state-message">
                {recentOrders.length > 0
                  ? 'Pick one of your recent orders above or enter an Order ID to watch delivery stages update in real time.'
                  : 'Place an order during checkout and you can follow every delivery milestone here.'}
              </p>
              {recentOrders.length === 0 && (
                <Link to="/products" className="btn btn-primary">
                  <span>Browse Products</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              )}
            </div>
          )}

          {/* Loading state */}
          {trackingLoading && (
            <div className="order-success-card" style={{ marginTop: '24px' }} aria-busy="true">
              <div className="skeleton-box skeleton-line short" />
              <div className="skeleton-box skeleton-line medium" style={{ marginTop: '12px' }} />
              <div className="skeleton-box skeleton-line tall" style={{ marginTop: '22px' }} />
            </div>
          )}

          {/* Error state */}
          {!trackingLoading && routeOrderId && trackingError && (
            <div className="state-box" role="alert" style={{ marginTop: '24px' }}>
              <div className="state-icon">
                <AlertCircle size={24} />
              </div>
              <h2 className="state-title">Unable to Track Order</h2>
              <p className="state-message">{trackingError}</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => navigate('/track-order')}
              >
                <RefreshCw size={15} aria-hidden="true" />
                <span>Try Another Order ID</span>
              </button>
            </div>
          )}

          {/* Active Tracked Order */}
          {!trackingLoading && trackedOrder && (
            <div style={{ marginTop: '24px' }}>
              {/* Live Status Summary Banner */}
              <div className="track-status-banner">
                <div>
                  <div className="track-live-row">
                    <span className="track-live-dot" aria-hidden="true" />
                    <span>Live updates enabled</span>
                  </div>
                  <div className="order-receipt-label" style={{ marginTop: '8px' }}>
                    Order Reference
                  </div>
                  <div className="track-order-ref tabular-nums">{trackedOrder.orderId}</div>
                  <div className="track-meta-sub tabular-nums">
                    Placed {formatOrderDate(trackedOrder.createdAt)}
                    {trackedOrder.updatedAt
                      ? ` · Updated ${formatOrderDate(trackedOrder.updatedAt)}`
                      : ''}
                  </div>
                </div>

                <div className="track-status-right">
                  <div className={`order-status-indicator ${statusMeta.className}`}>
                    <StatusIcon size={16} aria-hidden="true" />
                    <span>{statusMeta.label}</span>
                  </div>
                  <div className="track-eta-box">
                    <CalendarClock size={16} aria-hidden="true" />
                    <div>
                      <div className="order-receipt-label">
                        {trackedOrder.status === 'Delivered'
                          ? 'Delivery Status'
                          : trackedOrder.status === 'Cancelled'
                            ? 'Order Status'
                            : 'Estimated Delivery'}
                      </div>
                      <strong className="tabular-nums">
                        {getEstimatedDeliveryText(trackedOrder)}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Delivery Timeline Stages */}
              {trackedOrder.status === 'Cancelled' ? (
                <div className="track-cancelled-card" role="status">
                  <XCircle size={28} aria-hidden="true" />
                  <div>
                    <h2 style={{ fontSize: '18px', marginBottom: '4px' }}>
                      This order was cancelled
                    </h2>
                    <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '14px' }}>
                      Fulfillment has stopped for {trackedOrder.orderId}. If you have questions
                      about refunds or re-ordering, please contact our support team.
                    </p>
                  </div>
                  <Link to="/contact" className="btn btn-secondary btn-sm">
                    Contact Support
                  </Link>
                </div>
              ) : (
                <div className="track-timeline-card">
                  <div className="track-progress-bar" aria-hidden="true">
                    <div
                      className="track-progress-fill"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>

                  <ol className="track-stages-grid" aria-label="Delivery timeline stages">
                    {DELIVERY_STAGES.map((stage, idx) => {
                      const StageIcon = STAGE_ICONS[stage.key] || Package;
                      const isCompleted = activeStageIndex > idx;
                      const isCurrent = activeStageIndex === idx;
                      const stageState = isCompleted
                        ? 'completed'
                        : isCurrent
                          ? 'current'
                          : 'upcoming';

                      let stageTimestamp = '';
                      if (idx === 0) {
                        stageTimestamp = formatOrderDate(trackedOrder.createdAt);
                      } else if (isCurrent && trackedOrder.updatedAt) {
                        stageTimestamp = formatOrderDate(trackedOrder.updatedAt);
                      } else if (isCompleted) {
                        stageTimestamp = 'Completed';
                      } else {
                        stageTimestamp = 'Upcoming';
                      }

                      return (
                        <li key={stage.key} className={`track-stage-item ${stageState}`}>
                          <div className="track-stage-marker" aria-hidden="true">
                            {isCompleted ? <Check size={16} /> : <StageIcon size={16} />}
                          </div>
                          <div className="track-stage-content">
                            <div className="track-stage-title">
                              {stage.title}
                              {isCurrent && <span className="track-stage-now">Current</span>}
                            </div>
                            <p className="track-stage-desc">{stage.description}</p>
                            <div className="track-stage-time tabular-nums">
                              {stageTimestamp}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}

              {/* Shipment Details & Items */}
              <div className="cart-layout" style={{ marginTop: '24px' }}>
                <div className="cart-items-list">
                  {(trackedOrder.items || []).map((item, idx) => {
                    const unitInr = convertUsdToInr(item.price);
                    const variantMedia = getProductVariantMedia(item, item.selectedColor);
                    return (
                      <article
                        key={`${item.id}-${item.selectedColor || idx}`}
                        className="cart-item-card"
                      >
                        <Link to={`/products/${item.id}`} className="cart-item-thumb">
                          <ProductImage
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
                          <h2 className="cart-item-title">
                            <Link to={`/products/${item.id}`}>{item.title}</Link>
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
                          <div className="cart-item-unit-price tabular-nums">
                            {formatInr(unitInr)} &times; {item.quantity}
                          </div>
                        </div>
                        <div className="cart-item-controls">
                          <div className="cart-item-total tabular-nums">
                            {formatInr(unitInr * item.quantity)}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                <aside className="summary-card">
                  <h2 className="summary-title">Delivery Details</h2>

                  <div className="track-address-block">
                    <MapPin size={16} aria-hidden="true" />
                    <div>
                      <strong>{trackedOrder.customer?.fullName}</strong>
                      <div>{trackedOrder.customer?.address}</div>
                      <div>
                        {trackedOrder.customer?.city}, {trackedOrder.customer?.state}{' '}
                        {trackedOrder.customer?.pincode}
                      </div>
                      <div style={{ marginTop: '4px', color: 'var(--text-muted)' }}>
                        {trackedOrder.customer?.phone}
                      </div>
                    </div>
                  </div>

                  <div className="summary-rows">
                    <div className="summary-row">
                      <span>Items</span>
                      <strong className="tabular-nums">{trackedOrder.totalItems}</strong>
                    </div>
                    <div className="summary-row">
                      <span>Payment</span>
                      <strong>{trackedOrder.paymentMethod}</strong>
                    </div>
                    <div className="summary-row">
                      <span>Subtotal</span>
                      <strong className="tabular-nums">
                        {formatInr(trackedOrder.subtotalInr)}
                      </strong>
                    </div>
                    <div className="summary-row">
                      <span>Delivery</span>
                      <strong>
                        {trackedOrder.deliveryChargeInr === 0
                          ? 'Free'
                          : formatInr(trackedOrder.deliveryChargeInr)}
                      </strong>
                    </div>
                  </div>

                  <div className="summary-total-row">
                    <span>Order Total</span>
                    <span className="tabular-nums">
                      {formatInr(trackedOrder.finalTotalInr)}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '14px' }}>
                    <Link
                      to={`/orders/${encodeURIComponent(trackedOrder.orderId)}`}
                      className="btn btn-primary btn-full"
                    >
                      <span>View Full Receipt</span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                    <Link to="/contact" className="btn btn-secondary btn-full">
                      Need Delivery Help?
                    </Link>
                  </div>
                </aside>
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
