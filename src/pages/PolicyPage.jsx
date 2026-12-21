import { Link } from 'react-router-dom';
import { ShieldCheck, FileText, Truck, RefreshCw, RotateCcw, Mail } from 'lucide-react';
import {
  FREE_SHIPPING_THRESHOLD_INR,
  STANDARD_SHIPPING_FEE_INR,
  formatInr,
} from '../services/productService';

const LAST_UPDATED = 'December 2026';

const POLICY_CONFIG = {
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'How TARZOSPHERE AI STORE collects, uses, and safeguards your personal information.',
    icon: ShieldCheck,
    sections: [
      {
        heading: '1. Information We Collect',
        body: 'When you create an account, place an order, submit a review, or contact support, we collect only the information needed to fulfill your request:',
        bullets: [
          'Account profile details such as name, email address, and optional profile photo provided through authentication.',
          'Delivery details including recipient name, mobile number, shipping address, city, state, and PIN code.',
          'Order history, cart items, wishlist items, and product browsing history used to sync your shopping experience across devices.',
          'Payment reference IDs returned by Razorpay. Card numbers, CVV codes, and UPI PINs are never stored on our servers.',
        ],
      },
      {
        heading: '2. How We Use Your Information',
        bullets: [
          'Process, verify, pack, ship, and update you on your orders.',
          'Verify online payments securely through server-side signature validation.',
          'Provide personalized product recommendations and review summaries using real store data.',
          'Respond to customer support inquiries and prevent fraudulent activity.',
        ],
      },
      {
        heading: '3. Data Protection & Third-Party Services',
        body: 'We rely on Firebase Authentication and Cloud Firestore with owner-scoped security rules for account and order storage, and Razorpay for PCI-DSS compliant payment processing. We do not sell your personal information to third-party advertisers.',
      },
      {
        heading: '4. Your Rights & Contact',
        body: 'You may update your profile address details anytime from My Profile or request deletion/export assistance by emailing support@tarzosphere.example.',
      },
    ],
  },
  terms: {
    title: 'Terms & Conditions',
    subtitle: 'Terms governing your access to and purchases from TARZOSPHERE AI STORE.',
    icon: FileText,
    sections: [
      {
        heading: '1. Account Responsibility',
        body: 'You are responsible for maintaining the confidentiality of your account credentials and for all orders placed under your account. Please provide accurate delivery details to avoid shipment delays.',
      },
      {
        heading: '2. Pricing, Currency & Availability',
        body: 'All product prices are displayed in Indian Rupees (INR / ₹). Final payable amounts—including shipping charges and applicable discounts—are verified server-side prior to Razorpay order creation. Stock availability is updated upon order confirmation.',
      },
      {
        heading: '3. Payments & Order Acceptance',
        bullets: [
          'Online payments (UPI, Cards, NetBanking, Wallets) are processed through Razorpay and confirmed only after server-side signature and status verification.',
          'Cash on Delivery (COD) orders are placed in Pending status until store confirmation.',
          'We reserve the right to cancel orders in rare cases of stock exhaustion, pricing errors, or suspected fraud.',
        ],
      },
      {
        heading: '4. Customer Reviews & Conduct',
        body: 'Submitted reviews should reflect genuine feedback about the product. Abusive, misleading, or spam content may be removed by store administrators.',
      },
      {
        heading: '5. Intellectual Property',
        body: 'The TARZOSPHERE AI STORE name, logo, layout, and original storefront content are protected and may not be reused without written permission.',
      },
    ],
  },
  shipping: {
    title: 'Shipping Policy',
    subtitle: 'Transparent delivery fees, dispatch timelines, and live tracking details.',
    icon: Truck,
    sections: [
      {
        heading: '1. Shipping Charges',
        bullets: [
          `Free standard delivery on all eligible orders worth ${formatInr(FREE_SHIPPING_THRESHOLD_INR)} or more.`,
          `A flat standard shipping fee of ${formatInr(STANDARD_SHIPPING_FEE_INR)} applies to orders below ${formatInr(FREE_SHIPPING_THRESHOLD_INR)}.`,
        ],
      },
      {
        heading: '2. Processing & Estimated Delivery',
        body: 'Orders are typically verified and packed within 1–2 business days. Estimated delivery takes 5–7 business days from order confirmation depending on your PIN code and courier serviceability.',
      },
      {
        heading: '3. Live Order Tracking',
        body: 'Signed-in customers can follow real-time fulfillment milestones—Order Placed, Confirmed & Packed, Shipped / In Transit, and Delivered—directly from the Track Order page.',
      },
      {
        heading: '4. Delivery Attempts',
        body: 'Please ensure your contact phone number is reachable during delivery hours. If you need address corrections before dispatch, reach out via our Contact Support page.',
      },
    ],
  },
  refund: {
    title: 'Refund Policy',
    subtitle: 'Clear guidelines on payment reversals, failed transactions, and refund timelines.',
    icon: RefreshCw,
    sections: [
      {
        heading: '1. Eligibility for Refunds',
        bullets: [
          'Verified duplicate or failed-order online charges where payment was debited but no order was confirmed.',
          'Approved cancellations submitted before dispatch.',
          'Eligible items returned in unused condition within the 30-day return window.',
        ],
      },
      {
        heading: '2. Refund Method & Timelines',
        body: 'Approved refunds for Razorpay online orders are initiated back to the original payment method (UPI, Card, NetBanking, or Wallet). Depending on your bank or payment provider, funds typically reflect within 5–7 business days.',
      },
      {
        heading: '3. Failed or Pending Online Payments',
        body: 'If your Razorpay checkout is interrupted or declined, no stock is deducted and the order remains unpaid. If money was debited by your bank, it is usually reversed automatically within 5–7 business days. You can also contact support with your Order ID and Payment Reference ID.',
      },
    ],
  },
  returns: {
    title: 'Cancellation & Returns',
    subtitle: 'How to cancel pending orders or request a return within 30 days of delivery.',
    icon: RotateCcw,
    sections: [
      {
        heading: '1. 30-Day Return Window',
        body: 'Most unused products in their original packaging with tags, accessories, and proof of purchase are eligible for return or replacement within 30 days of delivery.',
      },
      {
        heading: '2. Order Cancellation',
        body: 'Orders may be cancelled prior to shipment by contacting Customer Support with your Order Reference ID. Once shipped, standard return procedures apply after delivery.',
      },
      {
        heading: '3. Non-Returnable Items',
        bullets: [
          'Opened personal care, beauty, or perishable grocery items for hygiene and safety reasons.',
          'Products damaged due to misuse, unauthorized repair, or missing original components.',
        ],
      },
      {
        heading: '4. How to Request a Return',
        body: 'Visit the Contact Support page or email support@tarzosphere.example with your Order ID, item name, and reason for return. Our team will verify eligibility and guide you through pickup.',
      },
    ],
  },
};

