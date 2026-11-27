// Error boundaries: a crash while rendering one page (or one lesson block) shows a message instead of blanking the
// whole app. `variant="page"` wraps every page inside the layout (the nav stays usable); `variant="block"` wraps
// each interactive lesson block, so one bad chart or widget doesn't take the rest of the lesson with it.
import { Component } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, RotateCcw } from 'lucide-react'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    // Visible in the browser console, with the component stack, so the broken content can be found.
    console.error(`[SkillForge] ${this.props.variant === 'block' ? `lesson block (${this.props.label || 'unknown'})` : 'page'} failed to render:`,
      error, info?.componentStack)
  }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const message = String(error?.message || error).slice(0, 300)
    if (this.props.variant === 'block') {
      return (
        <div className="error-block" role="alert">
          <AlertTriangle size={16} />
          <span>This {this.props.label ? `${this.props.label} ` : ''}block couldn't be displayed. The rest of the lesson is fine.
            <span className="muted small error-detail"> ({message})</span></span>
        </div>
      )
    }
    return (
      <div className="card error-page" role="alert">
        <AlertTriangle size={28} />
        <h2>This page couldn't load</h2>
        <p className="muted">Something in it failed to display. Your progress is safe — try again, or head back to the dashboard.</p>
        <div className="row gap-sm wrap">
          <button type="button" className="btn btn-primary" onClick={() => this.setState({ error: null })}><RotateCcw size={16} /> Try again</button>
          <Link className="btn btn-ghost" to="/" onClick={() => this.setState({ error: null })}>Go to the dashboard</Link>
        </div>
        <details className="error-details">
          <summary className="muted small">Technical details</summary>
          <pre>{message}</pre>
        </details>
      </div>
    )
  }
}
