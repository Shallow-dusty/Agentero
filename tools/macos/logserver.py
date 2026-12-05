import http.server, json, os, sys, time
D = "/Users/devin/ime/final/logs"
state = {"name": "scratch"}
class H(http.server.BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()
    def do_GET(self):
        if self.path.startswith("/scenario?name="):
            state["name"] = self.path.split("=", 1)[1]
        self.send_response(200); self._cors(); self.end_headers()
        self.wfile.write(state["name"].encode())
    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(n).decode()
        with open(os.path.join(D, state["name"] + ".jsonl"), "a") as f:
            f.write(body.strip() + "\n")
        self.send_response(204); self._cors(); self.end_headers()
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(("127.0.0.1", 8765), H).serve_forever()
