import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, ArrowRight, Mic, MicOff, Camera, Sparkles, Clock } from 'lucide-react';
import { getAllProducts, formatCategoryName, formatPrice } from '../services/productService';

const RECENT_SEARCHES_KEY = 'tarzo_recent_searches';
const MAX_RECENT_SEARCHES = 6;

let cachedSuggestionsCatalog = null;
let pendingCatalogPromise = null;

function loadSuggestionCatalog() {
  if (cachedSuggestionsCatalog) return Promise.resolve(cachedSuggestionsCatalog);
  if (pendingCatalogPromise) return pendingCatalogPromise;
  pendingCatalogPromise = getAllProducts()
    .then((items) => {
      cachedSuggestionsCatalog = Array.isArray(items) ? items : [];
      return cachedSuggestionsCatalog;
    })
    .catch(() => [])
    .finally(() => {
      pendingCatalogPromise = null;
    });
  return pendingCatalogPromise;
}

function readRecentSearches() {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((s) => typeof s === 'string' && s.trim().length > 0).slice(0, MAX_RECENT_SEARCHES)
      : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(term) {
  const clean = String(term || '').trim().slice(0, 80);
  if (clean.length < 2) return readRecentSearches();
  const next = [
    clean,
    ...readRecentSearches().filter((s) => s.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, MAX_RECENT_SEARCHES);
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

function dispatchOpenJr(detail) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('tarzo:open-jr', { detail }));
}

/**
 * Reusable search input component used in both the two-level Navbar
 * (with debounced live product suggestions, recent searches, voice input,
 * visual search launcher, and "Ask JR" handoff) and Products toolbar.
 */
export default function SearchBar({
  value,
  onChange,
  onSubmit,
  onClear,
  placeholder = 'Search for products, brands and more...',
  wide = false,
  headerStyle = false,
}) {
  const navigate = useNavigate();
  const wrapperRef = useRef(null);
  const recognitionRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [recentSearches, setRecentSearches] = useState(() => readRecentSearches());
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);

  useEffect(() => {
    setVoiceSupported(
      typeof window !== 'undefined' &&
        Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)
    );
    return () => {
      recognitionRef.current?.stop?.();
    };
  }, []);

  useEffect(() => {
    if (!headerStyle) return undefined;
    const trimmed = String(value || '').trim().toLowerCase();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setActiveIndex(-1);
      return undefined;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const catalog = await loadSuggestionCatalog();
      if (cancelled) return;
      const tokens = trimmed.split(/\s+/).filter(Boolean);
      const matches = catalog
        .filter((item) => {
          const haystack = `${item.title || ''} ${item.brand || ''} ${item.category || ''}`.toLowerCase();
          return tokens.every((t) => haystack.includes(t));
        })
        .slice(0, 6);
      setSuggestions(matches);
      setActiveIndex(-1);
      setOpen(true);
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, headerStyle]);

  useEffect(() => {
    if (!headerStyle || !open) return undefined;
    const handleOutside = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [headerStyle, open]);

  const commitSearch = (term) => {
    const clean = String(term || '').trim();
    if (clean.length >= 2) {
      setRecentSearches(saveRecentSearch(clean));
    }
    setOpen(false);
    if (onSubmit) {
      onSubmit(clean);
    } else if (clean) {
      navigate(`/search?search=${encodeURIComponent(clean)}`);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (headerStyle && activeIndex >= 0 && suggestions[activeIndex]) {
      const picked = suggestions[activeIndex];
      setRecentSearches(saveRecentSearch(picked.title));
      setOpen(false);
      navigate(`/products/${picked.id}`);
      return;
    }
    commitSearch(value);
  };

  const handleKeyDown = (event) => {
    if (!headerStyle || !open || suggestions.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (event.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  const toggleVoiceSearch = () => {
    if (!voiceSupported) return;
    if (listening) {
      recognitionRef.current?.stop?.();
      setListening(false);
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    try {
      const rec = new SpeechRec();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        const transcript = e.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          onChange(transcript);
          setRecentSearches(saveRecentSearch(transcript));
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const handleClearRecent = () => {
    setRecentSearches([]);
    try {
      window.localStorage.removeItem(RECENT_SEARCHES_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const trimmedValue = String(value || '').trim();
  const showProductDropdown = headerStyle && open && trimmedValue.length >= 2;
  const showRecentDropdown =
    headerStyle && open && trimmedValue.length < 2 && recentSearches.length > 0;
  const showDropdown = showProductDropdown || showRecentDropdown;

  return (
    <form
      ref={wrapperRef}
      className={`search-form ${wide ? 'search-form-wide' : ''} ${
        headerStyle ? 'header-search-form' : ''
      }`}
      onSubmit={handleSubmit}
      role="search"
    >
      {!headerStyle && <Search size={16} className="search-icon" aria-hidden="true" />}
      <input
        type="search"
        className="search-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => {
          if (headerStyle) setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label={placeholder}
        aria-expanded={showDropdown}
        aria-autocomplete={headerStyle ? 'list' : undefined}
        autoComplete="off"
      />
      {value && (
        <button
          type="button"
          className={`search-clear-btn ${headerStyle ? 'has-submit' : ''}`}
          onClick={() => {
            setSuggestions([]);
            setOpen(false);
            if (onClear) {
              onClear();
            } else {
              onChange('');
            }
          }}
          aria-label="Clear search"
        >
          <X size={15} />
        </button>
      )}
      {headerStyle && voiceSupported && (
        <button
          type="button"
          className={`search-icon-action-btn ${listening ? 'is-listening' : ''}`}
          onClick={toggleVoiceSearch}
          title={listening ? 'Stop voice search' : 'Search by voice'}
          aria-label={listening ? 'Stop voice search' : 'Search by voice'}
        >
          {listening ? <MicOff size={17} aria-hidden="true" /> : <Mic size={17} aria-hidden="true" />}
        </button>
      )}
      {headerStyle && (
        <button
          type="button"
          className="search-icon-action-btn"
          onClick={() => {
            setOpen(false);
            dispatchOpenJr({ openImagePicker: true });
          }}
          title="Visual search with photo via JR"
          aria-label="Visual search with photo"
        >
          <Camera size={17} aria-hidden="true" />
        </button>
      )}
      {headerStyle && (
        <button
          type="submit"
          className="search-submit-btn"
          aria-label="Search products"
          title="Search"
        >
          <Search size={19} strokeWidth={2.3} aria-hidden="true" />
        </button>
      )}

      {showRecentDropdown && (
        <div className="search-suggestions-dropdown" role="listbox" aria-label="Recent searches">
          <div className="search-recent-header">
            <span>Recent Searches</span>
            <button type="button" className="search-recent-clear" onClick={handleClearRecent}>
              Clear
            </button>
          </div>
          {recentSearches.map((term) => (
            <button
              key={term}
              type="button"
              className="search-suggestion-item"
              onClick={() => {
                onChange(term);
                commitSearch(term);
              }}
            >
              <Clock size={14} aria-hidden="true" style={{ color: '#64748b', flexShrink: 0 }} />
              <div className="search-suggestion-info">
                <div className="search-suggestion-title">{term}</div>
              </div>
            </button>
          ))}
          <button
            type="button"
            className="search-dropdown-ask-jr"
            onClick={() => {
              setOpen(false);
              dispatchOpenJr({});
            }}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>Ask JR for personalized product picks</span>
          </button>
        </div>
      )}

      {showProductDropdown && (
        <div className="search-suggestions-dropdown" role="listbox" aria-label="Product suggestions">
          {suggestions.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={idx === activeIndex}
              className={`search-suggestion-item ${idx === activeIndex ? 'active' : ''}`}
              onClick={() => {
                setRecentSearches(saveRecentSearch(item.title));
                setOpen(false);
                navigate(`/products/${item.id}`);
              }}
            >
              <img
                src={item.image}
                alt=""
                className="search-suggestion-thumb"
                loading="lazy"
                referrerPolicy="no-referrer"
              />
              <div className="search-suggestion-info">
                <div className="search-suggestion-title">{item.title}</div>
                <div className="search-suggestion-meta">
                  <span>{formatCategoryName(item.category)}</span>
                  <span className="search-suggestion-price">{formatPrice(item.price)}</span>
                </div>
              </div>
            </button>
          ))}
          <button
            type="button"
            className="search-suggestion-footer"
            onClick={() => commitSearch(value)}
          >
            <span>View all results for &ldquo;{trimmedValue}&rdquo;</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="search-dropdown-ask-jr"
            onClick={() => {
              setOpen(false);
              dispatchOpenJr({ prompt: trimmedValue });
            }}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>Ask JR about &ldquo;{trimmedValue}&rdquo;</span>
          </button>
        </div>
      )}
    </form>
  );
}
