// Phase 9 — error monitoring (reference solution)
import { Component } from 'react';

export function scrubPII(text) {
  return String(text)
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/Bearer\s+[\w.~+/=-]+/g, 'Bearer [token]');
}

export class ErrorReporter extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    try {
      this.props.reporter?.captureException(error, {
        release: this.props.release,
        message: scrubPII(error?.message ?? String(error)),
        componentStack: info?.componentStack ?? '',
      });
    } catch {
      // never let the reporter crash the fallback UI
    }
  }

  reset = () => this.setState({ error: null });

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div>
        {this.props.fallback ?? <p role="alert">Something went wrong</p>}
        <button type="button" onClick={this.reset}>Try again</button>
      </div>
    );
  }
}
