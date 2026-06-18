import { useState, useRef, useEffect, useMemo } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { sql } from '@codemirror/lang-sql'
import { oneDark } from '@codemirror/theme-one-dark'
import { api } from '../api'
import type { SqlResult } from '../types'
import { useTheme } from '../hooks/useTheme'

interface Props {
  dbSchemas: Record<string, string[]>
}

const DEFAULT_SQL = 'SELECT * FROM logs LIMIT 10;'
const HISTORY_KEY = 'tsurugi_query_history'
const MAX_HISTORY = 50

interface HistoryEntry { sql: string; ts: number }

function fmtVal(v: unknown): string {
  if (v === null || v === undefined) return 'NULL'
  return String(v)
}

function fmtTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function exportCsv(columns: string[], rows: unknown[][], filename = 'query_result.csv') {
  const escape = (v: unknown) => {
    const s = fmtVal(v)
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [columns.map(escape).join(',')]
  for (const row of rows) lines.push((row as unknown[]).map(escape).join(','))
  const blob = new Blob([lines.join('\n')], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

function loadHistory(): HistoryEntry[] {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]') } catch { return [] }
}

export function SqlConsole({ dbSchemas }: Props) {
  const { isDark } = useTheme()
  const [query, setQuery] = useState(DEFAULT_SQL)
  const [result, setResult] = useState<SqlResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [elapsed, setElapsed] = useState<number | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>(loadHistory)
  const [showHistory, setShowHistory] = useState(false)
  const startRef = useRef<number>(0)

  useEffect(() => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, MAX_HISTORY)))
  }, [history])

  // SQL extension with schema autocomplete — updates whenever dbSchemas changes
  const sqlExtension = useMemo(() =>
    sql({ schema: dbSchemas }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(dbSchemas)]
  )

  const pushHistory = (q: string) => {
    const trimmed = q.trim()
    if (!trimmed) return
    setHistory(prev => {
      const deduped = prev.filter(e => e.sql !== trimmed)
      return [{ sql: trimmed, ts: Date.now() }, ...deduped].slice(0, MAX_HISTORY)
    })
  }

  const run = async () => {
    const q = query.trim()
    if (!q) return
    setRunning(true); setError(null); setResult(null)
    startRef.current = performance.now()
    try {
      const res = await api.sql(q)
      setElapsed(performance.now() - startRef.current)
      setResult(res)
      pushHistory(q)
    } catch (e) {
      setElapsed(performance.now() - startRef.current)
      setError(String(e))
      pushHistory(q)
    } finally {
      setRunning(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run() }
  }

  const clearHistory = () => { setHistory([]); localStorage.removeItem(HISTORY_KEY) }

  const hasResults = result && result.columns && result.columns.length > 0 && result.rows

  return (
    <div className="flex h-full overflow-hidden">
      {showHistory && (
        <aside className="w-56 shrink-0 border-r border-border bg-surface flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-border shrink-0">
            <span className="text-xs font-semibold text-muted uppercase tracking-wider">History</span>
            <button onClick={clearHistory} className="text-xs text-faint hover:text-error px-1">✕ Clear</button>
          </div>
          <div className="overflow-y-auto flex-1 py-1">
            {history.length === 0 && <div className="px-3 py-4 text-xs text-faint">No history yet</div>}
            {history.map((entry, i) => (
              <button key={i} onClick={() => setQuery(entry.sql)}
                className="w-full text-left px-3 py-2 hover:bg-surface2 group transition-colors border-b border-border/50 last:border-b-0"
                title={entry.sql}>
                <div className="text-xs font-mono text-text truncate leading-snug">{entry.sql}</div>
                <div className="text-xs text-faint mt-0.5">{fmtTime(entry.ts)}</div>
              </button>
            ))}
          </div>
        </aside>
      )}

      <div className="flex flex-col flex-1 overflow-hidden">
        <div className="flex flex-col border-b border-border" style={{ minHeight: 160, maxHeight: 320 }}>
          <div className="flex items-center justify-between px-3 py-1.5 bg-surface border-b border-border shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-muted uppercase tracking-wider">SQL Console</span>
              <button
                onClick={() => setShowHistory(v => !v)}
                className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                  showHistory ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-faint hover:text-muted hover:bg-surface2'
                }`}
              >History {history.length > 0 && `(${history.length})`}</button>
            </div>
            <div className="flex items-center gap-2">
              {elapsed != null && (
                <span className="text-xs text-faint" title="Total round-trip time">
                  {elapsed < 1000 ? `${elapsed.toFixed(0)} ms` : `${(elapsed / 1000).toFixed(2)} s`}
                </span>
              )}
              <button onClick={run} disabled={running}
                className="text-xs bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 disabled:opacity-40 px-3 py-1 rounded font-medium"
                title="Run (Ctrl+Enter)">
                {running ? 'Running…' : '▶ Run'}
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-hidden" onKeyDown={handleKeyDown}>
            <CodeMirror
              value={query}
              onChange={setQuery}
              extensions={[sqlExtension]}
              theme={isDark ? oneDark : 'light'}
              basicSetup={{ lineNumbers: true, foldGutter: false, autocompletion: true, highlightActiveLine: true, bracketMatching: true }}
              style={{ height: '100%' }}
            />
          </div>
          <div className="px-3 py-1 text-xs text-faint border-t border-border bg-surface shrink-0">
            Ctrl+Enter to run · Column and table names autocomplete with Ctrl+Space
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          {error && (
            <div className="m-3 p-3 bg-error/10 border border-error/30 rounded text-error text-xs font-mono whitespace-pre-wrap">{error}</div>
          )}
          {result?.error && (
            <div className="m-3 p-3 bg-error/10 border border-error/30 rounded text-error text-xs font-mono whitespace-pre-wrap">{result.error}</div>
          )}
          {result && !result.error && (!result.columns || result.columns.length === 0) && (
            <div className="m-3 p-3 bg-success/10 border border-success/30 rounded text-success text-xs">
              {result.row_count != null
                ? `OK — ${result.row_count} row${result.row_count !== 1 ? 's' : ''} affected`
                : result.message ?? 'OK'}
              {result.elapsed_ms != null && <span className="ml-2 text-success/60">{result.elapsed_ms} ms (server)</span>}
            </div>
          )}
          {hasResults && (
            <>
              <div className="px-3 py-1.5 text-xs text-faint border-b border-border bg-surface shrink-0 flex items-center justify-between">
                <span>
                  {result.row_count ?? result.rows.length} row{(result.row_count ?? result.rows.length) !== 1 ? 's' : ''} returned
                  {result.elapsed_ms != null && <span className="ml-2">{result.elapsed_ms} ms (server)</span>}
                </span>
                <button onClick={() => exportCsv(result.columns, result.rows)}
                  className="text-xs border border-border text-muted hover:text-text hover:bg-surface2 px-2 py-0.5 rounded transition-colors">
                  ↓ Export CSV
                </button>
              </div>
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 bg-surface z-10">
                  <tr className="border-b border-border">
                    {result.columns.map(c => (
                      <th key={c} className="text-left px-3 py-2 font-mono font-medium text-muted whitespace-nowrap border-r border-border last:border-r-0">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, ri) => (
                    <tr key={ri} className={`border-b border-border hover:bg-surface2 ${ri % 2 === 0 ? '' : 'bg-surface/40'}`}>
                      {(row as unknown[]).map((cell, ci) => (
                        <td key={ci}
                          className="px-3 py-1.5 font-mono text-text border-r border-border last:border-r-0 max-w-xs overflow-hidden text-ellipsis whitespace-nowrap"
                          style={{ maxWidth: 300 }} title={fmtVal(cell)}>
                          {cell === null || cell === undefined
                            ? <span className="text-faint italic">NULL</span>
                            : fmtVal(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {!result && !error && !running && (
            <div className="flex items-center justify-center h-full text-faint text-sm">Run a query to see results</div>
          )}
        </div>
      </div>
    </div>
  )
}
