import { Component } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Application ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <section className="section">
          <div className="container">
            <div className="state-box" role="alert">
              <div className="state-icon">
                <AlertTriangle size={24} />
              </div>
              <h1 className="state-title">Something went wrong</h1>
              <p className="state-message">
                We encountered an issue while processing your request. Please try refreshing the
                page or returning home.
              </p>
              <div className="pdp-actions" style={{ justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => window.location.reload()}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  <span>Reload Page</span>
                </button>
                <Link
                  to="/"
                  className="btn btn-secondary"
                  onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                >
                  Back to Home
                </Link>
              </div>
            </div>
          </div>
        </section>
      );
    }

    return this.props.children;
  }
}
