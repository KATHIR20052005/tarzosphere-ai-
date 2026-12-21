import { useState, useRef, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Sparkles,
  X,
  Minus,
  Send,
  Trash2,
  RotateCcw,
  ShoppingCart,
  Check,
  ExternalLink,
  Heart,
  Scale,
  Camera,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  ChevronDown,
  ChevronUp,
  Search,
  Package,
  ShieldCheck,
  Headphones,
  Zap,
  AlertCircle,
  CheckCircle2,
  LogIn,
} from 'lucide-react';
import {
  sendAiChatMessage,
  sendAiImageSearchRequest,
} from '../services/aiService';
import { fetchCustomProducts } from '../services/catalogDbService';
import {
  formatInr,
  getProductVariantMedia,
  getProductSizes,
  getProductById,
} from '../services/productService';
import {
  getUserOrders,
  formatOrderDate,
  getEstimatedDeliveryText,
} from '../services/orderService';
import { submitContactMessage } from '../services/contactService';
import { RETURN_WINDOW_DAYS } from '../config/deliveryConfig';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import ProductImage from './ProductImage';

const JR_WELCOME_MESSAGE =
  "Hi! I'm JR, your personal shopping assistant at TarzoSphere. I can help you discover products, compare prices, find deals and manage your orders. What are you looking for today?";

const JR_WELCOME_SUGGESTIONS = [
  'Find me a product',
  "Today's best deals",
  'Shop by budget',
  'Compare products',
  'Track my order',
  'Returns and refunds',
  'Gift suggestions',
  'Contact support',
];

const BUDGET_OPTIONS = [
  'Under ₹1,000',
  'Under ₹5,000',
  'Under ₹15,000',
  'Under ₹25,000',
  'Under ₹50,000',
  'Under ₹1.5 lakh',
];

const GIFT_OPTIONS = [
  'Gift under ₹1,000',
  'Gift under ₹5,000',
  'Perfume gift',
  'Watch gift',
  'Tech gift under ₹15,000',
];

const REFUND_REASONS = [
  'Damaged item',
  'Wrong item',
  'Missing item',
  'Changed mind',
  'Payment issue',
];

const CANCEL_REASONS = [
  'Ordered by mistake',
  'Found a better price',
  'Delivery taking too long',
  'Changed shipping address',
  'Changed mind',
];

const VOICE_LANGS = [
  { code: 'en-IN', label: 'EN' },
  { code: 'ta-IN', label: 'தமிழ்' },
  { code: 'hi-IN', label: 'हिंदी' },
];

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_SIZE_BYTES = 4 * 1024 * 1024;
const MAX_COMPARE_ITEMS = 4;

function createWelcomeMessage() {
  return {
    id: 'welcome',
    role: 'assistant',
    content: JR_WELCOME_MESSAGE,
    recommendedProducts: [],
    cardReasons: {},
    followUpSuggestions: JR_WELCOME_SUGGESTIONS,
    timestamp: Date.now(),
  };
}

function getSessionKey(uid) {
  return `tarzo_jr_session_${uid || 'guest'}`;
}

function loadSession(uid) {
  try {
    const raw = window.sessionStorage.getItem(getSessionKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.messages)) return null;
    return {
      messages: parsed.messages.length > 0 ? parsed.messages.slice(-40) : [createWelcomeMessage()],
      conversationContext:
        parsed.conversationContext && typeof parsed.conversationContext === 'object'
          ? parsed.conversationContext
          : {},
      personalizationEnabled:
        typeof parsed.personalizationEnabled === 'boolean'
          ? parsed.personalizationEnabled
          : true,
    };
  } catch {
    return null;
  }
}

function saveSession(uid, { messages, conversationContext, personalizationEnabled }) {
  try {
    // Strip transient image preview URLs before persisting to sessionStorage
    const sanitizedMessages = messages.slice(-40).map((m) => {
      if (!m.imagePreviewUrl) return m;
      const copy = { ...m };
      delete copy.imagePreviewUrl;
      copy.hadImageUpload = true;
      return copy;
    });
    window.sessionStorage.setItem(
      getSessionKey(uid),
      JSON.stringify({
        messages: sanitizedMessages,
        conversationContext,
        personalizationEnabled,
      })
    );
  } catch {
    // Ignore storage quota errors safely
  }
}

function getUsdPrice(product) {
  if (typeof product.priceUsd === 'number' && product.priceUsd > 0) {
    return product.priceUsd;
  }
  if (typeof product.price === 'number' && product.price > 0) {
    return product.price;
  }
  return Number(product.priceInr || 0) / 84;
}

function buildLocalComparisonRows(products = []) {
  return products.slice(0, MAX_COMPARE_ITEMS).map((p) => {
    const inStock = p.inStock !== false && Number(p.stockCount ?? 1) > 0;
    const ratingVal = Number(p.rating?.rate ?? p.rating ?? 0);
    const reviewCount = Number(p.rating?.count ?? 0);
    const discountPct = Number(p.discountPercentage || 0);
    const originalPriceInr =
      p.originalPriceInr && Number(p.originalPriceInr) > Number(p.priceInr)
        ? Math.round(Number(p.originalPriceInr))
        : discountPct > 0 && Number(p.priceInr) > 0
          ? Math.round(Number(p.priceInr) / (1 - discountPct / 100))
          : null;

    const pros = [];
    if (ratingVal >= 4.2) pros.push(`High rating (${ratingVal.toFixed(1)}★)`);
    if (discountPct >= 10) pros.push(`${Math.round(discountPct)}% off`);
    if (inStock) pros.push(`${p.stockCount ?? 'Available'} in stock`);
    if (pros.length === 0) pros.push('Live store catalog item');

    const limitation = !inStock
      ? 'Currently out of stock'
      : ratingVal > 0 && ratingVal < 3.8
        ? `Moderate rating (${ratingVal.toFixed(1)}★)`
        : Number(p.stockCount ?? 99) <= 5
          ? `Low stock (${p.stockCount} left)`
          : 'Standard catalog warranty';

    return {
      id: String(p.id),
      title: p.title,
      brand: p.brand || '—',
      category: p.category || 'general',
      image: p.image || p.thumbnail || '',
      priceInr: Math.round(Number(p.priceInr || 0)),
      originalPriceInr,
      discountPercentage: Math.round(discountPct),
      rating: ratingVal,
      reviewCount,
      inStock,
      stockCount: Number(p.stockCount ?? 0),
      warranty: p.warrantyInformation || 'Standard store warranty',
      delivery: p.shippingInformation || 'Ships in 3–5 business days',
      returnPolicy: p.returnPolicy || `${RETURN_WINDOW_DAYS}-day return policy`,
      pros: pros.join(', '),
      limitation,
    };
  });
}

