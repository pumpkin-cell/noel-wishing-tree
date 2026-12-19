#!/usr/bin/env python3
"""Noel Tree - a tiny zero-dependency social Christmas tree server.

Serves one self-contained single-page frontend, plus a small JSON API backed by
SQLite. No third-party Python packages are required.

Security model:
  * PBKDF2-SHA256 password hashes, HttpOnly SameSite=Lax session cookies.
  * Same-origin checks on state-changing requests.
  * All uploaded media is signature-checked and served with a strict filename regex.
  * Camera frames never leave the browser; only explicit photo uploads are stored.
"""

from __future__ import annotations

import argparse
import base64
import binascii
import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
import sqlite3
import sys
import threading
import time
import uuid
from collections import defaultdict, deque
from contextlib import contextmanager
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
ASSET_DIR = BASE_DIR / "assets"
DATA_DIR = Path(os.environ.get("NOEL_DATA_DIR", BASE_DIR / "data")).resolve()
UPLOAD_DIR = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "noel.db"

COOKIE_NAME = "noel_session"
SESSION_DAYS = 30
MAX_JSON_BYTES = 1_000_000
MAX_UPLOAD_BYTES = 18_000_000
MAX_PHOTO_BYTES = 6_000_000
MAX_MUSIC_BYTES = 12_000_000
MAX_PHOTOS = 60
MAX_USER_STORAGE = int(os.environ.get("NOEL_USER_STORAGE_MB", "120")) * 1024 * 1024
MAX_TOTAL_STORAGE = int(os.environ.get("NOEL_TOTAL_STORAGE_GB", "25")) * 1024 * 1024 * 1024
MIN_FREE_BYTES = 3 * 1024 * 1024 * 1024
HAND_MODEL_PATH = ASSET_DIR / "hand_landmarker.task"

USERNAME_RE = re.compile(r"^[a-z0-9_]{3,20}$")
MEDIA_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,80}\.(?:jpg|png|webp|mp3|ogg|wav|m4a|flac|webm)$")
HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
PHOTO_URL_RE = re.compile(r"^/media/[a-f0-9]{32}\.(?:jpg|png|webp)$")
RESERVED_USERNAMES = {
    "admin", "api", "me", "root", "system", "support", "login", "register",
    "static", "assets", "media", "u", "user", "users", "noel", "santa",
}

# 2026-12-25 00:00 UTC+8
CHRISTMAS = int(datetime(2026, 12, 24, 16, tzinfo=timezone.utc).timestamp())
THEMES = {"emerald", "crimson", "aurora", "champagne", "candy"}
ORNAMENT_STYLES = {"classic", "candy", "ice", "starlight", "ball", "bell", "fan", "knot", "brocade"}
TOPPERS = {"star", "snowflake", "comet"}
FIREWORK_STYLES = {"gold", "rainbow", "ice", "candy", "aurora"}
DEFAULT_TREE = {
    "ornamentCount": 56,
    "ornamentLayers": {"classic": 28, "brocade": 28},
    "ballColor": "#df2445",
    "particleColors": None,
    "background": "jade",
    "theme": "emerald",
    "ornamentStyle": "classic",
    "topper": "star",
    "glow": 0.76,
    "snow": 0.55,
    "fireworkStyle": "rainbow",
    "tagline": "愿你所求皆如愿，所行化坦途",
    "ornaments": [],
}

MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".wasm": "application/wasm",
    ".task": "application/octet-stream",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".flac": "audio/flac",
    ".webm": "audio/webm",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
}


class ApiError(Exception):
    def __init__(self, status: int, message: str, code: str = "error"):
        super().__init__(message)
        self.status = status
        self.message = message
        self.code = code


class RateLimiter:
    """Small in-memory sliding-window limiter, enough for a personal site."""

    def __init__(self):
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key: str, limit: int, window: float) -> bool:
        now = time.time()
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] < now - window:
                bucket.popleft()
            if len(bucket) >= limit:
                return False
            bucket.append(now)
            return True


LIMITER = RateLimiter()


# ---------------------------------------------------------------------------
# small helpers
# ---------------------------------------------------------------------------

def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def b64e(raw: bytes) -> str:
    return base64.b64encode(raw).decode("ascii")


def b64d(text: str) -> bytes:
    return base64.b64decode(text.encode("ascii"), validate=True)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    iterations = 260_000
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return f"pbkdf2_sha256${iterations}${b64e(salt)}${b64e(digest)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, iterations, salt_b64, digest_b64 = stored.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        salt = b64d(salt_b64)
        expected = b64d(digest_b64)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, int(iterations))
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError, binascii.Error):
        return False


def clean_text(value, limit: int, *, multiline: bool = False, default: str = "") -> str:
    if not isinstance(value, str):
        return default
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    out = []
    for ch in value:
        code = ord(ch)
        if ch == "\n" and multiline:
            out.append(ch)
        elif ch == "\t":
            out.append(" ")
        elif code < 32 or code == 127:
            continue
        else:
            out.append(ch)
    text = "".join(out).strip()
    return text[:limit]


def clamp_float(value, lo: float, hi: float, default: float) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    if number != number:  # NaN
        return default
    return max(lo, min(hi, number))


