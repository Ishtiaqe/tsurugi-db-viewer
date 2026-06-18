import { createElement, useEffect, useState, useCallback, useRef } from 'react'
import { api } from './api'
import type { TableSummary, TableSchema, ConnectionInfo } from './types'
import { Header } from './components/Header'
import { Sidebar } from './components/Sidebar'
import { DataGrid } from './components/DataGrid'
import { SchemaPanel } from './components/SchemaPanel'
import { SqlConsole } from './components/SqlConsole'
import { ConnectionPanel } from './components/ConnectionPanel'
import { CreateTableModal } from './components/CreateTableModal'
import { ThemeContext, useThemeSetup } from './hooks/useTheme'

type Tab = 'data' | 'schema' | 'sql'

// ── URL state sync ────────────────────────────────────────────────────────

function readUrl(): { table: string | null; tab: Tab } {
  const p = new URLSearchParams(window.location.search)
  const tab = (p.get('tab') as Tab | null) ?? 'data'
  return { table: p.get('table'), tab: ['data', 'schema', 'sql'].includes(tab) ? tab : 'data' }
}

function pushUrl(table: string | null, tab: Tab) {
  const p = new URLSearchParams()
  if (table) p.set('table', table)
  p.set('tab', tab)
  history.replaceState(null, '', '?' + p.toString())
}

// ── App ───────────────────────────────────────────────────────────────────

