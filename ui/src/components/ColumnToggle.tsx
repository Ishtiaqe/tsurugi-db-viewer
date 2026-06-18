import { useRef, useEffect, useState } from 'react'

interface Props {
  columns: string[]
  visible: Set<string>
  onChange: (col: string, isVisible: boolean) => void
}

export function ColumnToggle({ columns, visible, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const hiddenCount = columns.filter(c => !visible.has(c)).length

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(o => !o)}
        className={`text-xs px-2 py-1 rounded border transition-colors ${
          hiddenCount > 0
            ? 'border-primary/40 bg-primary/10 text-primary'
            : 'border-border text-muted hover:text-text hover:bg-surface2'
        }`}
        title="Show / hide columns"
      >
        Columns{hiddenCount > 0 ? ` (${hiddenCount} hidden)` : ''}
      </button>

      {open && (
        <div className="absolute top-full left-0 mt-1 bg-surface border border-border rounded shadow-xl z-30 py-1 min-w-[170px] max-h-72 overflow-y-auto">
          {columns.map(col => (
            <label
              key={col}
              className="flex items-center gap-2 px-3 py-1.5 hover:bg-surface2 cursor-pointer select-none"
            >
              <input
                type="checkbox"
                checked={visible.has(col)}
                onChange={e => onChange(col, e.target.checked)}
                className="accent-primary shrink-0"
              />
              <span className="text-xs font-mono text-text truncate">{col}</span>
            </label>
          ))}
          <div className="border-t border-border mt-1 pt-1 px-2 flex gap-2">
            <button
              onClick={() => columns.forEach(c => onChange(c, true))}
              className="text-xs text-muted hover:text-text py-0.5"
            >Show all</button>
            <button
              onClick={() => {
                const first = columns[0]
                columns.forEach(c => onChange(c, c === first))
              }}
              className="text-xs text-muted hover:text-text py-0.5"
            >Hide all</button>
          </div>
        </div>
      )}
    </div>
  )
}
