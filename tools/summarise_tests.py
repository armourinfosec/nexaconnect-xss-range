#!/usr/bin/env python3
"""Summary of `./nexaconnect test`: passed, failed and skipped counts for every suite, and one TOTAL line.

    python3 tools/summarise_tests.py --unittest reports/launcher-results.json --unittest-exit 0 \\
        --playwright reports/results.json --playwright-exit 0 [--full]

The run is green only when nothing failed and nothing was skipped. A suite that crashed, exited non-zero,
ran no tests or whose counts cannot be read counts as failed. Flaky Playwright tests (passed only on a retry)
count as failed. With --full (no filter given to the test command) every test file on disk must have run.
Exit code: 0 green, 1 otherwise.
"""
import argparse
import json
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
UNITTEST_DIR = APP / "tests"
PLAYWRIGHT_DIR = APP / "services" / "validator" / "tests"


class Suite:
    def __init__(self, name):
        self.name = name
        self.passed = 0
        self.failed = 0
        self.skipped = 0
        self.problems = []  # reasons the suite is not green beyond its counts

    def crash(self, reason):
        """The suite's counts are unusable: report it and count one failure."""
        self.problems.append(reason)
        self.failed = max(self.failed, 1)

    @property
    def green(self):
        return self.failed == 0 and self.skipped == 0 and not self.problems and self.passed > 0


def read_json(path):
    try:
        return json.loads(Path(path).read_text())
    except FileNotFoundError:
        raise ValueError(f"no results file at {path}")
    except (OSError, ValueError) as err:
        raise ValueError(f"unreadable results file {path}: {err}")


def unittest_suite(path, exit_code, full):
    suite = Suite("Launcher (unittest)")
    try:
        data = read_json(path)
        run = int(data["run"])
        failures, errors = int(data["failures"]), int(data["errors"])
        skipped = int(data["skipped"])
        expected_failures, unexpected = int(data["expected_failures"]), int(data["unexpected_successes"])
        modules = set(data.get("modules", []))
    except ValueError as err:
        suite.crash(str(err))
        return suite
    except (KeyError, TypeError) as err:
        suite.crash(f"results file {path} is missing a count: {err}")
        return suite
    # An expected failure or an unexpected success is not a clean pass either.
    suite.failed = failures + errors + expected_failures + unexpected
    suite.skipped = skipped
    suite.passed = run - suite.failed - skipped
    if suite.passed < 0:
        suite.crash(f"inconsistent counts in {path}")
    if run == 0:
        suite.crash("no tests ran")
    if exit_code != 0 and suite.failed == 0:
        suite.crash(f"exited with code {exit_code}")
    if full:
        for missing in sorted(f.stem for f in UNITTEST_DIR.glob("test_*.py") if f.stem not in modules):
            suite.crash(f"tests/{missing}.py did not run")
    return suite


def walk_playwright(node, tests, files, file_name=None):
    file_name = node.get("file", file_name)
    for spec in node.get("specs", []):
        for test in spec.get("tests", []):
            tests.append(test.get("status"))
            if file_name:
                files.add(Path(file_name).name)
    for child in node.get("suites", []):
        walk_playwright(child, tests, files, file_name)


def playwright_suite(path, exit_code, full):
    suite = Suite("Playwright (lab network)")
    try:
        data = read_json(path)
        statuses, files = [], set()
        for top in data["suites"]:
            walk_playwright(top, statuses, files)
        stats = data.get("stats", {})
        errors = data.get("errors", [])
    except ValueError as err:
        suite.crash(f"{err} (did the run crash, or was --reporter given? The JSON reporter must stay on)")
        return suite
    except (KeyError, TypeError, AttributeError) as err:
        suite.crash(f"results file {path} has an unexpected shape: {err}")
        return suite
    counts = {status: statuses.count(status) for status in ("expected", "unexpected", "flaky", "skipped")}
    unknown = len(statuses) - sum(counts.values())
    suite.passed = counts["expected"]
    suite.failed = counts["unexpected"] + counts["flaky"] + unknown
    suite.skipped = counts["skipped"]  # includes tests that did not run (for example after --max-failures)
    if counts["flaky"]:
        suite.problems.append(f"{counts['flaky']} flaky (passed only on a retry, counted as failed)")
    if unknown:
        suite.problems.append(f"{unknown} test(s) with an unknown status, counted as failed")
    for key in ("expected", "unexpected", "flaky", "skipped"):
        if key in stats and int(stats[key]) != counts[key]:
            suite.crash(f"stats.{key}={stats[key]} does not match the {counts[key]} tests listed in {path}")
    if errors:
        suite.crash(f"{len(errors)} run error(s), for example: {str(errors[0].get('message', errors[0]))[:120]}")
    if not statuses:
        suite.crash("no tests ran")
    if exit_code != 0 and suite.failed == 0:
        suite.crash(f"exited with code {exit_code}")
    if full:
        for missing in sorted(f.name for f in PLAYWRIGHT_DIR.glob("*.spec.js") if f.name not in files):
            suite.crash(f"{missing} did not run")
    return suite


def render(suites):
    lines = ["", "Test summary", f"  {'Suite':<28}{'Passed':>8}{'Failed':>8}{'Skipped':>9}"]
    for s in suites:
        lines.append(f"  {s.name:<28}{s.passed:>8}{s.failed:>8}{s.skipped:>9}")
        lines.extend(f"    ! {problem}" for problem in s.problems)
    passed = sum(s.passed for s in suites)
    failed = sum(s.failed for s in suites)
    skipped = sum(s.skipped for s in suites)
    lines.append(f"TOTAL: {passed} passed, {failed} failed, {skipped} skipped")
    green = all(s.green for s in suites)
    if green:
        lines.append("ALL TEST SUITES PASSED: every test ran and passed, nothing was skipped.")
    else:
        lines.append("NOT ALL TESTS PASSED: every test must run and pass, with nothing failed or skipped.")
    return "\n".join(lines), green


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--unittest", required=True)
    parser.add_argument("--unittest-exit", type=int, required=True)
    parser.add_argument("--playwright", required=True)
    parser.add_argument("--playwright-exit", type=int, required=True)
    parser.add_argument("--full", action="store_true", help="the whole suite was requested: every test file must run")
    args = parser.parse_args(argv)
    suites = [unittest_suite(args.unittest, args.unittest_exit, args.full),
              playwright_suite(args.playwright, args.playwright_exit, args.full)]
    text, green = render(suites)
    print(text)
    return 0 if green else 1


if __name__ == "__main__":
    sys.exit(main())
