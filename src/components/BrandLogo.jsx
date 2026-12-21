import { Link } from 'react-router-dom';

export const OFFICIAL_LOGO_SRC = '/assets/aistudio/image_61873b75.png';
export const OFFICIAL_ICON_SRC = '/assets/brand/tarzo-favicon.svg';

/**
 * Official TARZOSPHERE AI STORE logo component.
 * - On blue/dark surfaces (`variant="on-dark"`): renders the bare transparent white-and-gold
 *   PNG with no background box, border, or shadow.
 * - On light surfaces (`variant="on-light"`): places the logo on a compact brand-blue
 *   strip so the white lettering retains strong contrast.
 */
export default function BrandLogo({
  to = '/',
  variant = 'on-dark',
  className = '',
  imgClassName = '',
  decorative = false,
}) {
  const content = (
    <img
      src={OFFICIAL_LOGO_SRC}
      alt={decorative ? '' : 'TARZOSPHERE AI STORE'}
      className={`brand-logo-official ${variant === 'on-light' ? 'on-light' : ''} ${imgClassName}`.trim()}
      width="145"
      height="48"
      decoding="async"
    />
  );

  const wrapperClass = `brand-logo-anchor ${variant === 'on-light' ? 'brand-logo-on-light' : ''} ${className}`.trim();

  if (!to) {
    return <span className={wrapperClass}>{content}</span>;
  }

  return (
    <Link to={to} className={wrapperClass} aria-label="TARZOSPHERE AI STORE Home">
      {content}
    </Link>
  );
}
