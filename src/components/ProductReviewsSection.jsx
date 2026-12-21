import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Star, Trash2, MessageSquarePlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  getProductReviews,
  addProductReview,
  deleteProductReview,
} from '../services/reviewService';
import { formatOrderDate } from '../services/orderService';
import AiReviewSummarizer from './AiReviewSummarizer';

export default function ProductReviewsSection({ productId, productTitle, initialReviews = [] }) {
  const { user, userProfile, isAdmin } = useAuth();
  const { showToast } = useToast();

  const [reviews, setReviews] = useState([]);
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadReviews = useCallback(async () => {
    setLoadingReviews(true);
    try {
      const data = await getProductReviews(productId);
      setReviews(data);
    } finally {
      setLoadingReviews(false);
    }
  }, [productId]);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const handleSubmitReview = async (event) => {
    event.preventDefault();
    if (!user?.uid) {
      showToast('Please sign in to post a review.', 'info');
      return;
    }

    setSubmitting(true);
    try {
      await addProductReview({
        productId,
        userId: user.uid,
        userName: userProfile?.fullName || user.displayName || user.email?.split('@')[0] || 'Customer',
        rating,
        comment,
      });
      setComment('');
      setRating(5);
      showToast('Review submitted!', 'success');
      await loadReviews();
    } catch (err) {
      showToast(err.message || 'Unable to save review.', 'info');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteReview = async (reviewId) => {
    try {
      await deleteProductReview(reviewId);
      setReviews((prev) => prev.filter((r) => r.id !== reviewId));
      showToast('Review removed.', 'info');
    } catch {
      showToast('Unable to remove review.', 'info');
    }
  };

  const normalizedCatalogReviews = (Array.isArray(initialReviews) ? initialReviews : []).map(
    (rev, idx) => ({
      id: `catalog-${productId}-${idx}`,
      userName: rev.reviewerName || 'Verified Shopper',
      rating: Number(rev.rating) || 0,
      comment: String(rev.comment || ''),
      createdAt: rev.date || null,
      source: 'catalog',
    })
  );

  const combinedReviews = [...reviews, ...normalizedCatalogReviews];
  const totalCount = combinedReviews.length;
  const averageRating =
    totalCount > 0
      ? (combinedReviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / totalCount).toFixed(1)
      : '—';

  return (
    <section id="reviews-section" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <span className="section-kicker">Verified Feedback</span>
            <h2 className="section-title">Customer Reviews &amp; AI Insights</h2>
            <p className="section-subtitle tabular-nums">
              {totalCount === 0
                ? 'No customer reviews yet for this product.'
                : `${totalCount} ${totalCount === 1 ? 'review' : 'reviews'} · Average ${averageRating} / 5`}
            </p>
          </div>
        </div>

        <div className="reviews-layout">
          <div>
            <AiReviewSummarizer
              productId={productId}
              productTitle={productTitle}
              reviews={combinedReviews}
            />

            {loadingReviews ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Loading reviews...</p>
            ) : combinedReviews.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
                No written reviews yet. Share your thoughts using the form.
              </p>
            ) : (
              <div className="review-list">
                {combinedReviews.map((rev) => {
                  const canDelete =
                    rev.source !== 'catalog' && (user?.uid === rev.userId || isAdmin);
                  return (
                    <article key={rev.id} className="review-item">
                      <div className="review-item-head">
                        <div>
                          <strong>{rev.userName}</strong>
                          <span
                            style={{
                              fontSize: '12px',
                              color: 'var(--text-muted)',
                              marginLeft: '8px',
                            }}
                          >
                            {formatOrderDate(rev.createdAt)}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span className="stars-row" aria-label={`Rated ${rev.rating} out of 5`}>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                size={13}
                                color={n <= rev.rating ? '#d97706' : '#cbd5e1'}
                                fill={n <= rev.rating ? '#d97706' : 'none'}
                                aria-hidden="true"
                              />
                            ))}
                          </span>
                          {canDelete && (
                            <button
                              type="button"
                              className="icon-remove-btn"
                              onClick={() => handleDeleteReview(rev.id)}
                              aria-label="Delete review"
                              title="Delete review"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                      <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: 0 }}>
                        {rev.comment}
                      </p>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <div className="review-card-panel">
            <h3 className="summary-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <MessageSquarePlus size={18} aria-hidden="true" />
              <span>Write a Review</span>
            </h3>

            {!user ? (
              <div>
                <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '14px' }}>
                  Sign in with your account to share a verified product review and rating.
                </p>
                <Link to="/login" className="btn btn-primary btn-sm">
                  Sign In to Review
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmitReview}>
                <div className="form-group">
                  <span className="form-label">Your Rating</span>
                  <div className="star-picker" role="radiogroup" aria-label="Select star rating">
                    {[1, 2, 3, 4, 5].map((starValue) => (
                      <button
                        key={starValue}
                        type="button"
                        role="radio"
                        aria-checked={rating === starValue}
                        aria-label={`${starValue} star${starValue > 1 ? 's' : ''}`}
                        className={`star-picker-btn ${starValue <= rating ? 'active' : ''}`}
                        onClick={() => setRating(starValue)}
                      >
                        <Star
                          size={22}
                          fill={starValue <= rating ? 'currentColor' : 'none'}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="reviewComment" className="form-label">
                    Review Comment *
                  </label>
                  <textarea
                    id="reviewComment"
                    className="form-textarea"
                    rows={4}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Share what you liked or disliked about quality, fit, or value..."
                    maxLength={1500}
                    required
                  />
                </div>

                <button
                  type="submit"
                  className="btn btn-primary btn-full"
                  disabled={submitting || comment.trim().length < 3}
                >
                  {submitting ? 'Submitting...' : 'Submit Review'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
