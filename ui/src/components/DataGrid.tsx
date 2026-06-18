import { useEffect, useState, useCallback, useRef } from 'react'
import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  createColumnHelper,
  type SortingState,
  type PaginationState,
} from '@tanstack/react-table'
import { api } from '../api'
import type { TableSchema } from '../types'
import { InsertRowModal } from './InsertRowModal'
import { RowDetailModal } from './RowDetailModal'
import { ColumnToggle } from './ColumnToggle'

interface Props {
  tableName: string
  schema: TableSchema | null
  onRowsChange?: () => void
}

// ── persistence ───────────────────────────────────────────────────────────

const PAGE_SIZE_KEY = 'tsurugi_page_size'
const HIDDEN_COLS_KEY = (t: string) => `tsurugi_hidden_cols_${t}`
const PAGE_SIZES = [25, 50, 100, 250]

function loadPageSize(): number {
  const v = parseInt(localStorage.getItem(PAGE_SIZE_KEY) ?? '', 10)
  return PAGE_SIZES.includes(v) ? v : 50
}

function loadHiddenCols(tableName: string): Set<string> {
  try {
    const raw = localStorage.getItem(HIDDEN_COLS_KEY(tableName))
    return new Set(raw ? JSON.parse(raw) : [])
  } catch { return new Set() }
}

function saveHiddenCols(tableName: string, hidden: Set<string>) {
  localStorage.setItem(HIDDEN_COLS_KEY(tableName), JSON.stringify([...hidden]))
}

// ── CSV ───────────────────────────────────────────────────────────────────

function exportCsv(columns: string[], rows: Record<string, unknown>[], filename: string) {
  const esc = (v: unknown) => {
    const s = v == null ? 'NULL' : String(v)
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [columns.map(esc).join(','), ...rows.map(r => columns.map(c => esc(r[c])).join(','))]
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
  Object.assign(document.createElement('a'), { href: url, download: filename }).click()
  URL.revokeObjectURL(url)
}

// ── display helpers ───────────────────────────────────────────────────────

function truncate(v: unknown, max = 60): string {
  if (v == null) return 'NULL'
  const s = String(v)
  return s.length > max ? s.slice(0, max) + '…' : s
}

function fmtCell(v: unknown): string {
  if (v == null) return 'NULL'
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(4).replace(/\.?0+$/, '')
  return String(v)
}

// ── indeterminate checkbox (select-all header) ────────────────────────────

interface SelectAllProps {
  checked: boolean
  indeterminate: boolean
  onChange: () => void
  disabled?: boolean
}

function SelectAllCheckbox({ checked, indeterminate, onChange, disabled }: SelectAllProps) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate
  }, [indeterminate])
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={onChange}
      disabled={disabled}
      className="accent-primary cursor-pointer"
      title={disabled ? 'No primary key — selection unavailable' : 'Select all on this page'}
    />
  )
}

// ── component ─────────────────────────────────────────────────────────────

