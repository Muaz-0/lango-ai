"""SQLite storage. Every query is scoped by `user` (the workspace: a chat sender's address or a browser workspace),
so one workspace can never read another's calls, practices, tasks or messages."""
from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timezone

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (user TEXT PRIMARY KEY, state TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS calls (
  id TEXT NOT NULL, user TEXT NOT NULL, department TEXT NOT NULL, employee_key TEXT NOT NULL,
  hash TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (user, id));
CREATE INDEX IF NOT EXISTS calls_user ON calls(user, created_at);
CREATE TABLE IF NOT EXISTS practices (
  id TEXT NOT NULL, user TEXT NOT NULL, call_id TEXT NOT NULL, employee_key TEXT NOT NULL,
  status TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (user, id));
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT NOT NULL, user TEXT NOT NULL, call_id TEXT, employee_key TEXT, status TEXT NOT NULL,
  data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user, id));
CREATE TABLE IF NOT EXISTS messages (
  n INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT NOT NULL, role TEXT NOT NULL, data TEXT NOT NULL,
  created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS messages_user ON messages(user, n);
CREATE TABLE IF NOT EXISTS records (
  kind TEXT NOT NULL, id TEXT NOT NULL, user TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (user, kind, id));
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def employee_key(name: str) -> str:
    return " ".join(str(name).lower().split())


class Store:
    def __init__(self, path: str = "coach.db"):
        self._lock = threading.RLock()
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        with self._lock:
            self.db.executescript(SCHEMA)
            self.db.commit()

    def _new_id(self, prefix: str, table: str, user: str) -> str:
        while True:
            new = f"{prefix}-{uuid.uuid4().hex[:4].upper()}"
            if not self.db.execute(f"SELECT 1 FROM {table} WHERE user=? AND id=?", (user, new)).fetchone():
                return new

    # ----- conversation state -----
    def get_state(self, user: str) -> dict:
        with self._lock:
            row = self.db.execute("SELECT state FROM users WHERE user=?", (user,)).fetchone()
        return json.loads(row["state"]) if row else {}

    def set_state(self, user: str, state: dict) -> None:
        with self._lock:
            self.db.execute("INSERT INTO users(user, state, created_at) VALUES(?,?,?) "
                            "ON CONFLICT(user) DO UPDATE SET state=excluded.state",
                            (user, json.dumps(state), now_iso()))
            self.db.commit()

    # ----- calls -----
    def add_call(self, user: str, rec: dict) -> dict:
        with self._lock:
            rec = {**rec, "id": rec.get("id") or self._new_id("C", "calls", user),
                   "created_at": rec.get("created_at") or now_iso()}
            self.db.execute("INSERT INTO calls(id, user, department, employee_key, hash, data, created_at) "
                            "VALUES(?,?,?,?,?,?,?)",
                            (rec["id"], user, rec["department"], rec["employee_key"], rec["hash"], json.dumps(rec),
                             rec["created_at"]))
            self.db.commit()
        return rec

    def get_call(self, user: str, call_id: str) -> dict | None:
        with self._lock:
            row = self.db.execute("SELECT data FROM calls WHERE user=? AND id=?", (user, call_id.upper())).fetchone()
        return json.loads(row["data"]) if row else None

    def list_calls(self, user: str, employee: str | None = None, department: str | None = None) -> list[dict]:
        """Oldest first."""
        sql, args = "SELECT data FROM calls WHERE user=?", [user]
        if employee:
            sql, args = sql + " AND employee_key=?", args + [employee]
        if department:
            sql, args = sql + " AND department=?", args + [department]
        with self._lock:
            rows = self.db.execute(sql + " ORDER BY created_at, rowid", args).fetchall()
        return [json.loads(r["data"]) for r in rows]

    def find_duplicate(self, user: str, employee: str, department: str, digest: str) -> dict | None:
        with self._lock:
            row = self.db.execute("SELECT data FROM calls WHERE user=? AND employee_key=? AND department=? AND hash=?",
                                  (user, employee, department, digest)).fetchone()
        return json.loads(row["data"]) if row else None

    def delete_call(self, user: str, call_id: str) -> bool:
        with self._lock:
            cur = self.db.execute("DELETE FROM calls WHERE user=? AND id=?", (user, call_id.upper()))
            self.db.execute("DELETE FROM practices WHERE user=? AND call_id=?", (user, call_id.upper()))
            self.db.execute("DELETE FROM tasks WHERE user=? AND call_id=?", (user, call_id.upper()))
            self.db.commit()
        return cur.rowcount > 0

    def delete_everything(self, user: str) -> None:
        with self._lock:
            for table in ("calls", "practices", "tasks", "messages", "records", "users"):
                self.db.execute(f"DELETE FROM {table} WHERE user=?", (user,))
            self.db.commit()

    # ----- practices -----
    def add_practice(self, user: str, rec: dict) -> dict:
        with self._lock:
            rec = {**rec, "id": self._new_id("P", "practices", user), "started_at": now_iso()}
            self.db.execute("INSERT INTO practices(id, user, call_id, employee_key, status, data, created_at) "
                            "VALUES(?,?,?,?,?,?,?)",
                            (rec["id"], user, rec["call_id"], rec["employee_key"], rec["status"], json.dumps(rec),
                             rec["started_at"]))
            self.db.commit()
        return rec

    def save_practice(self, user: str, rec: dict) -> None:
        with self._lock:
            self.db.execute("UPDATE practices SET status=?, data=? WHERE user=? AND id=?",
                            (rec["status"], json.dumps(rec), user, rec["id"]))
            self.db.commit()

    def get_practice(self, user: str, practice_id: str) -> dict | None:
        with self._lock:
            row = self.db.execute("SELECT data FROM practices WHERE user=? AND id=?",
                                  (user, practice_id.upper())).fetchone()
        return json.loads(row["data"]) if row else None

    def list_practices(self, user: str, call_id: str | None = None, employee: str | None = None) -> list[dict]:
        sql, args = "SELECT data FROM practices WHERE user=?", [user]
        if call_id:
            sql, args = sql + " AND call_id=?", args + [call_id]
        if employee:
            sql, args = sql + " AND employee_key=?", args + [employee]
        with self._lock:
            rows = self.db.execute(sql + " ORDER BY created_at, rowid", args).fetchall()
        return [json.loads(r["data"]) for r in rows]

    # ----- follow-up tasks -----
    def add_task(self, user: str, text: str, *, call_id: str | None = None, employee: str | None = None,
                 employee_name: str = "", when: str = "", kind: str = "follow-up",
                 extra: dict | None = None) -> dict:
        """`extra` carries optional fields: customer, due (ISO date), ev (the quote behind a commitment),
        made_at, status."""
        with self._lock:
            now = now_iso()
            rec = {"id": self._new_id("T", "tasks", user), "text": text, "when": when, "kind": kind,
                   "call_id": call_id, "employee_key": employee, "employee": employee_name, "status": "open",
                   "created_at": now, "updated_at": now, **(extra or {})}
            self.db.execute("INSERT INTO tasks(id, user, call_id, employee_key, status, data, created_at, updated_at) "
                            "VALUES(?,?,?,?,?,?,?,?)",
                            (rec["id"], user, call_id, employee, rec["status"], json.dumps(rec), now, now))
            self.db.commit()
        return rec

    def list_tasks(self, user: str, call_id: str | None = None, employee: str | None = None) -> list[dict]:
        sql, args = "SELECT data FROM tasks WHERE user=?", [user]
        if call_id:
            sql, args = sql + " AND call_id=?", args + [call_id]
        if employee:
            sql, args = sql + " AND employee_key=?", args + [employee]
        with self._lock:
            rows = self.db.execute(sql + " ORDER BY created_at, rowid", args).fetchall()
        return [json.loads(r["data"]) for r in rows]

    def update_task(self, user: str, task_id: str, fields: dict) -> dict | None:
        """Changes stored fields of one task (not its id, owner or status)."""
        with self._lock:
            row = self.db.execute("SELECT data FROM tasks WHERE user=? AND id=?", (user, task_id.upper())).fetchone()
            if not row:
                return None
            keep = {k: v for k, v in fields.items() if k not in ("id", "status")}
            rec = {**json.loads(row["data"]), **keep, "updated_at": now_iso()}
            self.db.execute("UPDATE tasks SET data=?, updated_at=? WHERE user=? AND id=?",
                            (json.dumps(rec), rec["updated_at"], user, rec["id"]))
            self.db.commit()
        return rec

    def set_task_status(self, user: str, task_id: str, status: str) -> dict | None:
        with self._lock:
            row = self.db.execute("SELECT data FROM tasks WHERE user=? AND id=?", (user, task_id.upper())).fetchone()
            if not row:
                return None
            rec = {**json.loads(row["data"]), "status": status, "updated_at": now_iso()}
            self.db.execute("UPDATE tasks SET status=?, data=?, updated_at=? WHERE user=? AND id=?",
                            (status, json.dumps(rec), rec["updated_at"], user, rec["id"]))
            self.db.commit()
        return rec

    # ----- other records: customers, emails, meetings, research, product knowledge, drafts -----
    def put_record(self, user: str, kind: str, rec_id: str, data: dict) -> dict:
        with self._lock:
            rec = {**data, "id": rec_id, "kind": kind, "saved_at": data.get("saved_at") or now_iso()}
            self.db.execute("INSERT INTO records(kind, id, user, data, created_at) VALUES(?,?,?,?,?) "
                            "ON CONFLICT(user, kind, id) DO UPDATE SET data=excluded.data",
                            (kind, rec_id, user, json.dumps(rec), rec["saved_at"]))
            self.db.commit()
        return rec

    def get_record(self, user: str, kind: str, rec_id: str) -> dict | None:
        with self._lock:
            row = self.db.execute("SELECT data FROM records WHERE user=? AND kind=? AND id=?",
                                  (user, kind, rec_id)).fetchone()
        return json.loads(row["data"]) if row else None

    def list_records(self, user: str, kind: str) -> list[dict]:
        with self._lock:
            rows = self.db.execute("SELECT data FROM records WHERE user=? AND kind=? ORDER BY created_at, rowid",
                                   (user, kind)).fetchall()
        return [json.loads(r["data"]) for r in rows]

    def delete_records(self, user: str, kind: str, rec_id: str | None = None) -> None:
        with self._lock:
            if rec_id is None:
                self.db.execute("DELETE FROM records WHERE user=? AND kind=?", (user, kind))
            else:
                self.db.execute("DELETE FROM records WHERE user=? AND kind=? AND id=?", (user, kind, rec_id))
            self.db.commit()

    # ----- chat log (browser interface) -----
    def add_message(self, user: str, role: str, data: dict) -> None:
        with self._lock:
            self.db.execute("INSERT INTO messages(user, role, data, created_at) VALUES(?,?,?,?)",
                            (user, role, json.dumps(data), now_iso()))
            self.db.commit()

    def list_messages(self, user: str, limit: int = 200) -> list[dict]:
        with self._lock:
            rows = self.db.execute("SELECT role, data, created_at FROM messages WHERE user=? ORDER BY n DESC LIMIT ?",
                                   (user, limit)).fetchall()
        return [{"role": r["role"], "at": r["created_at"], **json.loads(r["data"])} for r in reversed(rows)]
