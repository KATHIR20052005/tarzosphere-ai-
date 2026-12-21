import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

/**
 * Route guard redirecting unauthenticated users to /login while preserving
 * their intended destination, and blocking non-admin users from adminOnly routes.
 */
export default function ProtectedRoute({ children, adminOnly = false }) {
  const { user, isAdmin, authLoading } = useAuth();
  const location = useLocation();

  if (authLoading) {
    return (
      <section className="section">
        <div className="container">
          <div className="state-box" aria-busy="true">
            <div className="skeleton-box skeleton-line medium" style={{ margin: '0 auto 12px' }} />
            <div className="skeleton-box skeleton-line short" style={{ margin: '0 auto' }} />
          </div>
        </div>
      </section>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (adminOnly && !isAdmin) {
    return (
      <section className="section">
        <div className="container">
          <div className="state-box" role="alert">
            <div className="state-icon">
              <ShieldAlert size={24} />
            </div>
            <h1 className="state-title">Admin Access Required</h1>
            <p className="state-message">
              This page is restricted to the TARZOSPHERE AI store administrator account.
            </p>
            <Link to="/" className="btn btn-primary">
              Return to Storefront
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return children;
}
