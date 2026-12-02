"""The solve-notification switch and files kept by the academy (templates/solve-notification.md).

Runs the real dashboard image in throwaway containers with no network and their own volume, so the running
range and its progress are never touched: the switch starts On, a JSON POST changes it, a form POST gets 415,
a bad body gets 400, unknown /__solve/ paths get 404, the value survives a restart of the service, and a change
made through one academy process reaches a stream held by another on the same volume. The shared notify.js,
notify-worker.js and notify.css are served byte for byte, cached for an hour, with no cookie and no CORS headers.
"""
import hashlib
import json
import shutil
import subprocess
import time
import unittest
import uuid
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
SOLVE_DIR = APP / "services" / "dashboard" / "solve"
# sha256 of templates/solve-notification/notify.js, notify-worker.js and notify.css, which are copied unchanged.
SHARED_SHA256 = {
    "notify.js": "018f1ba786dbdccce6cf6cb3b19c01d88e86242e78377171a55fd3aa28f40353",
    "notify-worker.js": "97b7ce59b12ccea525d2e997b9c9140bde80375817f9ffe52469717a2e057527",
    "notify.css": "30e2dd8e1f4d5ea42e90a3015691dff5fcc66545225e95f551b790e581d9e852",
}

FETCH = """
const [method, path, type, body] = process.argv.slice(1);
const init = { method, headers: type ? { 'Content-Type': type } : {} };
if (body) init.body = body;
fetch('http://127.0.0.1:4000' + path, init).then(async (r) => {
  const bytes = Buffer.from(await r.arrayBuffer());
  console.log(JSON.stringify({ status: r.status, type: r.headers.get('content-type'), cache: r.headers.get('cache-control'),
    cookie: r.headers.get('set-cookie'), cors: [...r.headers.keys()].filter((h) => h.startsWith('access-control-')),
    sha256: require('crypto').createHash('sha256').update(bytes).digest('hex'), text: bytes.toString('utf8').slice(0, 20000) }));
}).catch((e) => { console.log(JSON.stringify({ error: e.message })); });
"""

# Holds /__solve/events open for a few seconds and prints every event it got, one JSON object per line.
LISTEN = """
const ms = Number(process.argv[1]);
const events = [];
fetch('http://127.0.0.1:4000/__solve/events').then(async (r) => {
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  setTimeout(() => { events.forEach((e) => console.log(JSON.stringify(e))); process.exit(0); }, ms);
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    pending += decoder.decode(value, { stream: true });
    let cut;
    while ((cut = pending.indexOf('\\n\\n')) !== -1) {
      const block = pending.slice(0, cut);
      pending = pending.slice(cut + 2);
      const name = /^event: (.*)$/m.exec(block);
      const data = /^data: (.*)$/m.exec(block);
      if (name) events.push({ event: name[1], data: JSON.parse(data[1]) });
    }
  }
}).catch((e) => { console.log(JSON.stringify({ error: e.message })); process.exit(0); });
"""


def docker(*args, check=True, timeout=180):
    return subprocess.run(["docker", *args], capture_output=True, text=True, check=check, timeout=timeout)


def dashboard_image():
    out = subprocess.run(["docker", "compose", "config", "--format", "json"], cwd=APP, capture_output=True, text=True,
                         check=True, timeout=60).stdout
    image = json.loads(out)["services"]["dashboard"]["image"]
    if docker("image", "inspect", image, check=False).returncode != 0:
        subprocess.run(["docker", "compose", "build", "dashboard"], cwd=APP, check=True, timeout=1800)
    return image


