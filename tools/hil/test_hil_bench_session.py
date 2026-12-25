"""The bench session script only prepares tmux (AGENTS.md rule 8): the owner types."""

import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = HERE / "bench-session.sh"
RCFILE = HERE / "bench.bashrc"
SHEET = HERE / "BENCH-2.1.md"
RECORD = HERE / "BENCH-2.1-record.md"
WINDOWS = ["esp32s3", "pico", "zplc", "record"]
FORBIDDEN = [
    "send-keys",
    "west flash",
    "esptool",
    "picotool",
    "openocd",
    "bench.py",
    "plant_io_bench.py",
    "minicom",
    "screen /dev",
]


class BenchSessionTest(unittest.TestCase):
    def print_lines(self):
        env = dict(os.environ, REPO="/work/repo", HOME="/home/owner")
        env.pop("TMPDIR", None)
        out = subprocess.run(
            ["sh", str(SCRIPT), "--print"], env=env, capture_output=True, text=True, check=True
        ).stdout
        return out.splitlines()

    def test_every_window_is_bash_in_the_checkout_with_the_variables_of_the_sheet(self):
        lines = self.print_lines()
        self.assertEqual(len(lines), len(WINDOWS))
        self.assertRegex(lines[0], r"^tmux new-session -d -s bench -n esp32s3 ")
        for line, window in zip(lines[1:], WINDOWS[1:]):
            self.assertRegex(line, rf"^tmux new-window -t bench -n {window} ")
        for line in lines:
            self.assertIn("-c /work/repo", line)
            for variable in (
                "TMPDIR=/home/owner/.cache/zplc-tmp",
                "REPO=/work/repo",
                "BENCH=/home/owner/.cache/zplc-tmp/bench",
                "EV=specs/012-zplc-2-1-plant-simulation/evidence",
            ):
                self.assertIn(f"-e {variable} ", line)
            # The login shell of the owner is fish, which does not read the blocks of the sheet.
            self.assertTrue(line.endswith(f"bash --rcfile {RCFILE} -i"), line)

    def test_print_lists_only_the_session_and_its_windows(self):
        # The script runs exactly what --print lists (one run() helper), so this is what it does: create, never type or run.
        for line in self.print_lines():
            for word in FORBIDDEN:
                self.assertNotIn(word, line)

    def test_the_shell_of_a_window_has_the_environment_of_the_firmware(self):
        repo = HERE.parents[1]
        with tempfile.TemporaryDirectory() as home:
            env = {"HOME": home, "PATH": os.environ["PATH"], "TERM": "dumb", "REPO": str(repo)}
            show = 'echo "$PWD|$ZPLC_FW_WS|$ZEPHYR_BASE"'
            out = subprocess.run(
                ["bash", "--rcfile", str(RCFILE), "-i", "-c", show],
                env=env, cwd=home, stdin=subprocess.DEVNULL, capture_output=True, text=True, check=True,
            ).stdout
        self.assertEqual(out.strip(), f"{repo}|{home}/zplc-zephyr-ws|{home}/zplc-zephyr-ws/zephyr")


class BenchSheetTest(unittest.TestCase):
    """The owner copies the blocks of the sheet as they are."""

    def test_every_block_is_bash_and_leaves_nothing_to_fill_in(self):
        blocks = re.findall(r"^( *)```bash\n(.*?)^\1```", SHEET.read_text(encoding="utf-8"), re.S | re.M)
        self.assertGreater(len(blocks), 10)
        for indent, block in blocks:
            code = "".join(line.removeprefix(indent) for line in block.splitlines(keepends=True))
            with self.subTest(block=code.splitlines()[0]):
                # A heredoc of an indented block does not end when the raw file is copied.
                self.assertFalse(indent and "<<" in code)
                self.assertNotRegex(code, r"<[a-z][^>\n]*>")
                # fish: bash accepts these lines, and sets nothing.
                self.assertNotRegex(code, r"(?m)^\s*set -(g|x|gx|Ux)\b")
                done = subprocess.run(["bash", "-n", "-c", code], capture_output=True, text=True)
                self.assertEqual((done.returncode, done.stderr), (0, ""))

    def test_the_record_has_one_row_for_each_step_of_the_sheet_with_the_same_mark(self):
        step = re.compile(r"^\| ((?:\d+|[BRS]\d) (?:must|can)) +\|", re.M)
        steps = step.findall(SHEET.read_text(encoding="utf-8"))
        self.assertEqual(len(steps), 29)
        self.assertEqual(step.findall(RECORD.read_text(encoding="utf-8")), steps)
        self.assertIn(RECORD.name, SHEET.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
