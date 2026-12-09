"""Actual corpus and socket-level regression, without mocked providers."""
import json
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread, Lock
import time
import unittest
from check_sections_recovery_gate import validate_recovery
from sections_feed_transport import fetch_unique_feeds
from sections_lane_reconcile import reconcile_lanes

class SectionsRoiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = Path("public/newsdata/sections_latest.json").read_bytes()
        cls.snapshot = json.loads(cls.raw)
        cls.now = cls.snapshot["fetchedAt"]

    def test_world_failure_does_not_stop_top(self):
        current = {k: list(v) for k,v in self.snapshot["sections"].items()}
        current["world"] = []
        self.assertTrue(any("World insufficient" in x for x in validate_recovery(dict(self.snapshot, sections=current), self.now)))
        rows, meta, accepted = reconcile_lanes(current, self.snapshot, self.now)
        self.assertGreater(accepted, 0)
        self.assertTrue(rows["topStories"])
        self.assertEqual(meta["topStories"]["status"], "fresh")
        self.assertEqual(meta["world"]["status"], "retained")

    def test_total_outage_cannot_claim_freshness(self):
        current = {k: [] for k in self.snapshot["sections"]}
        _, meta, accepted = reconcile_lanes(current, self.snapshot, self.now)
        self.assertEqual(accepted, 0)
        self.assertTrue(all(m["status"] != "fresh" for m in meta.values()))

    def test_retained_clock_not_advanced(self):
        current = {k: [] for k in self.snapshot["sections"]}
        _, meta, _ = reconcile_lanes(current, self.snapshot, self.now + 60000)
        self.assertEqual(meta["world"]["fetchedAt"], self.now)
        self.assertEqual(meta["world"]["status"], "retained")

    def test_expired_prior_lane_not_promoted(self):
        current = {k: [] for k in self.snapshot["sections"]}
        rows, meta, accepted = reconcile_lanes(current, self.snapshot, self.now + 13*3600000)
        self.assertEqual(accepted, 0)
        self.assertFalse(any(rows.values()))
        self.assertTrue(all(m["fetchedAt"] == 0 for m in meta.values()))

    def test_actual_http_parallelism_dedup_and_failure(self):
        counts, lock, payload = Counter(), Lock(), self.raw
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                with lock:
                    counts[self.path] += 1
                time.sleep(0.2)
                self.send_response(503 if self.path == "/failed" else 200)
                self.end_headers()
                if self.path != "/failed":
                    self.wfile.write(payload)
            def log_message(self, *args):
                pass
        class Server(ThreadingHTTPServer):
            request_queue_size = 32
        server = Server(("127.0.0.1", 0), Handler)
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        base = "http://127.0.0.1:%d" % server.server_address[1]
        feeds = {"topStories": [(base+"/%d"%i, "publisher", "group") for i in range(8)],
                 "world": [(base+"/0", "publisher", "group"), (base+"/failed", "publisher", "group")]}
        try:
            start = time.monotonic()
            serial = fetch_unique_feeds(feeds, workers=1, timeout=5)
            serial_s = time.monotonic()-start
            counts.clear()
            start = time.monotonic()
            parallel = fetch_unique_feeds(feeds, workers=8, timeout=5)
            parallel_s = time.monotonic()-start
            print("actual HTTP: serial %.3fs parallel %.3fs speedup %.2fx" % (serial_s, parallel_s, serial_s/parallel_s))
            self.assertEqual(len(parallel), 9)
            self.assertEqual(sum(counts.values()), 9)
            self.assertEqual(counts["/0"], 1)
            self.assertEqual(serial[base+"/0"][0], parallel[base+"/0"][0])
            self.assertEqual(parallel[base+"/0"][0], payload)
            self.assertIsNotNone(parallel[base+"/failed"][1])
            self.assertGreater(serial_s/parallel_s, 3)
        finally:
            server.shutdown()
            server.server_close()
            thread.join()

if __name__ == "__main__":
    unittest.main()
