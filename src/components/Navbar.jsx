import { useState, useEffect, useRef } from 'react';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
  Heart,
  ShoppingCart,
  Menu,
  X,
  User,
  Package,
  Truck,
  LogOut,
  ShieldCheck,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import SearchBar from './SearchBar';

const CATEGORY_DROPDOWNS = [
  {
    label: 'Electronics',
    to: '/products?category=smartphones',
    items: [
      { label: 'Smartphones', to: '/products?category=smartphones' },
      { label: 'Laptops', to: '/products?category=laptops' },
      { label: 'Tablets', to: '/products?category=tablets' },
      { label: 'Mobile Accessories', to: '/products?category=mobile-accessories' },
    ],
  },
  {
    label: 'Fashion',
    to: '/products?category=mens-shirts',
    items: [
      { label: "Men's Shirts", to: '/products?category=mens-shirts' },
      { label: "Men's Shoes", to: '/products?category=mens-shoes' },
      { label: "Women's Dresses", to: '/products?category=womens-dresses' },
      { label: "Women's Shoes", to: '/products?category=womens-shoes' },
      { label: "Women's Bags", to: '/products?category=womens-bags' },
      { label: 'Tops', to: '/products?category=tops' },
    ],
  },
  {
    label: 'Beauty & Care',
    to: '/products?category=beauty',
    items: [
      { label: 'Beauty & Makeup', to: '/products?category=beauty' },
      { label: 'Skin Care', to: '/products?category=skin-care' },
      { label: 'Fragrances', to: '/products?category=fragrances' },
    ],
  },
  {
    label: 'Home & Furniture',
    to: '/products?category=furniture',
    items: [
      { label: 'Furniture', to: '/products?category=furniture' },
      { label: 'Home Decoration', to: '/products?category=home-decoration' },
      { label: 'Kitchen Accessories', to: '/products?category=kitchen-accessories' },
    ],
  },
  {
    label: 'Watches & Style',
    to: '/products?category=mens-watches',
    items: [
      { label: "Men's Watches", to: '/products?category=mens-watches' },
      { label: "Women's Watches", to: '/products?category=womens-watches' },
      { label: "Women's Jewellery", to: '/products?category=womens-jewellery' },
      { label: 'Sunglasses', to: '/products?category=sunglasses' },
    ],
  },
  {
    label: 'Groceries',
    to: '/products?category=groceries',
    items: [
      { label: 'All Groceries', to: '/products?category=groceries' },
      { label: 'Sports Accessories', to: '/products?category=sports-accessories' },
    ],
  },
];

/**
 * Two-level e-commerce header:
 * Row 1 (#2874F0): Brand wordmark, large white center search bar, Login/Account dropdown, Wishlist, Cart.
 * Row 2 (#FFFFFF): Horizontal category navigation with hover dropdown menus.
 */
