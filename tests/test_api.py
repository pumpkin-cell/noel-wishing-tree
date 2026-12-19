#!/usr/bin/env python3
"""End-to-end smoke test for the Noel Tree API (stdlib only).

Run from the project root:
    python tests/test_api.py
"""

from __future__ import annotations

import base64
import http.cookiejar
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, Request, build_opener

ROOT = Path(__file__).resolve().parent.parent
SERVER = ROOT / "server.py"

# A real, tiny 2x2 PNG.
PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mP8z8BQz0AEYBxVSF+FAP5FDvcfRYWgAAAAAElFTkSuQmCC"
)
WAV_B64 = (
    "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA="
)


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class Client:
    def __init__(self, base: str):
        self.base = base
        self.jar = http.cookiejar.CookieJar()
        self.opener = build_opener(HTTPCookieProcessor(self.jar))

    def request(self, path: str, method: str = "GET", body=None, headers=None):
        data = None
        final_headers = {"Accept": "application/json"}
        if body is not None:
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
            final_headers["Content-Type"] = "application/json; charset=utf-8"
        final_headers.update(headers or {})
        request = Request(self.base + path, data=data, headers=final_headers, method=method)
        try:
            with self.opener.open(request, timeout=20) as response:
                raw = response.read()
                content_type = response.headers.get("Content-Type", "")
                if "application/json" in content_type:
                    return response.status, json.loads(raw.decode("utf-8")), response.headers
                return response.status, raw, response.headers
        except HTTPError as error:
            raw = error.read()
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                payload = raw
            return error.code, payload, error.headers

    def get(self, path, **kwargs):
        return self.request(path, "GET", **kwargs)

    def post(self, path, body, **kwargs):
        return self.request(path, "POST", body, **kwargs)

    def put(self, path, body, **kwargs):
        return self.request(path, "PUT", body, **kwargs)

    def delete(self, path, body=None, **kwargs):
        return self.request(path, "DELETE", body, **kwargs)


class NoelApiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="noel-test-")
        cls.port = free_port()
        env = os.environ.copy()
        env["NOEL_DATA_DIR"] = cls.temp.name
        env["PYTHONIOENCODING"] = "utf-8"
        env["NOEL_COOKIE_SECURE"] = "0"
        cls.log = tempfile.NamedTemporaryFile(prefix="noel-test-", suffix=".log", delete=False)
        cls.proc = subprocess.Popen(
            [sys.executable, str(SERVER), "--host", "127.0.0.1", "--port", str(cls.port)],
            cwd=str(ROOT),
            env=env,
            stdout=cls.log,
            stderr=subprocess.STDOUT,
        )
        cls.base = f"http://127.0.0.1:{cls.port}"
        deadline = time.time() + 12
        while time.time() < deadline:
            try:
                status, body, _ = Client(cls.base).get("/api/health")
                if status == 200:
                    break
            except Exception:
                time.sleep(0.15)
        else:
            raise RuntimeError("server did not start")

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        try:
            cls.proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            cls.proc.kill()
        cls.temp.cleanup()
        cls.log.close()
        try:
            os.unlink(cls.log.name)
        except OSError:
            pass

    def test_01_static_single_html(self):
        status, body, headers = Client(self.base).get("/")
        self.assertEqual(status, 200)
        html = body.decode("utf-8")
        self.assertIn('type="module"', html)
        self.assertIn("NOËL", html)
        self.assertNotIn("APP_SCRIPT", html)
        self.assertIn("hand_landmarker", html)
        self.assertIn("MediaPipe", html)
        self.assertGreater(len(html), 150_000)

    def test_02_guest_and_register(self):
        client = Client(self.base)
        status, body, _ = client.get("/api/me")
        self.assertEqual(status, 200)
        self.assertIsNone(body["user"])
        self.assertFalse(body["tree"]["ornaments"])

        status, body, _ = client.post("/api/register", {
            "username": "alice",
            "displayName": "爱丽丝",
            "password": "merrychristmas",
        })
        self.assertEqual(status, 201, body)
        self.assertEqual(body["user"]["username"], "alice")
        self.assertEqual(body["user"]["displayName"], "爱丽丝")
        self.assertIn("tree", body)

        status, body, _ = client.get("/api/me")
        self.assertEqual(status, 200)
        self.assertEqual(body["user"]["username"], "alice")
        self.assertTrue(body["photos"] == [])

    def test_03_duplicate_and_login(self):
        client = Client(self.base)
        status, body, _ = client.post("/api/register", {
            "username": "alice", "displayName": "另一个", "password": "merrychristmas",
        })
        self.assertEqual(status, 409, body)

        status, body, _ = client.post("/api/login", {"username": "alice", "password": "wrongpass"})
        self.assertEqual(status, 401, body)

        status, body, _ = client.post("/api/login", {"username": "alice", "password": "merrychristmas"})
        self.assertEqual(status, 200, body)
        self.assertEqual(body["user"]["username"], "alice")

        status, body, _ = client.post("/api/logout", {})
        self.assertEqual(status, 200, body)
        status, body, _ = client.get("/api/me")
        self.assertIsNone(body["user"])

    def test_04_upload_tree_and_public_profile(self):
        alice = Client(self.base)
        alice.post("/api/login", {"username": "alice", "password": "merrychristmas"})

        status, body, _ = alice.post("/api/upload/photo", {
            "data": f"data:image/png;base64,{PNG_B64}",
            "name": "灯下合影",
        })
        self.assertEqual(status, 201, body)
        photo_url = body["url"]
        self.assertTrue(photo_url.startswith("/media/"))

        status, body, _ = alice.put("/api/tree", {"tree": {
            "background": "rouge",
            "particleColors": ["#b014F5", "#0022ff"],
            "theme": "aurora",
            "ornamentStyle": "ice",
            "ballColor": "#33cc88",
            "ornamentCount": 72,
            "topper": "snowflake",
            "glow": 0.55,
            "snow": 0.9,
            "fireworkStyle": "aurora",
            "tagline": "今晚的雪只为你下",
            "ornaments": [
                {"type": "photo", "url": photo_url, "u": 0.3, "v": 0.55, "scale": 1.1},
                {"type": "bauble", "style": "ball", "u": 0.7, "v": 0.4, "color": "#ffd479", "scale": 0.8},
            ],
        }})
        self.assertEqual(status, 200, body)
        self.assertEqual(body["tree"]["background"], "rouge")
        self.assertEqual(body["tree"]["particleColors"], ["#b014F5", "#0022ff"])
        self.assertEqual(body["tree"]["theme"], "aurora")
        self.assertEqual(body["tree"]["fireworkStyle"], "aurora")
        self.assertEqual(len(body["tree"]["ornaments"]), 2)
        self.assertEqual(body["tree"]["ornamentCount"], 72)
        self.assertEqual(body["tree"]["ballColor"], "#33cc88")
        self.assertEqual(body["tree"]["ornaments"][1]["style"], "ball")

        bob = Client(self.base)
        bob.post("/api/register", {
            "username": "bob", "displayName": "Bob", "password": "merrychristmas",
        })
        status, body, _ = bob.get("/api/users/alice")
        self.assertEqual(status, 200, body)
        self.assertEqual(body["user"]["displayName"], "爱丽丝")
        self.assertEqual(body["stats"]["photoCount"], 1)
        self.assertEqual(body["tree"]["tagline"], "今晚的雪只为你下")
        self.assertEqual(len(body["tree"]["ornaments"]), 2)
        self.assertFalse(body["isOwner"])

        status, body, _ = alice.get("/api/users/alice")
        self.assertTrue(body["isOwner"])

        status, body, _ = bob.get("/api/users")
        self.assertEqual(status, 200)
        self.assertGreaterEqual(len(body["users"]), 2)

    def test_05_blessings(self):
        bob = Client(self.base)
        bob.post("/api/login", {"username": "bob", "password": "merrychristmas"})
        status, body, _ = bob.post("/api/users/alice/blessings", {"text": "愿你今年的每个愿望都有回声。"})
        self.assertEqual(status, 201, body)
        blessing_id = body["id"]

        status, body, _ = bob.get("/api/users/alice")
        self.assertEqual(status, 200)
        self.assertEqual(body["stats"]["blessingCount"], 1)
        self.assertEqual(body["blessings"][0]["text"], "愿你今年的每个愿望都有回声。")
        self.assertTrue(body["blessings"][0]["canDelete"])

        status, body, _ = bob.get("/api/feed")
        self.assertEqual(status, 200)
        self.assertTrue(any(item["ownerUsername"] == "alice" for item in body["blessings"]))

        stranger = Client(self.base)
        status, body, _ = stranger.post("/api/users/alice/blessings", {"text": "匿名不行"})
        self.assertEqual(status, 401, body)

        status, body, _ = bob.delete(f"/api/blessings/{blessing_id}")
        self.assertEqual(status, 200, body)
        status, body, _ = bob.get("/api/users/alice")
        self.assertEqual(body["stats"]["blessingCount"], 0)

    def test_06_music_range_and_validation(self):
        alice = Client(self.base)
        alice.post("/api/login", {"username": "alice", "password": "merrychristmas"})
        status, body, _ = alice.post("/api/upload/music", {
            "data": f"data:audio/wav;base64,{WAV_B64}",
            "title": "静夜",
        })
        self.assertEqual(status, 201, body)
        self.assertEqual(body["title"], "静夜")
        url = body["url"]

        status, raw, headers = alice.get(url)
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("Content-Type"), "audio/wav")
        self.assertGreater(len(raw), 10)

        # Closing the local file path must not expose arbitrary files.
        status, body, _ = alice.get("/media/..%2Fserver.py")
        self.assertEqual(status, 404)

        status, body, _ = alice.post("/api/upload/photo", {
            "data": "data:image/png;base64,bm90LWEtcG5n",
            "name": "bad",
        })
        self.assertEqual(status, 415, body)

    def test_06_palette_validation(self):
        user = Client(self.base)
        user.post("/api/register", {"username": "palette", "displayName": "Palette", "password": "testpassword"})
        for style in ["bell", "knot", "fan", "ball"]:
            status, body, _ = user.put("/api/tree", {"tree": {
                "ornamentStyle": style, "ornamentCount": 1000, "ballColor": "invalid"
            }})
            self.assertEqual(status, 200)
            self.assertEqual(body["tree"]["ornamentStyle"], style)
            self.assertEqual(body["tree"]["ornamentCount"], 90)
            self.assertEqual(body["tree"]["ballColor"], "#df2445")
        for invalid in [None, ["#ffffff"], ["red", "#ff00ff"], [[], "invalid"]]:
            status, body, _ = user.put("/api/tree", {"tree": {"particleColors": invalid}})
            self.assertEqual(status, 200)
            self.assertIsNone(body["tree"]["particleColors"])

    def test_06_mixed_ornaments(self):
        user = Client(self.base)
        user.post("/api/register", {"username": "layers", "displayName": "Layers", "password": "testpassword"})
        manual = {"type": "bauble", "style": "ball", "color": "#0011ff", "u": .3, "v": .5}
        for layers, expected in [
            ({"ice": 14, "classic": 17, "ball": 8}, {"ice": 14, "classic": 17, "ball": 8}),
            ({"ice": 85, "fan": 20, "bad": 9, "ball": -1}, {"ice": 85, "fan": 5}),
            ({}, {}),
        ]:
            status, _, _ = user.put("/api/tree", {"tree": {
                "ornamentLayers": layers, "ornaments": [manual]
            }})
            self.assertEqual(status, 200)
            tree = Client(self.base).get("/api/users/layers")[1]["tree"]
            self.assertEqual(tree["ornamentLayers"], expected)
            self.assertEqual(tree["ornamentCount"], sum(expected.values()))
            self.assertEqual(tree["ornaments"][0]["color"], "#0011ff")
        _, body, _ = user.put("/api/tree", {"tree": {"ornamentStyle": "ice", "ornamentCount": 17}})
        self.assertEqual(body["tree"]["ornamentLayers"], {"ice": 9, "brocade": 8})

    def test_07_unauthorized_tree_write(self):
        guest = Client(self.base)
        status, body, _ = guest.put("/api/tree", {"tree": {"theme": "candy"}})
        self.assertEqual(status, 401, body)

        # GET /u/name is the SPA route; it must return the one HTML file.
        status, body, _ = guest.get("/u/alice")
        self.assertEqual(status, 200)
        self.assertIn("<!DOCTYPE html>", body.decode("utf-8"))


