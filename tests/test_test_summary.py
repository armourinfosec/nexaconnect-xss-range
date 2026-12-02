"""Tests for the summary of `./nexaconnect test` (tools/summarise_tests.py) and for test discovery.

The run may only report "ALL TEST SUITES PASSED" and exit 0 when every test of both suites ran and passed:
nothing failed, nothing was skipped, nothing flaky, no crashed or unreadable suite.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
SUMMARY = APP / "tools" / "summarise_tests.py"
SPEC_FILES = sorted(p.name for p in (APP / "services" / "validator" / "tests").glob("*.spec.js"))
UNIT_FILES = sorted(p.stem for p in (APP / "tests").glob("test_*.py"))


def playwright_json(statuses, files=None, errors=(), stats=True):
    """A Playwright JSON report: `statuses` go to the first file, every other file gets one passing test."""
    files = list(files or SPEC_FILES)
    suites = []
    for index, name in enumerate(files):
        file_statuses = statuses if index == 0 else ["expected"]
        specs = [{"title": f"test {i}", "tests": [{"status": status, "results": [] if status == "skipped" else [{"status": "passed"}]}]}
                 for i, status in enumerate(file_statuses)]
        suites.append({"title": name, "file": name, "specs": specs, "suites": []})
    report = {"suites": suites, "errors": list(errors)}
    if stats:
        all_statuses = list(statuses) + ["expected"] * (len(files) - 1)
        report["stats"] = {key: all_statuses.count(key) for key in ("expected", "unexpected", "flaky", "skipped")}
    return report


def unittest_json(run=11, failures=0, errors=0, skipped=0, expected_failures=0, unexpected_successes=0, modules=None):
    return {"run": run, "failures": failures, "errors": errors, "skipped": skipped, "expected_failures": expected_failures,
            "unexpected_successes": unexpected_successes, "modules": list(modules if modules is not None else UNIT_FILES)}


class SummaryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="nexaconnect-summary-test-"))

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def summarise(self, unit=None, pw=None, unit_exit=0, pw_exit=0, full=True, raw_pw=None):
        unit_path, pw_path = self.tmp / "unit.json", self.tmp / "pw.json"
        if unit is not None:
            unit_path.write_text(json.dumps(unit))
        if raw_pw is not None:
            pw_path.write_text(raw_pw)
        elif pw is not None:
            pw_path.write_text(json.dumps(pw))
        args = [sys.executable, str(SUMMARY), "--unittest", str(unit_path), "--unittest-exit", str(unit_exit),
                "--playwright", str(pw_path), "--playwright-exit", str(pw_exit)] + (["--full"] if full else [])
        result = subprocess.run(args, capture_output=True, text=True, timeout=60)
        total = [line for line in result.stdout.splitlines() if line.startswith("TOTAL: ")]
        self.assertEqual(len(total), 1, result.stdout)
        return result, total[0]

    def assert_not_green(self, result):
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertNotIn("ALL TEST SUITES PASSED", result.stdout)
        self.assertIn("NOT ALL TESTS PASSED", result.stdout)

    def test_all_green(self):
        result, total = self.summarise(unittest_json(run=11), playwright_json(["expected"] * 69))
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertEqual(total, f"TOTAL: {11 + 69 + len(SPEC_FILES) - 1} passed, 0 failed, 0 skipped")
        self.assertIn("ALL TEST SUITES PASSED", result.stdout)
        self.assertRegex(result.stdout, r"Launcher \(unittest\)\s+11\s+0\s+0")

    def test_playwright_skipped_test_is_not_green(self):
        result, total = self.summarise(unittest_json(), playwright_json(["expected", "skipped"]))
        self.assert_not_green(result)
        self.assertTrue(total.endswith("0 failed, 1 skipped"), total)

    def test_playwright_failed_test_is_counted(self):
        result, total = self.summarise(unittest_json(), playwright_json(["expected", "unexpected"]), pw_exit=1)
        self.assert_not_green(result)
        self.assertIn("1 failed", total)

    def test_playwright_flaky_test_counts_as_failed(self):
        result, total = self.summarise(unittest_json(), playwright_json(["expected", "flaky"]))
        self.assert_not_green(result)
        self.assertIn("1 failed", total)
        self.assertIn("flaky", result.stdout)

    def test_unittest_skip_is_not_green(self):
        result, total = self.summarise(unittest_json(run=11, skipped=1), playwright_json(["expected"]))
        self.assert_not_green(result)
        self.assertIn("1 skipped", total)

    def test_unittest_failures_errors_and_expected_failures_count_as_failed(self):
        result, total = self.summarise(unittest_json(run=11, failures=1, errors=1, expected_failures=1, unexpected_successes=1),
                                       playwright_json(["expected"]), unit_exit=1)
        self.assert_not_green(result)
        self.assertRegex(total, r" 4 failed, 0 skipped$")

    def test_missing_playwright_results_is_a_crash(self):
        result, total = self.summarise(unittest_json(), None, pw_exit=1)
        self.assert_not_green(result)
        self.assertIn("no results file", result.stdout)
        self.assertIn("1 failed", total)

    def test_unreadable_results_are_a_crash(self):
        result, total = self.summarise(unittest_json(), None, raw_pw="{not json")
        self.assert_not_green(result)
        self.assertIn("unreadable", result.stdout)

    def test_missing_unittest_results_is_a_crash(self):
        result, total = self.summarise(None, playwright_json(["expected"]), unit_exit=1)
        self.assert_not_green(result)
        self.assertIn("no results file", result.stdout)

    def test_nonzero_exit_with_passing_counts_is_a_failure(self):
        result, total = self.summarise(unittest_json(), playwright_json(["expected"]), pw_exit=1)
        self.assert_not_green(result)
        self.assertIn("exited with code 1", result.stdout)

    def test_run_errors_are_a_failure(self):
        result, total = self.summarise(unittest_json(), playwright_json(["expected"], errors=[{"message": "config failed to load"}]))
        self.assert_not_green(result)
        self.assertIn("config failed to load", result.stdout)

    def test_stats_that_disagree_with_the_tests_are_a_failure(self):
        report = playwright_json(["expected", "expected"])
        report["stats"]["skipped"] = 3
        result, total = self.summarise(unittest_json(), report)
        self.assert_not_green(result)
        self.assertIn("does not match", result.stdout)

    def test_no_tests_is_a_failure(self):
        result, total = self.summarise(unittest_json(run=0, modules=[]), playwright_json([], files=[]))
        self.assert_not_green(result)
        self.assertIn("no tests ran", result.stdout)

    def test_full_run_requires_every_test_file(self):
        result, total = self.summarise(unittest_json(modules=UNIT_FILES[:-1]), playwright_json(["expected"], files=SPEC_FILES[:-1]))
        self.assert_not_green(result)
        self.assertIn(f"{SPEC_FILES[-1]} did not run", result.stdout)
        self.assertIn(f"tests/{UNIT_FILES[-1]}.py did not run", result.stdout)

    def test_filtered_run_does_not_require_every_file(self):
        result, total = self.summarise(unittest_json(), playwright_json(["expected"], files=SPEC_FILES[:1]), full=False)
        self.assertEqual(result.returncode, 0, result.stdout)


class EveryTestFileRunsTests(unittest.TestCase):
    """Every test file in the repository must live where one of the two suites discovers it."""

    def test_every_test_file_is_discovered_by_a_suite(self):
        listed = subprocess.run(["git", "ls-files"], cwd=APP, capture_output=True, text=True)
        files = listed.stdout.splitlines() if listed.returncode == 0 else [
            str(p.relative_to(APP)) for p in APP.rglob("*") if p.is_file() and "node_modules" not in p.parts and ".git" not in p.parts]
        files += [str(p.relative_to(APP)) for p in (APP / "tests").glob("*.py")] + \
                 [str(p.relative_to(APP)) for p in (APP / "services" / "validator" / "tests").glob("*")]
        looks_like_a_test = [f for f in set(files) if "node_modules" not in f and (
            Path(f).name.startswith("test_") and f.endswith(".py") or f.endswith("_test.py")
            or any(f.endswith(ext) for ext in (".spec.js", ".spec.mjs", ".spec.ts", ".test.js", ".test.mjs", ".test.ts")))]
        for name in sorted(looks_like_a_test):
            with self.subTest(file=name):
                in_unittest = Path(name).parent == Path("tests") and Path(name).name.startswith("test_") and name.endswith(".py")
                in_playwright = Path(name).parent == Path("services/validator/tests") and name.endswith(".spec.js")
                self.assertTrue(in_unittest or in_playwright,
                                f"{name} is not run by ./nexaconnect test (unittest runs tests/test_*.py, Playwright runs services/validator/tests/*.spec.js)")
        self.assertTrue(SPEC_FILES and UNIT_FILES)


FAKE_DOCKER = """#!/usr/bin/env bash
case "$1 $2" in
  "compose port") exit 1 ;;
  "compose up") exit 0 ;;
  "compose run")
    if [ -n "${FAKE_PW_JSON:-}" ]; then cp "$FAKE_PW_JSON" "$PWD/reports/results.json"; fi
    exit "${FAKE_PW_EXIT:-0}" ;;
