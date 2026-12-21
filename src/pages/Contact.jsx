import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Phone, MapPin, Clock, Send, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { submitContactMessage } from '../services/contactService';

export default function Contact() {
  const { user, userProfile } = useAuth();
  const { showToast } = useToast();

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '',
    message: '',
  });
  const [hasPrefilled, setHasPrefilled] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (hasPrefilled) return;
    if (userProfile || user) {
      setFormData((prev) => ({
        ...prev,
        name: prev.name || userProfile?.fullName || user?.displayName || '',
        email: prev.email || userProfile?.email || user?.email || '',
      }));
      setHasPrefilled(true);
    }
  }, [user, userProfile, hasPrefilled]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (submitted) setSubmitted(false);
    if (submitError) setSubmitError('');
  };

  const validate = () => {
    const nextErrors = {};
    if (!formData.name.trim() || formData.name.trim().length < 2) {
      nextErrors.name = 'Please enter your name.';
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(formData.email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }

    if (!formData.subject.trim() || formData.subject.trim().length < 3) {
      nextErrors.subject = 'Please enter a short subject.';
    }

    if (!formData.message.trim() || formData.message.trim().length < 10) {
      nextErrors.message = 'Please enter a message of at least 10 characters.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitError('');
    if (!validate()) return;

    setSubmitting(true);
    try {
      await submitContactMessage({
        name: formData.name,
        email: formData.email,
        subject: formData.subject,
        message: formData.message,
        userId: user?.uid || null,
      });

      setSubmitted(true);
      showToast('Your message has been sent to TARZOSPHERE AI support.', 'success');
      setFormData((prev) => ({
        name: userProfile?.fullName || user?.displayName || prev.name,
        email: user?.email || prev.email,
        subject: '',
        message: '',
      }));
    } catch (error) {
      console.error('Failed to submit contact message:', error);
      setSubmitError('Unable to send your message right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <span>Contact</span>
          </nav>
          <h1 className="page-title">Contact Us</h1>
          <p className="page-subtitle">
            Have a question about an order, product sizing, or returns? Reach our team anytime.
          </p>
        </div>
      </div>

      <section className="section">
        <div className="container">
          <div className="contact-grid">
            <aside className="contact-info-card">
              <h2 className="summary-title">Customer Support</h2>
              <p className="page-subtitle">
                Our support desk responds to all inquiries within one business day.
              </p>

              <div className="contact-info-list">
                <div className="contact-info-item">
                  <div className="contact-info-icon">
                    <Mail size={18} aria-hidden="true" />
                  </div>
                  <div>
                    <strong>Email</strong>
                    <div>support@shopease.example</div>
                  </div>
                </div>

                <div className="contact-info-item">
                  <div className="contact-info-icon">
                    <Phone size={18} aria-hidden="true" />
                  </div>
                  <div>
                    <strong>Phone</strong>
                    <div>+1 (800) 555-0194</div>
                  </div>
                </div>

                <div className="contact-info-item">
                  <div className="contact-info-icon">
                    <MapPin size={18} aria-hidden="true" />
                  </div>
                  <div>
                    <strong>Headquarters</strong>
                    <div>410 Pine Street, Suite 300, Seattle, WA 98101</div>
                  </div>
                </div>

                <div className="contact-info-item">
                  <div className="contact-info-icon">
                    <Clock size={18} aria-hidden="true" />
                  </div>
                  <div>
                    <strong>Support Hours</strong>
                    <div>Mon–Fri, 9:00 AM – 6:00 PM PST</div>
                  </div>
                </div>
              </div>
            </aside>

            <form className="form-card" onSubmit={handleSubmit} noValidate>
              <h2 className="summary-title">Send a Message</h2>

              {submitted && (
                <div className="alert-banner success" role="status">
                  <CheckCircle2 size={18} aria-hidden="true" />
                  <span>
                    Thank you for reaching out. Your message has been saved and our team will
                    follow up shortly.
                  </span>
                </div>
              )}

              {submitError && (
                <div className="alert-banner error" role="alert">
                  <AlertCircle size={18} aria-hidden="true" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="form-grid-2">
                <div className="form-group">
                  <label htmlFor="contactName" className="form-label">
                    Your Name *
                  </label>
                  <input
                    id="contactName"
                    name="name"
                    type="text"
                    className={`form-input ${errors.name ? 'has-error' : ''}`}
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="Jordan Lee"
                    required
                  />
                  {errors.name && <span className="form-error">{errors.name}</span>}
                </div>

                <div className="form-group">
                  <label htmlFor="contactEmail" className="form-label">
                    Email Address *
                  </label>
                  <input
                    id="contactEmail"
                    name="email"
                    type="email"
                    className={`form-input ${errors.email ? 'has-error' : ''}`}
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="jordan@example.com"
                    required
                  />
                  {errors.email && <span className="form-error">{errors.email}</span>}
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="contactSubject" className="form-label">
                  Subject *
                </label>
                <input
                  id="contactSubject"
                  name="subject"
                  type="text"
                  className={`form-input ${errors.subject ? 'has-error' : ''}`}
                  value={formData.subject}
                  onChange={handleChange}
                  placeholder="Order inquiry or product question"
                  required
                />
                {errors.subject && <span className="form-error">{errors.subject}</span>}
              </div>

              <div className="form-group">
                <label htmlFor="contactMessage" className="form-label">
                  Message *
                </label>
                <textarea
                  id="contactMessage"
                  name="message"
                  className={`form-textarea ${errors.message ? 'has-error' : ''}`}
                  value={formData.message}
                  onChange={handleChange}
                  placeholder="Tell us how we can help..."
                  required
                />
                {errors.message && <span className="form-error">{errors.message}</span>}
              </div>

              <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
                <Send size={16} aria-hidden="true" />
                <span>{submitting ? 'Sending Message...' : 'Send Message'}</span>
              </button>
            </form>
          </div>
        </div>
      </section>
    </>
  );
}
