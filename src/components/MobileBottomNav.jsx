import { NavLink } from 'react-router-dom';
import { Home, LayoutGrid, Heart, ShoppingCart, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';

/**
 * Compact mobile bottom navigation bar displayed on viewports <= 640px.
 */
export default function MobileBottomNav() {
  const { user } = useAuth();
  const { totalItems } = useCart();
  const { wishlistCount } = useWishlist();

  return (
    <nav className="mobile-bottom-nav" aria-label="Mobile quick navigation">
      <NavLink
        to="/"
        end
        className={({ isActive }) => `mobile-bottom-link ${isActive ? 'active' : ''}`}
      >
        <Home size={19} aria-hidden="true" />
        <span>Home</span>
      </NavLink>

      <NavLink
        to="/products"
        className={({ isActive }) => `mobile-bottom-link ${isActive ? 'active' : ''}`}
      >
        <LayoutGrid size={19} aria-hidden="true" />
        <span>Shop</span>
      </NavLink>

      <NavLink
        to="/wishlist"
        className={({ isActive }) => `mobile-bottom-link ${isActive ? 'active' : ''}`}
      >
        <Heart size={19} aria-hidden="true" />
        {wishlistCount > 0 && (
          <span className="mobile-bottom-badge">{wishlistCount}</span>
        )}
        <span>Wishlist</span>
      </NavLink>

      <NavLink
        to="/cart"
        className={({ isActive }) => `mobile-bottom-link ${isActive ? 'active' : ''}`}
      >
        <ShoppingCart size={19} aria-hidden="true" />
        {totalItems > 0 && (
          <span className="mobile-bottom-badge">{totalItems}</span>
        )}
        <span>Cart</span>
      </NavLink>

      <NavLink
        to={user ? '/orders' : '/login'}
        className={({ isActive }) => `mobile-bottom-link ${isActive ? 'active' : ''}`}
      >
        <User size={19} aria-hidden="true" />
        <span>{user ? 'Orders' : 'Login'}</span>
      </NavLink>
    </nav>
  );
}
