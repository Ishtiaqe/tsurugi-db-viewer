import { useState } from 'react'
import { api } from '../api'
import type { TableSchema } from '../types'
import { useTheme } from '../hooks/useTheme'
import CodeMirror from '@uiw/react-codemirror'
import { sql as sqlLang } from '@codemirror/lang-sql'
import { oneDark } from '@codemirror/theme-one-dark'

interface Props {
  schema: TableSchema | null
  loading: boolean
  tableName: string
  onSchemaChanged: () => void
}

const COL_TYPES = ['BIGINT', 'INT', 'SMALLINT', 'DOUBLE', 'FLOAT', 'NUMERIC', 'VARCHAR', 'CHAR', 'BOOLEAN', 'DATE', 'TIME', 'TIMESTAMP']

function buildAddColumnSql(table: string, name: string, type: string, length: string, nullable: boolean): string {
  const fullType = (type === 'VARCHAR' || type === 'CHAR') && length ? `${type}(${length})` : type
  return `ALTER TABLE ${table} ADD COLUMN ${name} ${fullType}${nullable ? '' : ' NOT NULL'}`
}

function buildDropColumnSql(table: string, col: string): string {
  return `ALTER TABLE ${table} DROP COLUMN ${col}`
}

interface SqlPreviewModalProps {
  sql: string
  onClose: () => void
  onExecuted: () => void
}

