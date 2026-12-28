#!/usr/bin/env python3
"""`zplc pin levels` and `zplc pin pull` of the HIL image, on the firmware application itself.

The application is firmware/app on native_sim with the channel map of the Raspberry Pi Pico on gpio_emul, built with
CONFIG_ZPLC_HIL_PINS=y (`tools/firmware-test/run.sh app-native` builds it in out/app-native-hil). The bench by serial
port stands on these two commands, so what they answer is checked here on the real shell, scheduler and session rule:

    levels   the bit of the image and the level of the pin of every digital channel, in one line of JSON
    pull     moves %IX with nothing wired, and comes back by itself: after its time, on Stop, when the session ends

    ZPLC_FIRMWARE_HIL_SIM=<out>/app-native-hil/zephyr/zephyr.exe python3 -B -m unittest test_hil_pin_command

With ZPLC_FIRMWARE_SIM too (out/app-native, the options of the shipped Pico) it checks that a shipped image has neither.
A simulator is not hardware evidence.
"""
from __future__ import annotations

import json
import os
import re
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
for path in (HERE, HERE / "emulator", REPO / "tools/contract", REPO / "firmware/zephyr/scripts", REPO / "firmware/tests/app_serial_answers"):
    sys.path.insert(0, str(path))

import generate_protocol as proto  # noqa: E402
import zplc_boards  # noqa: E402
from native_sim import PROMPT, NativeSim  # noqa: E402
from test_app_serial_answers import HALT, PUSH8, STORE8, artifact  # noqa: E402

HIL_SIM = os.environ.get("ZPLC_FIRMWARE_HIL_SIM")
SHIPPED_SIM = os.environ.get("ZPLC_FIRMWARE_SIM")
PICO = next(b for b in json.loads((REPO / "firmware/app/boards/boards.json").read_text()) if b["ide_id"] == "rpi_pico")
CHANNEL = zplc_boards.hal_numbering(PICO)
OUTPUTS = [name for name in CHANNEL if name.startswith("DO")]
INPUTS = [name for name in CHANNEL if name.startswith("DI")]
MAX_LINE = 320
DO0_ON = bytes([PUSH8, 1, STORE8, 0x00, 0x10, HALT])


class Firmware(NativeSim):
    def line(self, command: str) -> str:
        """The answer without the echo, the colours and the prompt. A prompt before the echo belongs to an earlier command."""
        text, end = self.command(command), time.monotonic() + 5
        while PROMPT not in text.partition(command)[2] and time.monotonic() < end:
            text += self.read_until(PROMPT, 0.2)
        text = re.sub(r"\x1b\[[0-9;]*[A-Za-z]", "", text.partition(command)[2]).replace("\r", "")
        return "\n".join(part for part in text.split("\n") if part.strip() and not part.startswith(PROMPT)).strip()

    def levels(self) -> dict:
        found = json.loads(self.line("zplc pin levels --json"))
        return {key: int(value, 16) if isinstance(value, str) and re.fullmatch(r"[0-9a-f]{8}", value) else value for key, value in found.items()}

    def on(self, key: str) -> set[str]:
        mask = self.levels()[key]
        return {name for name, channel in CHANNEL.items() if name[0] == "D" and mask >> channel & 1}

    def inputs(self) -> int:
        return int(self.line("zplc dbg peek 0x0 1").splitlines()[-1].split()[-1], 16)

    def deploy(self, code: bytes) -> None:
        program = artifact(json.loads(self.line("zplc sys info --json")), code)
        self.line(f"zplc sched load {len(program)}")
        for at in range(0, len(program), 64):
            answer = self.line(f"zplc sched data {program[at:at + 64].hex()}")
        assert "Program loaded" in answer, answer

    def frame(self, name: str, payload: bytes = b"") -> None:
        definition = proto.load()
        message = next(m["id"] for m in definition["messages"] if m["name"] == name)
        self.line("zplc link " + proto.encode_frame(definition, 0, message, 1, payload).hex())


