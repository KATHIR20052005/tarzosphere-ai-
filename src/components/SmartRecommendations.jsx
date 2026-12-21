import { useState, useEffect } from 'react';
import { Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWishlist } from '../context/WishlistContext';
import { fetchSmartRecommendations } from '../services/aiService';
import { getBrowsingHistoryIds } from '../services/historyService';
import { getUserOrders } from '../services/orderService';
import { getAllProducts } from '../services/productService';
import ProductGrid from './ProductGrid';

/**
 * Renders database-grounded Personalized, Similar, or Frequently Bought Together recommendations.
 */
export default function SmartRecommendations({
  mode = 'personalized',
  currentProductId,
  allProductsOverride,
  title,
  kicker = 'Smart Recommendations',
}) {
  const { user } = useAuth();
  const { wishlistItems } = useWishlist();

  const [items, setItems] = useState([]);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      try {
        const [catalog, historyIds, userOrders] = await Promise.all([
          allProductsOverride ? Promise.resolve(allProductsOverride) : getAllProducts(),
          getBrowsingHistoryIds(user?.uid || null),
          user?.uid ? getUserOrders(user.uid).catch(() => []) : Promise.resolve([]),
        ]);

        if (!active || !catalog || catalog.length === 0) return;

        const wishlistIds = wishlistItems.map((item) => String(item.id));
        const purchasedIds = userOrders
          .flatMap((order) => order.items || [])
          .map((item) => String(item.id));
        const customProducts = catalog.filter((p) => p.source === 'firestore');

        const recs = await fetchSmartRecommendations({
          currentProductId,
          browsingHistoryIds: historyIds,
          wishlistIds,
          purchasedIds,
          customProducts,
        });

        if (!active) return;

        const targetIds =
          mode === 'similar'
            ? recs.similarIds
            : mode === 'together'
              ? recs.frequentlyBoughtTogetherIds
              : recs.personalizedIds;

        const byId = new Map(catalog.map((p) => [String(p.id), p]));
        const matched = (targetIds || []).map((id) => byId.get(String(id))).filter(Boolean);

        setItems(matched);
        setReason(recs.reason || '');
      } catch (err) {
        console.warn('Smart recommendations unavailable:', err?.message || err);
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [mode, currentProductId, user?.uid, wishlistItems.length, allProductsOverride]);

  if (loading || items.length === 0) {
    return null;
  }

  const resolvedTitle =
    title ||
    (mode === 'similar'
      ? 'Similar Products'
      : mode === 'together'
        ? 'Frequently Bought Together'
        : 'Recommended for You');

  return (
    <section className="section" style={{ paddingTop: '6px', paddingBottom: '6px' }}>
      <div className="container">
        <div className="shelf-card">
          <div className="shelf-header">
            <div className="shelf-header-left">
              <span
                className="shelf-kicker"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <Sparkles size={12} aria-hidden="true" />
                <span>{kicker}</span>
              </span>
              <h2 className="shelf-title">{resolvedTitle}</h2>
              {mode === 'personalized' && reason && (
                <p className="shelf-subtitle">{reason}</p>
              )}
            </div>
          </div>
          <ProductGrid products={items} />
        </div>
      </div>
    </section>
  );
}