function SqlPreviewModal({ sql: initialSql, onClose, onExecuted }: SqlPreviewModalProps) {
  const { isDark } = useTheme()
  const [stmt, setStmt] = useState(initialSql)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const execute = async () => {
    setRunning(true); setError(null)
    try {
      const res = await api.sql(stmt)
      if (res.error) { setError(res.error) }
      else { onExecuted(); onClose() }
    } catch (e) { setError(String(e)) }
    finally { setRunning(false) }
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="bg-surface border border-border rounded-lg shadow-2xl w-full max-w-lg mx-4 flex flex-col" style={{ maxHeight: '70vh' }}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
          <h3 className="text-sm font-semibold text-text">Review SQL</h3>
          <button onClick={onClose} className="text-muted hover:text-text text-xl px-1">×</button>
        </div>
        <p className="text-xs text-faint px-4 py-2 border-b border-border shrink-0">Edit if needed, then execute.</p>
        <div className="flex-1 overflow-hidden" style={{ minHeight: 100 }}>
          <CodeMirror value={stmt} onChange={setStmt}
            extensions={[sqlLang()]} theme={isDark ? oneDark : 'light'}
            basicSetup={{ lineNumbers: false, autocompletion: false }} style={{ height: '100%' }} />
        </div>
        {error && (
          <div className="mx-4 my-2 p-2 bg-error/10 border border-error/30 rounded text-error text-xs font-mono whitespace-pre-wrap max-h-24 overflow-y-auto">{error}</div>
        )}
        <div className="flex justify-end gap-2 px-4 py-3 border-t border-border shrink-0">
          <button onClick={onClose} className="text-xs px-3 py-1.5 rounded border border-border text-muted hover:text-text hover:bg-surface2">Cancel</button>
          <button onClick={execute} disabled={running}
            className="text-xs px-4 py-1.5 rounded bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 disabled:opacity-40 font-medium">
            {running ? 'Executing…' : 'Execute'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function SchemaPanel({ schema, loading, tableName, onSchemaChanged }: Props) {
  const [previewSql, setPreviewSql] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [newCol, setNewCol] = useState({ name: '', type: 'VARCHAR', length: '', nullable: true })

  if (loading) return <div className="p-6 text-muted text-sm">Loading schema…</div>
  if (!schema) return <div className="p-6 text-faint text-sm">No schema available</div>

  const handleDrop = (colName: string) => {
    if (!confirm(`Drop column "${colName}" from "${tableName}"? This cannot be undone.`)) return
    setPreviewSql(buildDropColumnSql(tableName, colName))
  }

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newCol.name.trim()) return
    setPreviewSql(buildAddColumnSql(tableName, newCol.name.trim(), newCol.type, newCol.length, newCol.nullable))
    setAddOpen(false)
  }

  const handleExecuted = () => {
    setNewCol({ name: '', type: 'VARCHAR', length: '', nullable: true })
    onSchemaChanged()
  }

  return (
    <div className="flex flex-col h-full overflow-auto">
      {/* Header */}
      <div className="px-4 py-3 border-b border-border bg-surface shrink-0 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-text font-mono">{tableName}</h2>
          {schema.primary_key && (
            <p className="text-xs text-muted mt-0.5">
              Primary key: <span className="font-mono text-primary">{schema.primary_key}</span>
            </p>
          )}
        </div>
        <button onClick={() => setAddOpen(v => !v)}
          className="text-xs bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 px-3 py-1.5 rounded font-medium">
          + Add Column
        </button>
      </div>

      {/* Add column form */}
      {addOpen && (
        <form onSubmit={handleAddSubmit}
          className="px-4 py-3 border-b border-border bg-surface2 flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted">Name</label>
            <input value={newCol.name} onChange={e => setNewCol(p => ({ ...p, name: e.target.value }))}
              placeholder="column_name" required
              className="bg-surface border border-border rounded px-2 py-1 text-xs font-mono text-text focus:outline-none focus:border-primary w-36" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted">Type</label>
            <select value={newCol.type} onChange={e => setNewCol(p => ({ ...p, type: e.target.value }))}
              className="bg-surface border border-border rounded px-2 py-1 text-xs text-text focus:outline-none focus:border-primary">
              {COL_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          {(newCol.type === 'VARCHAR' || newCol.type === 'CHAR') && (
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted">Length</label>
              <input type="number" value={newCol.length} onChange={e => setNewCol(p => ({ ...p, length: e.target.value }))}
                placeholder="255" min={1}
                className="bg-surface border border-border rounded px-2 py-1 text-xs text-text focus:outline-none focus:border-primary w-20" />
            </div>
          )}
          <label className="flex items-center gap-1.5 text-xs text-text cursor-pointer mb-0.5">
            <input type="checkbox" checked={newCol.nullable}
              onChange={e => setNewCol(p => ({ ...p, nullable: e.target.checked }))}
              className="accent-primary" />
            Nullable
          </label>
          <div className="flex gap-2">
            <button type="submit"
              className="text-xs bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 px-3 py-1.5 rounded font-medium">
              Preview SQL →
            </button>
            <button type="button" onClick={() => setAddOpen(false)}
              className="text-xs border border-border text-muted hover:text-text hover:bg-surface2 px-3 py-1.5 rounded">
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Column table */}
      <div className="flex-1 overflow-auto p-4">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-border">
              <th className="text-left px-3 py-2 font-semibold text-muted">Column</th>
              <th className="text-left px-3 py-2 font-semibold text-muted">Type</th>
              <th className="text-left px-3 py-2 font-semibold text-muted">Nullable</th>
              <th className="text-left px-3 py-2 font-semibold text-muted">Length</th>
              <th className="text-left px-3 py-2 font-semibold text-muted">Precision</th>
              <th className="text-left px-3 py-2 font-semibold text-muted">PK</th>
              <th className="px-3 py-2 text-center font-semibold text-muted w-20">Actions</th>
            </tr>
          </thead>
          <tbody>
            {schema.columns.map((col, i) => {
              const isPk = schema.primary_key === col.name
              return (
                <tr key={col.name} className={`border-b border-border group ${i % 2 === 0 ? '' : 'bg-surface/40'}`}>
                  <td className="px-3 py-2 font-mono">
                    <span className={isPk ? 'text-primary font-medium' : 'text-text'}>{col.name}</span>
                  </td>
                  <td className="px-3 py-2 font-mono text-success">{col.type}</td>
                  <td className="px-3 py-2">
                    {col.nullable ? <span className="text-faint">YES</span> : <span className="text-muted font-medium">NO</span>}
                  </td>
                  <td className="px-3 py-2 text-muted font-mono">
                    {col.length != null ? col.length : <span className="text-faint">—</span>}
                  </td>
                  <td className="px-3 py-2 text-muted font-mono">
                    {col.precision != null
                      ? col.scale != null ? `${col.precision},${col.scale}` : String(col.precision)
                      : <span className="text-faint">—</span>}
                  </td>
                  <td className="px-3 py-2">
                    {isPk && (
                      <span className="inline-block px-1.5 py-0.5 rounded text-xs bg-primary/10 text-primary border border-primary/30 font-mono">PK</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-center">
                    {!isPk && (
                      <button
                        onClick={() => handleDrop(col.name)}
                        className="text-xs text-faint hover:text-error opacity-0 group-hover:opacity-100 transition-opacity px-1"
                        title={`Drop column ${col.name}`}
                      >✕ Drop</button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        <p className="mt-4 text-xs text-faint">
          Use the SQL Console for advanced schema changes (rename, constraints, indexes). Drop and Add are previewed as ALTER TABLE statements before execution.
        </p>
      </div>

      {previewSql && (
        <SqlPreviewModal
          sql={previewSql}
          onClose={() => setPreviewSql(null)}
          onExecuted={handleExecuted}
        />
      )}
    </div>
  )
}