export function DataGrid({ tableName, schema, onRowsChange }: Props) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([])
  const [columns, setColumns] = useState<string[]>([])
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(() => loadHiddenCols(tableName))
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sorting, setSorting] = useState<SortingState>([])
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: loadPageSize(),
  })
  const [filterCol, setFilterCol] = useState('')
  const [filterVal, setFilterVal] = useState('')
  const [showInsert, setShowInsert] = useState(false)
  const [editRow, setEditRow] = useState<Record<string, unknown> | null>(null)
  const [detailIndex, setDetailIndex] = useState<number | null>(null)
  const [queryMs, setQueryMs] = useState<number | null>(null)
  const [selectedPks, setSelectedPks] = useState<Set<string>>(new Set())
  const [deleting, setDeleting] = useState(false)
  const [deleteProgress, setDeleteProgress] = useState<{ done: number; total: number } | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const pkCol = schema?.primary_key ?? null

  // ── derived selection state ────────────────────────────────────────────

  const selectableRows = pkCol ? rows.filter(r => r[pkCol] != null) : []
  const allPageSelected = selectableRows.length > 0 && selectableRows.every(r => selectedPks.has(String(r[pkCol!])))
  const somePageSelected = selectableRows.some(r => selectedPks.has(String(r[pkCol!])))

  // ── persistence effects ────────────────────────────────────────────────

  useEffect(() => {
    localStorage.setItem(PAGE_SIZE_KEY, String(pagination.pageSize))
  }, [pagination.pageSize])

  useEffect(() => {
    setHiddenCols(loadHiddenCols(tableName))
  }, [tableName])

  // Clear selection on page/filter/table change
  useEffect(() => {
    setSelectedPks(new Set())
  }, [tableName, pagination.pageIndex, filterCol, filterVal])

  // ── data fetching ──────────────────────────────────────────────────────

  const fetchRows = useCallback(async () => {
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setLoading(true)
    setError(null)
    const t0 = performance.now()
    try {
      const sort = sorting[0]
      const res = await api.rows(
        tableName,
        pagination.pageIndex + 1,
        pagination.pageSize,
        sort?.id,
        sort ? (sort.desc ? 'desc' : 'asc') : undefined,
        filterCol || undefined,
        filterVal || undefined,
      )
      if (ctrl.signal.aborted) return
      setColumns(res.columns)
      setRows(res.rows.map(r => Object.fromEntries(res.columns.map((c, i) => [c, r[i]]))))
      setTotal(res.total)
      setQueryMs(res.elapsed_ms ?? Math.round(performance.now() - t0))
    } catch (e) {
      if (ctrl.signal.aborted) return
      setError(String(e))
    } finally {
      if (!ctrl.signal.aborted) setLoading(false)
    }
  }, [tableName, pagination.pageIndex, pagination.pageSize, sorting, filterCol, filterVal])

  useEffect(() => () => { abortRef.current?.abort() }, [])

  useEffect(() => {
    setPagination(p => ({ ...p, pageIndex: 0 }))
  }, [tableName, filterCol, filterVal, sorting])

  useEffect(() => { fetchRows() }, [fetchRows])

  // ── column visibility ──────────────────────────────────────────────────

  const visibleCols = columns.filter(c => !hiddenCols.has(c))

  const handleColVisibility = (col: string, visible: boolean) => {
    setHiddenCols(prev => {
      const next = new Set(prev)
      visible ? next.delete(col) : next.add(col)
      saveHiddenCols(tableName, next)
      return next
    })
  }

  // ── selection ─────────────────────────────────────────────────────────

  const toggleRow = (e: React.MouseEvent | React.ChangeEvent, pkVal: string) => {
    if ('stopPropagation' in e) e.stopPropagation()
    setSelectedPks(prev => {
      const next = new Set(prev)
      next.has(pkVal) ? next.delete(pkVal) : next.add(pkVal)
      return next
    })
  }

  const toggleAll = () => {
    if (allPageSelected) {
      setSelectedPks(prev => {
        const next = new Set(prev)
        selectableRows.forEach(r => next.delete(String(r[pkCol!])))
        return next
      })
    } else {
      setSelectedPks(prev => {
        const next = new Set(prev)
        selectableRows.forEach(r => next.add(String(r[pkCol!])))
        return next
      })
    }
  }

  // ── bulk delete ────────────────────────────────────────────────────────

  const handleBulkDelete = async () => {
    if (!pkCol || selectedPks.size === 0) return
    const n = selectedPks.size
    if (!confirm(`Permanently delete ${n} selected row${n > 1 ? 's' : ''}? This cannot be undone.`)) return

    setDeleting(true)
    const pks = [...selectedPks]
    let done = 0
    setDeleteProgress({ done: 0, total: pks.length })
    const errors: string[] = []

    for (const pkVal of pks) {
      try {
        await api.deleteRow(tableName, pkVal, pkCol)
      } catch (e) {
        errors.push(String(e))
      }
      done++
      setDeleteProgress({ done, total: pks.length })
    }

    setDeleting(false)
    setDeleteProgress(null)
    setSelectedPks(new Set())
    fetchRows()
    onRowsChange?.()
    if (errors.length > 0) alert(`${errors.length} deletion(s) failed:\n${errors.slice(0, 5).join('\n')}`)
  }

  // ── single row actions ─────────────────────────────────────────────────

  const handleDelete = async (e: React.MouseEvent, row: Record<string, unknown>) => {
    e.stopPropagation()
    if (!pkCol) return
    const pkVal = String(row[pkCol])
    if (!confirm(`Delete row where ${pkCol} = "${pkVal.slice(0, 60)}"?`)) return
    try {
      await api.deleteRow(tableName, pkVal, pkCol)
      fetchRows()
      onRowsChange?.()
    } catch (e) { alert(`Delete failed: ${e}`) }
  }

  const handleEditClick = (e: React.MouseEvent, row: Record<string, unknown>) => {
    e.stopPropagation()
    setEditRow(row)
    setShowInsert(true)
  }

  const handleInsertSuccess = () => {
    setShowInsert(false)
    setEditRow(null)
    fetchRows()
    onRowsChange?.()
  }

  // ── column defs ───────────────────────────────────────────────────────

  const colHelper = createColumnHelper<Record<string, unknown>>()

  const colDefs = visibleCols.map(c =>
    colHelper.accessor(c, {
      id: c,
      header: c,
      cell: info => {
        const v = info.getValue()
        if (v == null) return <span className="text-faint italic">NULL</span>
        return <span title={String(v)}>{truncate(fmtCell(v))}</span>
      },
      enableSorting: true,
    })
  )

  const table = useReactTable({
    data: rows,
    columns: colDefs,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualPagination: true,
    rowCount: total,
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
  })

  const pageCount = Math.ceil(total / pagination.pageSize)
  const pageIndex = pagination.pageIndex
  const totalColSpan = visibleCols.length + 2 // +checkbox +actions

  return (
    <div className="flex flex-col h-full overflow-hidden">

      {/* ── Toolbar ─────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-surface shrink-0 flex-wrap">

        {/* Selection mode banner */}
        {selectedPks.size > 0 ? (
          <>
            <span className="text-xs font-medium text-primary">
              {selectedPks.size} row{selectedPks.size > 1 ? 's' : ''} selected
            </span>
            <button
              onClick={() => setSelectedPks(new Set())}
              className="text-xs text-faint hover:text-muted px-1"
              title="Clear selection"
            >✕ Deselect all</button>
            <button
              onClick={handleBulkDelete}
              disabled={deleting}
              className="text-xs bg-error/10 border border-error/30 text-error hover:bg-error/20 disabled:opacity-40 px-3 py-1 rounded font-medium"
            >
              {deleting
                ? deleteProgress
                  ? `Deleting ${deleteProgress.done}/${deleteProgress.total}…`
                  : 'Deleting…'
                : `✕ Delete ${selectedPks.size} row${selectedPks.size > 1 ? 's' : ''}`}
            </button>
            <div className="flex-1" />
          </>
        ) : (
          <>
            {/* Search */}
            <select
              value={filterCol}
              onChange={e => { setFilterCol(e.target.value); setFilterVal('') }}
              className="bg-surface2 border border-border rounded px-2 py-1 text-xs text-text focus:outline-none focus:border-primary"
            >
              <option value="">Search column…</option>
              {columns.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            {filterCol && (
              <input type="text" autoFocus
                placeholder={`Search ${filterCol}…`}
                value={filterVal}
                onChange={e => setFilterVal(e.target.value)}
                className="bg-surface2 border border-border rounded px-2 py-1 text-xs text-text focus:outline-none focus:border-primary w-44"
              />
            )}
            {(filterCol || filterVal) && (
              <button onClick={() => { setFilterCol(''); setFilterVal('') }} className="text-xs text-muted hover:text-error px-1">✕</button>
            )}

            {columns.length > 0 && (
              <ColumnToggle columns={columns} visible={new Set(visibleCols)} onChange={handleColVisibility} />
            )}
            <div className="flex-1" />
          </>
        )}

        <span className="text-xs text-muted">
          {total.toLocaleString()} row{total !== 1 ? 's' : ''}
          {queryMs != null && <span className="text-faint ml-2">{queryMs} ms</span>}
        </span>

        <button onClick={fetchRows} className="text-xs text-muted hover:text-text px-2 py-1 rounded hover:bg-surface2" title="Refresh">↻</button>

        {rows.length > 0 && (
          <button
            onClick={() => exportCsv(visibleCols, rows, `${tableName}.csv`)}
            className="text-xs border border-border text-muted hover:text-text hover:bg-surface2 px-2 py-1 rounded transition-colors"
          >↓ CSV</button>
        )}

        {schema && (
          <button
            onClick={() => { setEditRow(null); setShowInsert(true) }}
            className="text-xs bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 px-3 py-1 rounded"
          >+ Insert</button>
        )}
      </div>

      {/* ── Table ───────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-auto">
        {error && <div className="m-3 p-3 bg-error/10 border border-error/30 rounded text-error text-xs">{error}</div>}

        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 bg-surface z-10">
            <tr className="border-b border-border">
              {/* Checkbox header */}
              <th className="w-9 px-2 py-2 border-r border-border text-center">
                <SelectAllCheckbox
                  checked={allPageSelected}
                  indeterminate={somePageSelected && !allPageSelected}
                  onChange={toggleAll}
                  disabled={!pkCol}
                />
              </th>

              {/* Data column headers */}
              {table.getHeaderGroups().flatMap(hg =>
                hg.headers.map(header => {
                  const isSorted = header.column.getIsSorted()
                  return (
                    <th
                      key={header.id}
                      onClick={header.column.getToggleSortingHandler()}
                      className="text-left px-3 py-2 font-medium text-muted cursor-pointer select-none whitespace-nowrap hover:text-text border-r border-border last:border-r-0 group"
                    >
                      <div className="flex items-center gap-1">
                        <span className="font-mono">{header.column.id}</span>
                        <span className="text-faint group-hover:text-muted">
                          {isSorted === 'asc' ? '↑' : isSorted === 'desc' ? '↓' : '↕'}
                        </span>
                      </div>
                    </th>
                  )
                })
              )}

              {/* Actions header */}
              <th className="px-2 py-2 w-16 text-center text-muted border-l border-border">Actions</th>
            </tr>
          </thead>

          <tbody>
            {loading && rows.length === 0 && (
              <tr><td colSpan={totalColSpan} className="text-center py-8 text-muted">Loading…</td></tr>
            )}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={totalColSpan} className="text-center py-8 text-faint">No rows</td></tr>
            )}

            {table.getRowModel().rows.map((row, ri) => {
              const pkVal = pkCol ? (row.original[pkCol] != null ? String(row.original[pkCol]) : null) : null
              const isSelected = pkVal != null && selectedPks.has(pkVal)

              return (
                <tr
                  key={row.id}
                  onClick={() => setDetailIndex(ri)}
                  className={`border-b border-border cursor-pointer group transition-colors
                    ${isSelected
                      ? 'bg-primary/10 hover:bg-primary/15'
                      : ri % 2 === 0 ? 'hover:bg-primary/5' : 'bg-surface/40 hover:bg-primary/5'
                    }`}
                >
                  {/* Checkbox cell */}
                  <td
                    className="w-9 px-2 py-1.5 border-r border-border text-center"
                    onClick={e => { e.stopPropagation(); if (pkVal) toggleRow(e, pkVal) }}
                  >
                    {pkVal != null ? (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}}
                        className="accent-primary cursor-pointer"
                        tabIndex={-1}
                      />
                    ) : (
                      <span className="text-faint text-xs" title="No primary key">—</span>
                    )}
                  </td>

                  {/* Data cells */}
                  {row.getVisibleCells().map(cell => (
                    <td
                      key={cell.id}
                      className="px-3 py-1.5 text-text border-r border-border last:border-r-0 font-mono overflow-hidden text-ellipsis whitespace-nowrap"
                      style={{ maxWidth: 280 }}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}

                  {/* Actions cell */}
                  <td className="px-2 py-1.5 border-l border-border text-center">
                    <div className="flex items-center justify-center gap-1 opacity-0 group-hover:opacity-100">
                      {pkCol && (
                        <button
                          onClick={e => handleEditClick(e, row.original)}
                          className="text-muted hover:text-primary text-xs px-1"
                          title="Edit in form"
                        >✎</button>
                      )}
                      {pkCol && (
                        <button
                          onClick={e => handleDelete(e, row.original)}
                          className="text-muted hover:text-error text-xs px-1"
                          title="Delete row"
                        >✕</button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        {loading && rows.length > 0 && (
          <div className="text-xs text-muted text-center py-1">Refreshing…</div>
        )}
      </div>

      {/* ── Pagination ──────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-3 py-2 border-t border-border bg-surface shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted">Rows per page:</span>
          <select
            value={pagination.pageSize}
            onChange={e => setPagination(p => ({ ...p, pageSize: Number(e.target.value), pageIndex: 0 }))}
            className="bg-surface2 border border-border rounded px-1.5 py-0.5 text-xs text-text focus:outline-none"
          >
            {PAGE_SIZES.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => setPagination(p => ({ ...p, pageIndex: 0 }))} disabled={pageIndex === 0}
            className="px-1.5 py-0.5 text-xs rounded hover:bg-surface2 disabled:opacity-30 text-muted">«</button>
          <button onClick={() => setPagination(p => ({ ...p, pageIndex: p.pageIndex - 1 }))} disabled={pageIndex === 0}
            className="px-2 py-0.5 text-xs rounded hover:bg-surface2 disabled:opacity-30 text-muted">‹</button>
          <span className="text-xs text-muted px-2">Page {pageIndex + 1} of {pageCount || 1}</span>
          <button onClick={() => setPagination(p => ({ ...p, pageIndex: p.pageIndex + 1 }))} disabled={pageIndex >= pageCount - 1}
            className="px-2 py-0.5 text-xs rounded hover:bg-surface2 disabled:opacity-30 text-muted">›</button>
          <button onClick={() => setPagination(p => ({ ...p, pageIndex: pageCount - 1 }))} disabled={pageIndex >= pageCount - 1}
            className="px-1.5 py-0.5 text-xs rounded hover:bg-surface2 disabled:opacity-30 text-muted">»</button>
        </div>
        <span className="text-xs text-faint">
          {total === 0 ? '0' : (pageIndex * pagination.pageSize + 1).toLocaleString()}–
          {Math.min((pageIndex + 1) * pagination.pageSize, total).toLocaleString()} of {total.toLocaleString()}
        </span>
      </div>

      {/* Insert / Edit modal */}
      {(showInsert || editRow) && schema && (
        <InsertRowModal
          schema={schema}
          tableName={tableName}
          initialValues={editRow ?? undefined}
          onSuccess={handleInsertSuccess}
          onClose={() => { setShowInsert(false); setEditRow(null) }}
        />
      )}

      {/* Row detail modal */}
      {detailIndex !== null && (
        <RowDetailModal
          rows={rows}
          initialIndex={detailIndex}
          schema={schema}
          tableName={tableName}
          onClose={() => setDetailIndex(null)}
          onSaved={() => { fetchRows(); onRowsChange?.() }}
        />
      )}
    </div>
  )
}
