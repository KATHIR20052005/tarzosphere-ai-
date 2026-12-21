import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  XCircle,
  RefreshCw,
  ArrowLeft,
  ShoppingBag,
  ShieldCheck,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { formatInr } from '../services/productService';
import {
  createRazorpayOrder,
  openRazorpayCheckout,
  reportRazorpayFailure,
  verifyRazorpayPayment,
} from '../services/paymentService';
import { markOrderPaymentFailed, markOrderPaymentVerified } from '../services/orderService';

const PENDING_ORDER_STORAGE_KEY = 'tarzo_pending_razorpay_order';

export default function PaymentFailed() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { cartItems, clearCart } = useCart();
  const { showToast } = useToast();

  const initialFailure = useMemo(() => {
    if (location.state && (location.state.internalOrderId || location.state.orderId)) {
      return location.state;
    }
    try {
      const saved = window.sessionStorage.getItem(PENDING_ORDER_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  }, [location.state]);

  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState('');

  const orderRef = initialFailure?.internalOrderId || initialFailure?.orderId || '';
  const failureReason =
    initialFailure?.reason ||
    'The payment was cancelled or could not be completed by your bank or UPI app.';
  const wasCancelled = initialFailure?.status === 'cancelled';

  const handleRetryPayment = async () => {
    setRetryError('');
    if (!user?.uid) {
      navigate('/login', { replace: true });
      return;
    }

    if (!initialFailure || !orderRef) {
      navigate('/checkout');
      return;
    }

    setRetrying(true);
    try {
      const itemsToPay =
        Array.isArray(initialFailure.items) && initialFailure.items.length > 0
          ? initialFailure.items
          : cartItems;

      if (!itemsToPay || itemsToPay.length === 0) {
        navigate('/products');
        return;
      }

      // Reuse the exact same order reference on backend / Netlify Function to prevent duplicate orders/charges
      const orderSession = await createRazorpayOrder({
        items: itemsToPay,
        customer: initialFailure.customer,
        preferredMethod: initialFailure.preferredMethod || 'upi',
        retryOrderId: orderRef,
        existingRazorpayOrderId: initialFailure.razorpayOrderId || undefined,
      });

      const checkoutResult = await openRazorpayCheckout({
        keyId: orderSession.keyId,
        razorpayOrderId: orderSession.razorpayOrderId,
        amountPaise: orderSession.amountPaise,
        currency: orderSession.currency,
        internalOrderId: orderSession.internalOrderId,
        preferredMethod: orderSession.preferredMethod,
        customer: orderSession.customer,
      });

      if (checkoutResult.status !== 'success') {
        const nextReason =
          checkoutResult.reason || 'Payment was cancelled or declined. Please try again.';
        await Promise.all([
          reportRazorpayFailure({
            internalOrderId: orderSession.internalOrderId,
            reason: nextReason,
            razorpay_payment_id: checkoutResult.razorpay_payment_id || undefined,
          }),
          markOrderPaymentFailed({
            internalOrderId: orderSession.internalOrderId,
            reason: nextReason,
            razorpayPaymentId: checkoutResult.razorpay_payment_id || '',
          }),
        ]);
        setRetryError(nextReason);
        return;
      }

      const verifyRes = await verifyRazorpayPayment({
        internalOrderId: orderSession.internalOrderId,
        razorpay_order_id: checkoutResult.response.razorpay_order_id,
        razorpay_payment_id: checkoutResult.response.razorpay_payment_id,
        razorpay_signature: checkoutResult.response.razorpay_signature,
        preferredMethod: orderSession.preferredMethod,
      });

      if (!verifyRes?.verified || verifyRes?.order?.paymentStatus !== 'SUCCESS') {
        throw new Error(verifyRes?.error || 'Payment verification failed.');
      }

      const verifiedOrder = {
        ...orderSession,
        ...verifyRes.order,
      };
      await markOrderPaymentVerified({
        internalOrderId: verifiedOrder.internalOrderId,
        razorpayPaymentId: verifiedOrder.razorpayPaymentId,
        paymentMethod: verifiedOrder.paymentMethod,
        transactionDate: verifiedOrder.transactionDate,
        items: verifiedOrder.items,
      });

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

      try {
        window.sessionStorage.setItem('shopease_last_order', JSON.stringify(orderSummary));
        window.sessionStorage.removeItem(PENDING_ORDER_STORAGE_KEY);
      } catch {
        // Ignore sessionStorage errors
      }

      await clearCart(true);
      showToast(`Payment verified! Order ${verifiedOrder.internalOrderId} confirmed.`, 'success');
      navigate('/order-success', { state: orderSummary, replace: true });
    } catch (err) {
      if (err?.status === 409 && err?.payload?.alreadyPaid && err?.payload?.order) {
        const paid = err.payload.order;
        const summary = {
          ...paid,
          orderId: paid.internalOrderId,
          orderReference: paid.internalOrderId,
          status: paid.orderStatus || 'Confirmed',
          verifiedByServer: true,
        };
        try {
          window.sessionStorage.setItem('shopease_last_order', JSON.stringify(summary));
          window.sessionStorage.removeItem(PENDING_ORDER_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
        await clearCart(true);
        showToast('Your payment was already confirmed!', 'success');
        navigate('/order-success', { state: summary, replace: true });
        return;
      }
      setRetryError(err?.message || 'Unable to retry payment right now. Please try again.');
    } finally {
      setRetrying(false);
    }
  };

  return (
    <section className="section">
      <div className="container">
        <div className="order-success-card">
          <div className="payment-failed-icon" aria-hidden="true">
            <XCircle size={32} />
          </div>

          <h1 className="page-title">
            {wasCancelled ? 'Payment Cancelled' : 'Payment Failed'}
          </h1>
          <p className="page-subtitle">
            Your order has <strong>not</strong> been marked as paid and no money was deducted by
            TarzoSphere. Your shopping cart is safely preserved so you can retry whenever you are
            ready.
          </p>

          <div className="alert-banner error" role="alert" style={{ marginTop: '20px' }}>
            <AlertCircle size={18} aria-hidden="true" />
            <span>{retryError || failureReason}</span>
          </div>

          {orderRef && (
            <div className="order-ref-box">
              <div>
                <div className="order-receipt-label">Order Reference</div>
                <div className="order-ref-code">{orderRef}</div>
              </div>
              {initialFailure?.razorpayOrderId && (
                <div>
                  <div className="order-receipt-label">Razorpay Order ID</div>
                  <strong className="tabular-nums">{initialFailure.razorpayOrderId}</strong>
                </div>
              )}
              <div>
                <div className="order-receipt-label">Payment Status</div>
                <span className="pay-status-tag pay-status-failed">FAILED</span>
              </div>
              {Number(initialFailure?.finalTotalInr) > 0 && (
                <div>
                  <div className="order-receipt-label">Payable Total</div>
                  <strong className="tabular-nums">
                    {formatInr(initialFailure.finalTotalInr)}
                  </strong>
                </div>
              )}
            </div>
          )}

          <div className="verified-payment-strip">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>
              Safe Retry: Retrying reuses the same Razorpay order ID to prevent duplicate charges.
            </span>
          </div>

          <div className="pdp-actions" style={{ marginTop: '24px' }}>
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={handleRetryPayment}
              disabled={retrying}
            >
              {retrying ? (
                <Loader2 size={18} className="spin-icon" aria-hidden="true" />
              ) : (
                <RefreshCw size={18} aria-hidden="true" />
              )}
              <span>{retrying ? 'Reopening Razorpay...' : 'Retry Payment'}</span>
            </button>

            <Link
              to="/checkout"
              state={{ retryOrder: initialFailure }}
              className="btn btn-secondary btn-lg"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Change Payment Method</span>
            </Link>

            <Link to="/products" className="btn btn-ghost btn-lg">
              <ShoppingBag size={16} aria-hidden="true" />
              <span>Continue Shopping</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
