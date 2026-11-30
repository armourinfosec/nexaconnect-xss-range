#!/usr/bin/env python3
"""NexaConnect XSS Range launcher.

    python3 main.py                       start the Docker environment and open the dashboard
    python3 main.py --screenshot out.png  run the lab locally and save a picture of the dashboard
    python3 main.py --self-test out.json  run the lab locally, browse, solve a lab and check the UI

The application is intentionally vulnerable. It only listens on 127.0.0.1.
"""
import argparse
import os
import shutil
import subprocess
import sys
import webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))


def dashboard_port() -> str:
    """DASHBOARD_PORT from the environment or .env (default 8290)."""
    port = os.environ.get("DASHBOARD_PORT", "")
    env_file = os.path.join(HERE, ".env")
    if not port and os.path.isfile(env_file):
        with open(env_file, encoding="utf-8") as fh:
            for line in fh:
                if line.strip().startswith("DASHBOARD_PORT="):
                    port = line.split("=", 1)[1].strip()
    return port or "8290"


def ensure_local_build() -> int:
    """Install Node dependencies and build the client bundles on first use."""
    npm = shutil.which("npm")
    for service in ("app", "dashboard", "validator"):
        folder = os.path.join(HERE, "services", service)
        if not os.path.isdir(os.path.join(folder, "node_modules")):
            if not npm:
                print("npm is required to prepare the local lab services.", file=sys.stderr)
                return 2
            code = subprocess.call([npm, "ci", "--no-audit", "--no-fund"], cwd=folder)
            if code:
                return code
    if not os.path.isdir(os.path.join(HERE, "services", "app", "dist", "assets")):
        return subprocess.call([shutil.which("node") or "node", "scripts/build-client.mjs"], cwd=os.path.join(HERE, "services", "app"))
    return 0


def run_harness(mode: str, target: str) -> int:
    node = shutil.which("node")
    if not node:
        print("Node.js 24+ is required for --screenshot/--self-test.", file=sys.stderr)
        return 2
    code = ensure_local_build()
    if code:
        return code
    return subprocess.call([node, os.path.join(HERE, "tools", "harness.mjs"), mode, os.path.abspath(target)], cwd=HERE)


def main() -> int:
    parser = argparse.ArgumentParser(description="NexaConnect XSS training lab")
    parser.add_argument("--screenshot", metavar="FILE.png", help="save a picture of the training dashboard and exit")
    parser.add_argument("--self-test", metavar="FILE.json", help="run the automated self-test and exit")
    args = parser.parse_args()

    if args.screenshot:
        return run_harness("screenshot", args.screenshot)
    if args.self_test:
        return run_harness("self-test", args.self_test)

    code = subprocess.call([os.path.join(HERE, "nexaconnect"), "up"], cwd=HERE)
    if code == 0:
        webbrowser.open(f"http://localhost:{dashboard_port()}")
        print("Stop and remove the environment with: ./nexaconnect down")
    return code


if __name__ == "__main__":
    sys.exit(main())
