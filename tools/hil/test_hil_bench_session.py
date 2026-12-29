"""The bench session script only prepares tmux (AGENTS.md rule 8): the owner types."""

import json
import os
import re
import shutil
import subprocess
import sys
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


ROOT = HERE.parents[1]
BOARDS = {b["ide_id"]: b for b in json.loads((ROOT / "firmware/app/boards/boards.json").read_text())}
CORE = ROOT / "firmware/lib/zplc_core"
LOADER_C = """#include <stdio.h>
#include <zplc_isa.h>
#include <zplc_loader.h>
static uint8_t data[1 << 20], workspace[ZPLC_LOADER_VERIFY_WORKSPACE_SIZE];
static zplc_program_view_t view;
int main(int argc, char **argv) {
  int bad = 0;
  for (int i = 1; i < argc; i++) {
    FILE *file = fopen(argv[i], "rb");
    size_t size = file == NULL ? 0U : fread(data, 1U, sizeof(data), file);
    if (file != NULL) fclose(file);
    int result = zplc_loader_verify(data, size, workspace, sizeof(workspace), &view);
    if (result != 0) { printf("%s: loader says %d\\n", argv[i], result); bad = 1; }
  }
  return bad;
}
"""
USED_BY = (
    ("big-pico-", ("rpi_pico",)),
    ("big-esp32s3-", ("esp32s3_devkitc",)),
    ("big-giga-", ("arduino_giga_r1",)),
    ("echo-esp32s3_devkitc", ("esp32s3_devkitc",)),
    ("echo-rpi_pico", ("rpi_pico",)),
    ("echo.", ("rpi_pico", "esp32s3_devkitc")),
)


def loader_for(board: str, work: Path) -> Path | None:
    compiler = shutil.which("gcc") or shutil.which("cc")
    if compiler is None:
        return None
    conf = ROOT / BOARDS[board]["support_assets"][0]
    settings = re.findall(r"^(CONFIG_ZPLC_(?:WORK_MEMORY_SIZE|RETAIN_MEMORY_SIZE|CODE_SIZE_MAX|STACK_DEPTH|CALL_STACK_DEPTH)=\d+)$", conf.read_text(), re.M)
    source = work / "loader_as_board.c"
    source.write_text(LOADER_C)
    exe = work / f"loader-{board}"
    subprocess.run([compiler, f"-I{CORE}/include", f"-I{CORE}/src/core", *(f"-D{s}" for s in settings), "-o", str(exe), str(source), str(CORE / "src/core/zplc_loader.c")], check=True)
    return exe


def profile_problem(path: Path, board: str) -> str | None:
    """What the board's memory profile refuses in the artifact, when no C compiler can build the firmware loader."""
    import struct

    sys.path.insert(0, str(ROOT / "tools/contract"))
    import zplc_contract as contract

    data = path.read_bytes()
    header = struct.unpack_from(contract.HEADER_STRUCT, data, 0)
    code_size, entry_point, count = header[5], header[7], header[8]
    limits = BOARDS[board]["memory"]
    if code_size > limits["code_size_max"]:
        return f"code size {code_size} is above {limits['code_size_max']}"
    segments, offset = {}, contract.HEADER_SIZE + count * contract.SEGMENT_ENTRY_SIZE
    for index in range(count):
        kind, _flags, size = struct.unpack_from(contract.SEGMENT_ENTRY_STRUCT, data, contract.HEADER_SIZE + index * contract.SEGMENT_ENTRY_SIZE)
        segments[kind] = data[offset : offset + size]
        offset += size
    code = segments.get(contract.SEGMENT_TYPE["CODE"])
    tasks = segments.get(contract.SEGMENT_TYPE["TASK"], b"")
    if code is None or code_size != len(code):
        return "no coherent CODE segment"
    bounds = {"IPI": (0x0000, 0x1000), "OPI": (0x1000, 0x1000), "WORK": (0x2000, limits["work_size"]), "RETAIN": (0x4000, limits["retain_size"])}
    widths = {contract.Opcode.LOAD8: (1, False), contract.Opcode.LOAD16: (2, False), contract.Opcode.LOAD32: (4, False),
              contract.Opcode.LOAD64: (8, False), contract.Opcode.STORE8: (1, True), contract.Opcode.STORE16: (2, True),
              contract.Opcode.STORE32: (4, True), contract.Opcode.STORE64: (8, True)}
    for start in {entry_point, *(struct.unpack_from("<H", tasks, index * contract.TASK_DEF_SIZE + 8)[0] for index in range(len(tasks) // contract.TASK_DEF_SIZE))}:
        pc = start
        while pc < code_size:
            raw = code[pc]
            operand = contract.get_operand_size(raw)
            if raw in widths:
                width, writable = widths[contract.Opcode(raw)]
                address = struct.unpack_from("<H", code, pc + 1)[0]
                if not any(base <= address and address + width <= base + size and not (writable and name == "IPI") for name, (base, size) in bounds.items()):
                    return f"address 0x{address:04X} is outside the {board} memory regions"
            pc += 1 + operand
    return None


class BenchSheetCompileTest(unittest.TestCase):
    """Every compile block of the sheet is run as written: a program compiled for a board must pass its memory."""

    def test_each_compile_block_of_the_sheet_fits_every_board_that_uses_its_program(self):
        blocks = [code for _indent, code in re.findall(r"^( *)```bash\n(.*?)^\1```", SHEET.read_text(encoding="utf-8"), re.S | re.M)
                  if "compile_file" in code or " compile " in code]
        self.assertGreaterEqual(len(blocks), 2)
        with tempfile.TemporaryDirectory() as folder:
            work = Path(folder)
            env = {**os.environ, "BENCH": str(work), "REPO": str(ROOT)}
            for code in blocks:
                done = subprocess.run(["bash", "-e", "-c", code], cwd=ROOT, env=env, capture_output=True, text=True)
                self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            artifacts = sorted(work.glob("*.zplc"))
            self.assertTrue(artifacts, "the compile blocks made no .zplc file")
            loaders = {board: loader_for(board, work) for board in BOARDS if board in re.findall(r"(?:rpi_pico|esp32s3_devkitc|arduino_giga_r1)", SHEET.read_text())}
            for path in artifacts:
                boards = next((used for prefix, used in USED_BY if path.name.startswith(prefix)), None)
                self.assertIsNotNone(boards, f"{path.name}: the test does not know which board uses it")
                for board in boards:
                    with self.subTest(program=path.name, board=board):
                        command = loaders[board]
                        if command is not None:
                            done = subprocess.run([str(command), str(path)], capture_output=True, text=True)
                            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
                        else:
                            problem = profile_problem(path, board)
                            self.assertIsNone(problem, problem)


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
        self.assertEqual(len(steps), 30)
        self.assertEqual(step.findall(RECORD.read_text(encoding="utf-8")), steps)
        self.assertIn(RECORD.name, SHEET.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
