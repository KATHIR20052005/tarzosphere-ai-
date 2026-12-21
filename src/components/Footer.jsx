import { Link } from 'react-router-dom';
import { Truck, RotateCcw, ShieldCheck, Headphones } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  FREE_SHIPPING_THRESHOLD_INR,
  formatInr,
} from '../services/productService';

/**
 * Professional dark multi-column e-commerce footer with trust strip and policy links.
 */
export default function Footer() {
  const currentYear = new Date().getFullYear();
  const { user } = useAuth();

  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-trust-bar">
          <span className="footer-trust-chip">
            <Truck size={16} aria-hidden="true" />
            <span>Free Delivery above {formatInr(FREE_SHIPPING_THRESHOLD_INR)}</span>
          </span>
          <span className="footer-trust-chip">
            <RotateCcw size={16} aria-hidden="true" />
            <span>30-Day Easy Returns</span>
          </span>
          <span className="footer-trust-chip">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>Secure Razorpay & Cash on Delivery</span>
          </span>
          <span className="footer-trust-chip">
            <Headphones size={16} aria-hidden="true" />
            <span>24x7 JR Assistant Support</span>
          </span>
        </div>

        <div className="footer-grid" style={{ paddingTop: '32px' }}>
          <div>
            <Link to="/" className="footer-brand-name" aria-label="TARZOSPHERE AI STORE Home">
              <img
                src="/assets/aistudio/image_61873b75.png"
                alt="TARZOSPHERE AI STORE"
                className="brand-logo-official footer-logo-official"
                width="158"
                height="53"
                loading="lazy"
              />
            </Link>
            <p className="footer-brand-desc">
              Shop Smarter. Discover Better. Your trusted online store for electronics, fashion,
              beauty, home essentials, watches, and groceries with smart recommendations and
              live verified ratings.
            </p>
          </div>

          <div>
            <h3 className="footer-col-title">Shop Categories</h3>
            <ul className="footer-links">
              <li>
                <Link to="/products">All Products</Link>
              </li>
              <li>
                <Link to="/products?category=smartphones">Smartphones</Link>
              </li>
              <li>
                <Link to="/products?category=laptops">Laptops</Link>
              </li>
              <li>
                <Link to="/products?category=beauty">Beauty & Care</Link>
              </li>
              <li>
                <Link to="/products?category=furniture">Home & Furniture</Link>
              </li>
              <li>
                <Link to="/products?category=groceries">Groceries</Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="footer-col-title">Account & Orders</h3>
            <ul className="footer-links">
              <li>
                <Link to="/cart">Shopping Cart</Link>
              </li>
              <li>
                <Link to="/wishlist">Saved Wishlist</Link>
              </li>
              <li>
                <Link to="/checkout">Checkout</Link>
              </li>
              {user ? (
                <>
                  <li>
                    <Link to="/profile">My Profile</Link>
                  </li>
                  <li>
                    <Link to="/orders">My Orders</Link>
                  </li>
                  <li>
                    <Link to="/track-order">Track Order</Link>
                  </li>
                </>
              ) : (
                <li>
                  <Link to="/login">Login / Sign Up</Link>
                </li>
              )}
            </ul>
          </div>

          <div>
            <h3 className="footer-col-title">Customer Care &amp; Policies</h3>
            <ul className="footer-links">
              <li>
                <Link to="/about">About TarzoSphere</Link>
              </li>
              <li>
                <Link to="/contact">Contact Support</Link>
              </li>
              <li>
                <Link to="/track-order">Track Your Shipment</Link>
              </li>
              <li>
                <Link to="/shipping-policy">Shipping Policy</Link>
              </li>
              <li>
                <Link to="/refund-policy">Refund Policy</Link>
              </li>
              <li>
                <Link to="/returns">Cancellation &amp; Returns</Link>
              </li>
              <li>
                <Link to="/privacy-policy">Privacy Policy</Link>
              </li>
              <li>
                <Link to="/terms-and-conditions">Terms &amp; Conditions</Link>
              </li>
              <li>
                <a href="mailto:support@tarzosphere.example">support@tarzosphere.example</a>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <p>&copy; {currentYear} TARZOSPHERE AI. All rights reserved.</p>
          <p>Shop Smarter. Discover Better.</p>
        </div>
      </div>
    </footer>
  );
}
