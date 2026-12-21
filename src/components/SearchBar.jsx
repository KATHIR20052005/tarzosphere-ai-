import { Search, X } from 'lucide-react';

/**
 * Reusable search input component used in both the Navbar and Products filter toolbar.
 */
export default function SearchBar({
  value,
  onChange,
  onSubmit,
  onClear,
  placeholder = 'Search products...',
  wide = false,
}) {
  const handleSubmit = (event) => {
    event.preventDefault();
    if (onSubmit) {
      onSubmit(value);
    }
  };

  return (
    <form
      className={`search-form ${wide ? 'search-form-wide' : ''}`}
      onSubmit={handleSubmit}
      role="search"
    >
      <Search size={16} className="search-icon" aria-hidden="true" />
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
          className="search-clear-btn"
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
    </form>
  );
}
