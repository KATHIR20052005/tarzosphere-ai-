import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/**
 * Site-wide footer with brand summary, store navigation, and customer care links.
 */
export default function Footer() {
  const currentYear = new Date().getFullYear();
  const { user } = useAuth();

  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <Link to="/" className="footer-brand-name">
              <span className="brand-logo" aria-hidden="true">
                <img
                  src="/assets/aistudio/image_90cbec90.png"
                  alt=""
                  className="brand-logo-img"
                />
              </span>
              <span>TARZOSPHERE AI</span>
            </Link>
            <p className="footer-brand-desc">
              Shop Smarter. Discover Better. An AI-powered online storefront curated for everyday
              electronics, beauty, fragrances, furniture, and wardrobe essentials with JR assistant
              and smart recommendations.
            </p>
          </div>

          <div>
            <h3 className="footer-col-title">Shop</h3>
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
                <Link to="/products?category=beauty">Beauty</Link>
              </li>
              <li>
                <Link to="/products?category=fragrances">Fragrances</Link>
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
                  <Link to="/login">Sign In / Create Account</Link>
                </li>
              )}
            </ul>
          </div>

          <div>
            <h3 className="footer-col-title">Company</h3>
            <ul className="footer-links">
              <li>
                <Link to="/about">About TARZOSPHERE AI</Link>
              </li>
              <li>
                <Link to="/contact">Contact Support</Link>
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