export default function Navbar() {
  const { user, isAdmin, logout, authLoading } = useAuth();
  const { totalItems } = useCart();
  const { wishlistCount } = useWishlist();
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    setMobileMenuOpen(false);
    setAccountOpen(false);
  }, [location.pathname, location.hash, location.search]);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (accountRef.current && !accountRef.current.contains(event.target)) {
        setAccountOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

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
      setAccountOpen(false);
      navigate('/');
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  const displayName = user?.displayName
    ? user.displayName.split(' ')[0]
    : user?.email
      ? user.email.split('@')[0]
      : 'Account';

  return (
    <header className="site-header">
      {/* Row 1: Primary Blue Header */}
      <div className="header-top-row">
        <div className="container">
          <div className="navbar-inner">
            <Link to="/" className="brand-link" aria-label="TARZOSPHERE AI Home">
              <span className="brand-logo" aria-hidden="true">
                <img
                  src="/assets/aistudio/image_90cbec90.png"
                  alt=""
                  className="brand-logo-img"
                />
              </span>
              <span className="brand-text-stack">
                <span className="brand-wordmark">TARZOSPHERE</span>
                <span className="brand-tagline">AI Store</span>
              </span>
            </Link>

            <div className="header-search-wrap">
              <SearchBar
                value={searchQuery}
                onChange={setSearchQuery}
                onSubmit={handleSearchSubmit}
                onClear={() => setSearchQuery('')}
                placeholder="Search for products, brands and more..."
                wide
                headerStyle
              />
            </div>

            <div className="nav-actions">
              <div className="nav-auth-group">
                {!authLoading &&
                  (user ? (
                    <div className="account-menu-wrap" ref={accountRef}>
                      <button
                        type="button"
                        className="account-menu-trigger"
                        onClick={() => setAccountOpen((prev) => !prev)}
                        aria-expanded={accountOpen}
                        aria-haspopup="menu"
                      >
                        <User size={16} aria-hidden="true" />
                        <span>{displayName}</span>
                        <ChevronDown size={14} aria-hidden="true" />
                      </button>

                      {accountOpen && (
                        <div className="account-dropdown" role="menu">
                          <div className="account-dropdown-head">
                            <div className="account-dropdown-name">
                              {user.displayName || 'TarzoSphere Member'}
                            </div>
                            <div className="account-dropdown-email">
                              {user.email || user.phoneNumber || ''}
                            </div>
                          </div>
                          {isAdmin && (
                            <Link to="/admin" className="account-dropdown-item" role="menuitem">
                              <ShieldCheck size={15} aria-hidden="true" />
                              <span>Admin Dashboard</span>
                            </Link>
                          )}
                          <Link to="/profile" className="account-dropdown-item" role="menuitem">
                            <User size={15} aria-hidden="true" />
                            <span>My Profile</span>
                          </Link>
                          <Link to="/orders" className="account-dropdown-item" role="menuitem">
                            <Package size={15} aria-hidden="true" />
                            <span>My Orders</span>
                          </Link>
                          <Link to="/track-order" className="account-dropdown-item" role="menuitem">
                            <Truck size={15} aria-hidden="true" />
                            <span>Track Order</span>
                          </Link>
                          <Link to="/wishlist" className="account-dropdown-item" role="menuitem">
                            <Heart size={15} aria-hidden="true" />
                            <span>Wishlist ({wishlistCount})</span>
                          </Link>
                          <button
                            type="button"
                            className="account-dropdown-item danger"
                            role="menuitem"
                            onClick={handleLogoutClick}
                          >
                            <LogOut size={15} aria-hidden="true" />
                            <span>Logout</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <Link to="/login" className="nav-login-btn">
                      Login
                    </Link>
                  ))}
              </div>

              <Link
                to="/wishlist"
                className="icon-action-link"
                aria-label={`Wishlist with ${wishlistCount} items`}
                title="Wishlist"
              >
                <Heart size={18} aria-hidden="true" />
                <span className="action-label">Wishlist</span>
                {wishlistCount > 0 && (
                  <span className="header-badge-count">{wishlistCount}</span>
                )}
              </Link>

              <Link
                to="/cart"
                className="icon-action-link cart-primary"
                aria-label={`Shopping cart with ${totalItems} items`}
                title="Cart"
              >
                <ShoppingCart size={18} aria-hidden="true" />
                <span className="action-label">Cart</span>
                <span className="header-badge-count">{totalItems}</span>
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

          {/* Compact mobile search bar nested directly under blue header row */}
          <div className="header-mobile-search">
            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              onSubmit={handleSearchSubmit}
              onClear={() => setSearchQuery('')}
              placeholder="Search products, brands..."
              wide
              headerStyle
            />
          </div>
        </div>
      </div>

      {/* Row 2: White Horizontal Category Navigation with Dropdown Menus */}
      <nav className="header-subnav" aria-label="Product categories">
        <div className="container subnav-inner">
          <ul className="subnav-list">
            <li className="subnav-item">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  `subnav-trigger ${isActive && !location.hash ? 'active' : ''}`
                }
              >
                Home
              </NavLink>
            </li>
            <li className="subnav-item">
              <NavLink
                to="/products"
                className={({ isActive }) => `subnav-trigger ${isActive ? 'active' : ''}`}
              >
                All Products
              </NavLink>
            </li>
            {CATEGORY_DROPDOWNS.map((group) => (
              <li key={group.label} className="subnav-item">
                <Link to={group.to} className="subnav-trigger">
                  <span>{group.label}</span>
                  <ChevronDown size={13} className="subnav-chevron" aria-hidden="true" />
                </Link>
                <div className="subnav-dropdown" role="menu">
                  {group.items.map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      className="subnav-dropdown-link"
                      role="menuitem"
                    >
                      <span>{item.label}</span>
                    </Link>
                  ))}
                </div>
              </li>
            ))}
          </ul>

          <div className="subnav-quick-links">
            <Link to="/track-order" className="subnav-utility-link">
              Track Order
            </Link>
            <Link to="/about" className="subnav-utility-link">
              About
            </Link>
            <Link to="/contact" className="subnav-utility-link">
              Help
            </Link>
          </div>
        </div>
      </nav>

      {/* Mobile Drawer */}
      <div className={`mobile-drawer ${mobileMenuOpen ? 'open' : ''}`}>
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
              All Products
            </NavLink>
          </li>

          <li className="mobile-nav-section-title">Shop Categories</li>
          {CATEGORY_DROPDOWNS.map((group) => (
            <li key={group.label}>
              <Link to={group.to} className="mobile-nav-link">
                <span>{group.label}</span>
              </Link>
            </li>
          ))}

          <li className="mobile-nav-divider" aria-hidden="true" />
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
              Contact & Help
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
                    Login / Sign Up
                  </NavLink>
                </li>
              </>
            ))}
        </ul>
      </div>
    </header>
  );
}