function getDaysSinceOrder(order) {
  const raw = order?.createdAt;
  if (!raw) return 0;
  const dateObj =
    typeof raw?.toDate === 'function'
      ? raw.toDate()
      : raw?.seconds
        ? new Date(raw.seconds * 1000)
        : new Date(raw);
  if (Number.isNaN(dateObj.getTime())) return 0;
  return Math.max(0, Math.floor((Date.now() - dateObj.getTime()) / (1000 * 60 * 60 * 24)));
}

function ComparisonTableCard({
  rows,
  onCloseParent,
  onAddToCart,
  isInCart,
}) {
  const [expanded, setExpanded] = useState(true);
  if (!Array.isArray(rows) || rows.length < 2) return null;

  const lowestPrice = Math.min(...rows.map((r) => Number(r.priceInr || Infinity)));
  const highestRating = Math.max(...rows.map((r) => Number(r.rating || 0)));

  return (
    <div className="jr-compare-card">
      <div className="jr-compare-head">
        <div className="jr-compare-title">
          <Scale size={14} aria-hidden="true" />
          <span>Product Comparison ({rows.length})</span>
        </div>
        <button
          type="button"
          className="jr-link-toggle"
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? (
            <>
              <span>Collapse</span>
              <ChevronUp size={13} aria-hidden="true" />
            </>
          ) : (
            <>
              <span>Expand</span>
              <ChevronDown size={13} aria-hidden="true" />
            </>
          )}
        </button>
      </div>

      {expanded && (
        <div className="jr-compare-scroll">
          <table className="jr-compare-table">
            <thead>
              <tr>
                <th>Spec</th>
                {rows.map((row) => (
                  <th key={row.id}>
                    <div className="jr-compare-col-head">
                      <div className="jr-compare-thumb">
                        <ProductImage src={row.image} alt={row.title} />
                      </div>
                      <Link
                        to={`/products/${row.id}`}
                        onClick={onCloseParent}
                        className="jr-compare-prod-name"
                      >
                        {row.title}
                      </Link>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="jr-spec-label">Brand</td>
                {rows.map((row) => (
                  <td key={row.id}>{row.brand || '—'}</td>
                ))}
              </tr>
              <tr>
                <td className="jr-spec-label">Price</td>
                {rows.map((row) => (
                  <td
                    key={row.id}
                    className={`tabular-nums ${Number(row.priceInr) === lowestPrice ? 'jr-best-cell' : ''}`}
                  >
                    <strong>{formatInr(row.priceInr)}</strong>
                    {row.originalPriceInr && row.originalPriceInr > row.priceInr && (
                      <div className="jr-compare-sub-strike">
                        {formatInr(row.originalPriceInr)}
                      </div>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="jr-spec-label">Discount</td>
                {rows.map((row) => (
                  <td key={row.id} className={row.discountPercentage > 0 ? 'jr-discount-cell' : ''}>
                    {row.discountPercentage > 0 ? `${Math.round(row.discountPercentage)}% off` : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="jr-spec-label">Rating</td>
                {rows.map((row) => (
                  <td
                    key={row.id}
                    className={`tabular-nums ${Number(row.rating) === highestRating && highestRating > 0 ? 'jr-best-cell' : ''}`}
                  >
                    ★ {Number(row.rating || 0).toFixed(1)}
                    {row.reviewCount ? ` (${row.reviewCount})` : ''}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="jr-spec-label">Stock</td>
                {rows.map((row) => (
                  <td key={row.id} className={row.inStock ? 'jr-stock-ok' : 'jr-stock-out'}>
                    {row.inStock ? `${row.stockCount || ''} in stock`.trim() : 'Out of stock'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="jr-spec-label">Warranty</td>
                {rows.map((row) => (
                  <td key={row.id}>{row.warranty || 'Standard'}</td>
                ))}
              </tr>
              <tr>
                <td className="jr-spec-label">Delivery</td>
                {rows.map((row) => (
                  <td key={row.id}>{row.delivery || '3–5 business days'}</td>
                ))}
              </tr>
              <tr>
                <td className="jr-spec-label">Returns</td>
                {rows.map((row) => (
                  <td key={row.id}>{row.returnPolicy || `${RETURN_WINDOW_DAYS}-day policy`}</td>
                ))}
              </tr>
              <tr>
                <td className="jr-spec-label">Pros</td>
                {rows.map((row) => (
                  <td key={row.id}>{row.pros}</td>
                ))}
              </tr>
              <tr>
                <td className="jr-spec-label">Note</td>
                {rows.map((row) => (
                  <td key={row.id}>{row.limitation}</td>
                ))}
              </tr>
              <tr>
                <td className="jr-spec-label">Action</td>
                {rows.map((row) => {
                  const inCart = isInCart(Number(row.id));
                  return (
                    <td key={row.id}>
                      <div className="jr-compare-actions">
                        <Link
                          to={`/products/${row.id}`}
                          className="ai-rec-btn secondary"
                          onClick={onCloseParent}
                        >
                          View
                        </Link>
                        <button
                          type="button"
                          className={`ai-rec-btn primary ${inCart ? 'added' : ''}`}
                          disabled={!row.inStock}
                          onClick={() => onAddToCart(row)}
                        >
                          {inCart ? 'In Cart' : 'Add'}
                        </button>
                      </div>
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function OrderWorkflowCard({ workflowType, user, onCloseParent }) {
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [reason, setReason] = useState(
    workflowType === 'cancel_flow'
      ? CANCEL_REASONS[0]
      : workflowType === 'payment_support_flow'
        ? 'Payment issue'
        : REFUND_REASONS[0]
  );
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ticketId, setTicketId] = useState('');
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    setLoadingOrders(true);
    setLoadError('');
    getUserOrders(user.uid)
      .then((list) => {
        if (!active) return;
        const safeList = Array.isArray(list) ? list : [];
        setOrders(safeList);
        if (safeList.length > 0) {
          setSelectedOrderId(safeList[0].orderId);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err?.message || 'Could not load your orders right now.');
      })
      .finally(() => {
        if (active) setLoadingOrders(false);
      });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  if (!user) {
    return (
      <div className="jr-workflow-card">
        <div className="jr-workflow-head">
          <Package size={15} aria-hidden="true" />
          <span>
            {workflowType === 'refund_flow'
              ? 'Returns & Refunds'
              : workflowType === 'cancel_flow'
                ? 'Cancel an Order'
                : workflowType === 'payment_support_flow'
                  ? 'Payment Support'
                  : 'Track Your Orders'}
          </span>
        </div>
        <p className="jr-workflow-copy">
          Please sign in to view your real TarzoSphere orders, check eligibility, and submit requests securely.
        </p>
        <div className="jr-workflow-btn-row">
          <Link to="/login" className="ai-rec-btn primary" onClick={onCloseParent}>
            <LogIn size={13} aria-hidden="true" />
            <span>Sign In</span>
          </Link>
          <Link to="/contact" className="ai-rec-btn secondary" onClick={onCloseParent}>
            <span>Contact Support</span>
          </Link>
        </div>
      </div>
    );
  }

  const selectedOrder = orders.find((o) => o.orderId === selectedOrderId) || null;
  const daysOld = selectedOrder ? getDaysSinceOrder(selectedOrder) : 0;
  const isRefundEligible =
    selectedOrder &&
    selectedOrder.status !== 'Cancelled' &&
    daysOld <= RETURN_WINDOW_DAYS;
  const isCancelEligible =
    selectedOrder &&
    (selectedOrder.status === 'Pending' || selectedOrder.status === 'Confirmed');

  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    if (!selectedOrder || submitting) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const requestLabel =
        workflowType === 'cancel_flow'
          ? 'Cancellation Request'
          : workflowType === 'payment_support_flow'
            ? 'Payment Support'
            : 'Return / Refund Request';

      const id = await submitContactMessage({
        name: user.displayName || selectedOrder.customer?.fullName || 'Customer',
        email: user.email || selectedOrder.customer?.email || '',
        subject: `[JR] ${requestLabel} — ${selectedOrder.orderId}`.slice(0, 150),
        message: [
          `Request Type: ${requestLabel}`,
          `Order ID: ${selectedOrder.orderId}`,
          `Order Status: ${selectedOrder.status} | Payment: ${selectedOrder.paymentStatus || 'PENDING'} (${selectedOrder.paymentMethod || 'N/A'})`,
          `Total Amount: ₹${Math.round(Number(selectedOrder.finalTotalInr || 0)).toLocaleString('en-IN')}`,
          `Reason: ${reason}`,
          note.trim() ? `Customer Note: ${note.trim()}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
        userId: user.uid,
      });
      setTicketId(id);
    } catch (err) {
      setSubmitError(err?.message || 'Unable to submit request right now.');
    } finally {
      setSubmitting(false);
    }
  };

  if (ticketId) {
    return (
      <div className="jr-workflow-card jr-workflow-success">
        <div className="jr-workflow-head">
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>Request Submitted</span>
        </div>
        <p className="jr-workflow-copy">
          Your request for order <strong>{selectedOrderId}</strong> has been logged with our support team.
        </p>
        <div className="jr-ticket-ref">
          Reference ID: <strong>{ticketId}</strong>
        </div>
        <div className="jr-workflow-btn-row">
          <Link to="/orders" className="ai-rec-btn secondary" onClick={onCloseParent}>
            <span>View My Orders</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="jr-workflow-card">
      <div className="jr-workflow-head">
        <Package size={15} aria-hidden="true" />
        <span>
          {workflowType === 'refund_flow'
            ? `Return / Refund (${RETURN_WINDOW_DAYS}-day window)`
            : workflowType === 'cancel_flow'
              ? 'Order Cancellation Request'
              : workflowType === 'payment_support_flow'
                ? 'Payment Issue Assistance'
                : 'Your Recent Orders'}
        </span>
      </div>

      {loadingOrders && <p className="jr-workflow-copy">Loading your orders...</p>}
      {loadError && <p className="jr-workflow-err">{loadError}</p>}

      {!loadingOrders && !loadError && orders.length === 0 && (
        <>
          <p className="jr-workflow-copy">You haven&apos;t placed any orders on this account yet.</p>
          <div className="jr-workflow-btn-row">
            <Link to="/products" className="ai-rec-btn primary" onClick={onCloseParent}>
              Browse Products
            </Link>
          </div>
        </>
      )}

      {!loadingOrders && orders.length > 0 && (
        <>
          <div className="jr-order-list" role="radiogroup" aria-label="Select an order">
            {orders.slice(0, 6).map((order) => {
              const selected = order.orderId === selectedOrderId;
              return (
                <button
                  key={order.orderId}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`jr-order-item ${selected ? 'active' : ''}`}
                  onClick={() => setSelectedOrderId(order.orderId)}
                >
                  <div className="jr-order-item-top">
                    <strong>{order.orderId}</strong>
                    <span className={`jr-status-tag ${String(order.status || '').toLowerCase()}`}>
                      {order.status}
                    </span>
                  </div>
                  <div className="jr-order-item-meta tabular-nums">
                    {formatInr(order.finalTotalInr)} · {order.totalItems || order.items?.length || 1} item(s) ·{' '}
                    {formatOrderDate(order.createdAt)}
                  </div>
                </button>
              );
            })}
          </div>

          {workflowType === 'track_order_flow' && selectedOrder && (
            <div className="jr-track-summary">
              <div>
                <strong>Status:</strong> {selectedOrder.status} ({selectedOrder.paymentStatus || 'PENDING'})
              </div>
              <div>
                <strong>ETA:</strong> {getEstimatedDeliveryText(selectedOrder)}
              </div>
              <div className="jr-workflow-btn-row">
                <Link
                  to={`/track-order?id=${encodeURIComponent(selectedOrder.orderId)}`}
                  className="ai-rec-btn primary"
                  onClick={onCloseParent}
                >
                  <span>Live Tracking</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}

          {workflowType !== 'track_order_flow' && selectedOrder && (
            <form className="jr-workflow-form" onSubmit={handleSubmitRequest}>
              {workflowType === 'refund_flow' && (
                <div className={`jr-eligibility ${isRefundEligible ? 'ok' : 'warn'}`}>
                  {isRefundEligible
                    ? `Eligible under ${RETURN_WINDOW_DAYS}-day return window (Day ${daysOld}).`
                    : selectedOrder.status === 'Cancelled'
                      ? 'This order is already cancelled.'
                      : `Ordered ${daysOld} days ago — outside standard ${RETURN_WINDOW_DAYS}-day window. Support will review manually.`}
                </div>
              )}

              {workflowType === 'cancel_flow' && (
                <div className={`jr-eligibility ${isCancelEligible ? 'ok' : 'warn'}`}>
                  {isCancelEligible
                    ? 'Order has not shipped yet — eligible to request cancellation.'
                    : `Order is currently "${selectedOrder.status}". You can still send a support request.`}
                </div>
              )}

              <label className="jr-field-label">
                <span>Reason</span>
                <select
                  className="jr-field-control"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                >
                  {(workflowType === 'cancel_flow' ? CANCEL_REASONS : REFUND_REASONS).map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>

              <label className="jr-field-label">
                <span>Details (optional)</span>
                <textarea
                  className="jr-field-control"
                  rows={2}
                  maxLength={600}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Share any helpful details about your order..."
                />
              </label>

              {submitError && <div className="jr-workflow-err">{submitError}</div>}

              <button
                type="submit"
                className="ai-rec-btn primary"
                disabled={submitting}
              >
                {submitting ? 'Submitting...' : 'Confirm & Submit Request'}
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}

function SupportTicketCard({ user }) {
  const [name, setName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [subject, setSubject] = useState('Shopping Assistance Request');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ticketId, setTicketId] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) {
      setError('Please complete your name, email, and message.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const id = await submitContactMessage({
        name: name.trim(),
        email: email.trim(),
        subject: `[JR Support] ${subject.trim() || 'Customer Inquiry'}`.slice(0, 150),
        message: message.trim(),
        userId: user?.uid || null,
      });
      setTicketId(id);
    } catch (err) {
      setError(err?.message || 'Unable to send support ticket right now.');
    } finally {
      setSubmitting(false);
    }
  };

  if (ticketId) {
    return (
      <div className="jr-workflow-card jr-workflow-success">
        <div className="jr-workflow-head">
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>Support Ticket Created</span>
        </div>
        <p className="jr-workflow-copy">
          Our care team received your message and will reply to <strong>{email}</strong>.
        </p>
        <div className="jr-ticket-ref">
          Reference ID: <strong>{ticketId}</strong>
        </div>
      </div>
    );
  }

  return (
    <form className="jr-workflow-card jr-workflow-form" onSubmit={handleSubmit}>
      <div className="jr-workflow-head">
        <Headphones size={15} aria-hidden="true" />
        <span>Contact Support</span>
      </div>
      <input
        type="text"
        className="jr-field-control"
        placeholder="Your name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={100}
        required
      />
      <input
        type="email"
        className="jr-field-control"
        placeholder="Your email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        maxLength={150}
        required
      />
      <input
        type="text"
        className="jr-field-control"
        placeholder="Subject (e.g., Order issue, warranty)"
        value={subject}
        onChange={(e) => setSubject(e.target.value)}
        maxLength={120}
      />
      <textarea
        className="jr-field-control"
        rows={3}
        placeholder="How can our support team help?"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        maxLength={1500}
        required
      />
      {error && <div className="jr-workflow-err">{error}</div>}
      <button type="submit" className="ai-rec-btn primary" disabled={submitting}>
        {submitting ? 'Sending...' : 'Submit Support Ticket'}
      </button>
    </form>
  );
}

export default function AiChatWidget() {
  const navigate = useNavigate();
  const { addToCart, isInCart } = useCart();
  const { isInWishlist, toggleWishlist, addToWishlist, removeFromWishlist } = useWishlist();
  const { user } = useAuth();
  const { showToast } = useToast();

  const uid = user?.uid || 'guest';

  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [messages, setMessages] = useState(() => loadSession(uid)?.messages || [createWelcomeMessage()]);
  const [conversationContext, setConversationContext] = useState(
    () => loadSession(uid)?.conversationContext || {}
  );
  const [personalizationEnabled, setPersonalizationEnabled] = useState(
    () => loadSession(uid)?.personalizationEnabled ?? true
  );
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedCardSizes, setSelectedCardSizes] = useState({});
  const [sizePromptIds, setSizePromptIds] = useState({});
  const [compareMap, setCompareMap] = useState({});
  const [pendingImage, setPendingImage] = useState(null);
  const [imageError, setImageError] = useState('');
  const [voiceLang, setVoiceLang] = useState('en-IN');
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [readAloud, setReadAloud] = useState(false);

  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);
  const recognitionRef = useRef(null);
  const prevUidRef = useRef(uid);

  // Check browser speech recognition support
  useEffect(() => {
    const supported =
      typeof window !== 'undefined' &&
      Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
    setVoiceSupported(supported);
  }, []);

  // Switch isolated session storage when user logs in/out
  useEffect(() => {
    if (prevUidRef.current === uid) return;
    prevUidRef.current = uid;
    const saved = loadSession(uid);
    setMessages(saved?.messages || [createWelcomeMessage()]);
    setConversationContext(saved?.conversationContext || {});
    setPersonalizationEnabled(saved?.personalizationEnabled ?? true);
    setCompareMap({});
  }, [uid]);

  // Save conversation to sessionStorage scoped by user/guest
  useEffect(() => {
    saveSession(uid, {
      messages,
      conversationContext,
      personalizationEnabled,
    });
  }, [uid, messages, conversationContext, personalizationEnabled]);

  // Lock body scroll on mobile when chat panel is open and expanded
  useEffect(() => {
    if (!open || minimized) return undefined;
    const mq = window.matchMedia('(max-width: 640px)');
    const apply = () => {
      document.body.style.overflow = mq.matches ? 'hidden' : '';
    };
    apply();
    mq.addEventListener?.('change', apply);
    return () => {
      document.body.style.overflow = '';
      mq.removeEventListener?.('change', apply);
    };
  }, [open, minimized]);

  // Scroll smoothly on new messages
  useEffect(() => {
    if (open && !minimized) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, minimized, loading]);

  // Cleanup speech recognition & synthesis on close/unmount
  useEffect(() => {
    return () => {
      recognitionRef.current?.stop?.();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakReply = useCallback(
    (text) => {
      if (!readAloud || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(String(text || '').slice(0, 400));
        utter.lang = voiceLang;
        utter.rate = 1;
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore TTS failures silently
      }
    },
    [readAloud, voiceLang]
  );

  const handleAddToCart = useCallback(
    (product, sizeOptions = []) => {
      const inStock = product.inStock !== false && Number(product.stockCount ?? 1) > 0;
      if (!inStock) {
        showToast('This item is currently out of stock.', 'info');
        return false;
      }
      const selectedSize =
        selectedCardSizes[product.id] || product.requestedSize || '';
      if (sizeOptions.length > 0 && !selectedSize) {
        setSizePromptIds((prev) => ({ ...prev, [product.id]: true }));
        return false;
      }
      setSizePromptIds((prev) => ({ ...prev, [product.id]: false }));
      addToCart(
        {
          id: product.id,
          title: product.title,
          price: getUsdPrice(product),
          image: product.image,
          category: product.category,
          rating: product.rating,
        },
        1,
        '',
        selectedSize
      );
      return true;
    },
    [addToCart, selectedCardSizes, showToast]
  );

  const handleBuyNow = useCallback(
    (product, sizeOptions = []) => {
      const added = handleAddToCart(product, sizeOptions);
      if (added) {
        setOpen(false);
        navigate('/checkout');
      }
    },
    [handleAddToCart, navigate]
  );

  const executeClientAction = useCallback(
    async (action, returnedProducts = []) => {
      if (!action || typeof action !== 'object') return;
      const findProduct = async (id) => {
        const hit = returnedProducts.find((p) => String(p.id) === String(id));
        if (hit) return hit;
        if (!id) return null;
        return getProductById(id).catch(() => null);
      };

      switch (action.type) {
        case 'ADD_TO_CART': {
          const prod = await findProduct(action.productId);
          if (prod) {
            const sizes = Array.isArray(prod.sizes) ? prod.sizes : getProductSizes(prod);
            handleAddToCart(prod, sizes);
          }
          break;
        }
        case 'ADD_TO_WISHLIST': {
          const prod = await findProduct(action.productId);
          if (prod) {
            addToWishlist({
              id: prod.id,
              title: prod.title,
              price: getUsdPrice(prod),
              image: prod.image,
              category: prod.category,
              rating: prod.rating,
            });
          }
          break;
        }
        case 'REMOVE_FROM_WISHLIST': {
          if (action.productId) removeFromWishlist(Number(action.productId));
          break;
        }
        case 'BUY_NOW': {
          const prod = await findProduct(action.productId);
          if (prod) {
            const sizes = Array.isArray(prod.sizes) ? prod.sizes : getProductSizes(prod);
            handleBuyNow(prod, sizes);
          }
          break;
        }
        case 'SHOW_CART':
          setOpen(false);
          navigate('/cart');
          break;
        case 'OPEN_CHECKOUT':
          setOpen(false);
          navigate('/checkout');
          break;
        case 'NAVIGATE':
          if (action.to && action.to.startsWith('/')) {
            setOpen(false);
            navigate(action.to);
          }
          break;
        case 'OPEN_COMPARE': {
          if (Array.isArray(action.productIds) && action.productIds.length > 0) {
            const next = {};
            for (const p of returnedProducts) {
              if (action.productIds.includes(String(p.id))) next[String(p.id)] = p;
            }
            if (Object.keys(next).length >= 2) setCompareMap(next);
          }
          break;
        }
        default:
          break;
      }
    },
    [addToWishlist, handleAddToCart, handleBuyNow, navigate, removeFromWishlist]
  );

  const sendImageSearch = useCallback(
    async (imagePayload, captionText = '') => {
      if (!imagePayload || loading) return;
      const previewUrl = imagePayload.dataUrl;
      const userMsg = {
        id: `u-img-${Date.now()}`,
        role: 'user',
        content: captionText.trim() || 'Find exact or similar products for this image',
        imagePreviewUrl: previewUrl,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setPendingImage(null);
      setInput('');
      setImageError('');
      setLoading(true);

      try {
        const customProducts = await fetchCustomProducts().catch(() => []);
        const result = await sendAiImageSearchRequest({
          imageBase64: imagePayload.base64,
          mimeType: imagePayload.mimeType,
          userHint: captionText.trim(),
          customProducts,
        });
        const recs = Array.isArray(result.recommendedProducts) ? result.recommendedProducts : [];
        setMessages((prev) => [
          ...prev,
          {
            id: `a-img-${Date.now()}`,
            role: 'assistant',
            content: result.reply,
            matchType: result.matchType || 'similar',
            recommendedProducts: recs,
            cardReasons: result.cardReasons || {},
            followUpSuggestions: [
              'Show cheaper alternatives',
              'Compare first and second',
              "Today's best deals",
            ],
            timestamp: Date.now(),
          },
        ]);
        if (recs.length > 0 && personalizationEnabled) {
          setConversationContext((prev) => ({
            ...prev,
            lastShownProductIds: recs.map((p) => String(p.id)),
          }));
        }
        speakReply(result.reply);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-img-${Date.now()}`,
            role: 'assistant',
            isError: true,
            content:
              err?.message ||
              'Visual search is temporarily unavailable. Try describing the product instead!',
            recommendedProducts: [],
            followUpSuggestions: ['Find me a product', "Today's best deals"],
            timestamp: Date.now(),
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [loading, personalizationEnabled, speakReply]
  );

  const sendMessage = useCallback(
    async (textToSend, { isRetry = false, contextOverride = null } = {}) => {
      const trimmed = String(textToSend || '').trim();
      if (!trimmed || loading) return;

      let baseMessages = messages;
      if (isRetry) {
        baseMessages = messages.filter(
          (m, idx) => !(idx === messages.length - 1 && m.isError)
        );
        setMessages(baseMessages);
      } else {
        const userMsg = {
          id: `u-${Date.now()}`,
          role: 'user',
          content: trimmed,
          timestamp: Date.now(),
        };
        baseMessages = [...messages, userMsg];
        setMessages(baseMessages);
        setInput('');
      }

      setLoading(true);

      try {
        const historyPayload = personalizationEnabled
          ? baseMessages
              .filter((m) => m.id !== 'welcome' && !m.isError)
              .slice(-8)
              .map((m) => ({ role: m.role, content: m.content }))
          : [];

        const customProducts = await fetchCustomProducts().catch(() => []);
        const result = await sendAiChatMessage({
          message: trimmed,
          history: historyPayload,
          conversationContext: personalizationEnabled
            ? contextOverride || conversationContext
            : {},
          customProducts,
        });

        const recs = Array.isArray(result.recommendedProducts)
          ? result.recommendedProducts
          : [];

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: result.reply,
            wasCorrected: Boolean(result.wasCorrected),
            correctedQuery: result.correctedQuery || '',
            matchType: result.matchType || 'exact',
            recommendedProducts: recs,
            cardReasons: result.cardReasons || {},
            comparisonTable: Array.isArray(result.comparisonTable)
              ? result.comparisonTable
              : undefined,
            workflow: result.workflow || null,
            pagination: result.pagination || null,
            actionLinks: Array.isArray(result.actionLinks) ? result.actionLinks : [],
            followUpSuggestions: Array.isArray(result.followUpSuggestions)
              ? result.followUpSuggestions
              : [],
            timestamp: Date.now(),
          },
        ]);

        if (personalizationEnabled && result.updatedContext) {
          setConversationContext(result.updatedContext);
        }

        if (result.clientAction) {
          await executeClientAction(result.clientAction, recs);
        }

        speakReply(result.reply);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            isError: true,
            retryQuery: trimmed,
            content:
              err?.message ||
              'JR is temporarily unavailable. Please tap Retry in a moment.',
            recommendedProducts: [],
            followUpSuggestions: [],
            timestamp: Date.now(),
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [
      conversationContext,
      executeClientAction,
      loading,
      messages,
      personalizationEnabled,
      speakReply,
    ]
  );

  // Listen for custom open events from SearchBar ("Ask JR" / visual search camera)
  useEffect(() => {
    const onOpenJr = (event) => {
      const detail = event?.detail || {};
      setOpen(true);
      setMinimized(false);
      if (detail.openImagePicker) {
        setTimeout(() => fileInputRef.current?.click(), 180);
      }
      if (detail.prompt && String(detail.prompt).trim()) {
        setTimeout(() => sendMessage(String(detail.prompt).trim()), 120);
      }
    };
    window.addEventListener('tarzo:open-jr', onOpenJr);
    return () => window.removeEventListener('tarzo:open-jr', onOpenJr);
  }, [sendMessage]);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (pendingImage) {
      sendImageSearch(pendingImage, input);
    } else {
      sendMessage(input);
    }
  };

  const handleReset = () => {
    setMessages([createWelcomeMessage()]);
    setConversationContext({});
    setCompareMap({});
    setPendingImage(null);
    setImageError('');
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImageError('');

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setImageError('Please choose a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setImageError('Image must be 4 MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      setPendingImage({
        name: file.name,
        mimeType: file.type,
        dataUrl,
        base64,
      });
    };
    reader.onerror = () => {
      setImageError('Could not read the selected image.');
    };
    reader.readAsDataURL(file);
  };

  const toggleVoice = () => {
    if (!voiceSupported) {
      showToast('Voice input is not supported in this browser.', 'info');
      return;
    }
    if (listening) {
      recognitionRef.current?.stop?.();
      setListening(false);
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    try {
      const rec = new SpeechRec();
      rec.lang = voiceLang;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        let transcript = '';
        for (let i = 0; i < e.results.length; i++) {
          transcript += e.results[i][0].transcript;
        }
        setInput(transcript);
      };
      rec.onerror = () => {
        setListening(false);
        showToast('Microphone access was blocked or unavailable.', 'info');
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      showToast('Could not start voice input.', 'info');
    }
  };

  const toggleCompareProduct = (product) => {
    const key = String(product.id);
    setCompareMap((prev) => {
      if (prev[key]) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      if (Object.keys(prev).length >= MAX_COMPARE_ITEMS) {
        showToast(`You can compare up to ${MAX_COMPARE_ITEMS} products at once.`, 'info');
        return prev;
      }
      return { ...prev, [key]: product };
    });
  };

  const handleOpenSelectedComparison = () => {
    const selectedProducts = Object.values(compareMap);
    if (selectedProducts.length < 2) return;
    const rows = buildLocalComparisonRows(selectedProducts);
    setMessages((prev) => [
      ...prev,
      {
        id: `cmp-${Date.now()}`,
        role: 'assistant',
        content: `Here is your side-by-side comparison of ${selectedProducts.length} selected products:`,
        recommendedProducts: [],
        comparisonTable: rows,
        followUpSuggestions: ['Which one is cheapest?', "Today's best deals"],
        timestamp: Date.now(),
      },
    ]);
    setCompareMap({});
  };

  const selectedCompareCount = Object.keys(compareMap).length;

  return (
    <>
      {open && !minimized && (
        <section
          className="ai-chat-panel jr-panel-v2"
          role="dialog"
          aria-label="JR — Your Personal AI Shopping Assistant"
        >
          <header className="ai-chat-header jr-header-v2">
            <div className="ai-chat-header-title">
              <img
                src="/assets/brand/tarzo-favicon.svg"
                alt="JR"
                className="jr-header-avatar"
              />
              <div>
                <strong>JR</strong>
                <small>Your Personal AI Shopping Assistant</small>
              </div>
            </div>
            <div className="jr-header-actions">
              <button
                type="button"
                className={`ai-icon-btn ${readAloud ? 'is-active' : ''}`}
                onClick={() => {
                  const next = !readAloud;
                  setReadAloud(next);
                  if (!next && 'speechSynthesis' in window) {
                    window.speechSynthesis.cancel();
                  }
                }}
                title={readAloud ? 'Disable read aloud' : 'Read replies aloud'}
                aria-label={readAloud ? 'Disable read aloud' : 'Read replies aloud'}
              >
                {readAloud ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>
              <button
                type="button"
                className={`ai-icon-btn ${personalizationEnabled ? 'is-active' : ''}`}
                onClick={() => setPersonalizationEnabled((prev) => !prev)}
                title={
                  personalizationEnabled
                    ? 'Session memory ON (click to disable)'
                    : 'Session memory OFF (click to enable)'
                }
                aria-label="Toggle session memory"
              >
                <ShieldCheck size={14} />
              </button>
              <button
                type="button"
                className="ai-icon-btn"
                onClick={() => setMinimized(true)}
                title="Minimize assistant"
                aria-label="Minimize assistant"
              >
                <Minus size={14} />
              </button>
              <button
                type="button"
                className="ai-icon-btn"
                onClick={handleReset}
                title="Clear conversation"
                aria-label="Clear conversation"
              >
                <Trash2 size={14} />
              </button>
              <button
                type="button"
                className="ai-icon-btn"
                onClick={() => setOpen(false)}
                title="Close assistant"
                aria-label="Close assistant"
              >
                <X size={16} />
              </button>
            </div>
          </header>

          <div className="ai-chat-body">
            {messages.map((msg, msgIndex) => {
              const isLastMessage = msgIndex === messages.length - 1;
              const recs = Array.isArray(msg.recommendedProducts)
                ? msg.recommendedProducts
                : [];
              return (
                <div key={msg.id} className="jr-msg-group">
                  <div className={`ai-msg ${msg.isError ? 'error' : msg.role}`}>
                    {msg.wasCorrected && msg.correctedQuery && (
                      <div className="ai-autocorrect-note">
                        Auto-corrected to: <strong>{msg.correctedQuery}</strong>
                      </div>
                    )}
                    {msg.imagePreviewUrl && (
                      <img
                        src={msg.imagePreviewUrl}
                        alt="Uploaded product query"
                        className="jr-msg-upload-img"
                      />
                    )}
                    <div>{msg.content}</div>
                    {msg.isError && msg.retryQuery && (
                      <button
                        type="button"
                        className="ai-retry-btn"
                        onClick={() => sendMessage(msg.retryQuery, { isRetry: true })}
                        disabled={loading}
                      >
                        <RotateCcw size={12} aria-hidden="true" />
                        <span>Retry</span>
                      </button>
                    )}
                    {Array.isArray(msg.actionLinks) && msg.actionLinks.length > 0 && (
                      <div className="ai-policy-links">
                        {msg.actionLinks.map((linkItem) => (
                          <Link
                            key={linkItem.to}
                            to={linkItem.to}
                            className="ai-policy-link-btn"
                            onClick={() => setOpen(false)}
                          >
                            <span>{linkItem.label}</span>
                            <ExternalLink size={12} aria-hidden="true" />
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Interactive Workflows inside Chat */}
                  {(msg.workflow === 'refund_flow' ||
                    msg.workflow === 'cancel_flow' ||
                    msg.workflow === 'track_order_flow' ||
                    msg.workflow === 'payment_support_flow') && (
                    <OrderWorkflowCard
                      workflowType={msg.workflow}
                      user={user}
                      onCloseParent={() => setOpen(false)}
                    />
                  )}

                  {msg.workflow === 'support_ticket_flow' && (
                    <SupportTicketCard user={user} />
                  )}

                  {msg.workflow === 'budget_picker' && (
                    <div className="ai-suggestions jr-workflow-chips">
                      {BUDGET_OPTIONS.map((b) => (
                        <button
                          key={b}
                          type="button"
                          className="ai-suggestion-chip"
                          onClick={() => sendMessage(`Best products ${b}`)}
                        >
                          {b}
                        </button>
                      ))}
                    </div>
                  )}

                  {msg.workflow === 'gift_picker' && (
                    <div className="ai-suggestions jr-workflow-chips">
                      {GIFT_OPTIONS.map((g) => (
                        <button
                          key={g}
                          type="button"
                          className="ai-suggestion-chip"
                          onClick={() => sendMessage(g)}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Inline Expandable Product Comparison Table */}
                  {Array.isArray(msg.comparisonTable) && msg.comparisonTable.length >= 2 && (
                    <ComparisonTableCard
                      rows={msg.comparisonTable}
                      onCloseParent={() => setOpen(false)}
                      onAddToCart={(row) => handleAddToCart(row, [])}
                      isInCart={isInCart}
                    />
                  )}

                  {/* Interactive Product Recommendation Cards */}
                  {recs.length > 0 && (
                    <div className="ai-rec-list">
                      {msg.matchType === 'similar' && (
                        <div className="ai-match-label">Closest available alternatives</div>
                      )}
                      {recs.map((product) => {
                        const media = getProductVariantMedia(product);
                        const ratingVal = Number(product.rating?.rate ?? product.rating ?? 0).toFixed(1);
                        const ratingCount = Number(product.rating?.count ?? 0);
                        const inStock =
                          product.inStock !== false && Number(product.stockCount ?? 1) > 0;
                        const sizeOptions = Array.isArray(product.sizes)
                          ? product.sizes
                          : getProductSizes(product);
                        const chosenSize =
                          selectedCardSizes[product.id] || product.requestedSize || '';
                        const alreadyAdded =
                          sizeOptions.length > 0
                            ? Boolean(chosenSize) && isInCart(product.id, '', chosenSize)
                            : isInCart(product.id);
                        const canAdd = inStock && Number.isFinite(Number(product.id));
                        const wishlisted = isInWishlist(product.id);
                        const isCompared = Boolean(compareMap[String(product.id)]);
                        const discountPct = Math.round(Number(product.discountPercentage || 0));
                        const originalPrice =
                          product.originalPriceInr && Number(product.originalPriceInr) > Number(product.priceInr)
                            ? Number(product.originalPriceInr)
                            : discountPct > 0
                              ? Math.round(Number(product.priceInr) / (1 - discountPct / 100))
                              : null;
                        const cardReason = msg.cardReasons?.[String(product.id)] || '';
                        const productUrl = chosenSize
                          ? `/products/${product.id}?size=${encodeURIComponent(chosenSize)}`
                          : `/products/${product.id}`;

                        return (
                          <article key={product.id} className="ai-rec-card jr-rec-card-v2">
                            <Link
                              to={productUrl}
                              className="ai-rec-top"
                              onClick={() => setOpen(false)}
                            >
                              <div className="ai-rec-thumb">
                                <ProductImage
                                  src={media.src || product.image}
                                  alt={product.title}
                                />
                              </div>
                              <div className="ai-rec-meta">
                                <div className="ai-rec-title">{product.title}</div>
                                <div className="jr-rec-price-row">
                                  <span className="ai-rec-price">{formatInr(product.priceInr)}</span>
                                  {originalPrice && (
                                    <span className="jr-rec-strike">{formatInr(originalPrice)}</span>
                                  )}
                                  {discountPct > 0 && (
                                    <span className="jr-rec-discount">{discountPct}% off</span>
                                  )}
                                </div>
                                <div className="ai-rec-meta-line tabular-nums">
                                  {product.brand ? `${product.brand} · ` : ''}
                                  ★ {ratingVal}
                                  {ratingCount ? ` (${ratingCount})` : ''} ·{' '}
                                  <span className={inStock ? 'jr-stock-ok' : 'jr-stock-out'}>
                                    {inStock
                                      ? `${product.stockCount ?? ''} in stock`.trim()
                                      : 'Out of stock'}
                                  </span>
                                </div>
                                {cardReason && (
                                  <div className="jr-card-reason">{cardReason}</div>
                                )}
                              </div>
                            </Link>

                            {sizeOptions.length > 0 && (
                              <div className="ai-rec-size-row">
                                <div
                                  className="ai-rec-size-chips"
                                  role="radiogroup"
                                  aria-label={`Select size for ${product.title}`}
                                >
                                  {sizeOptions.map((opt) => {
                                    const active = chosenSize === opt.label;
                                    return (
                                      <button
                                        key={opt.label}
                                        type="button"
                                        role="radio"
                                        aria-checked={active}
                                        disabled={!opt.available}
                                        className={`ai-rec-size-chip ${active ? 'active' : ''}`}
                                        onClick={() => {
                                          setSelectedCardSizes((prev) => ({
                                            ...prev,
                                            [product.id]: opt.label,
                                          }));
                                          setSizePromptIds((prev) => ({
                                            ...prev,
                                            [product.id]: false,
                                          }));
                                        }}
                                      >
                                        {opt.label}
                                      </button>
                                    );
                                  })}
                                </div>
                                {sizePromptIds[product.id] && (
                                  <div className="ai-rec-size-hint">Select a size first</div>
                                )}
                              </div>
                            )}

                            <div className="jr-rec-actions-primary">
                              <button
                                type="button"
                                className={`ai-rec-btn primary ${alreadyAdded ? 'added' : ''}`}
                                disabled={!canAdd}
                                onClick={() => handleAddToCart(product, sizeOptions)}
                              >
                                {alreadyAdded ? (
                                  <>
                                    <Check size={12} aria-hidden="true" />
                                    <span>In Cart</span>
                                  </>
                                ) : (
                                  <>
                                    <ShoppingCart size={12} aria-hidden="true" />
                                    <span>{!inStock ? 'Unavailable' : 'Add to Cart'}</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                className="ai-rec-btn jr-buy-btn"
                                disabled={!canAdd}
                                onClick={() => handleBuyNow(product, sizeOptions)}
                              >
                                <Zap size={12} aria-hidden="true" />
                                <span>Buy Now</span>
                              </button>
                            </div>

                            <div className="jr-rec-actions-secondary">
                              <Link
                                to={productUrl}
                                className="jr-mini-btn"
                                onClick={() => setOpen(false)}
                              >
                                <ExternalLink size={11} aria-hidden="true" />
                                <span>View</span>
                              </Link>
                              <button
                                type="button"
                                className={`jr-mini-btn ${wishlisted ? 'active-wish' : ''}`}
                                onClick={() =>
                                  toggleWishlist({
                                    id: product.id,
                                    title: product.title,
                                    price: getUsdPrice(product),
                                    image: product.image,
                                    category: product.category,
                                    rating: product.rating,
                                  })
                                }
                              >
                                <Heart
                                  size={11}
                                  fill={wishlisted ? 'currentColor' : 'none'}
                                  aria-hidden="true"
                                />
                                <span>{wishlisted ? 'Saved' : 'Wishlist'}</span>
                              </button>
                              <button
                                type="button"
                                className={`jr-mini-btn ${isCompared ? 'active-compare' : ''}`}
                                onClick={() => toggleCompareProduct(product)}
                              >
                                <Scale size={11} aria-hidden="true" />
                                <span>{isCompared ? 'Added' : 'Compare'}</span>
                              </button>
                              <button
                                type="button"
                                className="jr-mini-btn"
                                onClick={() =>
                                  sendMessage(`Find products similar to ${product.title}`)
                                }
                              >
                                <Search size={11} aria-hidden="true" />
                                <span>Similar</span>
                              </button>
                            </div>
                          </article>
                        );
                      })}

                      {/* Group Controls: Show More, Sort, Cheaper Alternatives */}
                      {isLastMessage && !loading && (
                        <div className="jr-group-controls">
                          {msg.pagination?.hasMore && (
                            <button
                              type="button"
                              className="jr-ctrl-chip"
                              onClick={() => sendMessage('Show more results')}
                            >
                              Show More ({msg.pagination.totalMatches - msg.pagination.shownCount})
                            </button>
                          )}
                          <button
                            type="button"
                            className="jr-ctrl-chip"
                            onClick={() => sendMessage('Sort by price low to high')}
                          >
                            Price: Low
                          </button>
                          <button
                            type="button"
                            className="jr-ctrl-chip"
                            onClick={() => sendMessage('Sort by highest rating')}
                          >
                            Top Rated
                          </button>
                          <button
                            type="button"
                            className="jr-ctrl-chip"
                            onClick={() => sendMessage('Show cheaper alternatives')}
                          >
                            Cheaper Options
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {isLastMessage &&
                    !loading &&
                    Array.isArray(msg.followUpSuggestions) &&
                    msg.followUpSuggestions.length > 0 && (
                      <div className="ai-suggestions jr-followups">
                        {msg.followUpSuggestions.map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            className="ai-suggestion-chip"
                            onClick={() => sendMessage(chip)}
                          >
                            {chip}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              );
            })}

            {loading && (
              <div className="ai-msg assistant ai-typing-bubble" role="status" aria-live="polite">
                <span>JR is thinking</span>
                <span className="ai-typing-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Sticky Compare Bar inside widget when 2–4 products selected */}
          {selectedCompareCount > 0 && (
            <div className="jr-compare-tray">
              <span>
                {selectedCompareCount}/{MAX_COMPARE_ITEMS} selected to compare
              </span>
              <div className="jr-compare-tray-actions">
                <button
                  type="button"
                  className="jr-tray-clear"
                  onClick={() => setCompareMap({})}
                >
                  Clear
                </button>
                <button
                  type="button"
                  className="jr-tray-go"
                  disabled={selectedCompareCount < 2}
                  onClick={handleOpenSelectedComparison}
                >
                  Compare ({selectedCompareCount})
                </button>
              </div>
            </div>
          )}

          {/* Pending Image Preview Strip (transient in-memory only) */}
          {(pendingImage || imageError) && (
            <div className="jr-upload-strip">
              {pendingImage ? (
                <div className="jr-upload-preview">
                  <img src={pendingImage.dataUrl} alt="Selected upload" />
                  <div className="jr-upload-meta">
                    <strong>{pendingImage.name}</strong>
                    <small>Analyzed privately · not stored</small>
                  </div>
                  <button
                    type="button"
                    className="jr-upload-remove"
                    onClick={() => setPendingImage(null)}
                    aria-label="Remove selected image"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <div className="jr-upload-error">
                  <AlertCircle size={13} aria-hidden="true" />
                  <span>{imageError}</span>
                </div>
              )}
            </div>
          )}

          <form className="ai-chat-form jr-composer" onSubmit={handleSubmit}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={handleFileChange}
            />
            <button
              type="button"
              className="jr-composer-icon"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading}
              title="Visual search with photo (JPEG/PNG/WebP, max 4 MB)"
              aria-label="Upload image for visual search"
            >
              <Camera size={17} />
            </button>
            <button
              type="button"
              className={`jr-composer-icon ${listening ? 'is-listening' : ''}`}
              onClick={toggleVoice}
              disabled={loading}
              title={voiceSupported ? `Voice search (${voiceLang})` : 'Voice search unavailable'}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
            >
              {listening ? <MicOff size={17} /> : <Mic size={17} />}
            </button>
            {voiceSupported && (
              <select
                className="jr-lang-select"
                value={voiceLang}
                onChange={(e) => setVoiceLang(e.target.value)}
                aria-label="Voice language"
              >
                {VOICE_LANGS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              className="ai-chat-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                pendingImage
                  ? 'Optional note for this photo...'
                  : 'Ask JR anything about products or orders...'
              }
              maxLength={600}
              autoCorrect="on"
              autoCapitalize="sentences"
              spellCheck={true}
              disabled={loading}
              aria-label="Ask JR AI assistant"
            />
            <button
              type="submit"
              className="jr-send-btn"
              disabled={loading || (!input.trim() && !pendingImage)}
              aria-label="Send message"
            >
              <Send size={15} aria-hidden="true" />
            </button>
          </form>
        </section>
      )}

      {open && minimized && (
        <button
          type="button"
          className="jr-minimized-pill"
          onClick={() => setMinimized(false)}
          aria-label="Restore JR AI Assistant"
        >
          <img
            src="/assets/brand/tarzo-favicon.svg"
            alt=""
            className="jr-min-avatar"
          />
          <span>JR Assistant</span>
          <ChevronUp size={15} aria-hidden="true" />
        </button>
      )}

      {(!open || !minimized) && (
        <button
          type="button"
          className="ai-fab jr-fab-v2"
          onClick={() => {
            if (open) {
              setOpen(false);
            } else {
              setOpen(true);
              setMinimized(false);
            }
          }}
          aria-expanded={open}
          aria-label={open ? 'Close JR AI assistant' : 'Open JR AI assistant'}
        >
          {open ? <X size={18} aria-hidden="true" /> : <Sparkles size={18} aria-hidden="true" />}
          <span>{open ? 'Close JR' : 'Ask JR'}</span>
        </button>
      )}
    </>
  );
}
