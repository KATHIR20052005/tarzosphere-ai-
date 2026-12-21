import { NavLink } from 'react-router-dom';
import { Home, LayoutGrid, Search, Heart, ShoppingCart } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';

/**
 * Compact mobile bottom navigation bar displayed on viewports <= 640px:
 * Home | Categories | Search | Wishlist | Cart
 */
export default function MobileBottomNav() {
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
        to="/#categories"
        className={() => 'mobile-bottom-link'}
      >
        <LayoutGrid size={19} aria-hidden="true" />
        <span>Categories</span>
      </NavLink>

      <NavLink
        to="/search"
        className={({ isActive }) => `mobile-bottom-link ${isActive ? 'active' : ''}`}
      >
        <Search size={19} aria-hidden="true" />
        <span>Search</span>
      </NavLink>

      <NavLink
        to="/wishlist"
        className={({ isActive }) => `mobile-bottom-link ${isActive ? 'active' : ''}`}
      >
        <Heart size={19} aria-hidden="true" />
        {wishlistCount > 0 && (
          <span className="mobile-bottom-badge" aria-label={`${wishlistCount} saved items`}>
            {wishlistCount}
          </span>
        )}
        <span>Wishlist</span>
      </NavLink>

      <NavLink
        to="/cart"
        className={({ isActive }) => `mobile-bottom-link ${isActive ? 'active' : ''}`}
      >
        <ShoppingCart size={19} aria-hidden="true" />
        {totalItems > 0 && (
          <span className="mobile-bottom-badge" aria-label={`${totalItems} items in cart`}>
            {totalItems}
          </span>
        )}
        <span>Cart</span>
      </NavLink>
    </nav>
  );
}