const ALL_POLICY_LINKS = [
  { to: '/privacy-policy', label: 'Privacy Policy' },
  { to: '/terms-and-conditions', label: 'Terms & Conditions' },
  { to: '/shipping-policy', label: 'Shipping Policy' },
  { to: '/refund-policy', label: 'Refund Policy' },
  { to: '/returns', label: 'Cancellation & Returns' },
];

export default function PolicyPage({ type = 'privacy' }) {
  const config = POLICY_CONFIG[type] || POLICY_CONFIG.privacy;
  const Icon = config.icon;

  return (
    <div>
      <section className="page-header">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <span>{config.title}</span>
          </nav>
          <h1 className="page-title">{config.title}</h1>
          <p className="page-subtitle">{config.subtitle}</p>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <article className="policy-page-card">
            <div className="policy-meta-bar">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600, color: 'var(--brand-blue)' }}>
                <Icon size={16} aria-hidden="true" />
                <span>TARZOSPHERE AI STORE Policy</span>
              </span>
              <span>Last updated: {LAST_UPDATED}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Mail size={14} aria-hidden="true" />
                <a href="mailto:support@tarzosphere.example" style={{ color: 'var(--brand-blue)' }}>
                  support@tarzosphere.example
                </a>
              </span>
            </div>

            {config.sections.map((section) => (
              <section key={section.heading} className="policy-section">
                <h2>{section.heading}</h2>
                {section.body && <p>{section.body}</p>}
                {Array.isArray(section.bullets) && (
                  <ul>
                    {section.bullets.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}

            <div className="policy-links-grid" aria-label="Related policies">
              {ALL_POLICY_LINKS.map((link) => (
                <Link key={link.to} to={link.to} className="btn btn-secondary btn-sm">
                  {link.label}
                </Link>
              ))}
              <Link to="/contact" className="btn btn-primary btn-sm">
                Contact Support
              </Link>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
}
