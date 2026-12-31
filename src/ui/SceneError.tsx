import { Component, type ReactNode } from 'react'
import { PRIMARY } from './styles'

/** If anything in the 3D scene fails (a model does not download, no WebGL), say so instead of a blank page. */
export class SceneError extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="fixed inset-0 z-[60] grid place-items-center bg-[#05070f] p-6">
        <div className="flex max-w-sm flex-col items-center gap-4 text-center text-white">
          <h1 className="text-xl font-semibold">The 3D view could not load</h1>
          <p className="text-sm opacity-75">Check your internet connection, then try again.</p>
          <button type="button" className={PRIMARY} onClick={() => location.reload()}>
            Reload
          </button>
          <a href={import.meta.env.BASE_URL} className="text-sm underline">
            Back to all stadiums
          </a>
        </div>
      </div>
    )
  }
}
