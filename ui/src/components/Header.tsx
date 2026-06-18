import { useTheme } from '../hooks/useTheme'

interface Props {
  connected: boolean
  endpoint?: string
  latencyMs?: number | null
  onRefresh: () => void
  onConfigure: () => void
}

export function Header({ connected, endpoint, latencyMs, onRefresh, onConfigure }: Props) {
  const { mode, setTheme } = useTheme()

  const shortEndpoint = endpoint
    ? endpoint.replace(/^tcp:\/\//, '').replace(/^ipc:\/\//, 'ipc:')
    : null

  const nextMode = mode === 'system' ? 'dark' : mode === 'dark' ? 'light' : 'system'
  const themeIcon = mode === 'dark' ? '🌙' : mode === 'light' ? '☀' : '⬤'
  const themeLabel = mode === 'dark' ? 'Dark' : mode === 'light' ? 'Light' : 'System'

  return (
    <header className="flex items-center justify-between px-4 h-11 border-b border-border bg-surface shrink-0">
      <div className="flex items-center gap-2">
        <span className="text-base">🐉</span>
        <span className="font-semibold text-text tracking-wide">Tsurugi Manager</span>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={onRefresh}
          className="text-muted hover:text-text transition-colors text-xs px-2 py-1 rounded hover:bg-surface2"
          title="Refresh tables"
        >↻ Refresh</button>

        <button
          onClick={() => setTheme(nextMode)}
          className="text-muted hover:text-text text-xs px-2 py-1 rounded hover:bg-surface2 transition-colors"
          title={`Theme: ${themeLabel} — click to cycle dark / light / system`}
        >
          <span className="mr-1">{themeIcon}</span>
          <span className="hidden sm:inline">{themeLabel}</span>
        </button>

        <button
          onClick={onConfigure}
          className="flex items-center gap-2 px-2 py-1 rounded hover:bg-surface2 transition-colors group"
          title="Configure database connection"
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${connected ? 'bg-success' : 'bg-error'}`}
            style={{ boxShadow: connected ? '0 0 6px rgb(var(--color-success))' : '0 0 6px rgb(var(--color-error))' }}
          />
          <span className={`text-xs ${connected ? 'text-success' : 'text-error'}`}>
            {connected ? 'Connected' : 'Disconnected'}
          </span>
          {connected && latencyMs != null && (
            <span className="text-xs text-faint">{latencyMs} ms</span>
          )}
          {shortEndpoint && (
            <span className="text-xs text-faint font-mono hidden sm:inline">{shortEndpoint}</span>
          )}
          <span className="text-faint text-xs group-hover:text-muted ml-0.5">⚙</span>
        </button>
      </div>
    </header>
  )
}
