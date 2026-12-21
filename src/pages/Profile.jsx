import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  User,
  Package,
  Heart,
  ShoppingBag,
  Save,
  CheckCircle2,
  AlertCircle,
  Mail,
  Link2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useAuth, getAuthErrorMessage } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { formatOrderDate } from '../services/orderService';

export default function Profile() {
  const {
    user,
    userProfile,
    linkedProviders,
    saveProfile,
    linkGoogleAccount,
    linkEmailPasswordAccount,
  } = useAuth();
  const { totalItems } = useCart();
  const { wishlistCount } = useWishlist();

  const [formData, setFormData] = useState({
    fullName: '',
    phone: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState({ type: '', text: '' });
  const [avatarFailed, setAvatarFailed] = useState(false);

  // Account Linking UI state
  const [linkStatus, setLinkStatus] = useState({ type: '', text: '' });
  const [linkingBusy, setLinkingBusy] = useState('');
  const [showEmailLinkForm, setShowEmailLinkForm] = useState(false);
  const [linkEmail, setLinkEmail] = useState('');
  const [linkPassword, setLinkPassword] = useState('');
  const [showLinkPassword, setShowLinkPassword] = useState(false);

  useEffect(() => {
    if (userProfile) {
      setFormData({
        fullName: userProfile.fullName || user?.displayName || '',
        phone: userProfile.phone || userProfile.phoneNumber || '',
        address: userProfile.address || '',
        city: userProfile.city || '',
        state: userProfile.state || '',
        pincode: userProfile.pincode || '',
      });
    } else if (user) {
      setFormData((prev) => ({
        ...prev,
        fullName: prev.fullName || user.displayName || '',
        phone: prev.phone || user.phoneNumber || '',
      }));
    }
    setAvatarFailed(false);
  }, [userProfile, user]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (statusMessage.text) {
      setStatusMessage({ type: '', text: '' });
    }
  };

  const validate = () => {
    const nextErrors = {};
    const nameTrimmed = formData.fullName.trim();
    if (!nameTrimmed || nameTrimmed.length < 2 || nameTrimmed.length > 100) {
      nextErrors.fullName = 'Full name must be between 2 and 100 characters.';
    }

    const phoneTrimmed = formData.phone.trim();
    if (phoneTrimmed) {
      const digits = phoneTrimmed.replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) {
        nextErrors.phone = 'Phone number must contain 7–15 digits.';
      }
    }

    if (formData.address.trim().length > 250) {
      nextErrors.address = 'Address must be 250 characters or fewer.';
    }

    if (formData.pincode.trim() && !/^[a-zA-Z0-9\s-]{4,10}$/.test(formData.pincode.trim())) {
      nextErrors.pincode = 'Enter a valid 4–10 character pincode.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setStatusMessage({ type: '', text: '' });
    if (!validate()) return;

    setSaving(true);
    try {
      await saveProfile(formData);
      setStatusMessage({
        type: 'success',
        text: 'Your customer profile and default shipping details have been saved.',
      });
    } catch (error) {
      setStatusMessage({
        type: 'error',
        text: error?.message || 'Could not update profile right now.',
      });
    } finally {
      setSaving(false);
    }
  };

  // Account Linking Handlers
  const handleLinkGoogle = async () => {
    setLinkStatus({ type: '', text: '' });
    setLinkingBusy('google');
    try {
      await linkGoogleAccount();
      setLinkStatus({ type: 'success', text: 'Google account connected successfully.' });
    } catch (error) {
      setLinkStatus({ type: 'error', text: getAuthErrorMessage(error) });
    } finally {
      setLinkingBusy('');
    }
  };

  const handleLinkEmail = async (event) => {
    event.preventDefault();
    setLinkStatus({ type: '', text: '' });
    const cleanEmail = (linkEmail || user?.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLinkStatus({ type: 'error', text: 'Enter a valid email address.' });
      return;
    }
    if (linkPassword.length < 8) {
      setLinkStatus({ type: 'error', text: 'Password must be at least 8 characters.' });
      return;
    }
    setLinkingBusy('password');
    try {
      await linkEmailPasswordAccount({ email: cleanEmail, password: linkPassword });
      setLinkStatus({ type: 'success', text: 'Email & Password sign-in linked.' });
      setShowEmailLinkForm(false);
      setLinkPassword('');
    } catch (error) {
      setLinkStatus({ type: 'error', text: getAuthErrorMessage(error) });
    } finally {
      setLinkingBusy('');
    }
  };

  const activeProviders =
    linkedProviders && linkedProviders.length > 0
      ? linkedProviders
      : Array.isArray(userProfile?.authProviders)
        ? userProfile.authProviders
        : [];
  const hasGoogle = activeProviders.includes('google.com');
  const hasPassword = activeProviders.includes('password');

  const photoUrl = !avatarFailed ? userProfile?.photoURL || user?.photoURL || '' : '';
  const displayEmail = user?.email || userProfile?.email || '';
  const displayVerifiedPhone = user?.phoneNumber || userProfile?.phoneNumber || '';

  const initials = (formData.fullName || displayEmail || displayVerifiedPhone || 'T')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

  return (
    <>
      <div className="page-header">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <span>Profile</span>
          </nav>
          <h1 className="page-title">Customer Profile</h1>
          <p className="page-subtitle">
            Manage your personal information, delivery address, and connected sign-in methods.
          </p>
        </div>
      </div>

      <section className="section">
        <div className="container">
          <div className="profile-layout">
            <aside className="contact-info-card">
              <div className="profile-identity">
                <div className="profile-avatar" aria-hidden="true">
                  {photoUrl ? (
                    <img
                      src={photoUrl}
                      alt=""
                      className="profile-avatar-img"
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                    />
                  ) : (
                    initials
                  )}
                </div>
                <div>
                  <h2 className="profile-name">
                    {userProfile?.fullName || user?.displayName || 'TARZOSPHERE Customer'}
                  </h2>
                  <p className="profile-email">
                    {displayEmail || displayVerifiedPhone || 'Verified customer'}
                  </p>
                </div>
              </div>

              <div className="profile-meta-list">
                <div className="summary-row">
                  <span>Member Since</span>
                  <strong>
                    {userProfile?.createdAt
                      ? formatOrderDate(userProfile.createdAt)
                      : 'Active Account'}
                  </strong>
                </div>
                <div className="summary-row">
                  <span>Cart Items</span>
                  <strong className="tabular-nums">{totalItems}</strong>
                </div>
                <div className="summary-row">
                  <span>Saved Wishlist</span>
                  <strong className="tabular-nums">{wishlistCount}</strong>
                </div>
              </div>

              <div className="profile-quick-links">
                <Link to="/orders" className="btn btn-secondary btn-full">
                  <Package size={16} aria-hidden="true" />
                  <span>View My Orders</span>
                </Link>
                <Link to="/wishlist" className="btn btn-secondary btn-full">
                  <Heart size={16} aria-hidden="true" />
                  <span>Saved Wishlist</span>
                </Link>
                <Link to="/cart" className="btn btn-secondary btn-full">
                  <ShoppingBag size={16} aria-hidden="true" />
                  <span>Shopping Cart</span>
                </Link>
              </div>
            </aside>

            <div className="profile-main-stack">
              <form className="form-card" onSubmit={handleSubmit} noValidate>
                <h2 className="summary-title">Account & Delivery Information</h2>

                {statusMessage.text && (
                  <div className={`alert-banner ${statusMessage.type}`} role="status">
                    {statusMessage.type === 'success' ? (
                      <CheckCircle2 size={18} aria-hidden="true" />
                    ) : (
                      <AlertCircle size={18} aria-hidden="true" />
                    )}
                    <span>{statusMessage.text}</span>
                  </div>
                )}

                <div className="form-grid-2">
                  <div className="form-group">
                    <label htmlFor="profileFullName" className="form-label">
                      Full Name *
                    </label>
                    <input
                      id="profileFullName"
                      name="fullName"
                      type="text"
                      className={`form-input ${errors.fullName ? 'has-error' : ''}`}
                      value={formData.fullName}
                      onChange={handleChange}
                      placeholder="Your full name"
                      required
                    />
                    {errors.fullName && (
                      <span className="form-error">{errors.fullName}</span>
                    )}
                  </div>

                  <div className="form-group">
                    <label htmlFor="profileEmail" className="form-label">
                      Email Address
                    </label>
                    <input
                      id="profileEmail"
                      type="email"
                      className="form-input input-readonly"
                      value={displayEmail || 'Not linked'}
                      readOnly
                      disabled
                    />
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="form-group">
                    <label htmlFor="profilePhone" className="form-label">
                      Phone Number
                    </label>
                    <input
                      id="profilePhone"
                      name="phone"
                      type="tel"
                      className={`form-input ${errors.phone ? 'has-error' : ''}`}
                      value={formData.phone}
                      onChange={handleChange}
                      placeholder="+91 98765 43210"
                    />
                    {errors.phone && <span className="form-error">{errors.phone}</span>}
                  </div>

                  <div className="form-group">
                    <label htmlFor="profilePincode" className="form-label">
                      Pincode / Postal Code
                    </label>
                    <input
                      id="profilePincode"
                      name="pincode"
                      type="text"
                      className={`form-input ${errors.pincode ? 'has-error' : ''}`}
                      value={formData.pincode}
                      onChange={handleChange}
                      placeholder="560001"
                    />
                    {errors.pincode && (
                      <span className="form-error">{errors.pincode}</span>
                    )}
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="profileAddress" className="form-label">
                    Street Address
                  </label>
                  <input
                    id="profileAddress"
                    name="address"
                    type="text"
                    className={`form-input ${errors.address ? 'has-error' : ''}`}
                    value={formData.address}
                    onChange={handleChange}
                    placeholder="House / Flat No., Street, Landmark"
                  />
                  {errors.address && (
                    <span className="form-error">{errors.address}</span>
                  )}
                </div>

                <div className="form-grid-2">
                  <div className="form-group">
                    <label htmlFor="profileCity" className="form-label">
                      City
                    </label>
                    <input
                      id="profileCity"
                      name="city"
                      type="text"
                      className="form-input"
                      value={formData.city}
                      onChange={handleChange}
                      placeholder="Bengaluru"
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="profileState" className="form-label">
                      State
                    </label>
                    <input
                      id="profileState"
                      name="state"
                      type="text"
                      className="form-input"
                      value={formData.state}
                      onChange={handleChange}
                      placeholder="Karnataka"
                    />
                  </div>
                </div>

                <div className="cart-toolbar-bottom">
                  <span className="profile-uid-note">
                    <User size={14} aria-hidden="true" />
                    <span>Signed in with verified customer session</span>
                  </span>
                  <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
                    <Save size={16} aria-hidden="true" />
                    <span>{saving ? 'Saving Profile...' : 'Save Changes'}</span>
                  </button>
                </div>
              </form>

              {/* Connected Sign-In Methods & Account Linking */}
              <section className="form-card auth-providers-card" aria-label="Connected sign-in methods">
                <div className="auth-providers-head">
                  <h2 className="summary-title" style={{ borderBottom: 'none', paddingBottom: 0, marginBottom: '4px' }}>
                    Connected Sign-In Methods
                  </h2>
                  <p className="auth-provider-note" style={{ textAlign: 'left', marginTop: 0 }}>
                    Link Google or Email &amp; Password to access this same account and order history using either method.
                  </p>
                </div>

                {linkStatus.text && (
                  <div className={`alert-banner ${linkStatus.type}`} role="status">
                    {linkStatus.type === 'success' ? (
                      <CheckCircle2 size={18} aria-hidden="true" />
                    ) : (
                      <AlertCircle size={18} aria-hidden="true" />
                    )}
                    <span>{linkStatus.text}</span>
                  </div>
                )}

                <div className="provider-list">
                  {/* Google Provider */}
                  <div className="provider-row">
                    <div className="provider-row-info">
                      <span className="provider-row-icon" aria-hidden="true">
                        <Link2 size={16} />
                      </span>
                      <div>
                        <div className="provider-row-title">Google Account</div>
                        <div className="provider-row-sub">
                          {hasGoogle ? (displayEmail || 'Connected via Google') : 'Not connected'}
                        </div>
                      </div>
                    </div>
                    {hasGoogle ? (
                      <span className="provider-status-connected">
                        <CheckCircle2 size={14} aria-hidden="true" />
                        <span>Connected</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        disabled={linkingBusy === 'google'}
                        onClick={handleLinkGoogle}
                      >
                        {linkingBusy === 'google' ? 'Linking...' : 'Link Google'}
                      </button>
                    )}
                  </div>

                  {/* Email & Password Provider */}
                  <div className="provider-row-wrap">
                    <div className="provider-row">
                      <div className="provider-row-info">
                        <span className="provider-row-icon" aria-hidden="true">
                          <Mail size={16} />
                        </span>
                        <div>
                          <div className="provider-row-title">Email & Password</div>
                          <div className="provider-row-sub">
                            {hasPassword ? (displayEmail || 'Password sign-in enabled') : 'Not connected'}
                          </div>
                        </div>
                      </div>
                      {hasPassword ? (
                        <span className="provider-status-connected">
                          <CheckCircle2 size={14} aria-hidden="true" />
                          <span>Connected</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          onClick={() => {
                            setLinkEmail(displayEmail);
                            setShowEmailLinkForm((prev) => !prev);
                            setLinkStatus({ type: '', text: '' });
                          }}
                        >
                          {showEmailLinkForm ? 'Cancel' : 'Link Email'}
                        </button>
                      )}
                    </div>

                    {showEmailLinkForm && !hasPassword && (
                      <form className="provider-link-form" onSubmit={handleLinkEmail} noValidate>
                        <div className="form-grid-2">
                          <div className="form-group" style={{ marginBottom: 0 }}>
                            <label htmlFor="linkEmailInput" className="form-label">
                              Email Address
                            </label>
                            <input
                              id="linkEmailInput"
                              type="email"
                              className="form-input"
                              value={linkEmail}
                              onChange={(e) => setLinkEmail(e.target.value)}
                              placeholder="you@example.com"
                            />
                          </div>
                          <div className="form-group" style={{ marginBottom: 0 }}>
                            <label htmlFor="linkPasswordInput" className="form-label">
                              New Password (min 8 chars)
                            </label>
                            <div className="password-field-wrap">
                              <input
                                id="linkPasswordInput"
                                type={showLinkPassword ? 'text' : 'password'}
                                className="form-input password-input"
                                value={linkPassword}
                                onChange={(e) => setLinkPassword(e.target.value)}
                                placeholder="Minimum 8 characters"
                              />
                              <button
                                type="button"
                                className="password-toggle-btn"
                                onClick={() => setShowLinkPassword((p) => !p)}
                                aria-label={showLinkPassword ? 'Hide password' : 'Show password'}
                              >
                                {showLinkPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                              </button>
                            </div>
                          </div>
                        </div>
                        <button
                          type="submit"
                          className="btn btn-sm btn-primary"
                          disabled={linkingBusy === 'password'}
                          style={{ marginTop: '12px' }}
                        >
                          {linkingBusy === 'password' ? 'Linking...' : 'Save & Link Password'}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
