import type { TableSummary } from '../types'

interface Props {
  tables: TableSummary[]
  selected: string | null
  loading: boolean
  onSelect: (name: string) => void
  onNewTable: () => void
  onDeleteTable: (name: string) => void
}

function fmt(n: number) {
  if (n < 0) return '—'
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K'
  return String(n)
}

export function Sidebar({ tables, selected, loading, onSelect, onNewTable, onDeleteTable }: Props) {
  return (
    <aside className="w-56 shrink-0 bg-surface border-r border-border flex flex-col overflow-hidden">
      <div className="px-3 py-2 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-muted uppercase tracking-wider">Tables</span>
          {loading && <span className="text-xs text-faint">loading…</span>}
        </div>
        <button
          onClick={onNewTable}
          className="text-xs text-muted hover:text-primary hover:bg-primary/10 rounded px-1.5 py-0.5 transition-colors font-medium"
          title="Create new table"
        >+ New</button>
      </div>

      <div className="overflow-y-auto flex-1 py-1">
        {tables.length === 0 && !loading && (
          <div className="px-3 py-4 text-xs text-faint">No tables found</div>
        )}
        {tables.map(t => (
          <div key={t.name} className="group relative flex items-center">
            <button
              onClick={() => onSelect(t.name)}
              className={`flex-1 text-left px-3 py-1.5 flex items-center justify-between min-w-0 transition-colors ${
                selected === t.name
                  ? 'bg-primary/10 text-primary'
                  : 'text-text hover:bg-surface2'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-faint text-xs shrink-0">▤</span>
                <span className="truncate text-xs font-mono">{t.name}</span>
              </div>
              <span className="text-xs text-faint ml-2 shrink-0 group-hover:opacity-0 transition-opacity">
                {fmt(t.row_count)}
              </span>
            </button>
            <button
              onClick={e => {
                e.stopPropagation()
                if (confirm(`Drop table "${t.name}"? This cannot be undone.`)) {
                  onDeleteTable(t.name)
                }
              }}
              className="absolute right-2 opacity-0 group-hover:opacity-100 transition-opacity text-muted hover:text-error text-xs px-1 py-0.5 rounded"
              title={`Drop table ${t.name}`}
            >✕</button>
          </div>
        ))}
      </div>
    </aside>
  )
}
