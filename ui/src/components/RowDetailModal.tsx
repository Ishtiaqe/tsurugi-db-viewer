import { useState, useEffect, useRef } from 'react'
import { api } from '../api'
import type { TableSchema } from '../types'

interface Props {
  rows: Record<string, unknown>[]
  initialIndex: number
  schema: TableSchema | null
  tableName: string
  onClose: () => void
  onSaved: () => void
}

const MAX_TEXT_DISPLAY = 5000

function coerce(val: string, type: string): unknown {
  if (val === '') return null
  const t = type.toUpperCase()
  if (t.includes('INT')) return parseInt(val, 10)
  if (t.includes('DOUBLE') || t.includes('FLOAT') || t.includes('NUMERIC') || t.includes('DECIMAL')) return parseFloat(val)
  if (t.includes('BOOL')) return val === 'true' || val === '1'
  return val
}

function rowToStr(row: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(row).map(([k, v]) => [k, v == null ? '' : String(v)])
  )
}

export function RowDetailModal({ rows, initialIndex, schema, tableName, onClose, onSaved }: Props) {
  const [index, setIndex] = useState(initialIndex)
  const [values, setValues] = useState<Record<string, string>>(rowToStr(rows[initialIndex] ?? {}))
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedMsg, setSavedMsg] = useState(false)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => { if (savedTimer.current) clearTimeout(savedTimer.current) }
  }, [])

  const row = rows[index]
  const pkCol = schema?.primary_key ?? null
  const columns = schema?.columns ?? Object.keys(row ?? {}).map(k => ({
    name: k, type: 'VARCHAR', nullable: true, primary_key: false,
    length: null, precision: null, scale: null,
  }))

  useEffect(() => {
    setValues(rowToStr(rows[index] ?? {}))
    setDirty(false)
    setError(null)
  }, [index, rows])

  const navigate = (next: number) => {
    if (dirty && !confirm('You have unsaved changes. Discard and navigate?')) return
    setIndex(next)
    setDirty(false)
    setError(null)
    setSavedMsg(false)
  }

  const handleChange = (col: string, val: string) => {
    setValues(v => ({ ...v, [col]: val }))
    setDirty(true)
    setSavedMsg(false)
  }

  const handleSave = async () => {
    if (!pkCol || !dirty) return
    setSaving(true)
    setError(null)
    try {
      const pkVal = String(row[pkCol])
      const payload: Record<string, unknown> = {}
      for (const col of columns) {
        payload[col.name] = coerce(values[col.name] ?? '', col.type)
      }
      await api.updateRow(tableName, pkVal, pkCol, payload)
      setDirty(false)
      setSavedMsg(true)
      onSaved()
      if (savedTimer.current) clearTimeout(savedTimer.current)
      savedTimer.current = setTimeout(() => setSavedMsg(false), 3000)
    } catch (e) {
      setError(String(e))
    } finally {
      setSaving(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); handleSave() }
    if (e.key === 'Escape') onClose()
  }

  if (!row) return null

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-start justify-center z-50 p-4 overflow-y-auto"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
      onKeyDown={handleKeyDown}
    >
      <div className="bg-surface border border-border rounded-lg shadow-2xl w-full max-w-2xl my-4 flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm font-semibold text-text shrink-0">Row Detail</h3>
            <span className="text-xs text-faint font-mono truncate">{tableName}</span>
            {pkCol && (
              <span className="text-xs text-faint font-mono truncate">
                {pkCol} = {String(row[pkCol] ?? 'NULL').slice(0, 36)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0 ml-3">
            <button
              onClick={() => navigate(index - 1)}
              disabled={index <= 0}
              className="text-xs px-2 py-1 rounded border border-border text-muted hover:text-text hover:bg-surface2 disabled:opacity-30"
            >‹</button>
            <span className="text-xs text-faint px-1">{index + 1} / {rows.length}</span>
            <button
              onClick={() => navigate(index + 1)}
              disabled={index >= rows.length - 1}
              className="text-xs px-2 py-1 rounded border border-border text-muted hover:text-text hover:bg-surface2 disabled:opacity-30"
            >›</button>
            <button
              onClick={onClose}
              className="text-muted hover:text-text text-xl leading-none px-2 ml-1"
            >×</button>
          </div>
        </div>

        {/* Fields */}
        <div className="p-4 space-y-3">
          {columns.map(col => {
            const isPk = col.name === pkCol
            const rawVal = row[col.name]
            const isNull = rawVal == null
            const val = values[col.name] ?? ''
            const displayVal = String(rawVal ?? '').slice(0, MAX_TEXT_DISPLAY)
            const autoRows = Math.min(Math.max(2, Math.ceil(displayVal.length / 72) + 1), 12)

            return (
              <div key={col.name}>
                <div className="flex items-center gap-2 mb-1">
                  <span className={`text-xs font-mono font-medium ${isPk ? 'text-primary' : 'text-text'}`}>
                    {col.name}
                  </span>
                  <span className="text-xs text-faint">{col.type}</span>
                  {isPk && (
                    <span className="text-xs px-1 py-0 border border-primary/30 bg-primary/10 text-primary rounded font-mono">PK</span>
                  )}
                  {isNull && <span className="text-xs text-faint italic">NULL</span>}
                  {String(rawVal ?? '').length > MAX_TEXT_DISPLAY && (
                    <span className="text-xs text-warning">truncated at {MAX_TEXT_DISPLAY} chars</span>
                  )}
                </div>
                <textarea
                  value={val}
                  onChange={e => handleChange(col.name, e.target.value)}
                  disabled={isPk}
                  placeholder={isNull ? 'NULL' : ''}
                  className="w-full bg-surface2 border border-border rounded px-3 py-2 text-xs font-mono text-text
                    focus:outline-none focus:border-primary
                    disabled:opacity-50 disabled:cursor-not-allowed
                    transition-colors"
                  style={{ resize: 'vertical', minHeight: '2.25rem', maxHeight: '20rem', overflowY: 'auto' }}
                  rows={autoRows}
                />
              </div>
            )
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-border shrink-0">
          <div className="text-xs min-h-[1.25rem]">
            {error && <span className="text-error">{error}</span>}
            {savedMsg && <span className="text-success">Saved</span>}
            {!pkCol && <span className="text-faint">No primary key — editing disabled</span>}
            {pkCol && !error && !savedMsg && dirty && <span className="text-faint">Unsaved changes · Ctrl+S to save</span>}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="text-xs px-3 py-1.5 rounded border border-border text-muted hover:text-text hover:bg-surface2"
            >Close</button>
            <button
              onClick={handleSave}
              disabled={!dirty || !pkCol || saving}
              className="text-xs px-4 py-1.5 rounded bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 disabled:opacity-40 font-medium"
            >
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