@unittest.skipUnless(shutil.which("docker"), "docker is not installed")
class SolveStoreTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.image = dashboard_image()

    def setUp(self):
        self.volume = f"nexaconnect-solve-test-{uuid.uuid4().hex[:10]}"
        self.containers = []
        docker("volume", "create", self.volume)

    def tearDown(self):
        for name in self.containers:
            docker("rm", "-f", name, check=False)
        docker("volume", "rm", "-f", self.volume, check=False)

    def start(self):
        """A dashboard from the lab's image on this test's volume: no network, the lab's container hardening."""
        name = f"nexaconnect-solve-test-{uuid.uuid4().hex[:10]}"
        docker("run", "-d", "--rm", "--name", name, "--network", "none", "--read-only", "--tmpfs", "/tmp",
               "--cap-drop", "ALL", "--security-opt", "no-new-privileges:true", "-v", f"{self.volume}:/data",
               "-e", "DATA_DIR=/data", "-e", "BIND_HOST=127.0.0.1", self.image)
        self.containers.append(name)
        for _ in range(60):
            if self.request(name, "GET", "/healthz").get("status") == 200:
                return name
            time.sleep(0.5)
        self.fail(f"dashboard container {name} did not become healthy: {docker('logs', name, check=False).stdout}")

    def stop(self, name):
        docker("stop", "-t", "2", name, check=False)
        self.containers.remove(name)

    def request(self, name, method, path, content_type="", body=""):
        result = docker("exec", name, "node", "-e", FETCH, method, path, content_type, body, check=False, timeout=60)
        try:
            return json.loads(result.stdout.strip().splitlines()[-1])
        except (IndexError, ValueError):
            return {"error": result.stderr or result.stdout}

    def settings(self, name):
        reply = self.request(name, "GET", "/__solve/settings")
        self.assertEqual(reply.get("status"), 200, reply)
        return json.loads(reply["text"])

    def test_switch_starts_on_changes_by_json_only_and_survives_a_restart(self):
        first = self.start()
        self.assertEqual(self.settings(first), {"in_app": True}, "a fresh range starts with the switch On")

        form = self.request(first, "POST", "/__solve/settings", "application/x-www-form-urlencoded", "in_app=false")
        self.assertEqual(form.get("status"), 415, form)
        self.assertEqual(self.settings(first), {"in_app": True}, "a form POST changes nothing")

        for bad in ('{"in_app": "no"}', '{}', '[]'):
            reply = self.request(first, "POST", "/__solve/settings", "application/json", bad)
            self.assertEqual(reply.get("status"), 400, (bad, reply))

        off = self.request(first, "POST", "/__solve/settings", "application/json", '{"in_app": false}')
        self.assertEqual(off.get("status"), 204, off)
        self.assertEqual(self.settings(first), {"in_app": False})

        self.stop(first)
        second = self.start()
        self.assertEqual(self.settings(second), {"in_app": False}, "the switch survives a restart of the academy")
        on = self.request(second, "POST", "/__solve/settings", "application/json", '{"in_app": true}')
        self.assertEqual(on.get("status"), 204, on)
        self.assertEqual(self.settings(second), {"in_app": True})

    def test_a_switch_change_through_one_process_reaches_a_stream_held_by_another(self):
        first, second = self.start(), self.start()
        listener = subprocess.Popen(["docker", "exec", second, "node", "-e", LISTEN, "6000"],
                                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        try:
            time.sleep(2)
            off = self.request(first, "POST", "/__solve/settings", "application/json", '{"in_app": false}')
            self.assertEqual(off.get("status"), 204, off)
            out, err = listener.communicate(timeout=60)
        finally:
            if listener.poll() is None:
                listener.kill()
        events = [json.loads(line) for line in out.splitlines() if line.strip()]
        self.assertEqual(events[:1], [{"event": "settings", "data": {"in_app": True}}], (out, err))
        self.assertIn({"event": "settings", "data": {"in_app": False}}, events[1:], (out, err))
        self.assertEqual(self.settings(second), {"in_app": False})

    def test_shared_files_are_served_byte_for_byte(self):
        for name, digest in SHARED_SHA256.items():
            with self.subTest(file=name):
                self.assertEqual(hashlib.sha256((SOLVE_DIR / name).read_bytes()).hexdigest(), digest,
                                 f"services/dashboard/solve/{name} must be the shared file, unchanged")
        container = self.start()
        for name, ctype in (("notify.js", "text/javascript"), ("notify-worker.js", "text/javascript"),
                            ("notify.css", "text/css")):
            with self.subTest(served=name):
                reply = self.request(container, "GET", f"/__solve/{name}")
                self.assertEqual(reply.get("status"), 200, reply)
                self.assertTrue(reply["type"].startswith(ctype), reply["type"])
                self.assertEqual(reply["cache"], "max-age=3600")
                self.assertEqual(reply["sha256"], SHARED_SHA256[name])
        # Outside the academy's own rules: no cookie and no CORS headers on any /__solve/ answer.
        for method, path, ctype, body in (("GET", "/__solve/notify.js", "", ""), ("GET", "/__solve/settings", "", ""),
                                          ("POST", "/__solve/settings", "application/json", '{"in_app": true}'),
                                          ("POST", "/__solve/settings", "text/plain", "x"), ("GET", "/__solve/x", "", "")):
            with self.subTest(no_cookie_no_cors=f"{method} {path} {ctype}"):
                reply = self.request(container, method, path, ctype, body)
                self.assertIsNone(reply.get("cookie"), reply)
                self.assertEqual(reply.get("cors"), [], reply)
        for path in ("/__solve/", "/__solve/other", "/__solve/notify.min.js"):
            with self.subTest(path=path):
                self.assertEqual(self.request(container, "GET", path).get("status"), 404)

    def test_lab_pages_load_the_script_with_their_lab(self):
        container = self.start()
        lab = self.request(container, "GET", "/labs/reflected-search")
        self.assertEqual(lab.get("status"), 200, lab)
        self.assertIn('<script src="/__solve/notify.js" data-surface="academy" data-lab="reflected-search" defer></script>',
                      lab["text"])
        home = self.request(container, "GET", "/")
        self.assertNotIn("data-lab=", home["text"])
        self.assertIn('<script src="/__solve/notify.js" data-surface="academy" defer></script>', home["text"])


if __name__ == "__main__":
    unittest.main()
