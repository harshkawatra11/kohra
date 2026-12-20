"""Runs the same handler on http://localhost:8080 without AWS."""
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

sys.path.insert(0, str(Path(__file__).parent / "src"))
import app  # noqa: E402


class H(BaseHTTPRequestHandler):
    def run(self):
        u = urlsplit(self.path)
        n = int(self.headers.get("content-length") or 0)
        r = app.handler({"requestContext": {"http": {"method": self.command}}, "rawPath": u.path,
                         "queryStringParameters": dict(parse_qsl(u.query)), "body": self.rfile.read(n).decode() if n else None})
        out = r["body"].encode()
        self.send_response(r["statusCode"])
        for k, v in r["headers"].items():
            self.send_header(k, v)
        self.send_header("content-length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    do_GET = do_POST = run


if __name__ == "__main__":
    print("http://localhost:8080")
    ThreadingHTTPServer(("127.0.0.1", 8080), H).serve_forever()
