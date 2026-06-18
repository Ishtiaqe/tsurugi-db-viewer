"""Tsurugi DB Manager — FastAPI backend.

Run:
    uv run uvicorn server:app --reload --port 8000
"""

import os
import re
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Optional

import tsurugi_dbapi as tsurugi
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

# Mutable endpoint — override via TSURUGI_ENDPOINT env var or POST /api/connection
_endpoint: str = os.getenv("TSURUGI_ENDPOINT", "tcp://localhost:12345")

# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
app = FastAPI(title="Tsurugi Manager", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UI_DIST = Path(__file__).parent / "ui" / "dist"

# ---------------------------------------------------------------------------
# DB helpers
# ---------------------------------------------------------------------------

SAFE_IDENT = re.compile(r'^[A-Za-z_][A-Za-z0-9_]*$')


def _new_conn(timeout: int = 30):
    return tsurugi.connect(endpoint=_endpoint, default_timeout=timeout)


def _safe(name: str) -> str:
    if not SAFE_IDENT.match(name):
        raise HTTPException(400, f"Unsafe identifier: {name!r}")
    return name


def _is_select(sql: str) -> bool:
    clean = re.sub(r'--[^\n]*', ' ', sql)
    clean = re.sub(r'/\*.*?\*/', ' ', clean, flags=re.DOTALL)
    first = (clean.strip().split() or [''])[0].upper()
    return first in ('SELECT', 'WITH', 'SHOW', 'EXPLAIN', 'DESCRIBE', 'DESC', 'VALUES')


def _col_names(cur) -> list[str]:
    if cur.description:
        return [d[0] for d in cur.description]
    return []


@contextmanager
def _rtx():
    conn = _new_conn()
    try:
        conn.transaction_option = tsurugi.TransactionOption(tsurugi.TransactionType.RTX)
        cur = conn.cursor()
        yield cur
        conn.commit()
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        try:
            conn.close()
        except Exception:
            pass


@contextmanager
def _occ():
    conn = _new_conn()
    try:
        conn.transaction_option = tsurugi.TransactionOption(tsurugi.TransactionType.OCC)
        cur = conn.cursor()
        yield cur
        conn.commit()
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        try:
            conn.close()
        except Exception:
            pass


def _list_tables() -> list[str]:
    """Use the native list_tables() API to enumerate user tables."""
    conn = _new_conn()
    try:
        try:
            raw = conn.list_tables()
            try:
                conn.commit()
            except Exception:
                pass
        except Exception:
            conn.transaction_option = tsurugi.TransactionOption(tsurugi.TransactionType.RTX)
            raw = conn.list_tables()
            conn.commit()

        if not raw:
            return []
        if isinstance(raw[0], str):
            return list(raw)
        return [t.table_name for t in raw]
    finally:
        try:
            conn.close()
        except Exception:
            pass


def _get_meta(table_name: str):
    """Return tsurugi TableMetadata for a table."""
    conn = _new_conn()
    try:
        try:
            meta = conn.get_table_metadata(table_name)
            try:
                conn.commit()
            except Exception:
                pass
        except Exception:
            conn.transaction_option = tsurugi.TransactionOption(tsurugi.TransactionType.RTX)
            meta = conn.get_table_metadata(table_name)
            conn.commit()
        return meta
    finally:
        try:
            conn.close()
        except Exception:
            pass


def _pk_col(table_name: str) -> str | None:
    """Return the first primary key column name for a table, or None."""
    try:
        meta = _get_meta(table_name)
        pks = meta.primary_keys
        if pks:
            return pks[0] if isinstance(pks[0], str) else pks[0].name
    except Exception:
        pass
    return None


def _coerce(value: str, sql_type: str) -> Any:
    """Best-effort coercion of string form values to the correct Python type."""
    if value is None or value == '':
        return None
    t = sql_type.upper()
    try:
        if any(k in t for k in ('INT', 'BIGINT', 'SMALLINT')):
            return int(value)
        if any(k in t for k in ('DOUBLE', 'FLOAT', 'REAL', 'NUMERIC', 'DECIMAL')):
            return float(value)
        if 'BOOL' in t:
            return value.lower() in ('1', 'true', 'yes', 't')
    except (ValueError, TypeError):
        pass
    return str(value)


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------

class SqlRequest(BaseModel):
    sql: str


class RowData(BaseModel):
    values: dict[str, Any]


# ---------------------------------------------------------------------------
# Routes — health
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health():
    t0 = time.monotonic()
    try:
        with _rtx() as cur:
            cur.execute("SELECT 1")
            cur.fetchone()
        latency = round((time.monotonic() - t0) * 1000, 2)
        return {"connected": True, "endpoint": _endpoint, "latency_ms": latency}
    except Exception as exc:
        return {"connected": False, "endpoint": _endpoint, "error": str(exc), "latency_ms": None}


# ---------------------------------------------------------------------------
# Routes — connection management
# ---------------------------------------------------------------------------

class ConnectionRequest(BaseModel):
    endpoint: str


@app.get("/api/connection")
def get_connection():
    """Return current endpoint config and live connection diagnostics."""
    t0 = time.monotonic()
    try:
        conn = tsurugi.connect(endpoint=_endpoint, default_timeout=5)
        conn.transaction_option = tsurugi.TransactionOption(tsurugi.TransactionType.RTX)
        cur = conn.cursor()
        cur.execute("SELECT 1")
        cur.fetchone()
        conn.commit()
        conn.close()
        latency = round((time.monotonic() - t0) * 1000, 2)
        return {"connected": True, "endpoint": _endpoint, "latency_ms": latency}
    except Exception as exc:
        return {"connected": False, "endpoint": _endpoint, "error": str(exc), "latency_ms": None}


@app.post("/api/connection")
def update_connection(body: ConnectionRequest):
    """Switch to a different Tsurugi endpoint and verify the connection."""
    global _endpoint
    ep = body.endpoint.strip()
    if not ep:
        raise HTTPException(400, "Endpoint cannot be empty")
    _endpoint = ep
    t0 = time.monotonic()
    try:
        conn = tsurugi.connect(endpoint=ep, default_timeout=10)
        conn.transaction_option = tsurugi.TransactionOption(tsurugi.TransactionType.RTX)
        cur = conn.cursor()
        cur.execute("SELECT 1")
        cur.fetchone()
        conn.commit()
        conn.close()
        latency = round((time.monotonic() - t0) * 1000, 2)
        return {"connected": True, "endpoint": _endpoint, "latency_ms": latency}
    except Exception as exc:
        latency = round((time.monotonic() - t0) * 1000, 2)
        return {"connected": False, "endpoint": _endpoint, "error": str(exc), "latency_ms": latency}


# ---------------------------------------------------------------------------
# Routes — tables
# ---------------------------------------------------------------------------

@app.get("/api/tables")
def list_tables():
    try:
        names = _list_tables()
    except Exception as exc:
        raise HTTPException(503, f"Could not list tables: {exc}")

    result = []
    for name in names:
        count = -1
        try:
            with _rtx() as cur:
                cur.execute(f"SELECT COUNT(*) FROM {_safe(name)}")
                row = cur.fetchone()
                count = int(row[0]) if row else -1
        except Exception:
            pass
        result.append({"name": name, "row_count": count})
    return result


@app.delete("/api/tables/{table_name}")
def drop_table(table_name: str):
    _safe(table_name)
    try:
        with _occ() as cur:
            cur.execute(f"DROP TABLE {table_name}")
        return {"success": True}
    except Exception as exc:
        raise HTTPException(503, str(exc))


@app.get("/api/tables/{table_name}/schema")
def table_schema(table_name: str):
    _safe(table_name)
    try:
        meta = _get_meta(table_name)
    except Exception as exc:
        raise HTTPException(503, f"Could not get schema: {exc}")

    pk_set: set[str] = set()
    try:
        pks = meta.primary_keys
        for pk in pks:
            pk_set.add(pk if isinstance(pk, str) else pk.name)
    except Exception:
        pass

    columns = []
    try:
        for col in meta.columns:
            columns.append({
                "name": col.name,
                "type": getattr(col, 'sql_type_name', None) or str(getattr(col, 'type_code', 'UNKNOWN')),
                "nullable": bool(getattr(col, 'nullable', True)),
                "length": getattr(col, 'length', None),
                "precision": getattr(col, 'precision', None),
                "scale": getattr(col, 'scale', None),
                "primary_key": col.name in pk_set,
            })
    except Exception as exc:
        raise HTTPException(503, f"Could not parse schema: {exc}")

    pk_col = next((c["name"] for c in columns if c["primary_key"]), None)
    return {"table": table_name, "columns": columns, "primary_key": pk_col}


# ---------------------------------------------------------------------------
# Routes — rows
# ---------------------------------------------------------------------------

@app.get("/api/tables/{table_name}/rows")
def get_rows(
    table_name: str,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=500),
    sort_col: Optional[str] = None,
    sort_dir: str = "asc",
    filter_col: Optional[str] = None,
    filter_val: Optional[str] = None,
):
    _safe(table_name)
    if sort_col:
        _safe(sort_col)
    if filter_col:
        _safe(filter_col)

    offset = (page - 1) * page_size
    params: list[Any] = []

    where = ""
    if filter_col and filter_val is not None:
        where = f" WHERE {filter_col} LIKE ?"
        params.append(f"%{filter_val}%")

    order = ""
    if sort_col:
        direction = "DESC" if sort_dir.lower() == "desc" else "ASC"
        order = f" ORDER BY {sort_col} {direction}"

    t0 = time.monotonic()
    count_sql = f"SELECT COUNT(*) FROM {table_name}{where}"
    fetch_up_to = page * page_size
    data_sql = f"SELECT * FROM {table_name}{where}{order} LIMIT {fetch_up_to}"

    try:
        with _rtx() as cur:
            cur.execute(count_sql, tuple(params))
            total = int(cur.fetchone()[0])

        with _rtx() as cur:
            cur.execute(data_sql, tuple(params))
            cols = _col_names(cur)
            rows = [list(r) for r in cur.fetchall()]
        rows = rows[offset:]

        elapsed = round((time.monotonic() - t0) * 1000, 2)
        return {
            "columns": cols,
            "rows": rows,
            "total": total,
            "page": page,
            "page_size": page_size,
            "elapsed_ms": elapsed,
        }
    except Exception as exc:
        raise HTTPException(503, str(exc))


