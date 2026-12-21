import { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  Package,
  Users,
  MessageSquare,
  IndianRupee,
  RefreshCw,
  Search,
  X,
  ArrowRight,
  AlertCircle,
  Mail,
  MapPin,
  Download,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  ORDER_STATUS_OPTIONS,
  getAllOrdersAdmin,
  updateOrderStatusAdmin,
  getAllCustomersAdmin,
  getAllContactMessagesAdmin,
} from '../services/adminService';
import { formatOrderDate } from '../services/orderService';
import {
  formatInr,
  getAllProducts,
  getColorHex,
  getProductVariantMedia,
} from '../services/productService';
import { fetchAdminBusinessInsights } from '../services/aiService';
import { getOrderStatusMeta } from './Orders';
import ProductImage from '../components/ProductImage';
import AdminCatalogStudio from '../components/AdminCatalogStudio';

const FILTER_STATUSES = ['All', ...ORDER_STATUS_OPTIONS];

function getTimestampMillis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  const parsed = new Date(ts).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function escapeCsvCell(value) {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

function buildOrdersCsvContent(ordersList) {
  const headers = [
    'Order ID',
    'Order Date',
    'Status',
    'Payment Method',
    'Customer UID',
    'Customer Name',
    'Customer Email',
    'Phone',
    'Shipping Address',
    'City',
    'State',
    'Pincode',
    'Total Items',
    'Items Summary',
    'Subtotal (INR)',
    'Delivery Charge (INR)',
    'Final Total (INR)',
  ];

  const rows = ordersList.map((order) => {
    const itemsSummary = (order.items || [])
      .map(
        (item) =>
          `${item.title || 'Product'}${item.selectedColor ? ` [${item.selectedColor}]` : ''} (x${item.quantity || 1})`
      )
      .join('; ');

    return [
      order.orderId || '',
      formatOrderDate(order.createdAt),
      order.status || 'Pending',
      order.paymentMethod || '',
      order.userId || '',
      order.customer?.fullName || '',
      order.customer?.email || '',
      order.customer?.phone || '',
      order.customer?.address || '',
      order.customer?.city || '',
      order.customer?.state || '',
      order.customer?.pincode || '',
      Number(order.totalItems) || 0,
      itemsSummary,
      Number(order.subtotalInr) || 0,
      Number(order.deliveryChargeInr) || 0,
      Number(order.finalTotalInr) || 0,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return `\uFEFF${headers.map(escapeCsvCell).join(',')}\r\n${rows.join('\r\n')}`;
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // Orders filters
  const [statusFilter, setStatusFilter] = useState('All');
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedCustomerUid, setSelectedCustomerUid] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState('');

  // Customer & Message filters
  const [customerSearch, setCustomerSearch] = useState('');
  const [messageSearch, setMessageSearch] = useState('');

  // Admin AI Business Insights (read-only draft generated from live metrics)
  const [catalogSnapshot, setCatalogSnapshot] = useState([]);
  const [insightsDraft, setInsightsDraft] = useState(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState('');

  const loadDashboardData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');

    try {
      const [ordersData, customersData, messagesData, productsData] = await Promise.all([
        getAllOrdersAdmin(),
        getAllCustomersAdmin(),
        getAllContactMessagesAdmin(),
        getAllProducts().catch(() => []),
      ]);
      setOrders(ordersData);
      setCustomers(customersData);
      setMessages(messagesData);
      setCatalogSnapshot(Array.isArray(productsData) ? productsData : []);
    } catch (err) {
      console.error('Failed to load admin dashboard data:', err);
      setError(
        'Unable to load admin records from Firestore. Verify your admin sign-in and deployed rules.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData(false);
  }, [loadDashboardData]);

  // Aggregate customer profiles with order counts and total INR spent
  const customerSummaries = useMemo(() => {
    const map = new Map();

    customers.forEach((profile) => {
      if (!profile?.uid) return;
      map.set(profile.uid, {
        uid: profile.uid,
        fullName: profile.fullName || 'TARZOSPHERE AI Customer',
        email: profile.email || '',
        phone: profile.phone || '',
        city: profile.city || '',
        state: profile.state || '',
        createdAt: profile.createdAt || null,
        orderCount: 0,
        totalSpentInr: 0,
        lastOrderAt: null,
        lastOrderStatus: '',
      });
    });

    orders.forEach((order) => {
      const uid = order.userId;
      if (!uid) return;

      const existing = map.get(uid) || {
        uid,
        fullName: order.customer?.fullName || 'TARZOSPHERE AI Customer',
        email: order.customer?.email || '',
        phone: order.customer?.phone || '',
        city: order.customer?.city || '',
        state: order.customer?.state || '',
        createdAt: null,
        orderCount: 0,
        totalSpentInr: 0,
        lastOrderAt: null,
        lastOrderStatus: '',
      };

      existing.orderCount += 1;
      if (order.status !== 'Cancelled') {
        existing.totalSpentInr += Number(order.finalTotalInr) || 0;
      }

      if (!existing.phone && order.customer?.phone) {
        existing.phone = order.customer.phone;
      }
      if (!existing.city && order.customer?.city) {
        existing.city = order.customer.city;
        existing.state = order.customer?.state || '';
      }

      const orderMs = getTimestampMillis(order.createdAt);
      const lastMs = getTimestampMillis(existing.lastOrderAt);
      if (orderMs >= lastMs) {
        existing.lastOrderAt = order.createdAt || null;
        existing.lastOrderStatus = order.status || 'Pending';
      }

      map.set(uid, existing);
    });

    return Array.from(map.values()).sort(
      (a, b) =>
        b.orderCount - a.orderCount ||
        b.totalSpentInr - a.totalSpentInr ||
        a.fullName.localeCompare(b.fullName)
    );
  }, [customers, orders]);

  const kpis = useMemo(() => {
    const pendingCount = orders.filter((o) => o.status === 'Pending').length;
    const cancelledCount = orders.filter((o) => o.status === 'Cancelled').length;
    const grossRevenueInr = orders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + (Number(o.finalTotalInr) || 0), 0);
    const orderingCustomers = customerSummaries.filter((c) => c.orderCount > 0).length;

    return {
      totalOrders: orders.length,
      pendingCount,
      cancelledCount,
      grossRevenueInr,
      totalCustomers: customerSummaries.length,
      orderingCustomers,
      totalMessages: messages.length,
    };
  }, [orders, customerSummaries, messages]);

  const inventoryMetrics = useMemo(() => {
    const lowStockProducts = catalogSnapshot
      .filter((p) => {
        const sc = Number(p.stockCount ?? p.stock ?? 0);
        return sc > 0 && sc <= 10;
      })
      .sort((a, b) => Number(a.stockCount ?? a.stock ?? 0) - Number(b.stockCount ?? b.stock ?? 0))
      .slice(0, 10)
      .map((p) => ({
        id: String(p.id),
        title: String(p.title || ''),
        stockCount: Number(p.stockCount ?? p.stock ?? 0),
      }));

    const outOfStockCount = catalogSnapshot.filter(
      (p) => p.inStock === false || Number(p.stockCount ?? p.stock ?? 0) <= 0
    ).length;

    const catMap = new Map();
    catalogSnapshot.forEach((p) => {
      const cat = String(p.category || 'general');
      const cur = catMap.get(cat) || { category: cat, count: 0, totalPriceInr: 0 };
      cur.count += 1;
      cur.totalPriceInr += Number(p.priceInr ?? Math.round((Number(p.price) || 0) * 84));
      catMap.set(cat, cur);
    });
    const topCategories = Array.from(catMap.values())
      .map((c) => ({
        category: c.category,
        count: c.count,
        avgPriceInr: c.count > 0 ? Math.round(c.totalPriceInr / c.count) : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    return {
      totalProducts: catalogSnapshot.length,
      lowStockProducts,
      outOfStockCount,
      topCategories,
    };
  }, [catalogSnapshot]);

  const handleGenerateInsights = useCallback(async () => {
    setInsightsLoading(true);
    setInsightsError('');
    try {
      const result = await fetchAdminBusinessInsights({
        stats: {
          totalOrders: kpis.totalOrders,
          totalRevenueInr: kpis.grossRevenueInr,
          pendingOrders: kpis.pendingCount,
          cancelledOrders: kpis.cancelledCount,
          totalProducts: inventoryMetrics.totalProducts,
          outOfStockCount: inventoryMetrics.outOfStockCount,
        },
        lowStockProducts: inventoryMetrics.lowStockProducts,
        topCategories: inventoryMetrics.topCategories,
      });
      setInsightsDraft(result);
    } catch (err) {
      setInsightsError(err?.message || 'Unable to generate AI insights right now.');
    } finally {
      setInsightsLoading(false);
    }
  }, [kpis, inventoryMetrics]);

  const selectedCustomerSummary = useMemo(() => {
    if (!selectedCustomerUid) return null;
    return customerSummaries.find((c) => c.uid === selectedCustomerUid) || null;
  }, [customerSummaries, selectedCustomerUid]);

  const filteredOrders = useMemo(() => {
    const queryText = orderSearch.trim().toLowerCase();

    return orders.filter((order) => {
      if (selectedCustomerUid && order.userId !== selectedCustomerUid) {
        return false;
      }
      if (statusFilter !== 'All' && order.status !== statusFilter) {
        return false;
      }
      if (!queryText) return true;

      const haystack = [
        order.orderId,
        order.userId,
        order.customer?.fullName,
        order.customer?.email,
        order.customer?.phone,
        order.customer?.city,
        order.customer?.state,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(queryText);
    });
  }, [orders, selectedCustomerUid, statusFilter, orderSearch]);

  const filteredCustomers = useMemo(() => {
    const queryText = customerSearch.trim().toLowerCase();
    if (!queryText) return customerSummaries;

    return customerSummaries.filter((c) => {
      const haystack = [c.fullName, c.email, c.phone, c.city, c.state, c.uid]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(queryText);
    });
  }, [customerSummaries, customerSearch]);

  const filteredMessages = useMemo(() => {
    const queryText = messageSearch.trim().toLowerCase();
    if (!queryText) return messages;

    return messages.filter((msg) => {
      const haystack = [msg.name, msg.email, msg.subject, msg.message, msg.userId]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(queryText);
    });
  }, [messages, messageSearch]);

  const handleStatusChange = async (orderId, nextStatus) => {
    const targetOrder = orders.find((o) => o.orderId === orderId);
    if (!targetOrder || targetOrder.status === nextStatus) return;

    setUpdatingOrderId(orderId);
    try {
      await updateOrderStatusAdmin(orderId, nextStatus);
      setOrders((prev) =>
        prev.map((order) =>
          order.orderId === orderId ? { ...order, status: nextStatus } : order
        )
      );
      showToast(`Order ${orderId} updated to ${nextStatus}`, 'success');
    } catch (err) {
      console.error('Failed to update order status:', err);
      showToast(`Could not update order ${orderId}. Please try again.`, 'info');
    } finally {
      setUpdatingOrderId('');
    }
  };

  const handleInspectCustomerOrders = (uid) => {
    setSelectedCustomerUid(uid);
    setStatusFilter('All');
    setOrderSearch('');
    setActiveTab('orders');
  };

  const handleExportOrdersCsv = () => {
    if (orders.length === 0) {
      showToast('There are no orders to export yet.', 'info');
      return;
    }

    const csvContent = buildOrdersCsvContent(orders);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);

    const link = document.createElement('a');
    link.href = url;
    link.download = `shopease-orders-${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast(
      `Exported ${orders.length} ${orders.length === 1 ? 'order' : 'orders'} to CSV`,
      'success'
    );
  };

  return (
    <>
      <div className="page-header">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <span>Admin Dashboard</span>
          </nav>

          <div className="page-header-row">
            <div>
              <div className="admin-kicker">
                <ShieldCheck size={15} aria-hidden="true" />
                <span>Store Owner Console · {user?.email}</span>
              </div>
              <h1 className="page-title">Admin Dashboard</h1>
              <p className="page-subtitle">
                Manage customer orders, update fulfillment statuses, track customer order counts,
                and review contact messages.
              </p>
            </div>

            <div className="admin-header-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleExportOrdersCsv}
                disabled={loading || orders.length === 0}
              >
                <Download size={15} aria-hidden="true" />
                <span>Export Orders CSV</span>
              </button>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => loadDashboardData(true)}
                disabled={loading || refreshing}
              >
                <RefreshCw
                  size={15}
                  aria-hidden="true"
                  className={refreshing ? 'spin-icon' : ''}
                />
                <span>{refreshing ? 'Refreshing...' : 'Refresh Data'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <section className="section">
        <div className="container">
          {loading ? (
            <div className="admin-kpi-grid" aria-busy="true">
              {[1, 2, 3, 4].map((slot) => (
                <div key={slot} className="admin-kpi-card">
                  <div className="skeleton-box skeleton-line short" />
                  <div className="skeleton-box skeleton-line medium" style={{ marginTop: '12px' }} />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="state-box" role="alert">
              <div className="state-icon">
                <AlertCircle size={24} />
              </div>
              <h2 className="state-title">Unable to load Admin Dashboard</h2>
              <p className="state-message">{error}</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => loadDashboardData(false)}
              >
                <RefreshCw size={16} aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : (
            <>
              {/* Summary KPIs */}
              <div className="admin-kpi-grid">
                <div className="admin-kpi-card">
                  <div className="admin-kpi-head">
                    <span>Total Orders</span>
                    <Package size={18} aria-hidden="true" />
                  </div>
                  <div className="admin-kpi-value tabular-nums">{kpis.totalOrders}</div>
                  <div className="admin-kpi-sub tabular-nums">
                    {kpis.pendingCount} pending fulfillment
                  </div>
                </div>

                <div className="admin-kpi-card">
                  <div className="admin-kpi-head">
                    <span>Active Revenue</span>
                    <IndianRupee size={18} aria-hidden="true" />
                  </div>
                  <div className="admin-kpi-value tabular-nums">
                    {formatInr(kpis.grossRevenueInr)}
                  </div>
                  <div className="admin-kpi-sub tabular-nums">
                    Excludes {kpis.cancelledCount} cancelled
                  </div>
                </div>

                <div className="admin-kpi-card">
                  <div className="admin-kpi-head">
                    <span>Customers</span>
                    <Users size={18} aria-hidden="true" />
                  </div>
                  <div className="admin-kpi-value tabular-nums">{kpis.totalCustomers}</div>
                  <div className="admin-kpi-sub tabular-nums">
                    {kpis.orderingCustomers} with placed orders
                  </div>
                </div>

                <div className="admin-kpi-card">
                  <div className="admin-kpi-head">
                    <span>Contact Inbox</span>
                    <MessageSquare size={18} aria-hidden="true" />
                  </div>
                  <div className="admin-kpi-value tabular-nums">{kpis.totalMessages}</div>
                  <div className="admin-kpi-sub">Customer inquiries</div>
                </div>
              </div>

              {/* Admin AI Business Insights (human-reviewed draft only) */}
              <section className="admin-ai-insights-card" aria-label="AI Business Insights">
                <div className="admin-ai-insights-head">
                  <div>
                    <h2 style={{ margin: 0, fontSize: '16px', display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                      <Sparkles size={17} style={{ color: '#2874F0' }} aria-hidden="true" />
                      <span>AI Store Insights (Draft)</span>
                    </h2>
                    <p style={{ margin: '2px 0 0', fontSize: '12.5px', color: '#64748b' }}>
                      Generated strictly from live Firestore orders and catalog inventory. Review before acting.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleGenerateInsights}
                    disabled={insightsLoading}
                  >
                    <Sparkles size={14} aria-hidden="true" />
                    <span>{insightsLoading ? 'Analyzing...' : insightsDraft ? 'Refresh Draft' : 'Generate AI Insights'}</span>
                  </button>
                </div>

                <div className="admin-ai-insights-grid">
                  <div className="admin-ai-metric">
                    <small>Catalog Products</small>
                    <strong className="tabular-nums">{inventoryMetrics.totalProducts}</strong>
                  </div>
                  <div className="admin-ai-metric">
                    <small>Low Stock (≤10 left)</small>
                    <strong className="tabular-nums" style={{ color: inventoryMetrics.lowStockProducts.length > 0 ? '#b45309' : '#15803d' }}>
                      {inventoryMetrics.lowStockProducts.length}
                    </strong>
                  </div>
                  <div className="admin-ai-metric">
                    <small>Out of Stock</small>
                    <strong className="tabular-nums" style={{ color: inventoryMetrics.outOfStockCount > 0 ? '#b91c1c' : '#15803d' }}>
                      {inventoryMetrics.outOfStockCount}
                    </strong>
                  </div>
                </div>

                {insightsError && (
                  <div className="alert alert-error" style={{ marginBottom: 0 }}>
                    <AlertCircle size={15} aria-hidden="true" />
                    <span>{insightsError}</span>
                  </div>
                )}

                {insightsDraft && (
                  <div className="admin-ai-draft-box">
                    <p>{insightsDraft.summary}</p>
                    {Array.isArray(insightsDraft.recommendations) && insightsDraft.recommendations.length > 0 && (
                      <ul>
                        {insightsDraft.recommendations.map((rec, i) => (
                          <li key={i}>{rec}</li>
                        ))}
                      </ul>
                    )}
                    <small style={{ display: 'block', marginTop: '8px', color: '#64748b' }}>
                      Source: {insightsDraft.source === 'gemini_ai' ? 'Gemini AI (live metrics)' : 'Deterministic live metrics'}
                    </small>
                  </div>
                )}
              </section>

              {/* Section Switcher Tabs */}
              <div className="admin-tabs-bar" role="tablist" aria-label="Admin sections">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'orders'}
                  className={`category-tab ${activeTab === 'orders' ? 'active' : ''}`}
                  onClick={() => setActiveTab('orders')}
                >
                  Orders ({orders.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'customers'}
                  className={`category-tab ${activeTab === 'customers' ? 'active' : ''}`}
                  onClick={() => setActiveTab('customers')}
                >
                  Customers & Order Counts ({customerSummaries.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'messages'}
                  className={`category-tab ${activeTab === 'messages' ? 'active' : ''}`}
                  onClick={() => setActiveTab('messages')}
                >
                  Contact Messages ({messages.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'products'}
                  className={`category-tab ${activeTab === 'products' ? 'active' : ''}`}
                  onClick={() => setActiveTab('products')}
                >
                  Products & AI Studio
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'categories'}
                  className={`category-tab ${activeTab === 'categories' ? 'active' : ''}`}
                  onClick={() => setActiveTab('categories')}
                >
                  Categories
                </button>
              </div>

              {/* TAB 1: ALL CUSTOMER ORDERS */}
              {activeTab === 'orders' && (
                <div role="tabpanel" aria-label="Customer Orders">
                  {selectedCustomerSummary && (
                    <div className="admin-filter-banner">
                      <span>
                        Showing orders for{' '}
                        <strong>{selectedCustomerSummary.fullName}</strong> (
                        {selectedCustomerSummary.email || selectedCustomerSummary.uid})
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setSelectedCustomerUid('')}
                      >
                        <X size={14} aria-hidden="true" />
                        <span>Clear Customer Filter</span>
                      </button>
                    </div>
                  )}

                  <div className="admin-controls-row">
                    <div
                      className="category-tabs"
                      role="tablist"
                      aria-label="Filter orders by fulfillment status"
                    >
                      {FILTER_STATUSES.map((status) => (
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

                    <div className="admin-search-wrap">
                      <Search size={16} className="search-icon" aria-hidden="true" />
                      <input
                        type="search"
                        className="search-input"
                        value={orderSearch}
                        onChange={(e) => setOrderSearch(e.target.value)}
                        placeholder="Search order ID, name, email, city..."
                        aria-label="Search orders"
                      />
                      {orderSearch && (
                        <button
                          type="button"
                          className="search-clear-btn"
                          onClick={() => setOrderSearch('')}
                          aria-label="Clear order search"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  {filteredOrders.length === 0 ? (
                    <div className="state-box">
                      <div className="state-icon">
                        <Package size={24} />
                      </div>
                      <h2 className="state-title">No matching orders</h2>
                      <p className="state-message">
                        {orders.length === 0
                          ? 'No customer orders have been placed yet.'
                          : 'No orders match the current status or search filter.'}
                      </p>
                      {(statusFilter !== 'All' || orderSearch || selectedCustomerUid) && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            setStatusFilter('All');
                            setOrderSearch('');
                            setSelectedCustomerUid('');
                          }}
                        >
                          Reset Filters
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="orders-list">
                      {filteredOrders.map((order) => {
                        const statusMeta = getOrderStatusMeta(order.status);
                        const StatusIcon = statusMeta.icon;
                        const isUpdating = updatingOrderId === order.orderId;

                        return (
                          <article key={order.orderId} className="order-card">
                            <div className="admin-order-header">
                              <div>
                                <div className="order-receipt-label">Order Reference</div>
                                <Link
                                  to={`/orders/${encodeURIComponent(order.orderId)}`}
                                  className="order-ref-code"
                                >
                                  {order.orderId}
                                </Link>
                                <div className="admin-sub-meta tabular-nums">
                                  Placed {formatOrderDate(order.createdAt)}
                                </div>
                              </div>

                              <div>
                                <div className="order-receipt-label">Customer</div>
                                <div className="admin-customer-name">
                                  {order.customer?.fullName || 'Customer'}
                                </div>
                                <div className="admin-sub-meta">
                                  {order.customer?.email} · {order.customer?.phone}
                                </div>
                              </div>

                              <div>
                                <div className="order-receipt-label">Total</div>
                                <div className="order-total-amount tabular-nums">
                                  {formatInr(order.finalTotalInr)}
                                </div>
                                <div className="admin-sub-meta tabular-nums">
                                  {order.totalItems}{' '}
                                  {order.totalItems === 1 ? 'item' : 'items'} ·{' '}
                                  {order.paymentMethod}
                                </div>
                              </div>

                              <div className="admin-status-control">
                                <div className={`order-status-indicator ${statusMeta.className}`}>
                                  <StatusIcon size={15} aria-hidden="true" />
                                  <span>{statusMeta.label}</span>
                                </div>

                                <label
                                  htmlFor={`status-${order.orderId}`}
                                  className="admin-sr-only"
                                >
                                  Update status for order {order.orderId}
                                </label>
                                <select
                                  id={`status-${order.orderId}`}
                                  className="form-select admin-status-select"
                                  value={order.status}
                                  disabled={isUpdating}
                                  onChange={(e) =>
                                    handleStatusChange(order.orderId, e.target.value)
                                  }
                                >
                                  {ORDER_STATUS_OPTIONS.map((option) => (
                                    <option key={option} value={option}>
                                      {option}
                                    </option>
                                  ))}
                                </select>
                                {isUpdating && (
                                  <span className="admin-saving-note">Saving...</span>
                                )}
                              </div>
                            </div>

                            <div className="admin-address-strip">
                              <MapPin size={14} aria-hidden="true" />
                              <span>
                                Ship to: {order.customer?.address}, {order.customer?.city},{' '}
                                {order.customer?.state} {order.customer?.pincode}
                              </span>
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
                              <span className="admin-sub-meta tabular-nums">
                                Customer UID: {order.userId}
                              </span>
                              <Link
                                to={`/orders/${encodeURIComponent(order.orderId)}`}
                                className="btn btn-secondary btn-sm"
                              >
                                <span>View Receipt</span>
                                <ArrowRight size={15} aria-hidden="true" />
                              </Link>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: CUSTOMERS & ORDER COUNTS */}
              {activeTab === 'customers' && (
                <div role="tabpanel" aria-label="Customers and Order Counts">
                  <div className="admin-controls-row">
                    <div className="admin-sub-meta tabular-nums">
                      Showing {filteredCustomers.length} of {customerSummaries.length}{' '}
                      customers
                    </div>

                    <div className="admin-search-wrap">
                      <Search size={16} className="search-icon" aria-hidden="true" />
                      <input
                        type="search"
                        className="search-input"
                        value={customerSearch}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                        placeholder="Search customers by name, email, city..."
                        aria-label="Search customers"
                      />
                      {customerSearch && (
                        <button
                          type="button"
                          className="search-clear-btn"
                          onClick={() => setCustomerSearch('')}
                          aria-label="Clear customer search"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  {filteredCustomers.length === 0 ? (
                    <div className="state-box">
                      <div className="state-icon">
                        <Users size={24} />
                      </div>
                      <h2 className="state-title">No customers found</h2>
                      <p className="state-message">
                        Customer records appear automatically when users sign in or place an order.
                      </p>
                    </div>
                  ) : (
                    <div className="admin-table-card">
                      <table className="admin-table">
                        <thead>
                          <tr>
                            <th>Customer</th>
                            <th>Contact & Location</th>
                            <th>Orders Placed</th>
                            <th>Total Spent</th>
                            <th>Last Order</th>
                            <th aria-label="Actions" />
                          </tr>
                        </thead>
                        <tbody>
                          {filteredCustomers.map((customer) => (
                            <tr key={customer.uid}>
                              <td>
                                <div className="admin-customer-name">{customer.fullName}</div>
                                <div className="admin-sub-meta">{customer.email || '—'}</div>
                              </td>
                              <td>
                                <div className="admin-sub-meta">
                                  {customer.phone || 'No phone saved'}
                                </div>
                                <div className="admin-sub-meta">
                                  {customer.city
                                    ? `${customer.city}${customer.state ? `, ${customer.state}` : ''}`
                                    : 'No address saved'}
                                </div>
                              </td>
                              <td className="tabular-nums">
                                <strong>{customer.orderCount}</strong>{' '}
                                {customer.orderCount === 1 ? 'order' : 'orders'}
                              </td>
                              <td className="tabular-nums">
                                <strong>{formatInr(customer.totalSpentInr)}</strong>
                              </td>
                              <td className="tabular-nums">
                                {customer.lastOrderAt ? (
                                  <>
                                    <div>{formatOrderDate(customer.lastOrderAt)}</div>
                                    <div className="admin-sub-meta">
                                      {customer.lastOrderStatus}
                                    </div>
                                  </>
                                ) : (
                                  <span className="admin-sub-meta">No orders yet</span>
                                )}
                              </td>
                              <td style={{ textAlign: 'right' }}>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={customer.orderCount === 0}
                                  onClick={() => handleInspectCustomerOrders(customer.uid)}
                                >
                                  <span>View Orders</span>
                                  <ArrowRight size={14} aria-hidden="true" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: CONTACT MESSAGES */}
              {activeTab === 'messages' && (
                <div role="tabpanel" aria-label="Contact Messages">
                  <div className="admin-controls-row">
                    <div className="admin-sub-meta tabular-nums">
                      Showing {filteredMessages.length} of {messages.length} inquiries
                    </div>

                    <div className="admin-search-wrap">
                      <Search size={16} className="search-icon" aria-hidden="true" />
                      <input
                        type="search"
                        className="search-input"
                        value={messageSearch}
                        onChange={(e) => setMessageSearch(e.target.value)}
                        placeholder="Search by sender, email, subject..."
                        aria-label="Search contact messages"
                      />
                      {messageSearch && (
                        <button
                          type="button"
                          className="search-clear-btn"
                          onClick={() => setMessageSearch('')}
                          aria-label="Clear message search"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  {filteredMessages.length === 0 ? (
                    <div className="state-box">
                      <div className="state-icon">
                        <MessageSquare size={24} />
                      </div>
                      <h2 className="state-title">No contact messages</h2>
                      <p className="state-message">
                        {messages.length === 0
                          ? 'Inquiries submitted from the Contact Us page will appear here.'
                          : 'No messages matched your search query.'}
                      </p>
                    </div>
                  ) : (
                    <div className="orders-list">
                      {filteredMessages.map((msg) => (
                        <article key={msg.id} className="order-card">
                          <div className="admin-message-header">
                            <div>
                              <h2 className="admin-message-subject">{msg.subject}</h2>
                              <div className="admin-message-sender">
                                <span>
                                  <strong>{msg.name}</strong>
                                </span>
                                <a
                                  href={`mailto:${msg.email}?subject=${encodeURIComponent(
                                    `Re: ${msg.subject}`
                                  )}`}
                                  className="admin-email-link"
                                >
                                  <Mail size={14} aria-hidden="true" />
                                  <span>{msg.email}</span>
                                </a>
                              </div>
                            </div>

                            <div className="admin-message-meta">
                              <div className="tabular-nums">
                                {formatOrderDate(msg.createdAt)}
                              </div>
                              <div className="admin-sub-meta">
                                {msg.userId ? `Account: ${msg.userId}` : 'Guest visitor'}
                              </div>
                            </div>
                          </div>

                          <p className="admin-message-body">{msg.message}</p>

                          <div className="order-card-footer">
                            <span className="admin-sub-meta">Message ID: {msg.id}</span>
                            <a
                              href={`mailto:${msg.email}?subject=${encodeURIComponent(
                                `Re: ${msg.subject}`
                              )}`}
                              className="btn btn-secondary btn-sm"
                            >
                              <Mail size={14} aria-hidden="true" />
                              <span>Reply via Email</span>
                            </a>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: PRODUCTS, INVENTORY & AI DESCRIPTION GENERATOR */}
              {activeTab === 'products' && <AdminCatalogStudio mode="products" />}

              {/* TAB 5: CATEGORY MANAGEMENT */}
              {activeTab === 'categories' && <AdminCatalogStudio mode="categories" />}
            </>
          )}
        </div>
      </section>
    </>
  );
}
