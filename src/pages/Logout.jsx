import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Logout() {
  const { user, logout } = useAuth();
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    if (user) {
      logout()
        .catch(() => {})
        .finally(() => {
          if (active) setDone(true);
        });
    } else {
      setDone(true);
    }
    return () => {
      active = false;
    };
  }, [user, logout]);

  return (
    <section className="section">
      <div className="container">
        <div className="state-box">
          <div className="state-icon">
            <LogOut size={24} />
          </div>
          <h1 className="state-title">
            {done ? 'You have been signed out' : 'Signing you out...'}
          </h1>
          <p className="state-message">
            Your TARZOSPHERE AI cloud cart, wishlist, and order history remain safely stored for your
            next visit.
          </p>
          <div className="pdp-actions" style={{ justifyContent: 'center' }}>
            <Link to="/login" className="btn btn-primary">
              <span>Sign In Again</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link to="/" className="btn btn-secondary">
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