@app.post("/api/tables/{table_name}/rows")
def insert_row(table_name: str, body: RowData):
    _safe(table_name)
    if not body.values:
        raise HTTPException(400, "No values provided")

    cols = [_safe(c) for c in body.values.keys()]
    placeholders = ", ".join("?" * len(cols))
    col_list = ", ".join(cols)
    sql = f"INSERT INTO {table_name} ({col_list}) VALUES ({placeholders})"
    params = tuple(body.values[c] for c in body.values)

    try:
        with _occ() as cur:
            cur.execute(sql, params)
        return {"success": True}
    except Exception as exc:
        raise HTTPException(503, str(exc))


@app.put("/api/tables/{table_name}/rows/{pk_value}")
def update_row(table_name: str, pk_value: str, body: RowData, pk_col: str = Query(...)):
    _safe(table_name)
    _safe(pk_col)
    if not body.values:
        raise HTTPException(400, "No values provided")

    set_cols = [_safe(c) for c in body.values.keys()]
    set_clause = ", ".join(f"{c} = ?" for c in set_cols)
    sql = f"UPDATE {table_name} SET {set_clause} WHERE {pk_col} = ?"
    params = tuple(list(body.values.values()) + [pk_value])

    try:
        with _occ() as cur:
            cur.execute(sql, params)
        return {"success": True}
    except Exception as exc:
        raise HTTPException(503, str(exc))


