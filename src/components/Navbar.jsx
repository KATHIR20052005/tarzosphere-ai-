import { useState, useEffect } from 'react';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
  Heart,
  ShoppingBag,
  Menu,
  X,
  User,
  Package,
  Truck,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import SearchBar from './SearchBar';

/**
 * Primary top navigation bar with brand wordmark, navigation links,
 * live search bar, account controls, wishlist counter, cart counter, and mobile drawer.
 */
export default function Navbar() {
  const { user, isAdmin, logout, authLoading } = useAuth();
  const { totalItems } = useCart();
  const { wishlistCount } = useWishlist();
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  // Close mobile drawer on route navigation
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.hash, location.search]);

  const handleSearchSubmit = (query) => {
    const trimmed = query.trim();
    if (trimmed) {
      navigate(`/products?search=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/products');
    }
    setMobileMenuOpen(false);
  };

  const handleLogoutClick = async () => {
    try {
      await logout();
      setMobileMenuOpen(false);
      navigate('/');
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  return (
    <header className="site-header">
      <div className="container navbar-inner">
        <Link to="/" className="brand-link" aria-label="TARZOSPHERE AI Home">
          <span className="brand-logo" aria-hidden="true">
            <img
              src="/assets/aistudio/image_90cbec90.png"
              alt=""
              className="brand-logo-img"
            />
          </span>
          <span>TARZOSPHERE AI</span>
        </Link>

        <nav aria-label="Primary navigation">
          <ul className="nav-links">
            <li>
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  `nav-link ${isActive && !location.hash ? 'active' : ''}`
                }
              >
                Home
              </NavLink>
            </li>
            <li>
              <NavLink
                to="/products"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                Products
              </NavLink>
            </li>
            <li>
              <Link
                to="/#categories"
                className={`nav-link ${location.hash === '#categories' ? 'active' : ''}`}
              >
                Categories
              </Link>
            </li>
            <li>
              <NavLink
                to="/about"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                About
              </NavLink>
            </li>
            <li>
              <NavLink
                to="/contact"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                Contact
              </NavLink>
            </li>
          </ul>
        </nav>

        <div className="nav-actions">
          <SearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            onSubmit={handleSearchSubmit}
            onClear={() => setSearchQuery('')}
            placeholder="Search products..."
          />

          <div className="nav-auth-group">
            {!authLoading &&
              (user ? (
                <>
                  {isAdmin && (
                    <NavLink
                      to="/admin"
                      className={({ isActive }) =>
                        `nav-account-link ${isActive ? 'active' : ''}`
                      }
                      title="Admin Dashboard"
                    >
                      <ShieldCheck size={16} aria-hidden="true" />
                      <span>Admin</span>
                    </NavLink>
                  )}
                  <NavLink
                    to="/profile"
                    className={({ isActive }) =>
                      `nav-account-link ${isActive ? 'active' : ''}`
                    }
                    title="Profile"
                  >
                    <User size={16} aria-hidden="true" />
                    <span>Profile</span>
                  </NavLink>
                  <NavLink
                    to="/orders"
                    className={({ isActive }) =>
                      `nav-account-link ${isActive ? 'active' : ''}`
                    }
                    title="My Orders"
                  >
                    <Package size={16} aria-hidden="true" />
                    <span>My Orders</span>
                  </NavLink>
                  <button
                    type="button"
                    className="nav-account-btn"
                    onClick={handleLogoutClick}
                    title="Logout"
                  >
                    <LogOut size={16} aria-hidden="true" />
                    <span>Logout</span>
                  </button>
                </>
              ) : (
                <Link to="/login" className="nav-signup-link">
                  Sign In
                </Link>
              ))}
          </div>

          <Link
            to="/wishlist"
            className="icon-action-link"
            aria-label={`Wishlist with ${wishlistCount} items`}
          >
            <Heart size={18} aria-hidden="true" />
            <span className="count-indicator">{wishlistCount}</span>
          </Link>

          <Link
            to="/cart"
            className="icon-action-link cart-primary"
            aria-label={`Shopping cart with ${totalItems} items`}
          >
            <ShoppingBag size={18} aria-hidden="true" />
            <span className="action-label">Cart</span>
            <span className="count-indicator">({totalItems})</span>
          </Link>

          <button
            type="button"
            className="mobile-menu-toggle"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      <div className={`mobile-drawer ${mobileMenuOpen ? 'open' : ''}`}>
        <SearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          onSubmit={handleSearchSubmit}
          onClear={() => setSearchQuery('')}
          placeholder="Search products..."
          wide
        />

        <ul className="mobile-nav-list">
          <li>
            <NavLink
              to="/"
              end
              className={({ isActive }) => `mobile-nav-link ${isActive ? 'active' : ''}`}
            >
              Home
            </NavLink>
          </li>
          <li>
            <NavLink
              to="/products"
              className={({ isActive }) => `mobile-nav-link ${isActive ? 'active' : ''}`}
            >
              Products
            </NavLink>
          </li>
          <li>
            <Link to="/#categories" className="mobile-nav-link">
              Categories
            </Link>
          </li>
          <li>
            <NavLink
              to="/wishlist"
              className={({ isActive }) => `mobile-nav-link ${isActive ? 'active' : ''}`}
            >
              <span>Wishlist</span>
              <span className="tabular-nums">{wishlistCount}</span>
            </NavLink>
          </li>
          <li>
            <NavLink
              to="/cart"
              className={({ isActive }) => `mobile-nav-link ${isActive ? 'active' : ''}`}
            >
              <span>Shopping Cart</span>
              <span className="tabular-nums">{totalItems}</span>
            </NavLink>
          </li>
          <li>
            <NavLink
              to="/about"
              className={({ isActive }) => `mobile-nav-link ${isActive ? 'active' : ''}`}
            >
              About
            </NavLink>
          </li>
          <li>
            <NavLink
              to="/contact"
              className={({ isActive }) => `mobile-nav-link ${isActive ? 'active' : ''}`}
            >
              Contact
            </NavLink>
          </li>

          {!authLoading &&
            (user ? (
              <>
                <li className="mobile-nav-divider" aria-hidden="true" />
                {isAdmin && (
                  <li>
                    <NavLink
                      to="/admin"
                      className={({ isActive }) => `mobile-nav-link ${isActive ? 'active' : ''}`}
                    >
                      <span>Admin Dashboard</span>
                      <ShieldCheck size={16} aria-hidden="true" />
                    </NavLink>
                  </li>
                )}
                <li>
                  <NavLink
                    to="/profile"
                    className={({ isActive }) => `mobile-nav-link ${isActive ? 'active' : ''}`}
                  >
                    <span>Profile</span>
                    <User size={16} aria-hidden="true" />
                  </NavLink>
                </li>
                <li>
                  <NavLink
                    to="/orders"
                    className={({ isActive }) => `mobile-nav-link ${isActive ? 'active' : ''}`}
                  >
                    <span>My Orders</span>
                    <Package size={16} aria-hidden="true" />
                  </NavLink>
                </li>
                <li>
                  <NavLink
                    to="/track-order"
                    className={({ isActive }) => `mobile-nav-link ${isActive ? 'active' : ''}`}
                  >
                    <span>Track Order</span>
                    <Truck size={16} aria-hidden="true" />
                  </NavLink>
                </li>
                <li>
                  <button
                    type="button"
                    className="mobile-nav-link mobile-logout-btn"
                    onClick={handleLogoutClick}
                  >
                    <span>Logout</span>
                    <LogOut size={16} aria-hidden="true" />
                  </button>
                </li>
              </>
            ) : (
              <>
                <li className="mobile-nav-divider" aria-hidden="true" />
                <li>
                  <NavLink
                    to="/login"
                    className={({ isActive }) => `mobile-nav-link ${isActive ? 'active' : ''}`}
                  >
                    Sign In / Create Account
                  </NavLink>
                </li>
              </>
            ))}
        </ul>
      </div>
    </header>
  );
}
