import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  ShoppingBag,
  CheckCircle2,
  ArrowLeft,
  AlertCircle,
  Banknote,
  Smartphone,
  CreditCard,
  Landmark,
  Wallet,
  ShieldCheck,
  Lock,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart, getCartItemKey } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import {
  getAllProducts,
  convertUsdToInr,
  formatInr,
  getColorHex,
  getProductVariantMedia,
  FREE_SHIPPING_THRESHOLD_INR,
  calculateDeliveryChargeInr,
  getRemainingForFreeDeliveryInr,
} from '../services/productService';
import {
  createOrder,
  createPendingRazorpayOrder,
  generateOrderId,
  markOrderPaymentFailed,
  markOrderPaymentVerified,
} from '../services/orderService';
import {
  createRazorpayOrder,
  fetchPaymentConfig,
  openRazorpayCheckout,
  reportRazorpayFailure,
  verifyRazorpayPayment,
} from '../services/paymentService';
import ProductImage from '../components/ProductImage';

const PENDING_ORDER_STORAGE_KEY = 'tarzo_pending_razorpay_order';

const PAYMENT_OPTIONS = [
  {
    id: 'upi',
    label: 'UPI',
    desc: 'GPay, PhonePe, Paytm & any UPI ID',
    Icon: Smartphone,
    online: true,
  },
  {
    id: 'credit_card',
    label: 'Credit Card',
    desc: 'Visa, Mastercard, RuPay',
    Icon: CreditCard,
    online: true,
  },
  {
    id: 'debit_card',
    label: 'Debit Card',
    desc: 'All major bank cards',
    Icon: CreditCard,
    online: true,
  },
  {
    id: 'netbanking',
    label: 'Net Banking',
    desc: 'HDFC, ICICI, SBI & 50+ banks',
    Icon: Landmark,
    online: true,
  },
  {
    id: 'wallet',
    label: 'Wallets',
    desc: 'Amazon Pay, Mobikwik & more',
    Icon: Wallet,
    online: true,
  },
  {
    id: 'cod',
    label: 'Cash on Delivery',
    desc: 'Pay when order arrives',
    Icon: Banknote,
    online: false,
  },
];

function getPaymentMethodLabel(paymentType) {
  const match = PAYMENT_OPTIONS.find((opt) => opt.id === paymentType);
  if (!match) return 'Cash on Delivery';
  return match.online ? `${match.label} (Razorpay)` : 'Cash on Delivery';
}

