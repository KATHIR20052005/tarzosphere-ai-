import { createContext, useContext, useState, useEffect, useRef } from 'react';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import {
  mergeGuestAndCloudWishlist,
  addCloudWishlistItem,
  deleteCloudWishlistItem,
  clearUserWishlist,
} from '../services/cartWishlistService';

const GUEST_WISHLIST_KEY = 'shopease_wishlist';
const WishlistContext = createContext(null);

function readGuestWishlist() {
  try {
    const raw = window.localStorage.getItem(GUEST_WISHLIST_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeGuestWishlist(items) {
  try {
    window.localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors safely
  }
}

export function WishlistProvider({ children }) {
  const { user, authLoading } = useAuth();
  const { showToast } = useToast();

  const [wishlistItems, setWishlistItems] = useState(() => readGuestWishlist());
  const [wishlistSyncing, setWishlistSyncing] = useState(false);
  const previousUidRef = useRef(null);

  // Sync guest wishlist with Firestore on login/restore and clear on logout
  useEffect(() => {
    if (authLoading) return;

    const currentUid = user?.uid || null;
    const prevUid = previousUidRef.current;

    if (currentUid && prevUid !== currentUid) {
      let active = true;
      setWishlistSyncing(true);

      const guestItems = readGuestWishlist();
      mergeGuestAndCloudWishlist(currentUid, guestItems)
        .then((mergedItems) => {
          if (!active) return;
          setWishlistItems(mergedItems);
          writeGuestWishlist([]);
        })
        .catch((err) => {
          console.error('Wishlist sync error:', err);
        })
        .finally(() => {
          if (active) setWishlistSyncing(false);
        });

      previousUidRef.current = currentUid;
      return () => {
        active = false;
      };
    }

    if (!currentUid && prevUid !== null) {
      setWishlistItems([]);
      writeGuestWishlist([]);
      previousUidRef.current = null;
    }
  }, [user, authLoading]);

  // Persist guest wishlist in LocalStorage only when unauthenticated
  useEffect(() => {
    if (authLoading || user) return;
    writeGuestWishlist(wishlistItems);
  }, [wishlistItems, user, authLoading]);

  const isInWishlist = (productId) =>
    wishlistItems.some((item) => Number(item.id) === Number(productId));

  const addToWishlist = (product, selectedColor = '') => {
    if (!product || !product.id) return;
    const numId = Math.round(Number(product.id));
    if (isInWishlist(numId)) return;

    const resolvedColor = (selectedColor || product.selectedColor || '').trim();
    const newItem = {
      id: numId,
      title: product.title,
      price: Number(product.price),
      image: product.image,
      category: product.category,
      description: product.description || '',
      rating: product.rating,
      ...(resolvedColor ? { selectedColor: resolvedColor } : {}),
    };

    setWishlistItems((prev) => {
      if (prev.some((item) => Number(item.id) === numId)) return prev;
      return [...prev, newItem];
    });

    if (user?.uid) {
      addCloudWishlistItem(user.uid, newItem).catch((err) => {
        console.error('Failed to sync wishlist item:', err);
      });
    }

    showToast(`Saved "${product.title.slice(0, 28)}..." to wishlist`, 'success');
  };

  const removeFromWishlist = (productId) => {
    const numId = Number(productId);
    const target = wishlistItems.find((item) => Number(item.id) === numId);
    setWishlistItems((prev) => prev.filter((item) => Number(item.id) !== numId));

    if (user?.uid) {
      deleteCloudWishlistItem(user.uid, numId).catch((err) => {
        console.error('Failed to remove wishlist item:', err);
      });
    }

    if (target) {
      showToast(`Removed "${target.title.slice(0, 28)}..." from wishlist`, 'info');
    }
  };

  const toggleWishlist = (product, selectedColor = '') => {
    if (!product || !product.id) return;
    if (isInWishlist(product.id)) {
      removeFromWishlist(product.id);
    } else {
      addToWishlist(product, selectedColor);
    }
  };

  const clearWishlist = async () => {
    const snapshot = [...wishlistItems];
    setWishlistItems([]);

    if (user?.uid) {
      await clearUserWishlist(user.uid, snapshot).catch((err) => {
        console.error('Failed to clear cloud wishlist:', err);
      });
    } else {
      writeGuestWishlist([]);
    }

    showToast('Wishlist cleared', 'info');
  };

  const value = {
    wishlistItems,
    wishlistSyncing,
    addToWishlist,
    removeFromWishlist,
    toggleWishlist,
    isInWishlist,
    clearWishlist,
    wishlistCount: wishlistItems.length,
  };

  return (
    <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>
  );
}

export function useWishlist() {
  const context = useContext(WishlistContext);
  if (!context) {
    throw new Error('useWishlist must be used within a WishlistProvider');
  }
  return context;
}