@contextmanager
def db_connect():
    """Open one connection per unit of work, commit on success, always close."""
    connection = sqlite3.connect(DB_PATH, timeout=20)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA busy_timeout = 20000")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def init_storage() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    with db_connect() as conn:
        conn.executescript(
            """
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                display_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                tree_json TEXT NOT NULL,
                music_file TEXT,
                music_name TEXT,
                music_size INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at REAL NOT NULL,
                expires_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS blessings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                author_name TEXT NOT NULL,
                text TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS uploads (
                id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                kind TEXT NOT NULL,
                filename TEXT NOT NULL,
                original_name TEXT,
                size_bytes INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_blessings_owner ON blessings(owner_id, id DESC);
            CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
            CREATE INDEX IF NOT EXISTS idx_uploads_user ON uploads(user_id, kind);
            """
        )
        # Defensive migrations for a project that may be updated in place.
        columns = {row[1] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
        for name, ddl in (
            ("music_file", "ALTER TABLE users ADD COLUMN music_file TEXT"),
            ("music_name", "ALTER TABLE users ADD COLUMN music_name TEXT"),
            ("music_size", "ALTER TABLE users ADD COLUMN music_size INTEGER NOT NULL DEFAULT 0"),
        ):
            if name not in columns:
                conn.execute(ddl)
        if "visible_at" not in {r[1] for r in conn.execute("PRAGMA table_info(blessings)")}:
            conn.execute("ALTER TABLE blessings ADD COLUMN visible_at INTEGER NOT NULL DEFAULT 0")
        upload_columns = {row[1] for row in conn.execute("PRAGMA table_info(uploads)").fetchall()}
        if "size_bytes" not in upload_columns:
            conn.execute("ALTER TABLE uploads ADD COLUMN size_bytes INTEGER NOT NULL DEFAULT 0")
        # Backfill sizes for files uploaded before the quota migration.
        for row in conn.execute("SELECT id, filename FROM uploads WHERE size_bytes = 0").fetchall():
            file_path = UPLOAD_DIR / row["filename"]
            if file_path.is_file():
                conn.execute("UPDATE uploads SET size_bytes = ? WHERE id = ?", (file_path.stat().st_size, row["id"]))
        for row in conn.execute(
            "SELECT id, music_file FROM users WHERE music_file IS NOT NULL AND music_size = 0"
        ).fetchall():
            file_path = UPLOAD_DIR / row["music_file"]
            if file_path.is_file():
                conn.execute("UPDATE users SET music_size = ? WHERE id = ?", (file_path.stat().st_size, row["id"]))
        conn.commit()
    clean_expired_sessions()


def storage_used(conn: sqlite3.Connection, user_id: int | None = None) -> int:
    if user_id is None:
        uploads = conn.execute("SELECT COALESCE(SUM(size_bytes), 0) FROM uploads").fetchone()[0]
        music = conn.execute("SELECT COALESCE(SUM(music_size), 0) FROM users").fetchone()[0]
    else:
        uploads = conn.execute(
            "SELECT COALESCE(SUM(size_bytes), 0) FROM uploads WHERE user_id = ?", (user_id,)
        ).fetchone()[0]
        music = conn.execute(
            "SELECT COALESCE(music_size, 0) FROM users WHERE id = ?", (user_id,)
        ).fetchone()[0]
    return int(uploads or 0) + int(music or 0)


def format_bytes(size: int) -> str:
    if size >= 1024 * 1024 * 1024:
        return f"{size / (1024 ** 3):.1f} GB"
    return f"{size / (1024 * 1024):.1f} MB"


def check_storage(conn: sqlite3.Connection, user_id: int, incoming: int, replacing: int = 0) -> None:
    """Reject uploads before they hit the disk, so 100 testers cannot fill 50GB."""
    if incoming <= 0:
        return
    user_used = storage_used(conn, user_id) - max(0, replacing)
    if user_used + incoming > MAX_USER_STORAGE:
        raise ApiError(
            413,
            f"你的素材库已满（每人 {format_bytes(MAX_USER_STORAGE)}）。删掉一些照片/音乐再传。",
            "user_storage_full",
        )
    total_used = storage_used(conn) - max(0, replacing)
    if total_used + incoming > MAX_TOTAL_STORAGE:
        raise ApiError(507, "这棵公共树的素材库暂时满了，请联系站主清理。", "storage_full")
    free = shutil.disk_usage(DATA_DIR).free
    if free - incoming < MIN_FREE_BYTES:
        raise ApiError(507, "服务器磁盘空间不足，暂时不能再上传了。", "disk_full")


def clean_expired_sessions() -> None:
    try:
        with db_connect() as conn:
            conn.execute("DELETE FROM sessions WHERE expires_at < ?", (time.time(),))
            conn.commit()
    except sqlite3.Error:
        pass


def public_tree(raw) -> dict:
    """Return a client-safe tree config, filling every field."""
    tree = dict(DEFAULT_TREE)
    tree["ornaments"] = []
    if not isinstance(raw, dict):
        return tree
    colors = raw.get("particleColors")
    if isinstance(colors, list) and len(colors) == 2 and all(
        isinstance(c, str) and HEX_COLOR_RE.fullmatch(c) for c in colors
    ):
        tree["particleColors"] = colors
    if raw.get("background") in ("jade", "rouge", "blue", "night"):
        tree["background"] = raw["background"]
    theme = raw.get("theme")
    if theme in THEMES:
        tree["theme"] = theme
    color = raw.get("ballColor")
    if isinstance(color, str) and HEX_COLOR_RE.fullmatch(color):
        tree["ballColor"] = color
    count = raw.get("ornamentCount")
    if type(count) is int:
        tree["ornamentCount"] = min(90, max(0, count))
    style = raw.get("ornamentStyle")
    if isinstance(style, str) and style in ORNAMENT_STYLES:
        tree["ornamentStyle"] = style
    # Old trees have only a single style and total. Keep those fields usable
    # by older clients while validating the combined automatic ornament budget.
    layers = raw.get("ornamentLayers")
    valid = {}
    remaining = 90
    if isinstance(layers, dict):
        for key, amount in layers.items():
            if key in ORNAMENT_STYLES and type(amount) is int and amount > 0 and remaining:
                valid[key] = min(remaining, amount)
                remaining -= valid[key]
    if not valid and layers != {}:
        if tree["ornamentCount"]:
            # Preserve the alternating gold baubles used by the old renderer.
            primary = tree["ornamentStyle"]
            accents = 0 if primary in ("ball", "brocade") else tree["ornamentCount"] // 2
            valid[primary] = tree["ornamentCount"] - accents
            if accents:
                valid["brocade"] = accents
    tree["ornamentLayers"] = valid
    tree["ornamentCount"] = sum(valid.values())
    if valid and tree["ornamentStyle"] not in valid:
        tree["ornamentStyle"] = next(iter(valid))
    topper = raw.get("topper")
    if topper in TOPPERS:
        tree["topper"] = topper
    firework = raw.get("fireworkStyle")
    if firework in FIREWORK_STYLES:
        tree["fireworkStyle"] = firework
    tree["glow"] = clamp_float(raw.get("glow"), 0.15, 1.0, DEFAULT_TREE["glow"])
    tree["snow"] = clamp_float(raw.get("snow"), 0.0, 1.0, DEFAULT_TREE["snow"])
    tree["tagline"] = clean_text(raw.get("tagline"), 54, default=DEFAULT_TREE["tagline"])
    ornaments = raw.get("ornaments")
    if isinstance(ornaments, list):
        safe = []
        for item in ornaments[:80]:
            if not isinstance(item, dict):
                continue
            kind = item.get("type")
            if kind not in {"bauble", "photo"}:
                continue
            safe.append({
                "type": kind,
                "style": item["style"] if isinstance(item.get("style"), str)
                and item["style"] in ORNAMENT_STYLES else None,
                "u": round(clamp_float(item.get("u"), 0.0, 1.0, 0.5), 5),
                "v": round(clamp_float(item.get("v"), 0.03, 0.97, 0.5), 5),
                "scale": round(clamp_float(item.get("scale"), 0.55, 1.7, 1.0), 3),
                "color": item.get("color") if isinstance(item.get("color"), str)
                and HEX_COLOR_RE.match(item["color"]) else "#ffd479",
                "url": item.get("url") if isinstance(item.get("url"), str)
                and PHOTO_URL_RE.match(item["url"]) else None,
            })
        tree["ornaments"] = safe
    return tree


def tree_json(raw) -> str:
    return json.dumps(public_tree(raw), ensure_ascii=False, separators=(",", ":"))


def parse_tree(raw_json: str) -> dict:
    try:
        return public_tree(json.loads(raw_json or "{}"))
    except (TypeError, ValueError):
        return public_tree({})


def photo_url(filename: str) -> str:
    return f"/media/{filename}"


def user_payload(row: sqlite3.Row) -> dict:
    return {
        "username": row["username"],
        "displayName": row["display_name"],
        "createdAt": row["created_at"],
    }


def empty_me() -> dict:
    return {
        "user": None,
        "tree": public_tree({}),
        "photos": [],
        "storage": {"used": 0, "limit": MAX_USER_STORAGE},
        "music": None,
    }


def me_payload(conn: sqlite3.Connection, row: sqlite3.Row) -> dict:
    photos = [
        {
            "id": item["id"],
            "url": photo_url(item["filename"]),
            "name": item["original_name"] or "照片",
            "size": int(item["size_bytes"] or 0),
            "createdAt": item["created_at"],
        }
        for item in conn.execute(
            "SELECT id, filename, original_name, size_bytes, created_at FROM uploads "
            "WHERE user_id = ? AND kind = 'photo' ORDER BY created_at DESC",
            (row["id"],),
        ).fetchall()
    ]
    return {
        "user": user_payload(row),
        "tree": parse_tree(row["tree_json"]),
        "photos": photos,
        "storage": {
            "used": storage_used(conn, row["id"]),
            "limit": MAX_USER_STORAGE,
        },
        "music": {
            "url": f"/media/{row['music_file']}",
            "title": row["music_name"] or "我的圣诞歌",
            "size": int(row["music_size"] or 0),
        } if row["music_file"] else None,
    }


def magic_ok(data: bytes, ext: str) -> bool:
    if ext == "jpg":
        return data.startswith(b"\xff\xd8\xff")
    if ext == "png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if ext == "webp":
        return len(data) > 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if ext == "mp3":
        return data.startswith(b"ID3") or (len(data) > 2 and data[0] == 0xFF and (data[1] & 0xE0) == 0xE0)
    if ext == "ogg":
        return data.startswith(b"OggS")
    if ext == "wav":
        return len(data) > 12 and data[:4] == b"RIFF" and data[8:12] == b"WAVE"
    if ext == "m4a":
        return len(data) > 12 and data[4:8] == b"ftyp"
    if ext == "flac":
        return data.startswith(b"fLaC")
    if ext == "webm":
        return data.startswith(b"\x1aE\xdf\xa3")
    return False


def decode_data_url(data_url: str, allowed_types: dict[str, str]) -> tuple[bytes, str]:
    if not isinstance(data_url, str) or not data_url.startswith("data:"):
        raise ApiError(400, "文件格式不正确")
    header, sep, payload = data_url.partition(",")
    if not sep or ";base64" not in header:
        raise ApiError(400, "文件格式不正确")
    mime = header[5:].split(";", 1)[0].lower()
    ext = allowed_types.get(mime)
    if not ext:
        raise ApiError(415, "不支持这种文件格式")
    try:
        raw = b64d(payload)
    except (ValueError, binascii.Error):
        raise ApiError(400, "文件内容无法解码") from None
    if not magic_ok(raw, ext):
        raise ApiError(415, "文件内容与格式不匹配")
    return raw, ext


# ---------------------------------------------------------------------------
# request handler
# ---------------------------------------------------------------------------

class NoelHandler(BaseHTTPRequestHandler):
    server_version = "NoelTree/1.0"
    protocol_version = "HTTP/1.1"

    # -- plumbing ---------------------------------------------------------

    def log_message(self, fmt, *args):
        sys.stderr.write("[%s] %s\n" % (self.log_date_time_string(), fmt % args))

    def _request_ip(self) -> str:
        forwarded = self.headers.get("X-Forwarded-For", "").split(",", 1)[0].strip()
        return forwarded or self.client_address[0]

    def _origin_ok(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin:
            return True
        host = self.headers.get("Host", "")
        try:
            return urlparse(origin).netloc.lower() == host.lower()
        except ValueError:
            return False

    def _is_secure(self) -> bool:
        if os.environ.get("NOEL_COOKIE_SECURE") == "1":
            return True
        return self.headers.get("X-Forwarded-Proto", "").split(",", 1)[0].strip() == "https"

    def _cookie_token(self) -> str:
        cookie = self.headers.get("Cookie", "")
        for part in cookie.split(";"):
            key, _, value = part.strip().partition("=")
            if key == COOKIE_NAME:
                return value
        return ""

    def _session_user(self, conn: sqlite3.Connection):
        token = self._cookie_token()
        if not token:
            return None
        token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
        row = conn.execute(
            "SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id "
            "WHERE s.token_hash = ?",
            (token_hash,),
        ).fetchone()
        if not row:
            return None
        if float(row["expires_at"]) < time.time():
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
            conn.commit()
            return None
        return row

    def _set_session_cookie(self, token: str | None) -> None:
        if token:
            max_age = SESSION_DAYS * 24 * 3600
            bits = [
                f"{COOKIE_NAME}={token}", "Path=/", "HttpOnly", "SameSite=Lax",
                f"Max-Age={max_age}",
            ]
            if self._is_secure():
                bits.append("Secure")
            self._extra_headers.append(("Set-Cookie", "; ".join(bits)))
        else:
            bits = [f"{COOKIE_NAME}=", "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"]
            if self._is_secure():
                bits.append("Secure")
            self._extra_headers.append(("Set-Cookie", "; ".join(bits)))

    def _create_session(self, conn: sqlite3.Connection, user_id: int) -> str:
        token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
        created = time.time()
        expires = created + SESSION_DAYS * 24 * 3600
        conn.execute(
            "INSERT INTO sessions(token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
            (token_hash, user_id, created, expires),
        )
        conn.execute("DELETE FROM sessions WHERE expires_at < ?", (time.time(),))
        # Keep at most 25 live sessions per account.
        conn.execute(
            "DELETE FROM sessions WHERE user_id = ? AND token_hash NOT IN "
            "(SELECT token_hash FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 25)",
            (user_id, user_id),
        )
        conn.commit()
        return token

    def _send(self, status: int, body: bytes, content_type: str, *, cache: str = "no-store",
              extra: list[tuple[str, str]] | None = None, head_only: bool = False) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("Permissions-Policy", "camera=(self), microphone=()")
        self.send_header("Cache-Control", cache)
        if self._is_secure():
            self.send_header("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        for key, value in (extra or []):
            self.send_header(key, value)
        for key, value in getattr(self, "_extra_headers", []):
            self.send_header(key, value)
        self.end_headers()
        if not head_only:
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass
        self._extra_headers = []

    def _send_json(self, status: int, data: dict, *, head_only: bool = False) -> None:
        body = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self._send(status, body, "application/json; charset=utf-8", head_only=head_only)

    def _error(self, status: int, message: str, code: str = "error") -> None:
        self._send_json(status, {"error": message, "code": code})

    def _read_json(self, limit: int = MAX_JSON_BYTES) -> dict:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ApiError(400, "请求长度不正确") from None
        if length <= 0:
            raise ApiError(400, "请求体为空")
        if length > limit:
            raise ApiError(413, "文件太大，请换一张小一些的")
        ctype = self.headers.get("Content-Type", "").lower()
        if "application/json" not in ctype:
            raise ApiError(415, "请求格式必须是 JSON")
        body = self.rfile.read(length)
        try:
            data = json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise ApiError(400, "JSON 格式不正确") from None
        if not isinstance(data, dict):
            raise ApiError(400, "请求格式不正确")
        return data

    def _require_user(self, conn: sqlite3.Connection):
        user = self._session_user(conn)
        if not user:
            raise ApiError(401, "请先登录", "auth_required")
        return user

    def _check_rate(self, action: str, limit: int, window: float) -> None:
        if not LIMITER.allow(f"{action}:{self._request_ip()}", limit, window):
            raise ApiError(429, "操作太频繁，请稍后再试", "rate_limited")

    # -- HTTP verbs -------------------------------------------------------

    def do_HEAD(self):
        self._dispatch("GET", head_only=True)

    def do_GET(self):
        self._dispatch("GET")

    def do_POST(self):
        self._dispatch("POST")

    def do_PUT(self):
        self._dispatch("PUT")

    def do_DELETE(self):
        self._dispatch("DELETE")

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Allow", "GET, HEAD, POST, PUT, DELETE, OPTIONS")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _dispatch(self, method: str, head_only: bool = False) -> None:
        self._extra_headers: list[tuple[str, str]] = []
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        try:
            if method in {"POST", "PUT", "DELETE"} and not self._origin_ok():
                raise ApiError(403, "跨站请求被拒绝", "origin")
            if path.startswith("/api/"):
                self._api(method, path, head_only)
            elif method in {"GET", "HEAD"}:
                self._static(path, head_only)
            else:
                raise ApiError(404, "页面不存在", "not_found")
        except ApiError as exc:
            self._error(exc.status, exc.message, exc.code)
        except sqlite3.Error as exc:
            self.log_message("database error: %s", exc)
            self._error(500, "数据库暂时不可用，请稍后再试")
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:  # keep unexpected details out of the client response
            self.log_message("unhandled error: %r", exc)
            self._error(500, "服务器开小差了，请稍后再试")

    # -- static -----------------------------------------------------------

    def _static(self, path: str, head_only: bool) -> None:
        if path in {"/", "/index.html"} or path.startswith("/u/"):
            self._serve_file(STATIC_DIR / "index.html", "text/html; charset=utf-8",
                             "no-cache, no-store, must-revalidate", head_only)
            return

        if path.startswith("/assets/"):
            name = path[len("/assets/"):]
            if name == "hand_landmarker.task":
                self._serve_file(HAND_MODEL_PATH, "application/octet-stream",
                                 "public, max-age=604800", head_only)
                return
            if name.startswith("mediapipe/"):
                sub = name[len("mediapipe/"):]
                if not re.fullmatch(r"wasm/[a-zA-Z0-9_.-]{1,80}", sub):
                    raise ApiError(404, "资源不存在")
                candidate = (ASSET_DIR / "mediapipe" / sub).resolve()
                if candidate.parent != (ASSET_DIR / "mediapipe" / "wasm").resolve() or not candidate.is_file():
                    raise ApiError(404, "资源不存在")
                self._serve_file(candidate, MIME_TYPES.get(candidate.suffix.lower(), "application/octet-stream"),
                                 "public, max-age=604800", head_only)
                return
            safe = re.fullmatch(r"[a-zA-Z0-9_.-]{1,80}", name)
            if not safe:
                raise ApiError(404, "资源不存在")
            candidate = (ASSET_DIR / name).resolve()
            if ASSET_DIR.resolve() not in candidate.parents:
                raise ApiError(404, "资源不存在")
            if candidate.is_file():
                self._serve_file(candidate, MIME_TYPES.get(candidate.suffix.lower(), "application/octet-stream"),
                                 "public, max-age=604800", head_only)
                return
            raise ApiError(404, "资源不存在")

        if path.startswith("/media/"):
            name = path[len("/media/"):]
            if not MEDIA_RE.fullmatch(name):
                raise ApiError(404, "媒体文件不存在")
            candidate = (UPLOAD_DIR / name).resolve()
            if candidate.parent != UPLOAD_DIR:
                raise ApiError(404, "媒体文件不存在")
            if not candidate.is_file():
                raise ApiError(404, "媒体文件不存在")
            self._serve_file(candidate, MIME_TYPES.get(candidate.suffix.lower(), "application/octet-stream"),
                             "public, max-age=31536000, immutable", head_only, allow_range=True)
            return

        if path == "/favicon.ico":
            self._send(204, b"", "image/x-icon", head_only=head_only)
            return

        raise ApiError(404, "页面不存在", "not_found")

    def _serve_file(self, path: Path, content_type: str, cache: str, head_only: bool,
                    allow_range: bool = False) -> None:
        if not path.is_file():
            raise ApiError(404, "文件不存在")
        size = path.stat().st_size
        range_header = self.headers.get("Range") if allow_range else None
        if range_header and range_header.startswith("bytes="):
            match = re.fullmatch(r"bytes=(\d*)-(\d*)", range_header.strip())
            if match:
                start_s, end_s = match.groups()
                if start_s:
                    start = int(start_s)
                    end = int(end_s) if end_s else size - 1
                else:
                    length = int(end_s or 0)
                    start = max(0, size - length)
                    end = size - 1
                if 0 <= start <= end < size:
                    length = end - start + 1
                    self.send_response(206)
                    self.send_header("Content-Type", content_type)
                    self.send_header("Content-Length", str(length))
                    self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                    self.send_header("Accept-Ranges", "bytes")
                    self.send_header("Cache-Control", cache)
                    self.send_header("X-Content-Type-Options", "nosniff")
                    self.end_headers()
                    if not head_only:
                        with path.open("rb") as handle:
                            handle.seek(start)
                            remaining = length
                            while remaining > 0:
                                chunk = handle.read(min(65536, remaining))
                                if not chunk:
                                    break
                                self.wfile.write(chunk)
                                remaining -= len(chunk)
                    return
        body = path.read_bytes()
        self._send(200, body, content_type, cache=cache, head_only=head_only,
                   extra=[("Accept-Ranges", "bytes")] if allow_range else None)

    # -- API router -------------------------------------------------------

    def _api(self, method: str, path: str, head_only: bool) -> None:
        if path == "/api/health" and method == "GET":
            self._send_json(200, {"ok": True, "service": "noel-tree", "time": now_iso()}, head_only=head_only)
            return
        if path == "/api/me" and method == "GET":
            self._get_me(head_only)
            return
        if path == "/api/register" and method == "POST":
            self._register()
            return
        if path == "/api/login" and method == "POST":
            self._login()
            return
        if path == "/api/logout" and method == "POST":
            self._logout()
            return
        if path == "/api/users" and method == "GET":
            self._list_users(head_only)
            return
        if path == "/api/feed" and method == "GET":
            self._feed(head_only)
            return
        if path == "/api/tree" and method == "PUT":
            self._save_tree()
            return
        if path == "/api/upload/photo" and method == "POST":
            self._upload_photo()
            return
        if path == "/api/upload/music" and method == "POST":
            self._upload_music()
            return
        if path == "/api/music" and method == "DELETE":
            self._delete_music()
            return

        match = re.fullmatch(r"/api/users/([a-zA-Z0-9_]{3,20})", path)
        if match and method == "GET":
            self._get_profile(match.group(1), head_only)
            return
        match = re.fullmatch(r"/api/users/([a-zA-Z0-9_]{3,20})/blessings", path)
        if match and method == "POST":
            self._add_blessing(match.group(1))
            return
        match = re.fullmatch(r"/api/blessings/(\d+)", path)
        if match and method == "DELETE":
            self._delete_blessing(int(match.group(1)))
            return
        match = re.fullmatch(r"/api/photos/([a-f0-9]{32})", path)
        if match and method == "DELETE":
            self._delete_photo(match.group(1))
            return

        raise ApiError(404, "接口不存在", "not_found")

    # -- auth -------------------------------------------------------------

    def _get_me(self, head_only: bool) -> None:
        with db_connect() as conn:
            user = self._session_user(conn)
            payload = me_payload(conn, user) if user else empty_me()
            payload["secondsToChristmas"] = max(0, CHRISTMAS - int(time.time()))
            self._send_json(200, payload, head_only=head_only)

    def _register(self) -> None:
        self._check_rate("register", 200, 3600)
        data = self._read_json()
        username = clean_text(data.get("username"), 20).lower()
        display_name = clean_text(data.get("displayName"), 24) or username
        password = data.get("password")
        if not USERNAME_RE.fullmatch(username):
            raise ApiError(400, "用户名需为 3-20 位小写字母、数字或下划线")
        if username in RESERVED_USERNAMES:
            raise ApiError(409, "这个用户名已被保留，换一个吧")
        if not isinstance(password, str) or not (8 <= len(password) <= 128):
            raise ApiError(400, "密码至少 8 位")
        if not display_name:
            raise ApiError(400, "请填写昵称")
        created = now_iso()
        tree = default_tree_for(username)
        with db_connect() as conn:
            try:
                cursor = conn.execute(
                    "INSERT INTO users(username, display_name, password_hash, tree_json, created_at, updated_at) "
                    "VALUES (?, ?, ?, ?, ?, ?)",
                    (username, display_name, hash_password(password), tree_json(tree), created, created),
                )
            except sqlite3.IntegrityError:
                raise ApiError(409, "这个用户名已经被抢先挂上树了") from None
            user_id = int(cursor.lastrowid)
            token = self._create_session(conn, user_id)
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            self._set_session_cookie(token)
            self._send_json(201, me_payload(conn, row))

    def _login(self) -> None:
        self._check_rate("login", 300, 600)
        data = self._read_json()
        username = clean_text(data.get("username"), 20).lower()
        password = data.get("password")
        if not isinstance(password, str):
            raise ApiError(400, "请输入密码")
        with db_connect() as conn:
            row = conn.execute("SELECT * FROM users WHERE username = ? COLLATE NOCASE", (username,)).fetchone()
            if not row or not verify_password(password, row["password_hash"]):
                raise ApiError(401, "用户名或密码不正确", "bad_credentials")
            token = self._create_session(conn, row["id"])
            self._set_session_cookie(token)
            self._send_json(200, me_payload(conn, row))

    def _logout(self) -> None:
        token = self._cookie_token()
        if token:
            token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
            with db_connect() as conn:
                conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
                conn.commit()
        self._set_session_cookie(None)
        self._send_json(200, {"ok": True})

    # -- public data ------------------------------------------------------

    def _get_profile(self, username: str, head_only: bool) -> None:
        with db_connect() as conn:
            row = conn.execute(
                "SELECT * FROM users WHERE username = ? COLLATE NOCASE", (username,)
            ).fetchone()
            if not row:
                raise ApiError(404, "这棵圣诞树还不存在", "not_found")
            viewer = self._session_user(conn)
            can_delete_any = bool(viewer and int(viewer["id"]) == int(row["id"]))
            now = int(time.time())
            blessings = []
            for item in conn.execute(
                "SELECT b.*, a.username AS author_username FROM blessings b "
                "JOIN users a ON a.id = b.author_id WHERE b.owner_id = ? AND b.visible_at <= ? "
                "ORDER BY b.id DESC LIMIT 80",
                (row["id"], now),
            ).fetchall():
                can_delete = bool(
                    viewer and (int(viewer["id"]) == int(row["id"]) or
                                int(viewer["id"]) == int(item["author_id"]))
                )
                blessings.append({
                    "id": item["id"],
                    "text": item["text"],
                    "authorName": item["author_name"],
                    "authorUsername": item["author_username"],
                    "createdAt": item["created_at"],
                    "canDelete": can_delete,
                })
            tree = parse_tree(row["tree_json"])
            # Only expose photo URLs that are still owned by this user.
            owned = {
                photo_url(p["filename"]) for p in conn.execute(
                    "SELECT filename FROM uploads WHERE user_id = ? AND kind = 'photo'", (row["id"],)
                ).fetchall()
            }
            tree["ornaments"] = [
                item for item in tree["ornaments"]
                if item["type"] != "photo" or (item.get("url") in owned)
            ]
            photo_count = conn.execute(
                "SELECT COUNT(*) FROM uploads WHERE user_id = ? AND kind = 'photo'", (row["id"],)
            ).fetchone()[0]
            total_blessings = conn.execute(
                "SELECT COUNT(*) FROM blessings WHERE owner_id = ? AND visible_at <= ?", (row["id"], now)
            ).fetchone()[0]
            self._send_json(200, {
                "user": user_payload(row),
                "tree": tree,
                "music": {
                    "url": f"/media/{row['music_file']}",
                    "title": row["music_name"] or "圣诞歌",
                } if row["music_file"] else None,
                "blessings": blessings,
                "canSeal": now < CHRISTMAS,
                "stats": {
                    "blessingCount": int(total_blessings),
                    "photoCount": int(photo_count),
                    "memberSince": row["created_at"],
                },
                "isOwner": can_delete_any,
                "sharePath": f"/u/{row['username']}",
            }, head_only=head_only)

    def _list_users(self, head_only: bool) -> None:
        with db_connect() as conn:
            rows = conn.execute(
                "SELECT u.id, u.username, u.display_name, u.tree_json, u.created_at, "
                "(SELECT COUNT(*) FROM blessings b WHERE b.owner_id = u.id AND b.visible_at <= ?) AS blessing_count "
                "FROM users u ORDER BY u.created_at DESC LIMIT 100", (int(time.time()),)
            ).fetchall()
            result = []
            for row in rows:
                tree = parse_tree(row["tree_json"])
                result.append({
                    **user_payload(row),
                    "theme": tree["theme"],
                    "tagline": tree["tagline"],
                    "blessingCount": int(row["blessing_count"]),
                    "sharePath": f"/u/{row['username']}",
                })
            self._send_json(200, {"users": result}, head_only=head_only)

    def _feed(self, head_only: bool) -> None:
        with db_connect() as conn:
            rows = conn.execute(
                "SELECT b.id, b.text, b.author_name, b.created_at, b.owner_id, "
                "o.username AS owner_username, o.display_name AS owner_name "
                "FROM blessings b JOIN users o ON o.id = b.owner_id "
                "WHERE b.visible_at <= ? ORDER BY b.id DESC LIMIT 24", (int(time.time()),)
            ).fetchall()
            items = [{
                "id": row["id"],
                "text": row["text"],
                "authorName": row["author_name"],
                "ownerUsername": row["owner_username"],
                "ownerName": row["owner_name"],
                "createdAt": row["created_at"],
            } for row in rows]
            self._send_json(200, {"blessings": items}, head_only=head_only)

    # -- tree -------------------------------------------------------------

    def _save_tree(self) -> None:
        data = self._read_json()
        raw_tree = data.get("tree")
        if not isinstance(raw_tree, dict):
            raise ApiError(400, "缺少圣诞树配置")
        with db_connect() as conn:
            user = self._require_user(conn)
            owned = {
                photo_url(row["filename"]) for row in conn.execute(
                    "SELECT filename FROM uploads WHERE user_id = ? AND kind = 'photo'", (user["id"],)
                ).fetchall()
            }
            tree = public_tree(raw_tree)
            # Reject references to photos that are not this user's.
            for item in tree["ornaments"]:
                if item["type"] == "photo" and item.get("url") not in owned:
                    item["url"] = None
            tree["ornaments"] = [
                item for item in tree["ornaments"]
                if item["type"] != "photo" or item.get("url")
            ]
            conn.execute(
                "UPDATE users SET tree_json = ?, updated_at = ? WHERE id = ?",
                (tree_json(tree), now_iso(), user["id"]),
            )
            conn.commit()
            self._send_json(200, {"ok": True, "tree": tree, "savedAt": now_iso()})

    # -- uploads ----------------------------------------------------------

    def _upload_photo(self) -> None:
        self._check_rate("photo-upload", 500, 3600)
        with db_connect() as conn:
            user = self._require_user(conn)
            count = conn.execute(
                "SELECT COUNT(*) FROM uploads WHERE user_id = ? AND kind = 'photo'", (user["id"],)
            ).fetchone()[0]
            if int(count) >= MAX_PHOTOS:
                raise ApiError(409, f"最多保存 {MAX_PHOTOS} 张照片，请先删掉几张")
        data = self._read_json(MAX_UPLOAD_BYTES)
        payload = data.get("data")
        if not isinstance(payload, str):
            raise ApiError(400, "缺少照片数据")
        raw, ext = decode_data_url(payload, {
            "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp",
        })
        if len(raw) > MAX_PHOTO_BYTES:
            raise ApiError(413, "照片不能超过 6 MB")
        upload_id = uuid.uuid4().hex
        filename = f"{upload_id}.{ext}"
        original = clean_text(data.get("name"), 80, default="照片")
        with db_connect() as conn:
            user = self._require_user(conn)
            count = conn.execute(
                "SELECT COUNT(*) FROM uploads WHERE user_id = ? AND kind = 'photo'", (user["id"],)
            ).fetchone()[0]
            if int(count) >= MAX_PHOTOS:
                raise ApiError(409, f"最多保存 {MAX_PHOTOS} 张照片，请先删掉几张")
            check_storage(conn, int(user["id"]), len(raw))
            (UPLOAD_DIR / filename).write_bytes(raw)
            conn.execute(
                "INSERT INTO uploads(id, user_id, kind, filename, original_name, size_bytes, created_at) "
                "VALUES (?, ?, 'photo', ?, ?, ?, ?)",
                (upload_id, user["id"], filename, original, len(raw), now_iso()),
            )
            conn.commit()
        self._send_json(201, {
            "id": upload_id,
            "url": photo_url(filename),
            "name": original,
            "size": len(raw),
        })

    def _upload_music(self) -> None:
        self._check_rate("music-upload", 100, 3600)
        with db_connect() as conn:
            user = self._require_user(conn)
        data = self._read_json(MAX_UPLOAD_BYTES)
        payload = data.get("data")
        if not isinstance(payload, str):
            raise ApiError(400, "缺少音乐数据")
        raw, ext = decode_data_url(payload, {
            "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/ogg": "ogg",
            "audio/wav": "wav", "audio/x-wav": "wav", "audio/mp4": "m4a",
            "audio/x-m4a": "m4a", "audio/flac": "flac", "audio/webm": "webm",
        })
        if len(raw) > MAX_MUSIC_BYTES:
            raise ApiError(413, "音乐不能超过 12 MB")
        filename = f"music-{uuid.uuid4().hex}.{ext}"
        title = clean_text(data.get("title"), 60, default="我的圣诞歌")
        with db_connect() as conn:
            user = self._require_user(conn)
            old = conn.execute(
                "SELECT music_file, music_size FROM users WHERE id = ?", (user["id"],)
            ).fetchone()
            old_size = int(old["music_size"] or 0) if old else 0
            check_storage(conn, int(user["id"]), len(raw), replacing=old_size)
            (UPLOAD_DIR / filename).write_bytes(raw)
            conn.execute(
                "UPDATE users SET music_file = ?, music_name = ?, music_size = ?, updated_at = ? WHERE id = ?",
                (filename, title, len(raw), now_iso(), user["id"]),
            )
            conn.commit()
        if old and old["music_file"]:
            try:
                (UPLOAD_DIR / old["music_file"]).unlink(missing_ok=True)
            except OSError:
                pass
        self._send_json(201, {"url": f"/media/{filename}", "title": title, "size": len(raw)})

    def _delete_music(self) -> None:
        with db_connect() as conn:
            user = self._require_user(conn)
            row = conn.execute("SELECT music_file FROM users WHERE id = ?", (user["id"],)).fetchone()
            conn.execute(
                "UPDATE users SET music_file = NULL, music_name = NULL, music_size = 0 WHERE id = ?",
                (user["id"],),
            )
            conn.commit()
        if row and row["music_file"]:
            try:
                (UPLOAD_DIR / row["music_file"]).unlink(missing_ok=True)
            except OSError:
                pass
        self._send_json(200, {"ok": True})

    def _delete_photo(self, upload_id: str) -> None:
        with db_connect() as conn:
            user = self._require_user(conn)
            row = conn.execute(
                "SELECT * FROM uploads WHERE id = ? AND user_id = ? AND kind = 'photo'",
                (upload_id, user["id"]),
            ).fetchone()
            if not row:
                raise ApiError(404, "照片不存在")
            conn.execute("DELETE FROM uploads WHERE id = ?", (upload_id,))
            tree = parse_tree(user["tree_json"])
            target = photo_url(row["filename"])
            tree["ornaments"] = [
                item for item in tree["ornaments"]
                if not (item["type"] == "photo" and item.get("url") == target)
            ]
            conn.execute(
                "UPDATE users SET tree_json = ?, updated_at = ? WHERE id = ?",
                (tree_json(tree), now_iso(), user["id"]),
            )
            conn.commit()
        try:
            (UPLOAD_DIR / row["filename"]).unlink(missing_ok=True)
        except OSError:
            pass
        self._send_json(200, {"ok": True, "tree": tree})

    # -- blessings --------------------------------------------------------

    def _add_blessing(self, username: str) -> None:
        self._check_rate("blessing", 300, 3600)
        data = self._read_json()
        text = clean_text(data.get("text"), 200, multiline=True)
        if not text:
            raise ApiError(400, "写一句祝福再挂上去吧")
        if len(text) > 200:
            raise ApiError(413, "祝福最多 200 字")
        with db_connect() as conn:
            author = self._require_user(conn)
            owner = conn.execute(
                "SELECT id, username FROM users WHERE username = ? COLLATE NOCASE", (username,)
            ).fetchone()
            if not owner:
                raise ApiError(404, "这棵圣诞树还不存在")
            sealed = data.get("sealUntilChristmas") is True
            if sealed and time.time() >= CHRISTMAS:
                raise ApiError(400, "已到圣诞节，请取消封存再发布")
            cur = conn.execute(
                "INSERT INTO blessings(owner_id, author_id, author_name, text, created_at, visible_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (owner["id"], author["id"], author["display_name"], text, now_iso(), CHRISTMAS if sealed else 0),
            )
            conn.commit()
            blessing_id = int(cur.lastrowid)
        self._send_json(201, {
            "id": blessing_id,
            "sealed": sealed,
            "text": text,
            "authorName": author["display_name"],
            "authorUsername": author["username"],
            "createdAt": now_iso(),
            "canDelete": True,
        })

    def _delete_blessing(self, blessing_id: int) -> None:
        with db_connect() as conn:
            user = self._require_user(conn)
            row = conn.execute("SELECT * FROM blessings WHERE id = ?", (blessing_id,)).fetchone()
            if not row:
                raise ApiError(404, "这条祝福已经飘走了")
            if int(user["id"]) not in {int(row["owner_id"]), int(row["author_id"])}:
                raise ApiError(403, "只能删除自己的祝福，或自己树上的祝福")
            conn.execute("DELETE FROM blessings WHERE id = ?", (blessing_id,))
            conn.commit()
        self._send_json(200, {"ok": True})


def default_tree_for(username: str) -> dict:
    themes = ["emerald", "crimson", "aurora", "champagne", "candy"]
    seed = sum(ord(ch) for ch in username)
    tree = dict(DEFAULT_TREE)
    tree["theme"] = themes[seed % len(themes)]
    tree["ornaments"] = []
    return tree


def main() -> None:
    # Windows consoles often default to GBK; never let a banner crash the server.
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass
    parser = argparse.ArgumentParser(description="Noel Tree server")
    parser.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8000")))
    args = parser.parse_args()

    if not (STATIC_DIR / "index.html").is_file():
        print(f"Missing frontend: {STATIC_DIR / 'index.html'}", file=sys.stderr)
        raise SystemExit(1)
    init_storage()
    httpd = ThreadingHTTPServer((args.host, args.port), NoelHandler)
    httpd.daemon_threads = True
    local = "localhost" if args.host in {"127.0.0.1", "0.0.0.0"} else args.host
    print("=" * 62)
    print("  NOËL · 星愿圣诞树")
    print(f"  本地地址   http://{local}:{args.port}")
    print(f"  数据目录   {DATA_DIR}")
    print("  摄像头     浏览器仅在 localhost / HTTPS 下允许使用")
    print("  停止服务   Ctrl+C")
    print("=" * 62)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n再见，愿你的树一直亮着。")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
