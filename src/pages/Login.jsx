import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  ShieldCheck,
  ArrowLeft,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';
import { useAuth, getAuthErrorInfo } from '../context/AuthContext';
import BrandLogo from '../components/BrandLogo';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login({ initialMode = 'login' }) {
  const {
    user,
    loginWithGoogle,
    signupWithEmail,
    loginWithEmail,
    resetPassword,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const intendedDestination = location.state?.from
    ? `${location.state.from.pathname}${location.state.from.search || ''}`
    : '/';

  const [mode, setMode] = useState(initialMode); // 'login' | 'signup' | 'forgot'

  // Email/password form fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // UI feedback state
  const [fieldErrors, setFieldErrors] = useState({});
  const [statusMessage, setStatusMessage] = useState({ type: '', text: '' });
  const [setupGuide, setSetupGuide] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);

  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Sync mode when navigating between /login and /signup
  useEffect(() => {
    if (location.pathname === '/signup') {
      setMode('signup');
    } else if (location.pathname === '/login' && mode === 'signup' && initialMode === 'login') {
      setMode('login');
    }
  }, [location.pathname, initialMode]);

  useEffect(() => {
    if (user) {
      navigate(intendedDestination, { replace: true });
    }
  }, [user, navigate, intendedDestination]);

  const clearFeedback = () => {
    setFieldErrors({});
    setStatusMessage({ type: '', text: '' });
    setSetupGuide(null);
    setCopiedDomain(false);
  };

  const handleCopyDomain = async (domain) => {
    if (!domain || !navigator?.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(domain);
      setCopiedDomain(true);
      setTimeout(() => {
        if (mountedRef.current) setCopiedDomain(false);
      }, 2500);
    } catch {
      // Ignore clipboard failures on restricted mobile contexts
    }
  };

  const applyAuthError = (error, ctxMethod) => {
    const info = getAuthErrorInfo(error, { method: ctxMethod });
    setStatusMessage({ type: 'error', text: info.message });
    setSetupGuide(info.setupGuide || null);
  };

  const switchMode = (nextMode) => {
    clearFeedback();
    setMode(nextMode);
    if (nextMode === 'signup') {
      navigate('/signup', { replace: true, state: location.state });
    } else if (nextMode === 'login') {
      navigate('/login', { replace: true, state: location.state });
    }
  };

  // -------------------------------------------------------------------------
  // Google Sign-In
  // -------------------------------------------------------------------------
  const handleGoogleLogin = async () => {
    clearFeedback();
    setGoogleSubmitting(true);
    try {
      await loginWithGoogle();
      navigate(intendedDestination, { replace: true });
    } catch (error) {
      applyAuthError(error, 'google');
    } finally {
      if (mountedRef.current) setGoogleSubmitting(false);
    }
  };

  // -------------------------------------------------------------------------
  // Email & Password Submit
  // -------------------------------------------------------------------------
  const handleEmailSubmit = async (event) => {
    event.preventDefault();
    clearFeedback();
    const errors = {};
    const cleanEmail = email.trim();

    if (mode === 'signup') {
      if (fullName.trim().length < 2) {
        errors.fullName = 'Please enter your full name (at least 2 characters).';
      }
      if (!EMAIL_REGEX.test(cleanEmail)) {
        errors.email = 'Please enter a valid email address.';
      }
      if (password.length < 8) {
        errors.password = 'Password must be at least 8 characters.';
      }
      if (confirmPassword !== password) {
        errors.confirmPassword = 'Passwords do not match.';
      }
    } else if (mode === 'login') {
      if (!EMAIL_REGEX.test(cleanEmail)) {
        errors.email = 'Please enter a valid email address.';
      }
      if (!password) {
        errors.password = 'Please enter your password.';
      }
    } else if (mode === 'forgot') {
      if (!EMAIL_REGEX.test(cleanEmail)) {
        errors.email = 'Please enter a valid email address.';
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        await signupWithEmail({ fullName, email: cleanEmail, password });
        setStatusMessage({
          type: 'success',
          text: 'Account created successfully! Redirecting...',
        });
        navigate(intendedDestination, { replace: true });
      } else if (mode === 'login') {
        await loginWithEmail({ email: cleanEmail, password });
        navigate(intendedDestination, { replace: true });
      } else if (mode === 'forgot') {
        await resetPassword(cleanEmail);
        setStatusMessage({
          type: 'success',
          text: 'If an account exists for that email, a password reset link has been sent. Please check your inbox and spam folder.',
        });
      }
    } catch (error) {
      applyAuthError(error, 'email');
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  };

  const pageTitle =
    mode === 'signup'
      ? 'Create Your Account'
      : mode === 'forgot'
        ? 'Reset Your Password'
        : 'Sign In to TARZOSPHERE';

  const pageSubtitle =
    mode === 'signup'
      ? 'Join TARZOSPHERE to save your cart, wishlist, delivery address, and live order history.'
      : mode === 'forgot'
        ? 'Enter your registered email address and we will send you a secure reset link.'
        : 'Sign in with Email & Password or Google to continue shopping.';

  return (
    <>
      <div className="page-header">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <span>
              {mode === 'signup' ? 'Create Account' : mode === 'forgot' ? 'Reset Password' : 'Sign In'}
            </span>
          </nav>
          <h1 className="page-title">{pageTitle}</h1>
          <p className="page-subtitle">{pageSubtitle}</p>
        </div>
      </div>

      <section className="section">
        <div className="container">
          <div className="auth-card-wrap">
            <div className="form-card auth-card">
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
                <BrandLogo variant="on-light" />
              </div>
              {/* Top Mode Switcher (Sign In / Create Account) */}
              {mode !== 'forgot' && (
                <div className="auth-mode-tabs" role="tablist" aria-label="Authentication mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'login'}
                    className={`auth-mode-tab ${mode === 'login' ? 'active' : ''}`}
                    onClick={() => switchMode('login')}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'signup'}
                    className={`auth-mode-tab ${mode === 'signup' ? 'active' : ''}`}
                    onClick={() => switchMode('signup')}
                  >
                    Create Account
                  </button>
                </div>
              )}

              {/* Feedback Banners */}
              {statusMessage.text && (
                <div
                  className={`alert-banner ${statusMessage.type}`}
                  role={statusMessage.type === 'error' ? 'alert' : 'status'}
                >
                  {statusMessage.type === 'success' ? (
                    <CheckCircle2
                      size={18}
                      aria-hidden="true"
                      style={{ flexShrink: 0, marginTop: '2px' }}
                    />
                  ) : (
                    <AlertCircle
                      size={18}
                      aria-hidden="true"
                      style={{ flexShrink: 0, marginTop: '2px' }}
                    />
                  )}
                  <div className="alert-banner-content">{statusMessage.text}</div>
                </div>
              )}

              {/* Actionable Firebase Console Setup Card if provider/domain is not yet enabled */}
              {setupGuide && (
                <div className="auth-setup-guide" role="region" aria-label="Firebase setup instructions">
                  <div className="auth-setup-title">{setupGuide.title}</div>
                  <ol className="auth-setup-steps">
                    {setupGuide.steps.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ol>
                  <div className="auth-setup-actions">
                    <a
                      href={setupGuide.linkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="auth-setup-link"
                    >
                      <span>{setupGuide.linkLabel}</span>
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                    {setupGuide.copyDomain && (
                      <button
                        type="button"
                        className="auth-copy-btn"
                        onClick={() => handleCopyDomain(setupGuide.copyDomain)}
                      >
                        {copiedDomain ? (
                          <Check size={13} aria-hidden="true" />
                        ) : (
                          <Copy size={13} aria-hidden="true" />
                        )}
                        <span>{copiedDomain ? 'Copied!' : 'Copy domain'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Email / Password & Forgot Password Forms */}
              <form onSubmit={handleEmailSubmit} noValidate>
                {mode === 'signup' && (
                  <div className="form-group">
                    <label htmlFor="authFullName" className="form-label">
                      Full Name *
                    </label>
                    <input
                      id="authFullName"
                      type="text"
                      autoComplete="name"
                      className={`form-input ${fieldErrors.fullName ? 'has-error' : ''}`}
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (fieldErrors.fullName) {
                          setFieldErrors((p) => ({ ...p, fullName: '' }));
                        }
                      }}
                      placeholder="Priya Sharma"
                    />
                    {fieldErrors.fullName && (
                      <span className="form-error">{fieldErrors.fullName}</span>
                    )}
                  </div>
                )}

                <div className="form-group">
                  <label htmlFor="authEmail" className="form-label">
                    Email Address *
                  </label>
                  <input
                    id="authEmail"
                    type="email"
                    autoComplete="email"
                    className={`form-input ${fieldErrors.email ? 'has-error' : ''}`}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldErrors.email) {
                        setFieldErrors((p) => ({ ...p, email: '' }));
                      }
                    }}
                    placeholder="you@example.com"
                  />
                  {fieldErrors.email && (
                    <span className="form-error">{fieldErrors.email}</span>
                  )}
                </div>

                {mode !== 'forgot' && (
                  <div className="form-group">
                    <div className="auth-label-row">
                      <label htmlFor="authPassword" className="form-label">
                        Password *
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          className="auth-text-btn"
                          onClick={() => switchMode('forgot')}
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="password-field-wrap">
                      <input
                        id="authPassword"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={
                          mode === 'signup' ? 'new-password' : 'current-password'
                        }
                        className={`form-input password-input ${
                          fieldErrors.password ? 'has-error' : ''
                        }`}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (fieldErrors.password) {
                            setFieldErrors((p) => ({ ...p, password: '' }));
                          }
                        }}
                        placeholder={
                          mode === 'signup' ? 'Minimum 8 characters' : 'Enter your password'
                        }
                      />
                      <button
                        type="button"
                        className="password-toggle-btn"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                    {fieldErrors.password && (
                      <span className="form-error">{fieldErrors.password}</span>
                    )}
                  </div>
                )}

                {mode === 'signup' && (
                  <div className="form-group">
                    <label htmlFor="authConfirmPassword" className="form-label">
                      Confirm Password *
                    </label>
                    <div className="password-field-wrap">
                      <input
                        id="authConfirmPassword"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        className={`form-input password-input ${
                          fieldErrors.confirmPassword ? 'has-error' : ''
                        }`}
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          if (fieldErrors.confirmPassword) {
                            setFieldErrors((p) => ({ ...p, confirmPassword: '' }));
                          }
                        }}
                        placeholder="Re-enter your password"
                      />
                      <button
                        type="button"
                        className="password-toggle-btn"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={
                          showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                        }
                      >
                        {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                    {fieldErrors.confirmPassword && (
                      <span className="form-error">{fieldErrors.confirmPassword}</span>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  className="btn btn-primary btn-lg btn-full auth-submit-btn"
                  disabled={submitting || googleSubmitting}
                >
                  {submitting
                    ? mode === 'signup'
                      ? 'Creating Account...'
                      : mode === 'forgot'
                        ? 'Sending Reset Link...'
                        : 'Signing In...'
                    : mode === 'signup'
                      ? 'Create Account'
                      : mode === 'forgot'
                        ? 'Send Password Reset Link'
                        : 'Sign In'}
                </button>

                {mode === 'forgot' && (
                  <p className="auth-footer-switch">
                    <button
                      type="button"
                      className="auth-text-btn"
                      onClick={() => switchMode('login')}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                    >
                      <ArrowLeft size={14} aria-hidden="true" />
                      <span>Back to Sign In</span>
                    </button>
                  </p>
                )}
              </form>

              {/* Google Sign-In Section (preserved across Sign In / Create Account) */}
              {mode !== 'forgot' && (
                <>
                  <div className="auth-divider">
                    <span>or continue with</span>
                  </div>

                  <button
                    type="button"
                    className="btn btn-secondary btn-lg btn-full auth-google-btn"
                    onClick={handleGoogleLogin}
                    disabled={googleSubmitting || submitting}
                  >
                    <span className="google-badge-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                        />
                      </svg>
                    </span>
                    <span>
                      {googleSubmitting ? 'Connecting Google...' : 'Continue with Google'}
                    </span>
                  </button>
                </>
              )}

              <p className="auth-footer-switch auth-security-note">
                <ShieldCheck size={15} aria-hidden="true" />
                <span>Secured by Firebase Authentication</span>
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
