import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Package,
  Clock,
  CheckCircle2,
  Truck,
  XCircle,
  ArrowRight,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  getUserOrders,
  subscribeToUserOrders,
  formatOrderDate,
} from '../services/orderService';
import { formatInr, getColorHex, getProductVariantMedia } from '../services/productService';
import { getPaymentStatusBadgeMeta } from '../services/paymentService';
import ProductImage from '../components/ProductImage';

const ORDER_STATUSES = ['All', 'Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'];

export function getOrderStatusMeta(status) {
  switch (status) {
    case 'Confirmed':
      return { icon: CheckCircle2, className: 'status-confirmed', label: 'Confirmed' };
    case 'Shipped':
      return { icon: Truck, className: 'status-shipped', label: 'Shipped' };
    case 'Delivered':
      return { icon: CheckCircle2, className: 'status-delivered', label: 'Delivered' };
    case 'Cancelled':
      return { icon: XCircle, className: 'status-cancelled', label: 'Cancelled' };
    case 'Pending':
    default:
      return { icon: Clock, className: 'status-pending', label: 'Pending' };
  }
}

export default function Orders() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOrders = async () => {
    if (!user?.uid) return;
    setLoading(true);
    setError('');
    try {
      const data = await getUserOrders(user.uid);
      setOrders(data);
    } catch (err) {
      setError('Unable to load your order history right now. Please try again.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user?.uid) return;
    setLoading(true);
    setError('');
    const unsubscribe = subscribeToUserOrders(
      user.uid,
      (data) => {
        setOrders(data);
        setLoading(false);
      },
      (err) => {
        console.error(err);
        setError('Unable to load your order history right now. Please try again.');
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'All') return orders;
    return orders.filter((order) => order.status === statusFilter);
  }, [orders, statusFilter]);

  return (
    <>
      <div className="page-header">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <span>My Orders</span>
          </nav>
          <div className="page-header-row">
            <div>
              <h1 className="page-title">My Orders</h1>
              <p className="page-subtitle">
                Track your order history, shipment status, and itemized receipts.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <Link to="/track-order" className="btn btn-primary btn-sm">
                <Truck size={15} aria-hidden="true" />
                <span>Track Order</span>
              </Link>
              <Link to="/products" className="btn btn-secondary btn-sm">
                Continue Shopping
              </Link>
            </div>
          </div>
        </div>
      </div>

      <section className="section">
        <div className="container">
          {!loading && !error && orders.length > 0 && (
            <div className="orders-filter-row">
              <div className="category-tabs" role="tablist" aria-label="Filter orders by status">
                {ORDER_STATUSES.map((status) => (
                  <button
                    key={status}
                    type="button"
                    role="tab"
                    aria-selected={statusFilter === status}
                    className={`category-tab ${statusFilter === status ? 'active' : ''}`}
                    onClick={() => setStatusFilter(status)}
                  >
                    {status}
                  </button>
                ))}
              </div>
              <span className="tabular-nums" style={{ fontSize: '14px', color: 'var(--text-muted)' }}>
                {filteredOrders.length} {filteredOrders.length === 1 ? 'order' : 'orders'}
              </span>
            </div>
          )}

          {loading ? (
            <div className="orders-list">
              {[1, 2, 3].map((item) => (
                <div key={item} className="order-card">
                  <div className="skeleton-box skeleton-line short" />
                  <div className="skeleton-box skeleton-line medium" style={{ marginTop: '12px' }} />
                  <div className="skeleton-box skeleton-line tall" style={{ marginTop: '16px' }} />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="state-box" role="alert">
              <div className="state-icon">
                <AlertCircle size={24} />
              </div>
              <h2 className="state-title">Could not load orders</h2>
              <p className="state-message">{error}</p>
              <button type="button" className="btn btn-primary" onClick={loadOrders}>
                <RefreshCw size={16} aria-hidden="true" />
                <span>Try Again</span>
              </button>
            </div>
          ) : orders.length === 0 ? (
            <div className="state-box">
              <div className="state-icon">
                <Package size={24} />
              </div>
              <h2 className="state-title">No orders placed yet</h2>
              <p className="state-message">
                Once you complete checkout, every order will appear here with real-time status
                and receipt details.
              </p>
              <Link to="/products" className="btn btn-primary">
                <span>Browse Products</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="state-box">
              <div className="state-icon">
                <Package size={24} />
              </div>
              <h2 className="state-title">No {statusFilter} orders</h2>
              <p className="state-message">
                You do not have any orders matching the "{statusFilter}" status filter.
              </p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setStatusFilter('All')}
              >
                Show All Orders
              </button>
            </div>
          ) : (
            <div className="orders-list">
              {filteredOrders.map((order) => {
                const statusMeta = getOrderStatusMeta(order.status);
                const StatusIcon = statusMeta.icon;

                return (
                  <article key={order.orderId} className="order-card">
                    <div className="order-card-header">
                      <div>
                        <div className="order-receipt-label">Order Reference</div>
                        <div className="order-ref-code">{order.orderId}</div>
                      </div>

                      <div>
                        <div className="order-receipt-label">Placed On</div>
                        <div className="tabular-nums" style={{ fontSize: '14px', fontWeight: 500 }}>
                          {formatOrderDate(order.createdAt)}
                        </div>
                      </div>

                      <div>
                        <div className="order-receipt-label">Order Total</div>
                        <div className="order-total-amount tabular-nums">
                          {formatInr(order.finalTotalInr)}
                        </div>
                      </div>

                      <div className={`order-status-indicator ${statusMeta.className}`}>
                        <StatusIcon size={15} aria-hidden="true" />
                        <span>{statusMeta.label}</span>
                      </div>
                    </div>

                    <div className="order-card-items">
                      {(order.items || []).slice(0, 3).map((item, idx) => {
                        const variantMedia = getProductVariantMedia(item, item.selectedColor);
                        return (
                          <div key={`${item.id}-${item.selectedColor || idx}`} className="order-item-mini">
                            <div className="checkout-mini-thumb">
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
                            </div>
                            <div className="checkout-mini-meta">
                              <div className="checkout-mini-title">{item.title}</div>
                              <div className="checkout-mini-qty tabular-nums">
                                Qty: {item.quantity}
                                {item.selectedColor ? ` · ${item.selectedColor}` : ''}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      {(order.items || []).length > 3 && (
                        <span className="order-more-count">
                          +{order.items.length - 3} more items
                        </span>
                      )}
                    </div>

                    <div className="order-card-footer">
                      <span
                        className="tabular-nums"
                        style={{
                          fontSize: '13px',
                          color: 'var(--text-muted)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '8px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <span>
                          {order.totalItems} {order.totalItems === 1 ? 'item' : 'items'} ·{' '}
                          {order.paymentMethod}
                        </span>
                        {(() => {
                          const payBadge = getPaymentStatusBadgeMeta(order.paymentStatus);
                          return payBadge ? (
                            <span className={`pay-status-tag ${payBadge.className}`}>
                              {payBadge.label}
                            </span>
                          ) : null;
                        })()}
                      </span>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <Link
                          to={`/track-order/${encodeURIComponent(order.orderId)}`}
                          className="btn btn-primary btn-sm"
                        >
                          <Truck size={14} aria-hidden="true" />
                          <span>Track Live</span>
                        </Link>
                        <Link
                          to={`/orders/${encodeURIComponent(order.orderId)}`}
                          className="btn btn-secondary btn-sm"
                        >
                          <span>View Receipt</span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </Link>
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