class Simulated(unittest.TestCase):
    exe: str | None = None

    @classmethod
    def setUpClass(cls) -> None:
        cls.work = tempfile.TemporaryDirectory()
        cls.fw = Firmware(Path(cls.exe), Path(cls.work.name) / "flash.bin")
        cls.fw.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.fw.stop()
        cls.work.cleanup()


@unittest.skipUnless(HIL_SIM, "needs ZPLC_FIRMWARE_HIL_SIM: the application with CONFIG_ZPLC_HIL_PINS (run.sh app-native)")
class PinCommand(Simulated):
    exe = HIL_SIM

    @classmethod
    def setUpClass(cls) -> None:
        super().setUpClass()
        cls.fw.deploy(DO0_ON)

    def setUp(self) -> None:
        self.fw.line("zplc stop")
        self.fw.line("zplc dbg force clear_all")

    def run_program(self) -> None:
        self.assertIn("OK:", self.fw.line("zplc start"))
        time.sleep(0.1)

    # levels
    def test_the_answer_is_one_bounded_line(self) -> None:
        self.run_program()
        text = self.fw.line("zplc pin levels --json")
        self.assertNotIn("\n", text)
        self.assertLessEqual(len(text), MAX_LINE)
        found = json.loads(text)
        self.assertEqual((found["t"], found["one_instant"]), ("pins", True))
        self.assertEqual((found["outputs"], found["channels"]), (len(OUTPUTS), len(OUTPUTS) + len(INPUTS)))

    def test_the_level_of_an_output_is_next_to_its_image_bit(self) -> None:
        self.assertEqual((self.fw.on("image"), self.fw.on("level")), (set(), set()))
        self.run_program()
        self.assertEqual(self.fw.on("image"), {"DO0"})
        self.assertEqual(self.fw.on("level"), {"DO0"})
        self.assertEqual(self.fw.outputs(), 1 << 0, "the emulated pins say the same")
        self.fw.line("zplc stop")
        self.assertEqual(self.fw.on("level"), set(), "off is the pin")

    def test_each_output_alone(self) -> None:
        self.run_program()
        for name in OUTPUTS:
            bit = next(c for c in PICO["io"]["channels"] if c["id"] == name)["address"].split(".")[1]
            self.assertIn("OK:", self.fw.line(f"zplc dbg force set 0x1000 {1 << int(bit):02x}"))
            time.sleep(0.05)
            self.assertEqual(self.fw.on("level"), {name})
            self.fw.line("zplc dbg force clear_all")

    def test_a_pin_that_does_not_follow_is_told(self) -> None:
        self.fw.line("emu pin 1 1")  # DO1 held high from outside, with the program stopped: its image and its register say 0
        self.assertEqual((self.fw.on("image"), self.fw.outputs()), (set(), 0))
        self.assertEqual(self.fw.on("level"), {"DO1"})
        self.fw.line("emu pin 1 0")

    def test_a_person_can_read_it(self) -> None:
        self.run_program()
        text = self.fw.line("zplc pin levels")
        for name in (*OUTPUTS, *INPUTS):
            self.assertRegex(text, rf"(?m)^\s*{name}\s")
        self.assertRegex(text, r"DO0\s+GP0\s+output\s+image 1\s+pin 1 \(high\)")
        self.assertRegex(text, r"DI0\s+GP15\s+input\s+image 0\s+pin 0 \(high\)\s+pull-up")
        self.assertTrue(all(len(line) <= 100 for line in text.splitlines()), text)

    def test_the_version_says_which_usb_stack_the_image_has(self) -> None:
        """The two images of the Pico, with the old and the new USB stack, have the same options hash: this line tells them apart."""
        self.assertRegex(self.fw.line("zplc version"), r"(?m)^USB:     (new device stack|old device stack|no device stack in this image)$")

    # pull
    def test_the_resistor_moves_the_input_alone(self) -> None:
        self.run_program()
        self.assertEqual(self.fw.inputs(), 0)
        for name in INPUTS:
            bit = int(next(c for c in PICO["io"]["channels"] if c["id"] == name)["address"].split(".")[1])
            self.assertIn("OK:", self.fw.line(f"zplc pin pull {name} down"))
            time.sleep(0.05)
            self.assertEqual(self.fw.inputs(), 1 << bit, "active low: a low pin is 1")
            self.assertEqual(self.fw.on("switched"), {name})
            self.assertEqual(self.fw.on("level") & set(INPUTS), {name})
            self.assertIn("OK:", self.fw.line(f"zplc pin pull {name} profile"))
            time.sleep(0.05)
            self.assertEqual(self.fw.inputs(), 0)
        self.assertEqual(self.fw.on("switched"), set())
        self.assertEqual(self.fw.on("pull_up"), set(INPUTS))

    def test_it_comes_back_after_its_time(self) -> None:
        self.run_program()
        said = self.fw.line("zplc pin pull DI1 down")
        bound = int(re.search(r"(\d+) ms", said).group(1)) / 1000
        self.assertLessEqual(bound, 10)
        time.sleep(bound - 1)
        self.assertEqual(self.fw.on("switched"), {"DI1"})
        time.sleep(1.3)
        self.assertEqual(self.fw.on("switched"), set())
        self.assertEqual(self.fw.inputs(), 0)

    def test_it_comes_back_on_stop(self) -> None:
        for end in ("zplc stop", "zplc dbg pause", "zplc reset"):
            self.run_program()
            self.fw.line("zplc pin pull DI2 down")
            self.fw.line(end)
            self.assertEqual(self.fw.on("switched"), set(), end)
            self.fw.line("zplc stop")

    def test_a_stop_and_a_start_in_a_row_do_not_keep_it(self) -> None:
        self.run_program()
        self.fw.line("zplc pin pull DI2 down")
        os.write(self.fw.fd, b"zplc stop\rzplc start\r")
        time.sleep(0.3)
        self.assertEqual(self.fw.on("switched"), set())

    def test_it_ends_with_the_session_that_set_it(self) -> None:
        self.run_program()
        self.fw.line("zplc pin pull DI3 down")
        self.assertEqual(self.fw.on("switched"), {"DI3"})
        self.fw.frame("SESSION_OPEN", bytes(33) + b"another".ljust(16, b"\0"))  # another client: the lease of the console is over
        time.sleep(0.1)
        self.assertEqual(self.fw.on("switched"), set())
        self.fw.line("zplc pin pull DI3 down")  # joins the session that is open now
        self.fw.frame("SESSION_CLOSE")
        time.sleep(0.1)
        self.assertEqual(self.fw.on("switched"), set())

    def test_what_it_refuses(self) -> None:
        refused = {
            "zplc pin pull DO0 down": "output",
            "zplc pin pull DI9 down": "no digital channel",
            "zplc pin pull AI0 down": "no digital channel",
            "zplc pin pull DI0 sideways": "up, down or profile",
        }
        self.run_program()
        for command, why in refused.items():
            answer = self.fw.line(command)
            self.assertIn("ERROR:", answer, command)
            self.assertIn(why, answer, command)
        self.fw.line("zplc stop")
        answer = self.fw.line("zplc pin pull DI0 down")
        self.assertIn("ERROR:", answer)
        self.assertIn("running", answer, "a stopped program reads no input")
        self.assertEqual(self.fw.on("switched"), set())


@unittest.skipUnless(SHIPPED_SIM, "needs ZPLC_FIRMWARE_SIM: the application with the options of the shipped Pico (run.sh app-native)")
class ShippedImage(Simulated):
    exe = SHIPPED_SIM

    def test_it_has_no_pin_command(self) -> None:
        self.assertNotIn("one_instant", self.fw.line("zplc pin levels --json"))
        self.assertNotIn("OK:", self.fw.line("zplc pin pull DI0 down"))
        self.assertNotIn(b"zplc pin", Path(self.exe).read_bytes())


if __name__ == "__main__":
    unittest.main()
