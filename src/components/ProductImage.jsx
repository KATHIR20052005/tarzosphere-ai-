import { useState, useEffect } from 'react';
import { Package } from 'lucide-react';

/**
 * Resilient product & editorial image component with explicit placeholder
 * when an image or exact color variant image is unavailable.
 */
export default function ProductImage({
  src,
  alt,
  className = '',
  imgStyle,
  missingColorLabel = '',
  missingColorHex = '',
  eager = false,
}) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    return (
      <div className={`image-fallback ${className}`} role="img" aria-label={alt}>
        <Package size={26} strokeWidth={1.6} aria-hidden="true" />
        {missingColorLabel ? (
          <>
            <span className="image-fallback-title">Image unavailable</span>
            <span className="image-fallback-color">
              {missingColorHex && (
                <span
                  className="color-dot-inline"
                  style={{ backgroundColor: missingColorHex }}
                  aria-hidden="true"
                />
              )}
              <span>{missingColorLabel}</span>
            </span>
          </>
        ) : (
          <span>{alt || 'Product preview'}</span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      style={imgStyle}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={eager ? 'high' : 'auto'}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
    />
  );
}
