import json
import os
import secrets
import sqlite3
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from api.core import handle

os.umask(0o077)
key = Path(".local-host")
if not key.exists():
    key.write_text(secrets.token_urlsafe(24))
token = key.read_text().strip()


class Local:
    def __init__(self):
        self.db = sqlite3.connect(os.getenv("GUEST_DB", "guest.db"))
        self.db.execute("PRAGMA secure_delete=ON")
        self.db.execute("CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, body TEXT)")

        self.db.execute("CREATE INDEX IF NOT EXISTS booking_codes ON bookings(json_extract(body, '$.hash'))")

    def by_hash(self, key):
        rows = self.db.execute("SELECT body FROM bookings WHERE json_extract(body, '$.hash')=? LIMIT 2", (key,))
        return [json.loads(row[0]) for row in rows]

    def all(self):
        return [json.loads(r[0]) for r in self.db.execute("SELECT body FROM bookings")]

    def get(self, ident):
        return next((b for b in self.all() if b["id"] == ident), None)

    def save(self, b):
        with self.db:
            self.db.execute("REPLACE INTO bookings VALUES (?,?)", (b["id"], json.dumps(b)))

    def delete(self, b):
        with self.db:
            self.db.execute("DELETE FROM bookings WHERE id=?", (b["id"],))


store = Local()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, body, mime="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        files = {"/armenia.svg": ("armenia.svg", "image/svg+xml"), "/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"),
                 "/style.css": ("style.css", "text/css")}
        if self.path in ("/booking", "/booking/"):
            files[self.path] = files["/"]
        if self.path not in files:
            return self.reply(404, b"")
        name, mime = files[self.path]
        self.reply(200, Path("web", name).read_bytes(), mime)

    def do_POST(self):
        try:
            size = int(self.headers["Content-Length"])
            if self.path != "/api/registration" or not 0 < size <= 500000 or self.headers.get_content_type() != "application/json":
                raise ValueError()
            host = secrets.compare_digest(self.headers.get("Authorization", ""), "Bearer " + token)
            status, body = handle(store, json.loads(self.rfile.read(size)), host, self.client_address[0])
            self.reply(status, json.dumps(body).encode())
        except (ValueError, TypeError):
            self.reply(400, b"{}")


if __name__ == "__main__":
    HTTPServer(("127.0.0.1", int(os.getenv("PORT", "8080"))), Handler).serve_forever()
