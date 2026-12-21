import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  X,
  Send,
  Trash2,
  RotateCcw,
  ShoppingCart,
  Check,
  ExternalLink,
} from 'lucide-react';
import { sendAiChatMessage } from '../services/aiService';
import { fetchCustomProducts } from '../services/catalogDbService';
import {
  formatInr,
  getProductVariantMedia,
  getProductSizes,
} from '../services/productService';
import { useCart } from '../context/CartContext';
import ProductImage from './ProductImage';

const INITIAL_SUGGESTIONS = [
  'Show me laptops',
  'Find phones under ₹15000',
  'Show products with 4+ ratings',
];

const INITIAL_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  content:
    "Hi! I'm JR, your AI assistant at TARZOSPHERE AI. Ask me about smartphones, laptops, groceries, fragrances, prices in ₹, 4+ ratings, comparisons, or live stock — typos are auto-corrected automatically.",
  recommendedProducts: [],
  followUpSuggestions: INITIAL_SUGGESTIONS,
};

export default function AiChatWidget() {
  const { addToCart, isInCart } = useCart();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([INITIAL_MESSAGE]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedCardSizes, setSelectedCardSizes] = useState({});
  const [sizePromptIds, setSizePromptIds] = useState({});
  const bottomRef = useRef(null);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, loading]);

  const sendMessage = async (textToSend, { isRetry = false } = {}) => {
    const trimmed = String(textToSend || '').trim();
    if (!trimmed || loading) return;

    let baseMessages = messages;
    if (isRetry) {
      // Remove trailing error bubble before retrying the failed query
      baseMessages = messages.filter(
        (m, idx) => !(idx === messages.length - 1 && m.isError)
      );
      setMessages(baseMessages);
    } else {
      const userMsg = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: trimmed,
      };
      baseMessages = [...messages, userMsg];
      setMessages(baseMessages);
      setInput('');
    }

    setLoading(true);

    try {
      const historyPayload = baseMessages
        .filter((m) => m.id !== 'welcome' && !m.isError)
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content }));

      const customProducts = await fetchCustomProducts().catch(() => []);
      const result = await sendAiChatMessage({
        message: trimmed,
        history: historyPayload,
        customProducts,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: result.reply,
          wasCorrected: Boolean(result.wasCorrected),
          correctedQuery: result.correctedQuery || '',
          matchType: result.matchType || 'exact',
          recommendedProducts: Array.isArray(result.recommendedProducts)
            ? result.recommendedProducts
            : [],
          actionLinks: Array.isArray(result.actionLinks) ? result.actionLinks : [],
          followUpSuggestions: Array.isArray(result.followUpSuggestions)
            ? result.followUpSuggestions
            : [],
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          isError: true,
          retryQuery: trimmed,
          content:
            err?.message ||
            'JR is temporarily unavailable. Please tap Retry in a moment.',
          recommendedProducts: [],
          followUpSuggestions: [],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    sendMessage(input);
  };

  const handleReset = () => {
    setMessages([INITIAL_MESSAGE]);
  };

  const handleAddToCart = (product, sizeOptions = []) => {
    const selectedSize =
      selectedCardSizes[product.id] || product.requestedSize || '';
    if (sizeOptions.length > 0 && !selectedSize) {
      setSizePromptIds((prev) => ({ ...prev, [product.id]: true }));
      return;
    }
    setSizePromptIds((prev) => ({ ...prev, [product.id]: false }));
    const usdPrice =
      typeof product.priceUsd === 'number' && product.priceUsd > 0
        ? product.priceUsd
        : Number(product.priceInr || 0) / 84;
    addToCart(
      {
        id: product.id,
        title: product.title,
        price: usdPrice,
        image: product.image,
        category: product.category,
        rating: product.rating,
      },
      1,
      '',
      selectedSize
    );
  };

  return (
    <>
      {open && (
        <section
          className="ai-chat-panel"
          role="dialog"
          aria-label="JR AI Shopping Assistant"
        >
          <div className="ai-chat-header">
            <div className="ai-chat-header-title">
              <Sparkles size={18} aria-hidden="true" />
              <div>
                <strong>JR</strong>
                <small>AI Assistant · Live Catalog</small>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className="ai-icon-btn"
                onClick={handleReset}
                title="Clear conversation"
                aria-label="Clear conversation"
              >
                <Trash2 size={14} />
              </button>
              <button
                type="button"
                className="ai-icon-btn"
                onClick={() => setOpen(false)}
                title="Close assistant"
                aria-label="Close assistant"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="ai-chat-body">
            {messages.map((msg) => (
              <div key={msg.id} style={{ display: 'flex', flexDirection: 'column' }}>
                <div className={`ai-msg ${msg.isError ? 'error' : msg.role}`}>
                  {msg.wasCorrected && msg.correctedQuery && (
                    <div className="ai-autocorrect-note">
                      Auto-corrected to: <strong>{msg.correctedQuery}</strong>
                    </div>
                  )}
                  <div>{msg.content}</div>
                  {msg.isError && msg.retryQuery && (
                    <button
                      type="button"
                      className="ai-retry-btn"
                      onClick={() => sendMessage(msg.retryQuery, { isRetry: true })}
                      disabled={loading}
                    >
                      <RotateCcw size={12} aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  )}
                  {Array.isArray(msg.actionLinks) && msg.actionLinks.length > 0 && (
                    <div className="ai-policy-links">
                      {msg.actionLinks.map((linkItem) => (
                        <Link
                          key={linkItem.to}
                          to={linkItem.to}
                          className="ai-policy-link-btn"
                          onClick={() => setOpen(false)}
                        >
                          <span>{linkItem.label}</span>
                          <ExternalLink size={12} aria-hidden="true" />
                        </Link>
                      ))}
                    </div>
                  )}
                </div>

                {Array.isArray(msg.recommendedProducts) && msg.recommendedProducts.length > 0 && (
                  <div className="ai-rec-list">
                    {msg.matchType === 'similar' && (
                      <div className="ai-match-label">Closest available alternatives</div>
                    )}
                    {msg.recommendedProducts.map((product) => {
                      const media = getProductVariantMedia(product);
                      const ratingVal = Number(product.rating?.rate || 0).toFixed(1);
                      const inStock =
                        product.inStock !== false && Number(product.stockCount ?? 1) > 0;
                      const sizeOptions = Array.isArray(product.sizes)
                        ? product.sizes
                        : getProductSizes(product);
                      const chosenSize =
                        selectedCardSizes[product.id] || product.requestedSize || '';
                      const alreadyAdded =
                        sizeOptions.length > 0
                          ? Boolean(chosenSize) && isInCart(product.id, '', chosenSize)
                          : isInCart(product.id);
                      const canAdd =
                        inStock && Number.isFinite(Number(product.id));
                      const productUrl = chosenSize
                        ? `/products/${product.id}?size=${encodeURIComponent(chosenSize)}`
                        : `/products/${product.id}`;

                      return (
                        <article key={product.id} className="ai-rec-card">
                          <Link
                            to={productUrl}
                            className="ai-rec-top"
                            onClick={() => setOpen(false)}
                          >
                            <div className="ai-rec-thumb">
                              <ProductImage
                                src={media.src || product.image}
                                alt={product.title}
                              />
                            </div>
                            <div className="ai-rec-meta">
                              <div className="ai-rec-title">{product.title}</div>
                              <div className="ai-rec-price">
                                {formatInr(product.priceInr)}
                              </div>
                              <div className="ai-rec-meta-line tabular-nums">
                                {product.brand ? `${product.brand} · ` : ''}
                                ★ {ratingVal} ·{' '}
                                <span style={{ color: inStock ? '#15803d' : '#b91c1c' }}>
                                  {inStock
                                    ? `${product.stockCount ?? ''} in stock`.trim()
                                    : 'Out of stock'}
                                </span>
                              </div>
                            </div>
                          </Link>

                          {sizeOptions.length > 0 && (
                            <div className="ai-rec-size-row">
                              <div className="ai-rec-size-chips" role="radiogroup" aria-label={`Select size for ${product.title}`}>
                                {sizeOptions.map((opt) => {
                                  const active = chosenSize === opt.label;
                                  return (
                                    <button
                                      key={opt.label}
                                      type="button"
                                      role="radio"
                                      aria-checked={active}
                                      disabled={!opt.available}
                                      className={`ai-rec-size-chip ${active ? 'active' : ''}`}
                                      onClick={() => {
                                        setSelectedCardSizes((prev) => ({
                                          ...prev,
                                          [product.id]: opt.label,
                                        }));
                                        setSizePromptIds((prev) => ({
                                          ...prev,
                                          [product.id]: false,
                                        }));
                                      }}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </div>
                              {sizePromptIds[product.id] && (
                                <div className="ai-rec-size-hint">Select a size first</div>
                              )}
                            </div>
                          )}

                          <div className="ai-rec-actions">
                            <Link
                              to={productUrl}
                              className="ai-rec-btn secondary"
                              onClick={() => setOpen(false)}
                            >
                              <ExternalLink size={12} aria-hidden="true" />
                              <span>View Product</span>
                            </Link>
                            <button
                              type="button"
                              className={`ai-rec-btn primary ${alreadyAdded ? 'added' : ''}`}
                              disabled={!canAdd}
                              onClick={() => handleAddToCart(product, sizeOptions)}
                            >
                              {alreadyAdded ? (
                                <>
                                  <Check size={12} aria-hidden="true" />
                                  <span>In Cart</span>
                                </>
                              ) : (
                                <>
                                  <ShoppingCart size={12} aria-hidden="true" />
                                  <span>
                                    {!inStock
                                      ? 'Unavailable'
                                      : sizeOptions.length > 0 && !chosenSize
                                        ? 'Pick Size'
                                        : 'Add to Cart'}
                                  </span>
                                </>
                              )}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                {msg.id === messages[messages.length - 1]?.id &&
                  !loading &&
                  Array.isArray(msg.followUpSuggestions) &&
                  msg.followUpSuggestions.length > 0 && (
                    <div className="ai-suggestions" style={{ marginTop: '8px' }}>
                      {msg.followUpSuggestions.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          className="ai-suggestion-chip"
                          onClick={() => sendMessage(chip)}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  )}
              </div>
            ))}

            {loading && (
              <div className="ai-msg assistant ai-typing-bubble" role="status" aria-live="polite">
                <span>JR is searching live products</span>
                <span className="ai-typing-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form className="ai-chat-form" onSubmit={handleSubmit}>
            <input
              type="text"
              className="ai-chat-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask JR about phones, laptops, prices, stock..."
              maxLength={600}
              autoCorrect="on"
              autoCapitalize="sentences"
              spellCheck={true}
              disabled={loading}
              aria-label="Ask JR AI assistant"
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={loading || !input.trim()}
              aria-label="Send message"
            >
              <Send size={15} aria-hidden="true" />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="ai-fab"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? 'Close JR AI assistant' : 'Open JR AI assistant'}
      >
        {open ? <X size={18} aria-hidden="true" /> : <Sparkles size={18} aria-hidden="true" />}
        <span>{open ? 'Close JR' : 'Ask JR'}</span>
      </button>
    </>
  );
}