class ChristmasTest(unittest.TestCase):
    def test_midnight(self):
        import threading
        from unittest.mock import patch
        sys.path.insert(0, str(ROOT))
        import server
        sys.path.pop(0)

        with tempfile.TemporaryDirectory() as tmp, patch.multiple(
            server, DATA_DIR=Path(tmp), DB_PATH=Path(tmp)/"test.db",
            UPLOAD_DIR=Path(tmp)/"uploads"
        ), patch.object(server, "time") as clock:
            server.init_storage()
            httpd = server.ThreadingHTTPServer(("127.0.0.1", 0), server.NoelHandler)
            threading.Thread(target=httpd.serve_forever, daemon=True).start()
            try:
                clock.time.return_value = server.CHRISTMAS - 1
                base = f"http://127.0.0.1:{httpd.server_port}"
                owner, sender = Client(base), Client(base)
                for client, name in [(owner, "owner"), (sender, "sender")]:
                    status, _, _ = client.post("/api/register", {
                        "username": name, "displayName": name, "password": "testpassword"
                    })
                    self.assertEqual(status, 201)
                path = "/api/users/owner/blessings"
                wish = {"text": "圣诞快乐", "sealUntilChristmas": True}
                self.assertEqual(sender.post(path, wish)[0], 201)
                for count in (0, 1):
                    clock.time.return_value = server.CHRISTMAS - 1 + count
                    profile = owner.get("/api/users/owner")[1]
                    self.assertEqual(len(profile["blessings"]), count)
                    self.assertEqual(profile["stats"]["blessingCount"], count)
                    self.assertEqual(len(owner.get("/api/feed")[1]["blessings"]), count)
                    users = owner.get("/api/users")[1]["users"]
                    self.assertEqual(sum(u["blessingCount"] for u in users), count)
                self.assertEqual(sender.post(path, wish)[0], 400)
            finally:
                httpd.shutdown()
                httpd.server_close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
