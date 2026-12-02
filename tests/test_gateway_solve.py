"""The gateway's solve-notification rules (templates/solve-notification.md, "Gateway"), on the real nginx.conf.

The lab's nginx image runs services/gateway/nginx.conf unchanged on a throwaway internal Docker network, where a
small stand-in answers as both `nexaconnect` and `dashboard`. That way responses the target app never sends (an
HTML page sent as a download) can be checked too:

- HTML pages get the script tag right before </body>; an HTML download (Content-Disposition: attachment), JSON
  and other responses pass unchanged, and the page's own Content-Security-Policy is untouched;
- /__solve/... reaches the academy with its path, query, Host and X-Forwarded-* as sent (proxy_pass host and
  port only, inherited headers repeated);
- one client can hold at most 20 event streams; the 21st is refused with 503.
"""
import json
import shutil
import subprocess
import time
import unittest
import uuid
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
NGINX_CONF = APP / "services" / "gateway" / "nginx.conf"
TAG = '<script src="/__solve/notify.js" data-surface="app" defer></script>'

# The stand-in for the app (port 3000) and the academy (port 4000).
STUB = r"""
const http = require('http');
const pages = {
  '/page': ['text/html; charset=utf-8', null, '<!doctype html><html><body><p>Page</p></body></html>'],
  '/download': ['text/html; charset=utf-8', 'attachment; filename="report.html"', '<html><body>Report</body></html>'],
  '/inline': ['text/html; charset=utf-8', 'inline; filename="note.html"', '<html><body>Note</body></html>'],
  '/json': ['application/json', null, '{"html":"<p></body>"}'],
  '/script.js': ['text/javascript', null, 'document.body.append("</body>");']
};
function serve(port) {
  http.createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (port === 4000 && path === '/__solve/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(': open\n\n');
      return;   // held open, like the real stream
    }
    if (port === 4000) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ url: req.url, host: req.headers.host, xff: req.headers['x-forwarded-for'] || null,
        proto: req.headers['x-forwarded-proto'] || null, connection: req.headers.connection || null }));
    }
    const page = pages[path];
    if (!page) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('no'); }
    const headers = { 'Content-Type': page[0], 'Content-Security-Policy': "default-src 'self'; script-src 'self'",
      'X-Accept-Encoding-Seen': req.headers['accept-encoding'] || '' };
    if (page[1]) headers['Content-Disposition'] = page[1];
    res.writeHead(200, headers);
    res.end(page[2]);
  }).listen(port, '0.0.0.0');
}
serve(3000);
serve(4000);
"""

# Runs inside the stand-in's container: requests through the gateway, printed as JSON.
CLIENT = r"""
const http = require('http');
const [port, path, host] = process.argv.slice(1);
const req = http.get({ host: 'gateway', port: Number(port), path, headers: { Host: host, 'Accept-Encoding': 'gzip, br' } }, (res) => {
  const chunks = [];
  res.on('data', (c) => chunks.push(c));
  res.on('end', () => console.log(JSON.stringify({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') })));
});
req.on('error', (e) => console.log(JSON.stringify({ error: e.message })));
"""

# Opens `count` event streams through the gateway at once and prints their statuses in opening order.
STREAMS = r"""
const http = require('http');
const count = Number(process.argv[1]);
const statuses = [];
let i = 0;
function next() {
  if (i === count) { console.log(JSON.stringify(statuses)); process.exit(0); }
  i += 1;
  http.get({ host: 'gateway', port: 8080, path: '/__solve/events' }, (res) => {
    statuses.push(res.statusCode);
    if (res.statusCode !== 200) res.resume();
    setTimeout(next, 50);   // keep this one open, then open the next
  }).on('error', (e) => { statuses.push(e.message); next(); });
}
next();
setTimeout(() => { console.log(JSON.stringify(statuses)); process.exit(1); }, 20000);
"""


def docker(*args, check=True, timeout=180):
    return subprocess.run(["docker", *args], capture_output=True, text=True, check=check, timeout=timeout)


def compose_images():
    out = subprocess.run(["docker", "compose", "config", "--format", "json"], cwd=APP, capture_output=True, text=True,
                         check=True, timeout=60).stdout
    services = json.loads(out)["services"]
    return services["gateway"]["image"], services["dashboard"]["image"]


