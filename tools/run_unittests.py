#!/usr/bin/env python3
"""Run the launcher's unittest suite (tests/test_*.py) and record its counts as JSON for the test summary.

    python3 tools/run_unittests.py reports/launcher-results.json

Output is the usual unittest text; the JSON holds run, failures, errors, skipped, expected_failures,
unexpected_successes and the test modules that contributed tests. Exit code 0 only when the run was successful.
"""
import json
import sys
import unittest
from pathlib import Path

APP = Path(__file__).resolve().parent.parent


def main(argv):
    if len(argv) != 2:
        print("usage: run_unittests.py <results.json>", file=sys.stderr)
        return 2
    out = Path(argv[1])
    out.parent.mkdir(parents=True, exist_ok=True)
    suite = unittest.defaultTestLoader.discover(str(APP / "tests"), pattern="test_*.py", top_level_dir=str(APP / "tests"))

    modules = set()

    def collect(item):
        if isinstance(item, unittest.TestSuite):
            for child in item:
                collect(child)
        else:
            modules.add(type(item).__module__)

    collect(suite)
    result = unittest.TextTestRunner(stream=sys.stdout, verbosity=1).run(suite)
    out.write_text(json.dumps({
        "run": result.testsRun,
        "failures": len(result.failures),
        "errors": len(result.errors),
        "skipped": len(result.skipped),
        "expected_failures": len(result.expectedFailures),
        "unexpected_successes": len(result.unexpectedSuccesses),
        "modules": sorted(modules),
    }, indent=2))
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
