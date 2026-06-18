import { useState, useEffect } from 'react'
import { api } from '../api'
import type { ConnectionInfo } from '../types'

interface Props {
  onClose: () => void
  onConnected: (info: ConnectionInfo) => void
}

export function ConnectionPanel({ onClose, onConnected }: Props) {
  const [endpoint, setEndpoint] = useState('')
  const [info, setInfo] = useState<ConnectionInfo | null>(null)
  const [testing, setTesting] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.connection().then(i => {
      setInfo(i)
      setEndpoint(i.endpoint)
    }).catch(() => {})
  }, [])

  const handleTest = async () => {
    const ep = endpoint.trim()
    if (!ep) return
    setTesting(true)
    setError(null)
    try {
      const result = await api.setConnection(ep)
      setInfo(result)
      if (!result.connected) {
        setError(result.error ?? 'Connection failed')
      } else {
        onConnected(result)
      }
    } catch (e) {
      setError(String(e))
    } finally {
      setTesting(false)
    }
  }

  const handleApply = async () => {
    const ep = endpoint.trim()
    if (!ep) return
    setApplying(true)
    setError(null)
    try {
      const result = await api.setConnection(ep)
      setInfo(result)
      if (!result.connected) {
        setError(result.error ?? 'Connection failed')
      } else {
        onConnected(result)
        onClose()
      }
    } catch (e) {
      setError(String(e))
    } finally {
      setApplying(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleApply()
    if (e.key === 'Escape') onClose()
  }

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-surface border border-border rounded-lg shadow-2xl w-full max-w-md mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <div className="flex items-center gap-2">
            <span className="text-sm">🐉</span>
            <h3 className="text-sm font-semibold text-text">Database Connection</h3>
          </div>
          <button
            onClick={onClose}
            className="text-muted hover:text-text text-lg leading-none px-1"
          >×</button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4">
          {/* Current status */}
          {info && (
            <div className={`flex items-start gap-3 p-3 rounded border text-xs ${
              info.connected
                ? 'bg-success/5 border-success/20 text-success'
                : 'bg-error/5 border-error/20 text-error'
            }`}>
              <span
                className={`mt-0.5 w-2 h-2 rounded-full shrink-0 ${info.connected ? 'bg-success' : 'bg-error'}`}
                style={{ boxShadow: info.connected ? '0 0 6px rgb(var(--color-success))' : '0 0 6px rgb(var(--color-error))' }}
              />
              <div className="space-y-0.5">
                <div className="font-medium">
                  {info.connected ? 'Connected' : 'Disconnected'}
                  {info.latency_ms != null && info.connected && (
                    <span className="ml-2 text-success/70 font-normal">
                      {info.latency_ms} ms
                    </span>
                  )}
                </div>
                <div className="font-mono text-xs opacity-70">{info.endpoint}</div>
                {info.error && !info.connected && (
                  <div className="text-error/80 mt-1 break-all">{info.error}</div>
                )}
              </div>
            </div>
          )}

          {/* Endpoint input */}
          <div>
            <label className="block text-xs font-medium text-muted mb-1.5 uppercase tracking-wider">
              Endpoint URL
            </label>
            <input
              type="text"
              value={endpoint}
              onChange={e => setEndpoint(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="tcp://localhost:12345"
              className="w-full bg-surface2 border border-border rounded px-3 py-2 text-sm font-mono text-text focus:outline-none focus:border-primary"
              autoFocus
            />
            <p className="mt-1 text-xs text-faint">
              Supported schemes: <code className="font-mono">tcp://</code> or <code className="font-mono">ipc://</code>
            </p>
          </div>

          {/* Error banner */}
          {error && (
            <div className="p-3 bg-error/10 border border-error/30 rounded text-error text-xs break-all">
              {error}
            </div>
          )}

          {/* Common presets */}
          <div>
            <span className="text-xs text-faint uppercase tracking-wider">Quick presets</span>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {[
                'tcp://localhost:12345',
                'tcp://127.0.0.1:12345',
              ].map(ep => (
                <button
                  key={ep}
                  onClick={() => setEndpoint(ep)}
                  className={`text-xs font-mono px-2 py-1 rounded border transition-colors ${
                    endpoint === ep
                      ? 'border-primary/50 bg-primary/10 text-primary'
                      : 'border-border text-muted hover:text-text hover:border-border hover:bg-surface2'
                  }`}
                >
                  {ep}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
          <button
            onClick={handleTest}
            disabled={testing || applying || !endpoint.trim()}
            className="text-xs px-3 py-1.5 rounded border border-border text-muted hover:text-text hover:bg-surface2 disabled:opacity-40"
          >
            {testing ? 'Testing…' : 'Test Only'}
          </button>
          <button
            onClick={handleApply}
            disabled={testing || applying || !endpoint.trim()}
            className="text-xs px-4 py-1.5 rounded bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 disabled:opacity-40 font-medium"
          >
            {applying ? 'Connecting…' : 'Connect'}
          </button>
        </div>
      </div>
    </div>
  )
}