@unittest.skipUnless(shutil.which("docker"), "docker is not installed")
class GatewaySolveTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.gateway_image, node_image = compose_images()
        if docker("image", "inspect", node_image, check=False).returncode != 0:
            subprocess.run(["docker", "compose", "build", "dashboard"], cwd=APP, check=True, timeout=1800)
        suffix = uuid.uuid4().hex[:10]
        cls.network = f"nexaconnect-gwtest-{suffix}"
        cls.stub = f"nexaconnect-gwtest-stub-{suffix}"
        cls.gateway = f"nexaconnect-gwtest-gateway-{suffix}"
        docker("network", "create", "--internal", cls.network)
        try:
            docker("run", "-d", "--rm", "--name", cls.stub, "--network", cls.network, "--network-alias", "nexaconnect",
                   "--network-alias", "dashboard", "--read-only", "--cap-drop", "ALL", "--entrypoint", "node",
                   node_image, "-e", STUB)
            docker("run", "-d", "--rm", "--name", cls.gateway, "--network", cls.network, "--network-alias", "gateway",
                   "--read-only", "--tmpfs", "/tmp", "--tmpfs", "/var/cache/nginx", "--cap-drop", "ALL",
                   "--cap-add", "CHOWN", "--cap-add", "SETGID", "--cap-add", "SETUID",
                   "-v", f"{NGINX_CONF}:/etc/nginx/nginx.conf:ro", cls.gateway_image)
            for _ in range(60):
                if cls.get(8080, "/page").get("status") == 200:
                    break
                time.sleep(0.5)
            else:
                raise RuntimeError(f"gateway did not answer: {docker('logs', cls.gateway, check=False).stderr}")
        except Exception:
            cls.tearDownClass()
            raise

    @classmethod
    def tearDownClass(cls):
        docker("rm", "-f", cls.stub, cls.gateway, check=False)
        docker("network", "rm", cls.network, check=False)

    @classmethod
    def get(cls, port, path, host="127.0.0.1:8280"):
        result = docker("exec", cls.stub, "node", "-e", CLIENT, str(port), path, host, check=False, timeout=60)
        try:
            return json.loads(result.stdout.strip().splitlines()[-1])
        except (IndexError, ValueError):
            return {"error": result.stderr or result.stdout}

    def test_html_pages_get_the_tag_and_keep_their_headers(self):
        for path, body in (("/page", "<!doctype html><html><body><p>Page</p></body></html>"),
                           ("/inline", "<html><body>Note</body></html>")):
            with self.subTest(path=path):
                reply = self.get(8080, path)
                self.assertEqual(reply["status"], 200, reply)
                self.assertEqual(reply["body"], body.replace("</body>", TAG + "</body>", 1))
                self.assertEqual(reply["headers"]["content-security-policy"], "default-src 'self'; script-src 'self'")
                self.assertNotIn("content-encoding", reply["headers"])
                self.assertEqual(reply["headers"].get("x-accept-encoding-seen", ""), "", "sub_filter needs uncompressed HTML")

    def test_downloads_json_and_scripts_pass_unchanged(self):
        for path, body in (("/download", "<html><body>Report</body></html>"), ("/json", '{"html":"<p></body>"}'),
                           ("/script.js", 'document.body.append("</body>");')):
            with self.subTest(path=path):
                reply = self.get(8080, path)
                self.assertEqual(reply["status"], 200, reply)
                self.assertEqual(reply["body"], body)

    def test_solve_paths_reach_the_academy_as_sent(self):
        for port, path, host in ((8080, "/__solve/notify.js?v=1", "127.0.0.1:8280"),
                                 (8080, "/__solve/settings", "192.168.1.7:8280"),
                                 (8090, "/__solve/notify-worker.js", "localhost:8290"),
                                 (8090, "/labs/reflected-search", "127.0.0.1:8290")):
            with self.subTest(port=port, path=path):
                reply = self.get(port, path, host)
                self.assertEqual(reply["status"], 200, reply)
                seen = json.loads(reply["body"])
                self.assertEqual(seen["url"], path, "proxy_pass must pass the path through as is")
                self.assertEqual(seen["host"], host, "academy_url follows the address the learner used")
                self.assertTrue(seen["xff"], "X-Forwarded-For is repeated in the location")
                self.assertEqual(seen["proto"], "http")
        self.assertEqual(self.get(8080, "/__solve/settings")["headers"].get("content-type"), "application/json")

    def test_one_client_holds_at_most_twenty_streams(self):
        result = docker("exec", self.stub, "node", "-e", STREAMS, "21", check=False, timeout=60)
        statuses = json.loads(result.stdout.strip().splitlines()[-1])
        self.assertEqual(statuses[:20], [200] * 20, statuses)
        self.assertEqual(statuses[20], 503, statuses)
        # With those closed again (the script exited), a new stream is allowed.
        time.sleep(1)
        again = docker("exec", self.stub, "node", "-e", STREAMS, "1", check=False, timeout=60)
        self.assertEqual(json.loads(again.stdout.strip().splitlines()[-1]), [200])


if __name__ == "__main__":
    unittest.main()
