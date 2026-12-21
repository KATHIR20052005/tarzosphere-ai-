import { Search, X } from 'lucide-react';

/**
 * Reusable search input component used in both the two-level Navbar and Products filter toolbar.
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
  const handleSubmit = (event) => {
    event.preventDefault();
    if (onSubmit) {
      onSubmit(value);
    }
  };

  return (
    <form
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
        placeholder={placeholder}
        aria-label={placeholder}
      />
      {value && (
        <button
          type="button"
          className={`search-clear-btn ${headerStyle ? 'has-submit' : ''}`}
          onClick={() => {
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
    </form>
  );
}
