import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const SITE_ORIGIN = 'https://tarzoshub.netlify.app';
const SITE_NAME = 'TARZOSPHERE AI STORE';
const DEFAULT_DESC =
  'Shop electronics, fashion, beauty, home essentials, watches, and groceries at TARZOSPHERE AI STORE with smart discovery, Razorpay checkout, and Cash on Delivery.';

const ROUTE_META = {
  '/': {
    title: `${SITE_NAME} — Shop Smarter. Discover Better.`,
    description: DEFAULT_DESC,
  },
  '/products': {
    title: `All Products — ${SITE_NAME}`,
    description: 'Browse our complete catalog of electronics, fashion, beauty, furniture, watches, and groceries.',
  },
  '/search': {
    title: `Search Products — ${SITE_NAME}`,
    description: 'Search products, brands, and categories with instant catalog suggestions on TARZOSPHERE AI STORE.',
  },
  '/about': {
    title: `About Us — ${SITE_NAME}`,
    description: 'Learn about TARZOSPHERE AI STORE, our mission, shopping experience, and customer care promise.',
  },
  '/contact': {
    title: `Contact Support — ${SITE_NAME}`,
    description: 'Get in touch with TARZOSPHERE AI STORE customer support for order help, returns, or feedback.',
  },
  '/privacy-policy': {
    title: `Privacy Policy — ${SITE_NAME}`,
    description: 'Read how TARZOSPHERE AI STORE collects, uses, and protects your account and order information.',
  },
  '/terms-and-conditions': {
    title: `Terms & Conditions — ${SITE_NAME}`,
    description: 'Review terms and conditions for shopping and placing orders on TARZOSPHERE AI STORE.',
  },
  '/shipping-policy': {
    title: `Shipping Policy — ${SITE_NAME}`,
    description: 'Shipping fees, free delivery threshold, dispatch windows, and live order tracking details.',
  },
  '/refund-policy': {
    title: `Refund Policy — ${SITE_NAME}`,
    description: 'Understand refund eligibility, timelines, and failed-payment reversal procedures.',
  },
  '/returns': {
    title: `Cancellation & Returns — ${SITE_NAME}`,
    description: '30-day return window, order cancellation rules, and how to initiate a return request.',
  },
  '/cart': {
    title: `Shopping Cart — ${SITE_NAME}`,
    description: 'Review items in your shopping cart and proceed to checkout.',
    noindex: true,
  },
  '/wishlist': {
    title: `Saved Wishlist — ${SITE_NAME}`,
    description: 'View and manage products saved to your wishlist.',
    noindex: true,
  },
  '/checkout': {
    title: `Checkout — ${SITE_NAME}`,
    description: 'Secure checkout with Razorpay online payments and Cash on Delivery.',
    noindex: true,
  },
  '/login': {
    title: `Login — ${SITE_NAME}`,
    description: 'Sign in to access your orders, wishlist, and saved delivery details.',
    noindex: true,
  },
  '/signup': {
    title: `Create Account — ${SITE_NAME}`,
    description: 'Create a customer account on TARZOSPHERE AI STORE.',
    noindex: true,
  },
  '/forgot-password': {
    title: `Reset Password — ${SITE_NAME}`,
    description: 'Reset your TARZOSPHERE AI STORE account password.',
    noindex: true,
  },
  '/profile': {
    title: `My Profile — ${SITE_NAME}`,
    description: 'Manage your customer profile and default shipping address.',
    noindex: true,
  },
  '/orders': {
    title: `My Orders — ${SITE_NAME}`,
    description: 'Track and review your past orders.',
    noindex: true,
  },
  '/track-order': {
    title: `Track Order — ${SITE_NAME}`,
    description: 'Follow real-time shipment status updates for your order.',
    noindex: true,
  },
  '/order-success': {
    title: `Order Confirmed — ${SITE_NAME}`,
    description: 'Your order confirmation receipt.',
    noindex: true,
  },
  '/payment-failed': {
    title: `Payment Status — ${SITE_NAME}`,
    description: 'Review payment status and retry checkout.',
    noindex: true,
  },
  '/admin': {
    title: `Admin Console — ${SITE_NAME}`,
    description: 'Store administration dashboard.',
    noindex: true,
  },
};

function upsertMeta(selector, attrs) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement('meta');
    document.head.appendChild(el);
  }
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
}

function upsertLink(rel, href) {
  let el = document.head.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

/**
 * Dynamically updates document title, description, canonical URL, OpenGraph/Twitter tags,
 * and robots directives as the user navigates across SPA routes.
 */
export default function SeoManager() {
  const { pathname } = useLocation();

  useEffect(() => {
    const cleanPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
    const isPrivatePrefix =
      cleanPath.startsWith('/orders/') ||
      cleanPath.startsWith('/track-order/') ||
      cleanPath.startsWith('/admin');

    let meta = ROUTE_META[cleanPath];
    if (!meta && cleanPath.startsWith('/category/')) {
      const slug = decodeURIComponent(cleanPath.replace('/category/', ''))
        .replace(/-/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
      meta = {
        title: `${slug} — ${SITE_NAME}`,
        description: `Explore ${slug} products with great deals, ratings, and fast delivery at ${SITE_NAME}.`,
      };
    }

    if (!meta && cleanPath.startsWith('/products/')) {
      // ProductDetails sets product-specific title/description/JSON-LD after loading.
      upsertMeta('meta[name="robots"]', { name: 'robots', content: 'index, follow' });
      upsertLink('canonical', `${SITE_ORIGIN}${cleanPath}`);
      upsertMeta('meta[property="og:url"]', { property: 'og:url', content: `${SITE_ORIGIN}${cleanPath}` });
      return;
    }

    const resolved = meta || {
      title: `${SITE_NAME} — Shop Smarter. Discover Better.`,
      description: DEFAULT_DESC,
      noindex: isPrivatePrefix,
    };

    const canonicalUrl = `${SITE_ORIGIN}${cleanPath}`;
    const robots = resolved.noindex || isPrivatePrefix ? 'noindex, nofollow' : 'index, follow';

    document.title = resolved.title;
    upsertMeta('meta[name="description"]', { name: 'description', content: resolved.description });
    upsertMeta('meta[name="robots"]', { name: 'robots', content: robots });
    upsertMeta('meta[property="og:title"]', { property: 'og:title', content: resolved.title });
    upsertMeta('meta[property="og:description"]', { property: 'og:description', content: resolved.description });
    upsertMeta('meta[property="og:url"]', { property: 'og:url', content: canonicalUrl });
    upsertMeta('meta[name="twitter:title"]', { name: 'twitter:title', content: resolved.title });
    upsertMeta('meta[name="twitter:description"]', { name: 'twitter:description', content: resolved.description });
    upsertLink('canonical', canonicalUrl);
  }, [pathname]);

  return null;
}
