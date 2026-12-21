import { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import {
  mergeGuestAndCloudCart,
  upsertCartItem,
  deleteCartItem,
  clearUserCart,
  getCartItemDocId,
} from '../services/cartWishlistService';
import { getClothingColorVariants } from '../services/productService';

const GUEST_CART_KEY = 'shopease_cart';
const CartContext = createContext(null);

export function getCartItemKey(itemOrId, selectedColor = '') {
  if (itemOrId && typeof itemOrId === 'object') {
    return getCartItemDocId(itemOrId.id, itemOrId.selectedColor || '');
  }
  return getCartItemDocId(itemOrId, selectedColor);
}

function readGuestCart() {
  try {
    const raw = window.localStorage.getItem(GUEST_CART_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeGuestCart(items) {
  try {
    window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors safely
  }
}

export function CartProvider({ children }) {
  const { user, authLoading } = useAuth();
  const { showToast } = useToast();

  const [cartItems, setCartItems] = useState(() => readGuestCart());
  const [cartSyncing, setCartSyncing] = useState(false);
  const previousUidRef = useRef(null);

  // Synchronize guest LocalStorage cart and Firestore cloud cart on auth transitions
  useEffect(() => {
    if (authLoading) return;

    const currentUid = user?.uid || null;
    const prevUid = previousUidRef.current;

    if (currentUid && prevUid !== currentUid) {
      let active = true;
      setCartSyncing(true);

      const guestItems = readGuestCart();
      mergeGuestAndCloudCart(currentUid, guestItems)
        .then((mergedItems) => {
          if (!active) return;
          setCartItems(mergedItems);
          writeGuestCart([]);
        })
        .catch((err) => {
          console.error('Cart sync error:', err);
        })
        .finally(() => {
          if (active) setCartSyncing(false);
        });

      previousUidRef.current = currentUid;
      return () => {
        active = false;
      };
    }

    if (!currentUid && prevUid !== null) {
      // Clear visible cart when customer logs out
      setCartItems([]);
      writeGuestCart([]);
      previousUidRef.current = null;
    }
  }, [user, authLoading]);

  // Persist guest cart to LocalStorage only when unauthenticated
  useEffect(() => {
    if (authLoading || user) return;
    writeGuestCart(cartItems);
  }, [cartItems, user, authLoading]);

  const findItemIndex = (items, targetKeyOrId) => {
    if (typeof targetKeyOrId === 'string') {
      return items.findIndex((item) => getCartItemKey(item) === targetKeyOrId);
    }
    if (targetKeyOrId && typeof targetKeyOrId === 'object') {
      const targetKey = getCartItemKey(targetKeyOrId);
      return items.findIndex((item) => getCartItemKey(item) === targetKey);
    }
    return items.findIndex((item) => Number(item.id) === Number(targetKeyOrId));
  };

  const addToCart = (product, quantity = 1, selectedColor = '') => {
    if (!product || !product.id) return;
    const safeQty = Math.max(1, Math.min(99, Math.round(Number(quantity) || 1)));
    const defaultVariants = getClothingColorVariants(product);
    const resolvedColor =
      (selectedColor || product.selectedColor || defaultVariants[0]?.name || '').trim();

    const targetKey = getCartItemKey(product.id, resolvedColor);
    const existing = cartItems.find((item) => getCartItemKey(item) === targetKey);

    const updatedItem = existing
      ? { ...existing, quantity: Math.min(99, existing.quantity + safeQty) }
      : {
          id: Math.round(Number(product.id)),
          title: product.title,
          price: Number(product.price),
          image: product.image,
          category: product.category,
          rating: product.rating,
          quantity: safeQty,
          ...(resolvedColor ? { selectedColor: resolvedColor } : {}),
        };

    setCartItems((prev) => {
      const found = prev.find((item) => getCartItemKey(item) === targetKey);
      if (found) {
        return prev.map((item) =>
          getCartItemKey(item) === targetKey ? updatedItem : item
        );
      }
      return [...prev, updatedItem];
    });

    if (user?.uid) {
      upsertCartItem(user.uid, updatedItem).catch((err) => {
        console.error('Failed to sync added cart item:', err);
      });
    }

    const colorNote = resolvedColor ? ` (${resolvedColor})` : '';
    showToast(
      `Added "${product.title.slice(0, 28)}${product.title.length > 28 ? '...' : ''}"${colorNote} to cart`,
      'success'
    );
  };

  const removeFromCart = (targetKeyOrId) => {
    const idx = findItemIndex(cartItems, targetKeyOrId);
    const target = idx >= 0 ? cartItems[idx] : null;
    if (!target) return;

    const targetKey = getCartItemKey(target);
    setCartItems((prev) => prev.filter((item) => getCartItemKey(item) !== targetKey));

    if (user?.uid) {
      deleteCartItem(user.uid, target.id, target.selectedColor || '').catch((err) => {
        console.error('Failed to remove cart item:', err);
      });
    }

    showToast(`Removed "${target.title.slice(0, 28)}..." from cart`, 'info');
  };

  const increaseQuantity = (targetKeyOrId) => {
    const idx = findItemIndex(cartItems, targetKeyOrId);
    const target = idx >= 0 ? cartItems[idx] : null;
    if (!target) return;

    const targetKey = getCartItemKey(target);
    const updated = { ...target, quantity: Math.min(99, target.quantity + 1) };
    setCartItems((prev) =>
      prev.map((item) => (getCartItemKey(item) === targetKey ? updated : item))
    );

    if (user?.uid) {
      upsertCartItem(user.uid, updated).catch((err) => {
        console.error('Failed to update cart quantity:', err);
      });
    }
  };

  const decreaseQuantity = (targetKeyOrId) => {
    const idx = findItemIndex(cartItems, targetKeyOrId);
    const target = idx >= 0 ? cartItems[idx] : null;
    if (!target) return;

    if (target.quantity <= 1) {
      removeFromCart(target);
      return;
    }

    const targetKey = getCartItemKey(target);
    const updated = { ...target, quantity: target.quantity - 1 };
    setCartItems((prev) =>
      prev.map((item) => (getCartItemKey(item) === targetKey ? updated : item))
    );

    if (user?.uid) {
      upsertCartItem(user.uid, updated).catch((err) => {
        console.error('Failed to update cart quantity:', err);
      });
    }
  };

  const updateQuantity = (targetKeyOrId, quantity) => {
    const parsed = Number(quantity);
    if (Number.isNaN(parsed) || parsed <= 0) {
      removeFromCart(targetKeyOrId);
      return;
    }

    const idx = findItemIndex(cartItems, targetKeyOrId);
    const target = idx >= 0 ? cartItems[idx] : null;
    if (!target) return;

    const targetKey = getCartItemKey(target);
    const updated = { ...target, quantity: Math.min(99, Math.round(parsed)) };
    setCartItems((prev) =>
      prev.map((item) => (getCartItemKey(item) === targetKey ? updated : item))
    );

    if (user?.uid) {
      upsertCartItem(user.uid, updated).catch((err) => {
        console.error('Failed to update cart quantity:', err);
      });
    }
  };

  const clearCart = async (silent = false) => {
    const currentSnapshot = [...cartItems];
    setCartItems([]);

    if (user?.uid) {
      await clearUserCart(user.uid, currentSnapshot).catch((err) => {
        console.error('Failed to clear cloud cart:', err);
      });
    } else {
      writeGuestCart([]);
    }

    if (!silent) {
      showToast('Shopping cart cleared', 'info');
    }
  };

  const isInCart = (productId, selectedColor = '') => {
    if (selectedColor) {
      const targetKey = getCartItemKey(productId, selectedColor);
      return cartItems.some((item) => getCartItemKey(item) === targetKey);
    }
    return cartItems.some((item) => Number(item.id) === Number(productId));
  };

  const totalItems = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const subtotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [cartItems]
  );

  const value = {
    cartItems,
    cartSyncing,
    addToCart,
    removeFromCart,
    increaseQuantity,
    decreaseQuantity,
    updateQuantity,
    clearCart,
    isInCart,
    totalItems,
    subtotal,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