@app.delete("/api/tables/{table_name}/rows/{pk_value}")
def delete_row(table_name: str, pk_value: str, pk_col: str = Query(...)):
    _safe(table_name)
    _safe(pk_col)
    sql = f"DELETE FROM {table_name} WHERE {pk_col} = ?"
    try:
        with _occ() as cur:
            cur.execute(sql, (pk_value,))
        return {"success": True}
    except Exception as exc:
        raise HTTPException(503, str(exc))


# ---------------------------------------------------------------------------
# Routes — SQL console
# ---------------------------------------------------------------------------

@app.post("/api/sql")
def run_sql(body: SqlRequest):
    if not body.sql.strip():
        raise HTTPException(400, "Empty SQL")

    t0 = time.monotonic()
    try:
        if _is_select(body.sql):
            with _rtx() as cur:
                cur.execute(body.sql)
                cols = _col_names(cur)
                rows = [list(r) for r in cur.fetchall()]
            elapsed = (time.monotonic() - t0) * 1000
            return {
                "columns": cols,
                "rows": rows,
                "row_count": len(rows),
                "elapsed_ms": round(elapsed, 2),
                "error": None,
            }
        else:
            with _occ() as cur:
                cur.execute(body.sql)
            elapsed = (time.monotonic() - t0) * 1000
            return {
                "columns": [],
                "rows": [],
                "row_count": 0,
                "elapsed_ms": round(elapsed, 2),
                "error": None,
                "message": "Statement executed successfully.",
            }
    except Exception as exc:
        elapsed = (time.monotonic() - t0) * 1000
        return {
            "columns": [],
            "rows": [],
            "row_count": 0,
            "elapsed_ms": round(elapsed, 2),
            "error": str(exc),
        }


# ---------------------------------------------------------------------------
# Static files (production — serve built React app)
# ---------------------------------------------------------------------------

if UI_DIST.exists():
    app.mount("/", StaticFiles(directory=str(UI_DIST), html=True), name="ui")


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("server:app", host="0.0.0.0", port=8000, reload=True)
