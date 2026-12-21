import { useState, useEffect, useMemo } from 'react';
import {
  Sparkles,
  Loader2,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ThumbsUp,
  ThumbsDown,
  Minus,
} from 'lucide-react';
import { analyzeProductReviewsRequest } from '../services/aiService';

const CACHE_PREFIX = 'tarzo_ai_review_summary_v1_';

function computePercentages(counts) {
  const total = counts.positive + counts.neutral + counts.negative;
  if (total <= 0) {
    return { positive: 0, neutral: 0, negative: 0 };
  }
  const keys = ['positive', 'neutral', 'negative'];
  const raw = keys.map((key) => {
    const exact = (counts[key] / total) * 100;
    return { key, floor: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });

  let remaining = 100 - raw.reduce((sum, item) => sum + item.floor, 0);
  raw
    .slice()
    .sort((a, b) => b.remainder - a.remainder)
    .forEach((item) => {
      if (remaining > 0) {
        item.floor += 1;
        remaining -= 1;
      }
    });

  return raw.reduce(
    (acc, item) => {
      acc[item.key] = item.floor;
      return acc;
    },
    { positive: 0, neutral: 0, negative: 0 }
  );
}

function buildReviewSignature(reviews) {
  if (!Array.isArray(reviews) || reviews.length === 0) return '0';
  const snippet = reviews
    .slice(0, 50)
    .map((r) => `${Number(r.rating) || 0}:${String(r.comment || '').slice(0, 40)}`)
    .join('|');
  let hash = 0;
  for (let i = 0; i < snippet.length; i += 1) {
    hash = (hash * 31 + snippet.charCodeAt(i)) | 0;
  }
  return `${reviews.length}_${hash}`;
}

function getSentimentToneClass(verdict) {
  const normalized = String(verdict || '').toLowerCase();
  if (normalized.includes('positive')) return 'positive';
  if (normalized.includes('negative')) return 'negative';
  return 'mixed';
}

function deriveRatingVerdict(counts) {
  const total = counts.positive + counts.neutral + counts.negative;
  if (total === 0) return 'No Reviews Yet';
  const posRatio = counts.positive / total;
  const negRatio = counts.negative / total;
  if (posRatio >= 0.85 && negRatio === 0) return 'Positive';
  if (posRatio >= 0.6) return 'Mostly Positive';
  if (negRatio >= 0.85 && posRatio === 0) return 'Negative';
  if (negRatio >= 0.6) return 'Mostly Negative';
  return 'Mixed';
}

function ensureNormalizedPercentages(counts, candidatePercentages) {
  const total = counts.positive + counts.neutral + counts.negative;
  if (total <= 0) return { positive: 0, neutral: 0, negative: 0 };
  if (candidatePercentages) {
    const p = Number(candidatePercentages.positive);
    const n = Number(candidatePercentages.neutral);
    const g = Number(candidatePercentages.negative);
    if (
      Number.isInteger(p) &&
      Number.isInteger(n) &&
      Number.isInteger(g) &&
      p >= 0 &&
      n >= 0 &&
      g >= 0 &&
      p + n + g === 100
    ) {
      return { positive: p, neutral: n, negative: g };
    }
  }
  return computePercentages(counts);
}

function readCachedSummary(productId, productTitle) {
  try {
    const raw = sessionStorage.getItem(`${CACHE_PREFIX}${productId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data || !parsed.signature) return null;
    if (
      parsed.data.productTitle &&
      productTitle &&
      parsed.data.productTitle.trim().toLowerCase() !== String(productTitle).trim().toLowerCase()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedSummary(productId, signature, data) {
  try {
    sessionStorage.setItem(
      `${CACHE_PREFIX}${productId}`,
      JSON.stringify({ signature, data, cachedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export default function AiReviewSummarizer({ productId, productTitle, reviews = [] }) {
  const totalCount = reviews.length;
  const reviewSignature = useMemo(() => buildReviewSignature(reviews), [reviews]);

  const ratingStats = useMemo(() => {
    const counts = { positive: 0, neutral: 0, negative: 0 };
    let sum = 0;
    reviews.forEach((rev) => {
      const score = Number(rev.rating) || 0;
      sum += score;
      if (score >= 4) counts.positive += 1;
      else if (score === 3) counts.neutral += 1;
      else counts.negative += 1;
    });
    const percentages = computePercentages(counts);
    const verdict = deriveRatingVerdict(counts);
    const averageRating = reviews.length > 0 ? Number((sum / reviews.length).toFixed(1)) : 0;
    return { counts, percentages, verdict, averageRating };
  }, [reviews]);

  const [analysis, setAnalysis] = useState(null);
  const [cachedSignature, setCachedSignature] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');

  // Load any previously generated summary for this product from sessionStorage
  useEffect(() => {
    setError('');
    const cached = readCachedSummary(productId, productTitle);
    if (cached) {
      setAnalysis(cached.data);
      setCachedSignature(cached.signature);
    } else {
      setAnalysis(null);
      setCachedSignature('');
    }
  }, [productId, productTitle]);

  const isStale = Boolean(analysis && cachedSignature && cachedSignature !== reviewSignature);

  const handleAnalyze = async () => {
    if (totalCount === 0 || analyzing) return;
    setAnalyzing(true);
    setError('');
    try {
      const result = await analyzeProductReviewsRequest({
        productTitle,
        reviews,
      });
      setAnalysis(result);
      setCachedSignature(reviewSignature);
      writeCachedSummary(productId, reviewSignature, result);
    } catch (err) {
      setError(err.message || 'Unable to generate AI review summary right now.');
    } finally {
      setAnalyzing(false);
    }
  };

  // Prefer current summary sentiment counts when fresh, otherwise fall back transparently to real star ratings.
  const useSummaryCounts = Boolean(analysis && !isStale && analysis.sentimentCounts);
  const displayCounts = useSummaryCounts ? analysis.sentimentCounts : ratingStats.counts;
  const displayPercentages = useSummaryCounts
    ? ensureNormalizedPercentages(analysis.sentimentCounts, analysis.sentimentPercentages)
    : ratingStats.percentages;
  const displayVerdict = useSummaryCounts ? analysis.overallSentiment : ratingStats.verdict;
  const verdictTone = getSentimentToneClass(displayVerdict);
  const isLocalFallback = Boolean(useSummaryCounts && analysis.source === 'local');
  const displayTotal = displayCounts.positive + displayCounts.neutral + displayCounts.negative;

  return (
    <div className="ai-sum-widget" aria-live="polite">
      <div className="ai-sum-head">
        <div className="ai-sum-title-group">
          <div className="ai-sum-icon-badge" aria-hidden="true">
            <Sparkles size={17} />
          </div>
          <div>
            <h3 className="ai-sum-title">AI Review Summarizer</h3>
            <p className="ai-sum-subtitle tabular-nums">
              {totalCount === 0
                ? 'Waiting for the first customer review'
                : useSummaryCounts
                  ? `${isLocalFallback ? 'Summarized' : 'AI-analyzed'} from ${analysis.analyzedCount || displayTotal || totalCount} verified review${(analysis.analyzedCount || displayTotal || totalCount) === 1 ? '' : 's'} · Avg ${ratingStats.averageRating.toFixed(1)}/5`
                  : `Avg ${ratingStats.averageRating.toFixed(1)}/5 from ${totalCount} review${totalCount === 1 ? '' : 's'} · Summarize for key takeaways`}
            </p>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-sm ai-sum-action-btn"
          onClick={handleAnalyze}
          disabled={analyzing || totalCount === 0}
        >
          {analyzing ? (
            <>
              <Loader2 size={14} className="spin-icon" aria-hidden="true" />
              <span>Summarizing...</span>
            </>
          ) : analysis ? (
            <>
              <RefreshCw size={14} aria-hidden="true" />
              <span>{isStale ? 'Refresh Summary' : 'Re-analyze'}</span>
            </>
          ) : (
            <>
              <Sparkles size={14} aria-hidden="true" />
              <span>Summarize Reviews</span>
            </>
          )}
        </button>
      </div>

      {isStale && (
        <div className="ai-sum-stale-banner" role="status">
          <AlertTriangle size={14} aria-hidden="true" />
          <span>Customer reviews changed since the last summary. Refresh to update AI insights.</span>
        </div>
      )}

      {error && (
        <div className="alert-banner error ai-sum-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {totalCount > 0 && (
        <div className="ai-sum-sentiment-box">
          <div className="ai-sum-verdict-row">
            <span className="ai-sum-label">
              {useSummaryCounts ? 'Sentiment Breakdown' : 'Quick Rating Sentiment'}
            </span>
            <span className={`ai-sum-verdict-pill ${verdictTone}`}>{displayVerdict}</span>
          </div>

          <div
            className="ai-sum-stacked-bar"
            role="img"
            aria-label={`Sentiment split: ${displayPercentages.positive}% positive, ${displayPercentages.neutral}% neutral, ${displayPercentages.negative}% negative`}
          >
            {displayPercentages.positive > 0 && (
              <div
                className="ai-sum-stack-seg positive"
                style={{ width: `${displayPercentages.positive}%` }}
                title={`Positive: ${displayPercentages.positive}% (${displayCounts.positive})`}
              />
            )}
            {displayPercentages.neutral > 0 && (
              <div
                className="ai-sum-stack-seg neutral"
                style={{ width: `${displayPercentages.neutral}%` }}
                title={`Neutral: ${displayPercentages.neutral}% (${displayCounts.neutral})`}
              />
            )}
            {displayPercentages.negative > 0 && (
              <div
                className="ai-sum-stack-seg negative"
                style={{ width: `${displayPercentages.negative}%` }}
                title={`Negative: ${displayPercentages.negative}% (${displayCounts.negative})`}
              />
            )}
          </div>

          <div className="ai-sum-metrics-grid">
            <div className="ai-sum-metric positive">
              <div className="ai-sum-metric-head">
                <ThumbsUp size={13} aria-hidden="true" />
                <span>Positive</span>
              </div>
              <div className="ai-sum-metric-val tabular-nums">
                <strong>{displayPercentages.positive}%</strong>
                <small>({displayCounts.positive})</small>
              </div>
            </div>

            <div className="ai-sum-metric neutral">
              <div className="ai-sum-metric-head">
                <Minus size={13} aria-hidden="true" />
                <span>Neutral</span>
              </div>
              <div className="ai-sum-metric-val tabular-nums">
                <strong>{displayPercentages.neutral}%</strong>
                <small>({displayCounts.neutral})</small>
              </div>
            </div>

            <div className="ai-sum-metric negative">
              <div className="ai-sum-metric-head">
                <ThumbsDown size={13} aria-hidden="true" />
                <span>Negative</span>
              </div>
              <div className="ai-sum-metric-val tabular-nums">
                <strong>{displayPercentages.negative}%</strong>
                <small>({displayCounts.negative})</small>
              </div>
            </div>
          </div>
        </div>
      )}

      {analyzing && (
        <div className="ai-sum-skeleton" aria-label="Analyzing customer reviews">
          <div className="ai-sum-shimmer-line wide" />
          <div className="ai-sum-shimmer-line medium" />
          <div className="ai-sum-shimmer-grid">
            <div className="ai-sum-shimmer-card" />
            <div className="ai-sum-shimmer-card" />
          </div>
        </div>
      )}

      {!analyzing && !analysis && totalCount === 0 && (
        <p className="ai-sum-empty-copy">
          Once shoppers leave reviews for this product, click Summarize Reviews to see AI-generated
          sentiment breakdown, key pros, and common complaints.
        </p>
      )}

      {!analyzing && !analysis && totalCount > 0 && !error && (
        <p className="ai-sum-empty-copy">
          Click <strong>Summarize Reviews</strong> to extract a concise summary, standout pros, and
          recurring cons directly from the {totalCount} customer{' '}
          {totalCount === 1 ? 'review' : 'reviews'} below.
        </p>
      )}

      {!analyzing && analysis && (
        <div className={`ai-sum-results ${isStale ? 'is-stale' : ''}`}>
          {analysis.summary && <p className="ai-sum-prose">{analysis.summary}</p>}

          {analysis.keyTakeaway && (
            <div className="ai-sum-takeaway">
              <strong>Bottom line:</strong> {analysis.keyTakeaway}
            </div>
          )}

          <div className="ai-sum-pros-cons-grid">
            <div className="ai-sum-panel pros">
              <div className="ai-sum-panel-head">
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>Pros</span>
              </div>
              {Array.isArray(analysis.pros) && analysis.pros.length > 0 ? (
                <ul>
                  {analysis.pros.map((pro, idx) => (
                    <li key={`${pro}-${idx}`}>{pro}</li>
                  ))}
                </ul>
              ) : (
                <p className="ai-sum-panel-empty">No specific pros highlighted in reviews yet.</p>
              )}
            </div>

            <div className="ai-sum-panel cons">
              <div className="ai-sum-panel-head">
                <AlertTriangle size={15} aria-hidden="true" />
                <span>Cons</span>
              </div>
              {Array.isArray(analysis.cons) && analysis.cons.length > 0 ? (
                <ul>
                  {analysis.cons.map((con, idx) => (
                    <li key={`${con}-${idx}`}>{con}</li>
                  ))}
                </ul>
              ) : (
                <p className="ai-sum-panel-empty">No complaints reported by customers.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
