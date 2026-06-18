# Tsurugi DB Viewer

A web-based table browser, schema inspector, and SQL console for [Tsurugi DB](https://github.com/project-tsurugi/tsurugidb).

Connect to a running Tsurugi instance, browse your tables, inspect column types and primary keys, run arbitrary SQL, and insert, edit, or delete rows — all from a browser.

## Features

- **Table browser** — sidebar listing all tables with row counts
- **Paginated data grid** — sortable, filterable, with column toggle
- **Schema inspector** — column types, nullability, primary keys
- **SQL console** — run any SQL with keyword and table/column autocomplete
- **Row CRUD** — insert, edit, delete rows with type-aware forms
- **Create / drop tables** — via the UI
- **Connection panel** — switch Tsurugi endpoints at runtime without restarting
- **Dark / light theme** — persisted to localStorage

## Prerequisites

- **Python 3.12+** and [uv](https://docs.astral.sh/uv/) (`pip install uv` or see the uv docs)
- **Node 18+** and npm
- A **running Tsurugi DB** instance accessible over TCP (default: `tcp://localhost:12345`)

## Quickstart

```bash
git clone https://github.com/Ishtiaqe/tsurugi-db-viewer.git
cd tsurugi-db-viewer
./start.sh          # Windows: start.bat
```

Then open **http://localhost:5173** in your browser.

`start.sh` installs all dependencies on first run, starts the FastAPI backend on port 8000 and the Vite dev server on port 5173, then forwards Ctrl+C to both processes.

## Dev Mode (hot-reload)

Open two terminals in the repo root:

```bash
# Terminal 1 — Python backend
uv run uvicorn server:app --reload --port 8000

# Terminal 2 — React frontend
cd ui && npm run dev
```

Open **http://localhost:5173**. The frontend proxies `/api/*` requests to the backend automatically.

## Production Mode

Build the frontend once, then serve everything from a single FastAPI process:

```bash
cd ui && npm run build
cd ..
uv run uvicorn server:app --port 8000
```

Open **http://localhost:8000**.

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `TSURUGI_ENDPOINT` | `tcp://localhost:12345` | Tsurugi DB TCP endpoint |

```bash
TSURUGI_ENDPOINT=tcp://myhost:12345 uv run uvicorn server:app --port 8000
```

You can also change the endpoint at runtime via the connection panel in the UI (the plug icon in the header) without restarting the server.

## Project Structure

```
tsurugi-db-viewer/
├── server.py          # FastAPI backend — REST API over tsurugi_dbapi
├── pyproject.toml     # Python dependencies (managed by uv)
├── start.sh           # Convenience launcher (Linux / macOS)
├── start.bat          # Convenience launcher (Windows)
└── ui/                # React + Vite + TypeScript frontend
    └── src/
        ├── App.tsx
        ├── api.ts
        ├── types.ts
        └── components/
            ├── DataGrid.tsx
            ├── SqlConsole.tsx
            ├── SchemaPanel.tsx
            ├── Sidebar.tsx
            ├── Header.tsx
            ├── ConnectionPanel.tsx
            ├── CreateTableModal.tsx
            ├── InsertRowModal.tsx
            ├── RowDetailModal.tsx
            └── ColumnToggle.tsx
```

## API Reference

The backend exposes a REST API under `/api/`:

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Connection status and latency |
| `GET/POST` | `/api/connection` | Get or update the active endpoint |
| `GET` | `/api/tables` | List all tables with row counts |
| `DELETE` | `/api/tables/{table}` | Drop a table |
| `GET` | `/api/tables/{table}/schema` | Column definitions and primary key |
| `GET` | `/api/tables/{table}/rows` | Paginated rows (sort, filter, page) |
| `POST` | `/api/tables/{table}/rows` | Insert a row |
| `PUT` | `/api/tables/{table}/rows/{pk}` | Update a row |
| `DELETE` | `/api/tables/{table}/rows/{pk}` | Delete a row |
| `POST` | `/api/sql` | Execute arbitrary SQL |

## License

MIT
