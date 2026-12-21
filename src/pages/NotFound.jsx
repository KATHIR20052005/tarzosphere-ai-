import { Link } from 'react-router-dom';
import { Compass, ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <section className="section">
      <div className="container">
        <div className="state-box">
          <div className="state-icon">
            <Compass size={26} />
          </div>
          <h1 className="state-title">404 — Page Not Found</h1>
          <p className="state-message">
            The page you are looking for might have been moved, renamed, or is unavailable.
          </p>
          <div className="pdp-actions" style={{ justifyContent: 'center' }}>
            <Link to="/" className="btn btn-primary">
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back to Home</span>
            </Link>
            <Link to="/products" className="btn btn-secondary">
              Browse Products
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