export default function Checkout() {
  const { user, userProfile, saveProfile } = useAuth();
  const { cartItems, totalItems, clearCart } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
  });
  const [paymentType, setPaymentType] = useState('upi');
  const [paymentConfig, setPaymentConfig] = useState({
    loaded: false,
    configured: false,
    invalidKeyFormat: false,
    mode: 'unconfigured',
    codEnabled: true,
  });
  const [retryOrderId, setRetryOrderId] = useState('');
  const [retryRazorpayOrderId, setRetryRazorpayOrderId] = useState('');
  const [hasPrefilled, setHasPrefilled] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [statusStep, setStatusStep] = useState('');
  const [submitError, setSubmitError] = useState('');

  const isNetlifyHost =
    typeof window !== 'undefined' &&
    (window.location.hostname.toLowerCase().endsWith('.netlify.app') ||
      window.location.hostname.toLowerCase().endsWith('.netlify.live'));
  const configLocationLabel = isNetlifyHost
    ? 'Netlify Environment Variables'
    : 'Settings → Secrets';

  // Load non-secret Razorpay configuration availability from server
  useEffect(() => {
    let active = true;
    fetchPaymentConfig()
      .then((cfg) => {
        if (!active) return;
        setPaymentConfig({
          loaded: true,
          configured: Boolean(cfg?.configured),
          invalidKeyFormat: Boolean(cfg?.invalidKeyFormat),
          mode: cfg?.mode || 'unconfigured',
          codEnabled: cfg?.codEnabled !== false,
        });
      })
      .catch(() => {
        if (!active) return;
        setPaymentConfig({
          loaded: true,
          configured: false,
          invalidKeyFormat: false,
          mode: 'unconfigured',
          codEnabled: true,
        });
      });
    return () => {
      active = false;
    };
  }, []);

  // Pre-fill checkout fields from retry state or customer's Firestore profile
  useEffect(() => {
    if (hasPrefilled) return;

    const retryState = location.state?.retryOrder;
    if (retryState?.customer) {
      setFormData({
        fullName: retryState.customer.fullName || '',
        email: retryState.customer.email || '',
        phone: retryState.customer.phone || '',
        address: retryState.customer.address || '',
        city: retryState.customer.city || '',
        state: retryState.customer.state || '',
        pincode: retryState.customer.pincode || '',
      });
      if (retryState.preferredMethod && PAYMENT_OPTIONS.some((o) => o.id === retryState.preferredMethod)) {
        setPaymentType(retryState.preferredMethod);
      }
      if (retryState.internalOrderId || retryState.orderId) {
        setRetryOrderId(retryState.internalOrderId || retryState.orderId);
      }
      if (retryState.razorpayOrderId) {
        setRetryRazorpayOrderId(retryState.razorpayOrderId);
      }
      setHasPrefilled(true);
      return;
    }

    if (userProfile || user) {
      setFormData({
        fullName: userProfile?.fullName || user?.displayName || '',
        email: userProfile?.email || user?.email || '',
        phone: userProfile?.phone || userProfile?.phoneNumber || user?.phoneNumber || '',
        address: userProfile?.address || '',
        city: userProfile?.city || '',
        state: userProfile?.state || '',
        pincode: userProfile?.pincode || '',
      });
      setHasPrefilled(true);
    }
  }, [userProfile, user, hasPrefilled, location.state]);

  // Exact integer INR subtotal matching cart line totals (authoritatively re-checked on server)
  const subtotalInr = cartItems.reduce(
    (sum, item) => sum + convertUsdToInr(item.price) * item.quantity,
    0
  );
  const deliveryChargeInr = calculateDeliveryChargeInr(subtotalInr);
  const remainingForFreeInr = getRemainingForFreeDeliveryInr(subtotalInr);
  const discountInr = 0;
  const finalTotalInr = Math.max(0, subtotalInr + deliveryChargeInr - discountInr);

  const selectedOption = PAYMENT_OPTIONS.find((opt) => opt.id === paymentType) || PAYMENT_OPTIONS[0];
  const isOnlinePayment = selectedOption.online;

  const handleSelectPaymentType = (type) => {
    setPaymentType(type);
    if (submitError) setSubmitError('');
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (submitError) {
      setSubmitError('');
    }
  };

  const validateForm = () => {
    const nextErrors = {};

    if (!formData.fullName.trim() || formData.fullName.trim().length < 2) {
      nextErrors.fullName = 'Please enter your full name.';
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(formData.email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }

    const phoneDigits = formData.phone.replace(/\D/g, '');
    if (phoneDigits.length < 7 || phoneDigits.length > 15) {
      nextErrors.phone = 'Please enter a valid phone number (7–15 digits).';
    }

    if (!formData.address.trim() || formData.address.trim().length < 5) {
      nextErrors.address = 'Please enter your complete street address.';
    }

    if (!formData.city.trim()) {
      nextErrors.city = 'City is required.';
    }

    if (!formData.state.trim()) {
      nextErrors.state = 'State is required.';
    }

    const pinClean = formData.pincode.trim();
    if (!/^[a-zA-Z0-9\s-]{4,10}$/.test(pinClean)) {
      nextErrors.pincode = 'Please enter a valid pincode / postal code.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const saveProfileAddressIfEmpty = () => {
    if (userProfile && !userProfile.address) {
      saveProfile({
        fullName: formData.fullName,
        email: user?.email || formData.email,
        phone: formData.phone,
        address: formData.address,
        city: formData.city,
        state: formData.state,
        pincode: formData.pincode,
      }).catch(() => {
        // Non-blocking convenience update
      });
    }
  };

  const redirectToSuccess = async (orderSummary, toastMessage) => {
    try {
      window.sessionStorage.setItem('shopease_last_order', JSON.stringify(orderSummary));
      window.sessionStorage.removeItem(PENDING_ORDER_STORAGE_KEY);
    } catch {
      // Ignore sessionStorage errors
    }
    await clearCart(true);
    showToast(toastMessage, 'success');
    navigate('/order-success', { state: orderSummary, replace: true });
  };

  const handleOnlineRazorpayFlow = async () => {
    if (!paymentConfig.configured) {
      const msg = paymentConfig.invalidKeyFormat
        ? `The configured Razorpay Key ID format is invalid. Update it in ${configLocationLabel} — or switch to Cash on Delivery.`
        : `Online payment is not configured yet. Add your Razorpay credentials in ${configLocationLabel} — or switch to Cash on Delivery to place your order now.`;
      setSubmitError(msg);
      showToast('Online payment setup pending.', 'info');
      return;
    }

    const cleanCustomer = {
      fullName: formData.fullName.trim(),
      email: formData.email.trim(),
      phone: formData.phone.trim(),
      address: formData.address.trim(),
      city: formData.city.trim(),
      state: formData.state.trim(),
      pincode: formData.pincode.trim(),
    };

    // 1. Ask backend to compute authoritative totals & create a Razorpay Order
    setStatusStep('Creating secure payment order...');
    let orderSession;
    try {
      orderSession = await createRazorpayOrder({
        items: cartItems,
        customer: cleanCustomer,
        preferredMethod: paymentType,
        retryOrderId: retryOrderId || undefined,
        existingRazorpayOrderId: retryRazorpayOrderId || undefined,
      });
    } catch (err) {
      // If retry found the order was ALREADY paid on Razorpay, jump directly to receipt
      if (err?.status === 409 && err?.payload?.alreadyPaid && err?.payload?.order) {
        const paid = err.payload.order;
        await redirectToSuccess(
          {
            ...paid,
            orderId: paid.internalOrderId,
            orderReference: paid.internalOrderId,
            status: paid.orderStatus,
            placedAt: new Date(paid.transactionDate || Date.now()).toLocaleDateString('en-IN', {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            }),
          },
          `Order ${paid.internalOrderId} is already paid!`
        );
        return;
      }
      throw err;
    }

    const internalOrderId = orderSession.internalOrderId;
    setRetryOrderId(internalOrderId);
    setRetryRazorpayOrderId(orderSession.razorpayOrderId);

    // 2. Create PENDING order record in Firestore (stock NOT reduced, cart NOT cleared yet)
    await createPendingRazorpayOrder({
      internalOrderId,
      razorpayOrderId: orderSession.razorpayOrderId,
      userId: user.uid,
      customer: orderSession.customer,
      items: orderSession.items,
      totalItems: orderSession.totalItems,
      subtotalInr: orderSession.subtotalInr,
      deliveryChargeInr: orderSession.deliveryChargeInr,
      discountInr: orderSession.discountInr,
      finalTotalInr: orderSession.finalTotalInr,
      paymentMethod: orderSession.paymentMethodLabel,
    });

    const failureSnapshot = {
      internalOrderId,
      orderId: internalOrderId,
      razorpayOrderId: orderSession.razorpayOrderId,
      preferredMethod: paymentType,
      paymentMethod: orderSession.paymentMethodLabel,
      finalTotalInr: orderSession.finalTotalInr,
      subtotalInr: orderSession.subtotalInr,
      deliveryChargeInr: orderSession.deliveryChargeInr,
      discountInr: orderSession.discountInr,
      currency: orderSession.currency,
      customer: orderSession.customer,
      items: orderSession.items,
      totalItems: orderSession.totalItems,
    };

    try {
      window.sessionStorage.setItem(PENDING_ORDER_STORAGE_KEY, JSON.stringify(failureSnapshot));
    } catch {
      // Ignore storage errors
    }

    // 3. Open official Razorpay Standard Web Checkout modal
    setStatusStep('Waiting for payment in Razorpay...');
    const checkoutResult = await openRazorpayCheckout({
      keyId: orderSession.keyId,
      razorpayOrderId: orderSession.razorpayOrderId,
      amountPaise: orderSession.amountPaise,
      currency: orderSession.currency,
      internalOrderId,
      preferredMethod: paymentType,
      customer: orderSession.customer,
    });

    // 4. Handle failure or cancellation — preserve cart & do NOT mark paid
    if (checkoutResult.status !== 'success') {
      const reason =
        checkoutResult.reason ||
        (checkoutResult.status === 'cancelled'
          ? 'Payment was cancelled before completion.'
          : 'Payment failed. Please try again.');

      await Promise.all([
        reportRazorpayFailure({
          internalOrderId,
          reason,
          razorpay_payment_id: checkoutResult.razorpay_payment_id || undefined,
        }),
        markOrderPaymentFailed({
          internalOrderId,
          reason,
          razorpayPaymentId: checkoutResult.razorpay_payment_id || '',
        }),
      ]);

      const failedState = {
        ...failureSnapshot,
        status: checkoutResult.status,
        paymentStatus: 'FAILED',
        razorpayPaymentId: checkoutResult.razorpay_payment_id || '',
        reason,
      };
      try {
        window.sessionStorage.setItem(PENDING_ORDER_STORAGE_KEY, JSON.stringify(failedState));
      } catch {
        // Ignore storage errors
      }
      navigate('/payment-failed', { state: failedState, replace: false });
      return;
    }

    // 5. Verify HMAC SHA256 signature & confirm payment status with backend / Netlify Function
    setStatusStep('Verifying payment securely...');
    const verifyRes = await verifyRazorpayPayment({
      internalOrderId,
      razorpay_order_id: checkoutResult.response.razorpay_order_id,
      razorpay_payment_id: checkoutResult.response.razorpay_payment_id,
      razorpay_signature: checkoutResult.response.razorpay_signature,
      preferredMethod: paymentType,
    });

    if (!verifyRes?.verified || verifyRes?.order?.paymentStatus !== 'SUCCESS') {
      throw new Error(verifyRes?.error || 'Payment verification failed.');
    }

    const verifiedOrder = {
      ...failureSnapshot,
      ...verifyRes.order,
    };

    // 6. Only after backend verification succeeds: commit Confirmed/SUCCESS + stock deduction
    await markOrderPaymentVerified({
      internalOrderId: verifiedOrder.internalOrderId,
      razorpayPaymentId: verifiedOrder.razorpayPaymentId,
      paymentMethod: verifiedOrder.paymentMethod,
      transactionDate: verifiedOrder.transactionDate,
      items: verifiedOrder.items,
    });

    saveProfileAddressIfEmpty();

    const orderSummary = {
      ...verifiedOrder,
      orderId: verifiedOrder.internalOrderId,
      orderReference: verifiedOrder.internalOrderId,
      status: verifiedOrder.orderStatus || 'Confirmed',
      paymentStatus: 'SUCCESS',
      verifiedByServer: true,
      placedAt: new Date(verifiedOrder.transactionDate || Date.now()).toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    };

    await redirectToSuccess(
      orderSummary,
      `Payment verified! Order ${verifiedOrder.internalOrderId} confirmed.`
    );
  };

  const handleCodOrderFlow = async () => {
    setStatusStep('Placing your order...');
    const catalogProducts = await getAllProducts().catch(() => []);
    const baseStockMap = {};
    catalogProducts.forEach((p) => {
      if (p && p.id !== undefined) {
        const base =
          p.baseStockCount !== undefined ? Number(p.baseStockCount) : Number(p.stockCount ?? 0);
        baseStockMap[String(p.id)] = Math.max(0, Math.round(base));
      }
    });

    const orderId = generateOrderId();
    const createdOrder = await createOrder({
      orderId,
      userId: user.uid,
      customer: formData,
      items: cartItems,
      totalItems,
      subtotalInr,
      deliveryChargeInr,
      discountInr,
      finalTotalInr,
      paymentMethod: 'Cash on Delivery',
      baseStockMap,
    });

    saveProfileAddressIfEmpty();

    const orderSummary = {
      ...createdOrder,
      orderReference: createdOrder.orderId,
      verifiedByServer: false,
    };

    await redirectToSuccess(
      orderSummary,
      `Order ${createdOrder.orderId} placed successfully!`
    );
  };

  const handlePlaceOrder = async (event) => {
    event.preventDefault();
    setSubmitError('');

    if (!validateForm()) {
      showToast('Please check the highlighted delivery fields.', 'info');
      return;
    }

    if (!user?.uid) {
      navigate('/login', { replace: true });
      return;
    }

    setSubmitting(true);
    try {
      if (isOnlinePayment) {
        await handleOnlineRazorpayFlow();
      } else {
        await handleCodOrderFlow();
      }
    } catch (error) {
      console.error('Checkout error:', error);
      const userMessage = error?.isStockError
        ? error.message
        : error?.message || 'Unable to complete checkout right now. Please try again.';
      setSubmitError(userMessage);
      showToast(userMessage, 'info');
    } finally {
      setSubmitting(false);
      setStatusStep('');
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link to="/cart">Cart</Link>
            <span aria-hidden="true">/</span>
            <span>Checkout</span>
          </nav>
          <h1 className="page-title">Checkout</h1>
          <p className="page-subtitle">
            Review your delivery address and pay securely with Razorpay or Cash on Delivery.
          </p>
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
                Add at least one product to your cart before proceeding to checkout.
              </p>
              <Link to="/products" className="btn btn-primary">
                Browse Products
              </Link>
            </div>
          ) : (
            <div className="cart-layout">
              <form className="form-card" onSubmit={handlePlaceOrder} noValidate>
                {retryOrderId && (
                  <div className="demo-notice" role="status">
                    <strong>Retrying Order {retryOrderId}:</strong> Your cart is preserved and we
                    will safely reuse the same order reference so you are never charged twice.
                  </div>
                )}

                {paymentConfig.loaded && !paymentConfig.configured && (
                  <div className="alert-banner warning" role="status">
                    <AlertCircle size={18} aria-hidden="true" />
                    <span>
                      <strong>
                        {paymentConfig.invalidKeyFormat
                          ? 'Razorpay key format invalid:'
                          : 'Razorpay setup pending:'}
                      </strong>{' '}
                      {paymentConfig.invalidKeyFormat ? (
                        <>
                          Check your Razorpay Key ID format in{' '}
                          <strong>{configLocationLabel}</strong>.
                        </>
                      ) : (
                        <>
                          Configure your Razorpay Key ID and server-side secret in{' '}
                          <strong>{configLocationLabel}</strong> to enable UPI, Card, Net Banking,
                          and Wallet payments.
                        </>
                      )}{' '}
                      Cash on Delivery is available right now.
                    </span>
                  </div>
                )}

                <h2 className="summary-title">Delivery Details</h2>

                <div className="form-group">
                  <label htmlFor="fullName" className="form-label">
                    Customer Name *
                  </label>
                  <input
                    id="fullName"
                    name="fullName"
                    type="text"
                    className={`form-input ${errors.fullName ? 'has-error' : ''}`}
                    value={formData.fullName}
                    onChange={handleChange}
                    placeholder="Priya Sharma"
                    required
                  />
                  {errors.fullName && <span className="form-error">{errors.fullName}</span>}
                </div>

                <div className="form-grid-2">
                  <div className="form-group">
                    <label htmlFor="email" className="form-label">
                      Email Address *
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      className={`form-input ${errors.email ? 'has-error' : ''}`}
                      value={formData.email}
                      onChange={handleChange}
                      placeholder="priya@example.com"
                      required
                    />
                    {errors.email && <span className="form-error">{errors.email}</span>}
                  </div>

                  <div className="form-group">
                    <label htmlFor="phone" className="form-label">
                      Phone Number *
                    </label>
                    <input
                      id="phone"
                      name="phone"
                      type="tel"
                      className={`form-input ${errors.phone ? 'has-error' : ''}`}
                      value={formData.phone}
                      onChange={handleChange}
                      placeholder="+91 98765 43210"
                      required
                    />
                    {errors.phone && <span className="form-error">{errors.phone}</span>}
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="address" className="form-label">
                    Street Address *
                  </label>
                  <input
                    id="address"
                    name="address"
                    type="text"
                    className={`form-input ${errors.address ? 'has-error' : ''}`}
                    value={formData.address}
                    onChange={handleChange}
                    placeholder="42 MG Road, Indiranagar"
                    required
                  />
                  {errors.address && <span className="form-error">{errors.address}</span>}
                </div>

                <div className="form-grid-2">
                  <div className="form-group">
                    <label htmlFor="city" className="form-label">
                      City *
                    </label>
                    <input
                      id="city"
                      name="city"
                      type="text"
                      className={`form-input ${errors.city ? 'has-error' : ''}`}
                      value={formData.city}
                      onChange={handleChange}
                      placeholder="Bengaluru"
                      required
                    />
                    {errors.city && <span className="form-error">{errors.city}</span>}
                  </div>

                  <div className="form-group">
                    <label htmlFor="state" className="form-label">
                      State *
                    </label>
                    <input
                      id="state"
                      name="state"
                      type="text"
                      className={`form-input ${errors.state ? 'has-error' : ''}`}
                      value={formData.state}
                      onChange={handleChange}
                      placeholder="Karnataka"
                      required
                    />
                    {errors.state && <span className="form-error">{errors.state}</span>}
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="pincode" className="form-label">
                    Pincode / Postal Code *
                  </label>
                  <input
                    id="pincode"
                    name="pincode"
                    type="text"
                    className={`form-input ${errors.pincode ? 'has-error' : ''}`}
                    value={formData.pincode}
                    onChange={handleChange}
                    placeholder="560001"
                    required
                  />
                  {errors.pincode && <span className="form-error">{errors.pincode}</span>}
                </div>

                <div className="payment-section">
                  <div className="payment-section-header">
                    <h2 className="summary-title payment-section-title">Payment Method</h2>
                    <span className="payment-powered-label">
                      <Lock size={13} aria-hidden="true" />
                      <span>Secured by Razorpay</span>
                    </span>
                  </div>

                  <div
                    className="payment-methods-grid"
                    role="radiogroup"
                    aria-label="Select payment method"
                  >
                    {PAYMENT_OPTIONS.map(({ id, label, desc, Icon }) => {
                      const active = paymentType === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`payment-option-card ${active ? 'active' : ''}`}
                          onClick={() => handleSelectPaymentType(id)}
                        >
                          <span className="payment-option-icon" aria-hidden="true">
                            <Icon size={18} />
                          </span>
                          <span className="payment-option-copy">
                            <span className="payment-option-label">{label}</span>
                            <span className="payment-option-desc">{desc}</span>
                          </span>
                          <span className="payment-radio-dot" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>

                  {isOnlinePayment && (
                    <div className="payment-detail-panel">
                      <div className="razorpay-info-row">
                        <ShieldCheck size={18} aria-hidden="true" />
                        <div>
                          <strong>Official Razorpay Checkout</strong>
                          <p>
                            {paymentType === 'upi'
                              ? 'Opens official Razorpay Checkout with UPI (GPay, PhonePe, Paytm & QR) highlighted first.'
                              : `Opens official Razorpay Checkout with ${selectedOption.label} highlighted first, along with all supported payment methods.`}
                            {' '}Card numbers, CVV, UPI PINs, and banking passwords are never entered
                            or stored on TarzoSphere.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                  {isOnlinePayment && paymentConfig.loaded && !paymentConfig.configured && (
                    <div
                      className="alert-banner warning"
                      role="status"
                      style={{ marginTop: '14px', marginBottom: 0, flexWrap: 'wrap' }}
                    >
                      <AlertCircle size={18} aria-hidden="true" />
                      <span style={{ flex: 1, minWidth: '200px' }}>
                        <strong>Online payment requires Razorpay configuration:</strong> Configure
                        your Razorpay Key ID and server-side secret in{' '}
                        <strong>{configLocationLabel}</strong>
                        {isNetlifyHost ? ' and redeploy your site.' : '.'}
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleSelectPaymentType('cod')}
                      >
                        Use Cash on Delivery
                      </button>
                    </div>
                  )}

                  {submitError && (
                    <div
                      className="alert-banner error"
                      role="alert"
                      style={{ marginTop: '12px', marginBottom: 0 }}
                    >
                      <AlertCircle size={18} aria-hidden="true" />
                      <span>{submitError}</span>
                    </div>
                  )}
                </div>

                <div className="cart-toolbar-bottom">
                  <Link to="/cart" className="btn btn-secondary">
                    <ArrowLeft size={16} aria-hidden="true" />
                    <span>Back to Cart</span>
                  </Link>

                  <button
                    type="submit"
                    className="btn btn-primary btn-lg"
                    disabled={submitting}
                  >
                    {submitting ? (
                      <Loader2 size={18} className="spin-icon" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 size={18} aria-hidden="true" />
                    )}
                    <span>
                      {submitting
                        ? statusStep || 'Processing...'
                        : isOnlinePayment
                          ? `Pay Now (${formatInr(finalTotalInr)})`
                          : `Place Order (${formatInr(finalTotalInr)})`}
                    </span>
                  </button>
                </div>
              </form>

              <aside className="summary-card" aria-label="Order summary">
                <h2 className="summary-title">Order Summary ({totalItems})</h2>

                <div className="checkout-items-preview">
                  {cartItems.map((item) => {
                    const variantMedia = getProductVariantMedia(item, item.selectedColor);
                    return (
                      <div key={getCartItemKey(item)} className="checkout-mini-item">
                        <div className="checkout-mini-thumb">
                          <ProductImage
                            key={getCartItemKey(item)}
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
                            {item.selectedSize ? ` · Size: ${item.selectedSize}` : ''}
                            {' · '}
                            {formatInr(convertUsdToInr(item.price))} each
                          </div>
                        </div>
                        <div className="checkout-mini-price">
                          {formatInr(convertUsdToInr(item.price) * item.quantity)}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="summary-rows">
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
                  <div className="summary-row">
                    <span>Discount</span>
                    <strong>{discountInr === 0 ? '₹0' : `−${formatInr(discountInr)}`}</strong>
                  </div>
                </div>

                <div className="summary-total-row">
                  <span>Final Total</span>
                  <span>{formatInr(finalTotalInr)}</span>
                </div>

                <p className="summary-note">
                  {remainingForFreeInr === 0
                    ? `Free delivery applied (orders above ${formatInr(FREE_SHIPPING_THRESHOLD_INR)}).`
                    : `Add ${formatInr(remainingForFreeInr)} more for free delivery (above ${formatInr(FREE_SHIPPING_THRESHOLD_INR)}).`}
                </p>
                <p className="summary-note" style={{ marginTop: '6px' }}>
                  Payment Method: {getPaymentMethodLabel(paymentType)}
                </p>
                {isOnlinePayment && (
                  <p className="summary-note" style={{ marginTop: '6px' }}>
                    Final amount is recalculated and verified on the server before payment opens.
                  </p>
                )}
              </aside>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