esac
exit 0
"""


class TestCommandWiringTests(unittest.TestCase):
    """`./nexaconnect test` in a throwaway copy, with a fake docker standing in for the Playwright run."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="nexaconnect-testcmd-test-"))
        self.lab = self.tmp / "lab"
        (self.lab / "tools").mkdir(parents=True)
        (self.lab / "tests").mkdir()
        (self.lab / "services" / "validator" / "tests").mkdir(parents=True)
        for rel in ("nexaconnect", ".env.example", "tools/run_unittests.py", "tools/summarise_tests.py"):
            shutil.copy2(APP / rel, self.lab / rel)
        (self.lab / "tests" / "test_sample.py").write_text(
            "import unittest\n\nclass Sample(unittest.TestCase):\n    def test_one(self):\n        self.assertTrue(True)\n")
        (self.lab / "services" / "validator" / "tests" / "sample.spec.js").write_text("// placeholder\n")
        self.bin = self.tmp / "bin"
        self.bin.mkdir()
        (self.bin / "docker").write_text(FAKE_DOCKER)
        (self.bin / "docker").chmod(0o755)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_test_command(self, report=None, pw_exit=0):
        env = {**os.environ, "PATH": f"{self.bin}:{os.environ['PATH']}", "FAKE_PW_EXIT": str(pw_exit)}
        env.pop("FAKE_PW_JSON", None)
        if report is not None:
            path = self.tmp / "report.json"
            path.write_text(json.dumps(report))
            env["FAKE_PW_JSON"] = str(path)
        return subprocess.run([str(self.lab / "nexaconnect"), "test"], cwd=self.lab, env=env, capture_output=True, text=True, timeout=120)

    def test_green_run_exits_zero_with_total(self):
        result = self.run_test_command(playwright_json(["expected", "expected"], files=["sample.spec.js"]))
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("TOTAL: 3 passed, 0 failed, 0 skipped", result.stdout)
        self.assertIn("ALL TEST SUITES PASSED", result.stdout)

    def test_skipped_playwright_test_fails_the_command(self):
        result = self.run_test_command(playwright_json(["expected", "skipped"], files=["sample.spec.js"]))
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn("TOTAL: 2 passed, 0 failed, 1 skipped", result.stdout)
        self.assertNotIn("ALL TEST SUITES PASSED", result.stdout)

    def test_crashed_playwright_run_fails_the_command(self):
        result = self.run_test_command(None, pw_exit=3)
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn("TOTAL: 1 passed, 1 failed, 0 skipped", result.stdout)

    def test_stale_results_are_never_summarised(self):
        (self.lab / "reports").mkdir()
        (self.lab / "reports" / "results.json").write_text(json.dumps(playwright_json(["expected"], files=["sample.spec.js"])))
        result = self.run_test_command(None, pw_exit=0)
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn("no results file", result.stdout)


if __name__ == "__main__":
    unittest.main()
