import { useState } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { sql as sqlLang } from '@codemirror/lang-sql'
import { oneDark } from '@codemirror/theme-one-dark'
import { api } from '../api'
import { useTheme } from '../hooks/useTheme'

interface Props {
  onClose: () => void
  onCreated: (tableName: string) => void
}

const TEMPLATE = `CREATE TABLE new_table (
  id BIGINT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  value DOUBLE,
  created_at BIGINT
);`

function extractTableName(ddl: string): string | null {
  const m = ddl.match(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)/i)
  return m ? m[1] : null
}

export function CreateTableModal({ onClose, onCreated }: Props) {
  const { isDark } = useTheme()
  const [ddl, setDdl] = useState(TEMPLATE)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleCreate = async () => {
    const stmt = ddl.trim()
    if (!stmt) return
    setRunning(true)
    setError(null)
    try {
      const result = await api.sql(stmt)
      if (result.error) {
        setError(result.error)
      } else {
        const name = extractTableName(stmt) ?? 'new_table'
        onCreated(name)
        onClose()
      }
    } catch (e) {
      setError(String(e))
    } finally {
      setRunning(false)
    }
  }

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-surface border border-border rounded-lg shadow-2xl w-full max-w-lg mx-4 flex flex-col" style={{ maxHeight: '80vh' }}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
          <h3 className="text-sm font-semibold text-text">Create Table</h3>
          <button onClick={onClose} className="text-muted hover:text-text text-xl leading-none px-1">×</button>
        </div>

        <div className="text-xs text-faint px-4 py-2 border-b border-border shrink-0">
          Write a <code className="font-mono text-text">CREATE TABLE</code> statement. Column types: <code className="font-mono text-text">BIGINT · INT · DOUBLE · VARCHAR(n) · BOOLEAN · DATE · TIME · TIMESTAMP</code>
        </div>

        <div className="flex-1 overflow-hidden" style={{ minHeight: 220 }}>
          <CodeMirror
            value={ddl}
            onChange={setDdl}
            extensions={[sqlLang()]}
            theme={isDark ? oneDark : 'light'}
            basicSetup={{ lineNumbers: true, autocompletion: true, bracketMatching: true }}
            style={{ height: '100%' }}
          />
        </div>

        {error && (
          <div className="mx-4 my-2 p-3 bg-error/10 border border-error/30 rounded text-error text-xs font-mono whitespace-pre-wrap max-h-28 overflow-y-auto">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 px-4 py-3 border-t border-border shrink-0">
          <button
            onClick={onClose}
            className="text-xs px-3 py-1.5 rounded border border-border text-muted hover:text-text hover:bg-surface2"
          >Cancel</button>
          <button
            onClick={handleCreate}
            disabled={running}
            className="text-xs px-4 py-1.5 rounded bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 disabled:opacity-40 font-medium"
          >
            {running ? 'Creating…' : 'Create Table'}
          </button>
        </div>
      </div>
    </div>
  )
}
