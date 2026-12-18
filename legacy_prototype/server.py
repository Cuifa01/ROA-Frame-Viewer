import json
import mimetypes
import os
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

VIEWER_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, VIEWER_DIR)
import parser as roa_parser  # noqa: E402

PORT = int(os.environ.get("ROA_VIEWER_PORT", "8765"))
CATALOG_CACHE = None


def get_catalog(force_reload=False):
    global CATALOG_CACHE
    if CATALOG_CACHE is None or force_reload:
        CATALOG_CACHE, _ = roa_parser.write_static_catalog()
    return CATALOG_CACHE


def resolve_mod_file(mod_id: str, rel_path: str):
    scan_root = os.path.realpath(roa_parser.ACTIVE_SCAN_DIR)
    if os.path.basename(scan_root) == mod_id and os.path.isfile(os.path.join(scan_root, "config.ini")):
        base_real = scan_root
    else:
        base_real = os.path.realpath(os.path.join(scan_root, mod_id))
    if not (base_real == scan_root or base_real.startswith(scan_root + os.sep)):
        return None
    full = os.path.realpath(os.path.join(base_real, rel_path.replace("/", os.sep)))
    if not (full == base_real or full.startswith(base_real + os.sep)):
        return None
    if os.path.isfile(full):
        return full
    return None


class ViewerHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def _send_bytes(self, code: int, content_type: str, data: bytes):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if path in ("/", "/index.html"):
            with open(os.path.join(VIEWER_DIR, "index.html"), "rb") as f:
                self._send_bytes(200, "text/html; charset=utf-8", f.read())
            return

        if path == "/catalog_data.js":
            js_path = os.path.join(VIEWER_DIR, "catalog_data.js")
            if not os.path.isfile(js_path):
                get_catalog(force_reload=True)
            with open(js_path, "rb") as f:
                self._send_bytes(200, "application/javascript; charset=utf-8", f.read())
            return

        if path == "/api/catalog":
            force = qs.get("reload", ["0"])[0] == "1"
            data = json.dumps(get_catalog(force_reload=force), ensure_ascii=False).encode("utf-8")
            self._send_bytes(200, "application/json; charset=utf-8", data)
            return

        if path.startswith("/atlas/"):
            fname = os.path.basename(urllib.parse.unquote(path[len("/atlas/"):]))
            fp = os.path.join(roa_parser.ATLAS_CACHE_DIR, fname)
            if os.path.isfile(fp):
                with open(fp, "rb") as f:
                    self._send_bytes(200, "image/png", f.read())
                return
            self._send_bytes(404, "text/plain; charset=utf-8", b"Atlas not found")
            return

        if path.startswith("/img/"):
            rest = urllib.parse.unquote(path[len("/img/"):])
            parts = rest.split("/", 1)
            if len(parts) == 2:
                fp = resolve_mod_file(parts[0], parts[1])
                if fp:
                    ctype = mimetypes.guess_type(fp)[0] or "application/octet-stream"
                    with open(fp, "rb") as f:
                        self._send_bytes(200, ctype, f.read())
                    return
            self._send_bytes(404, "text/plain; charset=utf-8", b"Image not found")
            return

        self._send_bytes(404, "text/plain; charset=utf-8", b"Not found")


def main():
    cat = get_catalog(force_reload=True)
    print(f"[ROA FrameViewer] Loaded {len(cat['mods'])} character packs.")
    print(f"[ROA FrameViewer] Serving at http://127.0.0.1:{PORT}")
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), ViewerHandler)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
