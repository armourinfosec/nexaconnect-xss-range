"""Tests for the ./nexaconnect launcher's address switch (`up [address]`).

The launcher runs for real, with a fake `docker` (and `curl`) first on PATH that records every call and the
BIND_ADDRESS it was given, so nothing is built or started. The compose tests use the real `docker compose config`.
Run with: python3 -m unittest discover -s tests (./nexaconnect test runs it first).
"""
import hashlib
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
LAUNCHER = APP / "nexaconnect"
NOT_ON_THIS_MACHINE = "203.0.113.7"  # TEST-NET-3, never assigned to a local interface
BAD_ADDRESSES = ["0.0.0.0", "999.1.1.1", "example.com", NOT_ON_THIS_MACHINE, "192.168.1", "localhost.example"]

FAKE_DOCKER = """#!/usr/bin/env bash
echo "BIND_ADDRESS=${BIND_ADDRESS-<unset>} ARGS=$*" >> "$FAKE_LOG"
if [ "$1 $2" = "compose port" ]; then
  [ -n "${FAKE_RUNNING:-}" ] || exit 1
  if [ "$4" = 8080 ]; then echo "$FAKE_RUNNING:8280"; else echo "$FAKE_RUNNING:8290"; fi
fi
exit 0
"""


def local_lan_address():
    """A non-loopback IPv4 address of this machine, or None."""
    try:
        out = subprocess.run(["ip", "-4", "-o", "addr", "show"], capture_output=True, text=True, check=True).stdout
    except (OSError, subprocess.CalledProcessError):
        return None
    for line in out.splitlines():
        addr = line.split()[3].split("/")[0]
        if not addr.startswith("127."):
            return addr
    return None


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest() if Path(path).exists() else None


class LauncherAddressTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="nexaconnect-launcher-test-"))
        self.bin = self.tmp / "bin"
        self.bin.mkdir()
        self.log = self.tmp / "docker.log"
        (self.bin / "docker").write_text(FAKE_DOCKER)
        (self.bin / "curl").write_text("#!/usr/bin/env bash\nexit 0\n")
        for tool in ("docker", "curl"):
            (self.bin / tool).chmod(0o755)
        # A private copy of the launcher, so its .env handling never touches the real one.
        self.lab = self.tmp / "lab"
        self.lab.mkdir()
        shutil.copy2(LAUNCHER, self.lab / "nexaconnect")
        shutil.copy2(APP / ".env.example", self.lab / ".env.example")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_launcher(self, *args, where=None, running=None, extra_env=None):
        env = {**os.environ, "PATH": f"{self.bin}:{os.environ['PATH']}", "FAKE_LOG": str(self.log)}
        env.pop("BIND_ADDRESS", None)
        if running:
            env["FAKE_RUNNING"] = running
        env.update(extra_env or {})
        launcher = (where or self.lab) / "nexaconnect"
        return subprocess.run([str(launcher), *args], cwd=where or self.lab, env=env, capture_output=True, text=True, timeout=60)

    def docker_calls(self):
        return self.log.read_text().splitlines() if self.log.exists() else []

    def compose_up_bind(self):
        ups = [c for c in self.docker_calls() if "ARGS=compose up -d --build" in c]
        self.assertEqual(len(ups), 1, self.docker_calls())
        return ups[0].split()[0].split("=", 1)[1]

    def test_bad_addresses_are_refused_before_anything_starts(self):
        for addr in BAD_ADDRESSES:
            with self.subTest(addr=addr):
                result = self.run_launcher("up", addr)
                self.assertEqual(result.returncode, 2, result.stderr)
                lines = [l for l in result.stderr.splitlines() if l.strip()]
                self.assertEqual(len(lines), 1, result.stderr)
                self.assertIn("Refusing", lines[0])
                self.assertEqual(self.docker_calls(), [], "docker must not be called for a refused address")
                self.assertFalse((self.lab / ".env").exists(), ".env must not be created for a refused address")

    def test_real_env_is_unchanged_after_refused_addresses(self):
        before = sha256(APP / ".env")
        for addr in BAD_ADDRESSES:
            with self.subTest(addr=addr):
                result = self.run_launcher("up", addr, where=APP)
                self.assertEqual(result.returncode, 2, result.stderr)
        self.assertEqual(self.docker_calls(), [])
        self.assertEqual(sha256(APP / ".env"), before)

    def test_more_than_one_address_is_refused(self):
        result = self.run_launcher("up", "127.0.0.1", "127.0.0.1")
        self.assertEqual(result.returncode, 2)
        self.assertEqual(self.docker_calls(), [])

    def test_no_address_binds_loopback_even_if_set_elsewhere(self):
        # BIND_ADDRESS in the caller's environment and in .env must not move a plain `up` off loopback.
        (self.lab / ".env").write_text((APP / ".env.example").read_text().replace("BIND_ADDRESS=127.0.0.1", "BIND_ADDRESS=10.9.9.9"))
        before = sha256(self.lab / ".env")
        result = self.run_launcher("up", running="127.0.0.1", extra_env={"BIND_ADDRESS": "10.9.9.9"})
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.compose_up_bind(), "127.0.0.1")
        self.assertIn("http://localhost:8280", result.stdout)
        self.assertNotIn("WARNING", result.stderr)
        self.assertEqual(sha256(self.lab / ".env"), before)

    def test_loopback_aliases(self):
        for addr in ("127.0.0.1", "localhost"):
            with self.subTest(addr=addr):
                self.log.unlink(missing_ok=True)
                result = self.run_launcher("up", addr, running="127.0.0.1")
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(self.compose_up_bind(), "127.0.0.1")

    def test_lan_address_is_used_for_this_run_only(self):
        lan = local_lan_address()
        if not lan:
            self.skipTest("this machine has no non-loopback IPv4 address")
        result = self.run_launcher("up")  # creates .env from .env.example
        self.assertEqual(result.returncode, 0, result.stderr)
        env_before = sha256(self.lab / ".env")
        self.log.unlink()
        result = self.run_launcher("up", lan, running=lan)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.compose_up_bind(), lan)
        self.assertIn(f"http://{lan}:8280", result.stdout)
        self.assertIn(f"http://{lan}:8290", result.stdout)
        self.assertIn("trusted, isolated lab network", result.stderr)
        self.assertEqual(sha256(self.lab / ".env"), env_before, "the address must never be written to .env")
        self.assertIn("BIND_ADDRESS=127.0.0.1", (self.lab / ".env").read_text())

    def test_status_and_reset_use_the_running_address(self):
        result = self.run_launcher("status", running="192.0.2.10")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("http://192.0.2.10:8280", result.stdout)
        self.assertIn("http://192.0.2.10:8290", result.stdout)
        self.log.unlink()
        result = self.run_launcher("reset", "reflected-search", running="192.0.2.10", extra_env={"BIND_ADDRESS": "127.0.0.1"})
        self.assertEqual(result.returncode, 0, result.stderr)
        execs = [c for c in self.docker_calls() if "ARGS=compose exec" in c]
        self.assertEqual(len(execs), 1, self.docker_calls())
        self.assertTrue(execs[0].startswith("BIND_ADDRESS=192.0.2.10 "), execs[0])

    def test_status_when_not_running(self):
        result = self.run_launcher("status")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("not running", result.stdout)

    def test_help_shows_the_address_argument(self):
        result = self.run_launcher("help")
        self.assertIn("up [address]", result.stdout)
        self.assertNotIn("set -euo", result.stdout)


@unittest.skipUnless(shutil.which("docker"), "docker is not installed")
class ComposeBindingTests(unittest.TestCase):
    """The real compose file: loopback by default, and the bound address everywhere it matters."""

    def config(self, bind=None):
        env = dict(os.environ)
        env.pop("BIND_ADDRESS", None)
        if bind:
            env["BIND_ADDRESS"] = bind
        out = subprocess.run(["docker", "compose", "config", "--format", "json"], cwd=APP, env=env,
                             capture_output=True, text=True, check=True, timeout=60).stdout
        return json.loads(out)["services"]

    def test_default_publishes_only_on_loopback(self):
        services = self.config()
        published = [(name, p["host_ip"]) for name, svc in services.items() for p in svc.get("ports", [])]
        self.assertEqual(sorted(published), [("gateway", "127.0.0.1"), ("gateway", "127.0.0.1")])

    def test_bound_address_reaches_ports_validator_and_dashboard(self):
        services = self.config("192.0.2.10")
        self.assertEqual([p["host_ip"] for p in services["gateway"]["ports"]], ["192.0.2.10", "192.0.2.10"])
        self.assertIn("http://192.0.2.10:8280", services["validator"]["environment"]["PUBLIC_APP_ORIGINS"].split(","))
        self.assertIn("http://192.0.2.10:8290", services["dashboard"]["environment"]["DASHBOARD_ORIGINS"].split(","))
        # Loopback origins keep working for the default setup.
        self.assertIn("http://localhost:8280", services["validator"]["environment"]["PUBLIC_APP_ORIGINS"].split(","))


if __name__ == "__main__":
    unittest.main()
