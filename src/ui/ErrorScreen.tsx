import { Component, type ReactNode } from 'react'
import { STORAGE_KEY as TRIP_KEY } from '../state/trip'
import { STORAGE_KEY as EXPORT_KEY } from '../export/settings'

interface State {
  error: Error | null
}

/**
 * Shown when the app throws while drawing, instead of a blank page. The error is shown as it is.
 * A bad saved trip throws on every load, so clearing it is offered, but only when the person asks for it.
 */
export class ErrorScreen extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  componentDidCatch(error: unknown): void {
    console.error(error)
  }

  render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <main className="crash" role="alert">
        <h1>Waypoint stopped</h1>
        <p>{error.message}</p>
        <p className="crash-note">
          If this happens every time you open Waypoint, the trip saved in this browser may be damaged. Clearing it removes your stops and export
          settings from this browser.
        </p>
        <div className="crash-actions">
          <button className="button button-primary" onClick={() => window.location.reload()}>
            Reload
          </button>
          <button
            className="button button-soft"
            onClick={() => {
              localStorage.removeItem(TRIP_KEY)
              localStorage.removeItem(EXPORT_KEY)
              window.location.reload()
            }}
          >
            Clear the saved trip and reload
          </button>
        </div>
      </main>
    )
  }
}
