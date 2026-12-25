import { Component, type ReactNode } from 'react'
import { Mascot } from './Mascot'

/** 出错时至少有个说明和「重新打开」，不会只剩一片空白 */
export function Crash({ title, error }: { title: string; error: unknown }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[480px] flex-col items-center justify-center px-8 text-center">
      <Mascot avatar="dog-shiba" size={76} mood="sleep" />
      <h1 className="mt-3 text-[17px] font-semibold">{title}</h1>
      <p className="mt-1 text-[13px] text-mute">记过的账都还在这部手机里，重新打开试试</p>
      <button type="button" onClick={() => window.location.reload()} className="press mt-5 rounded-2xl border-[1.5px] border-ink bg-honey px-8 py-2.5 text-[15px] font-semibold">
        重新打开
      </button>
      <p className="mt-6 text-[11px] break-all text-faint">{error instanceof Error ? error.message : String(error)}</p>
    </div>
  )
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state: { error: unknown } = { error: null }
  static getDerivedStateFromError(error: unknown) {
    return { error }
  }
  render() {
    return this.state.error ? <Crash title="出了点小问题" error={this.state.error} /> : this.props.children
  }
}
