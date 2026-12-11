from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import http.client


class Proxy(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.end_headers()

    def cors(self):
        self.send_header("Access-Control-Allow-Origin", "http://127.0.0.1:4175")
        self.send_header(
            "Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS,HEAD"
        )
        self.send_header(
            "Access-Control-Allow-Headers",
            self.headers.get("Access-Control-Request-Headers", "*"),
        )
        self.send_header("Access-Control-Expose-Headers", "Content-Range")

    def proxy(self):
        verify = self.path.partition("?")[0] == "/verify"
        if not verify and not self.path.startswith(("/auth/v1/", "/rest/v1/")):
            self.send_error(404)
            return
        kind = "auth" if verify or self.path.startswith("/auth/v1/") else "rest"
        conn = http.client.HTTPConnection(
            "127.0.0.1", 19999 if kind == "auth" else 13000, timeout=10
        )
        path = self.path if verify else self.path[len("/" + kind + "/v1") :]
        conn.request(
            self.command,
            path,
            body=self.rfile.read(int(self.headers.get("Content-Length", 0))) or None,
            headers={
                k: v
                for k, v in self.headers.items()
                if k.lower() not in ["host", "connection", "accept-encoding"]
            },
        )
        resp = conn.getresponse()
        data = resp.read()
        self.send_response(resp.status)
        self.cors()
        for k, v in resp.getheaders():
            if k.lower() not in [
                "transfer-encoding",
                "connection",
                "content-length",
                "access-control-allow-origin",
            ]:
                self.send_header(k, v)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
        conn.close()

    do_GET = do_POST = do_PATCH = do_DELETE = do_HEAD = proxy


ThreadingHTTPServer(("127.0.0.1", 15431), Proxy).serve_forever()
