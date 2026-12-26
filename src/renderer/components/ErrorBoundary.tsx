import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = {
  children: ReactNode
  /** 'page' fills the content area. 'overlay' is a small card for a dialog or dock. */
  variant?: 'page' | 'overlay'
}

type State = { error: Error | null }

/**
 * Keeps one broken screen or dialog from taking the whole launcher down.
 * React unmounts the tree on a throw, which used to leave a blank window with no
 * explanation and no way back. This shows what broke and offers a way forward.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const where = this.props.variant === 'overlay' ? '[panel error]' : '[page error]'
    console.error(where, error.message, info.componentStack)
  }

  private retry = (): void => {
    this.setState({ error: null })
  }

  private reload = (): void => {
    window.location.reload()
  }

  private details(error: Error): JSX.Element {
    return (
      <p style={{ margin: 0, fontFamily: 'monospace', fontSize: 12, opacity: 0.7, wordBreak: 'break-word' }}>
        {error.name}: {error.message}
      </p>
    )
  }

  render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children

    if (this.props.variant === 'overlay') {
      return (
        <div className="toast-stack" role="alert">
          <div className="toast error">
            <span className="toast-text" style={{ display: 'grid', gap: 4 }}>
              <span>This panel stopped working. The rest of the launcher still works.</span>
              {this.details(error)}
            </span>
            <button className="btn btn-sm btn-ghost" type="button" onClick={this.reload}>
              Reload
            </button>
          </div>
        </div>
      )
    }

    return (
      <div
        role="alert"
        style={{
          display: 'grid',
          placeItems: 'center',
          minHeight: '60vh',
          padding: '32px 24px'
        }}
      >
        <div style={{ maxWidth: 560, display: 'grid', gap: 12 }}>
          <h1 style={{ fontSize: 20, margin: 0 }}>This screen stopped working</h1>
          <p style={{ margin: 0, opacity: 0.8 }}>
            The rest of the launcher is still fine. Go to another screen, try this one again, or
            reload the window.
          </p>
          {this.details(error)}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-primary" type="button" onClick={this.retry}>
              Try again
            </button>
            <button className="btn" type="button" onClick={this.reload}>
              Reload window
            </button>
          </div>
        </div>
      </div>
    )
  }
}