export default function App() {
  const themeCtx = useThemeSetup()

  const initialUrl = useRef(readUrl())
  const [connected, setConnected] = useState(false)
  const [connInfo, setConnInfo] = useState<ConnectionInfo | null>(null)
  const [tables, setTables] = useState<TableSummary[]>([])
  const [tablesLoading, setTablesLoading] = useState(false)
  const [selectedTable, setSelectedTable] = useState<string | null>(initialUrl.current.table)
  const [schema, setSchema] = useState<TableSchema | null>(null)
  const [schemaLoading, setSchemaLoading] = useState(false)
  const [activeTab, setActiveTab] = useState<Tab>(initialUrl.current.tab)
  const [showConnPanel, setShowConnPanel] = useState(false)
  const [showCreateTable, setShowCreateTable] = useState(false)
  const [dbSchemas, setDbSchemas] = useState<Record<string, string[]>>({})

  // Keep URL in sync
  useEffect(() => {
    pushUrl(selectedTable, activeTab)
  }, [selectedTable, activeTab])

  const loadTables = useCallback(async () => {
    setTablesLoading(true)
    try {
      const [health, list] = await Promise.all([api.health(), api.tables()])
      setConnected(health.connected)
      setConnInfo({
        connected: health.connected,
        endpoint: health.endpoint ?? 'tcp://localhost:12345',
        latency_ms: health.latency_ms ?? null,
        error: health.error,
      })
      setTables(list)
      if (list.length > 0 && !selectedTable) {
        setSelectedTable(list[0].name)
      }
      // Load all table schemas for SQL console autocomplete (in background)
      Promise.all(
        list.map(t => api.schema(t.name).catch(() => null))
      ).then(schemas => {
        const map: Record<string, string[]> = {}
        schemas.forEach((s, i) => {
          if (s) map[list[i].name] = s.columns.map(c => c.name)
        })
        setDbSchemas(map)
      })
    } catch {
      setConnected(false)
    } finally {
      setTablesLoading(false)
    }
  }, [selectedTable])

  useEffect(() => {
    loadTables()
    const id = setInterval(() => {
      api.health()
        .then(h => {
          setConnected(h.connected)
          setConnInfo(prev => prev
            ? { ...prev, connected: h.connected, latency_ms: h.latency_ms ?? null, error: h.error }
            : null
          )
        })
        .catch(() => setConnected(false))
    }, 10_000)
    return () => clearInterval(id)
  }, [loadTables])

  useEffect(() => {
    if (!selectedTable) return
    setSchema(null)
    setSchemaLoading(true)
    api.schema(selectedTable)
      .then(s => setSchema(s))
      .catch(() => setSchema(null))
      .finally(() => setSchemaLoading(false))
  }, [selectedTable])

  const handleSelectTable = (name: string) => {
    setSelectedTable(name)
    if (activeTab === 'sql') setActiveTab('data')
  }

  const handleConnected = (info: ConnectionInfo) => {
    setConnInfo(info)
    setConnected(info.connected)
    if (info.connected) loadTables()
  }

  const handleTableCreated = (name: string) => {
    loadTables().then(() => setSelectedTable(name))
  }

  const handleDeleteTable = async (name: string) => {
    try {
      await api.dropTable(name)
      if (selectedTable === name) setSelectedTable(null)
      loadTables()
    } catch (e) {
      alert(`Failed to drop table "${name}": ${e}`)
    }
  }

  const handleSchemaChanged = () => {
    if (!selectedTable) return
    setSchema(null)
    api.schema(selectedTable).then(s => setSchema(s)).catch(() => {})
  }

  const TAB_CLASSES = (t: Tab) =>
    `px-4 py-2 text-xs font-medium border-b-2 transition-colors ${
      activeTab === t
        ? 'border-primary text-primary'
        : 'border-transparent text-muted hover:text-text hover:border-border'
    }`

  return createElement(ThemeContext.Provider, { value: themeCtx },
    <div className="flex flex-col h-screen bg-bg overflow-hidden">
      <Header
        connected={connected}
        endpoint={connInfo?.endpoint}
        latencyMs={connInfo?.latency_ms}
        onRefresh={loadTables}
        onConfigure={() => setShowConnPanel(true)}
      />

      <div className="flex flex-1 overflow-hidden">
        <Sidebar
          tables={tables}
          selected={selectedTable}
          loading={tablesLoading}
          onSelect={handleSelectTable}
          onNewTable={() => setShowCreateTable(true)}
          onDeleteTable={handleDeleteTable}
        />

        <main className="flex flex-col flex-1 overflow-hidden">
          <div className="flex border-b border-border bg-surface shrink-0 px-2">
            <button className={TAB_CLASSES('data')} onClick={() => setActiveTab('data')}>Data</button>
            <button className={TAB_CLASSES('schema')} onClick={() => setActiveTab('schema')}>Schema</button>
            <button className={TAB_CLASSES('sql')} onClick={() => setActiveTab('sql')}>SQL Console</button>
            {selectedTable && (
              <span className="flex items-center ml-auto pr-2 text-xs text-faint font-mono opacity-60">
                {selectedTable}
              </span>
            )}
          </div>

          <div className="flex-1 overflow-hidden">
            {activeTab === 'data' && (
              selectedTable
                ? <DataGrid key={selectedTable} tableName={selectedTable} schema={schema} onRowsChange={loadTables} />
                : <EmptyPrompt />
            )}
            {activeTab === 'schema' && (
              selectedTable
                ? <SchemaPanel
                    key={selectedTable}
                    schema={schema}
                    loading={schemaLoading}
                    tableName={selectedTable}
                    onSchemaChanged={handleSchemaChanged}
                  />
                : <EmptyPrompt />
            )}
            {activeTab === 'sql' && (
              <SqlConsole dbSchemas={dbSchemas} />
            )}
          </div>
        </main>
      </div>

      {showConnPanel && (
        <ConnectionPanel onClose={() => setShowConnPanel(false)} onConnected={handleConnected} />
      )}
      {showCreateTable && (
        <CreateTableModal onClose={() => setShowCreateTable(false)} onCreated={handleTableCreated} />
      )}
    </div>
  )
}

function EmptyPrompt() {
  return (
    <div className="flex items-center justify-center h-full text-faint text-sm">
      Select a table from the sidebar
    </div>
  )
}
