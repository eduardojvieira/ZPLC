#!/usr/bin/env python3
"""The bench by serial port: a run that a program starts and that nobody watches (bench.SerialBench, serial_bench.py).

What it must never do is tested first: go through a prompt, count a step that nobody did, take one port of two, start
without the text of the exception, a clean tree or the image of its folder, leave a program running, or make a record that
says more than `serial-hil`. Then each step runs on a fake board that behaves, and on one with the fault that the step is
there to find. No serial port is opened, and nothing here is hardware evidence.

    ZPLC_FIRMWARE_HIL_SIM=<out>/app-native-hil/zephyr/zephyr.exe python3 -B -m unittest test_hil_serial_bench

adds the whole run against the firmware application on native_sim, from a folder made by `serial_bench.py pack`.
"""
from __future__ import annotations

import io
import json
import os
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

os.environ["ZPLC_HIL_FORBID_SERIAL"] = "1"  # a tripwire: nothing in this process may open a port

import bench as benches  # noqa: E402
from hil_ports import DeviceRefused, PortError  # noqa: E402

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
BOARDS = {b["ide_id"]: b for b in json.loads((ROOT / "firmware/app/boards/boards.json").read_text())}
EXCEPTION = {"by": "the coordinator of the release", "order": "the bench by serial port, version 2, section 2", "date": "2026-12-28"}
PICO, OTHER = ("/dev/ttyACM0", 0x2E8A, 0x000A, "ZPLC Runtime"), ("/dev/ttyUSB3", 0x10C4, 0xEA60, "a bridge")


class Quiet(unittest.TestCase):
    def run(self, result=None):
        self.out, self.err = io.StringIO(), io.StringIO()
        with redirect_stdout(self.out), redirect_stderr(self.err):
            return super().run(result)


class Hands:
    """What is plugged in, as time goes by: [(from this second on, the list of ports)]."""

    def __init__(self, *plan):
        self.plan, self.now = plan, 0.0

    def ports(self):
        return [ports for at, ports in self.plan if at <= self.now][-1]

    def clock(self):
        return self.now

    def sleep(self, seconds):
        self.now += seconds


class SerialBenchTests(Quiet):
    def bench(self, hands=(), plan=((0, [PICO, OTHER]),), exception=EXCEPTION, board="rpi_pico", **kw):
        self.said, self.time = [], Hands(*plan)
        return benches.SerialBench(BOARDS[board], exception, say=self.said.append, hands=hands, lister=self.time.ports,
                                   clock=self.time.clock, sleep=self.time.sleep, **kw)

    def test_its_level_is_serial_hil_and_nothing_else(self):
        self.assertEqual(self.bench().level, "serial-hil")
        self.assertEqual(self.bench().exception, EXCEPTION)
        self.assertIsNone(getattr(self.bench(), "last_confirmation", None), "nobody confirms anything")

    def test_it_does_not_start_without_who_which_order_and_the_date(self):
        for broken, words in (
            (None, "who runs it"), ({}, "who runs it"), ({**EXCEPTION, "by": " "}, "who runs it"), ({**EXCEPTION, "order": ""}, "order"),
            ({**EXCEPTION, "date": "28/12/2026"}, "date"), ({**EXCEPTION, "date": "2026-13-41"}, "date"),
        ):
            with self.subTest(exception=broken), self.assertRaises(benches.BenchRefused) as refused:
                self.bench(exception=broken)
            self.assertIn(words, str(refused.exception))

    def test_the_exception_names_nobody_and_no_place(self):
        """It goes in a record that is published: a role and an order, not a name, an address or a folder."""
        for text in ("someone@example.org", "the agent at 192.168.1.20", "see /home/someone/order.md", r"see C:\Users\someone", "~/order.md"):
            with self.subTest(text=text), self.assertRaises(benches.BenchRefused):
                self.bench(exception={**EXCEPTION, "order": text})

    def test_exactly_one_port_or_nothing(self):
        self.assertEqual(self.bench().port(), "/dev/ttyACM0")
        with self.assertRaises(PortError) as none:
            self.bench(plan=((0, [OTHER]),)).port()
        self.assertIn("no port", str(none.exception))
        two = self.bench(plan=((0, [PICO, ("/dev/ttyACM1", *PICO[1:])]),))
        with self.assertRaises(DeviceRefused) as many:  # DeviceRefused ends the run at once: waiting does not make it one board
            two.port()
        self.assertIn("/dev/ttyACM0, /dev/ttyACM1", str(many.exception))

    def test_no_environment_and_no_option_names_the_port(self):
        os.environ["ZPLC_SERIAL_PORT"] = "/dev/ttyACM7"
        self.addCleanup(os.environ.pop, "ZPLC_SERIAL_PORT")
        self.assertEqual(self.bench().port(), "/dev/ttyACM0")

    def test_what_needs_a_bench_with_wires_is_not_done(self):
        bench = self.bench(hands=("power", "button", "bootsel"))
        for call in (lambda: bench.confirm_wiring("digital-loopback"), lambda: bench.set_analog("AI0", 0.5), lambda: bench.cut_power_during_deploy(1, 20)):
            with self.assertRaises(benches.Unsupported):
                call()

    def test_a_pause_that_was_not_asked_for_is_not_made(self):
        for call in (self.bench().power_cycle, lambda: self.bench().flash(None)):
            with self.assertRaises(benches.Unsupported):
                call()
        self.assertEqual(self.said, [])

    def test_a_power_cut_is_the_port_that_goes_and_comes_back(self):
        bench = self.bench(hands=("power",), plan=((0, [PICO]), (20, []), (25, [("/dev/ttyACM1", *PICO[1:])])))
        bench.power_cycle()
        self.assertGreaterEqual(self.time.now, 25)
        self.assertIn("PAUSE", self.said[0])
        self.assertIn("nplug", self.said[0])
        self.assertEqual(bench.port(), "/dev/ttyACM1", "a new name is the same board")

    def test_a_pause_that_nobody_answers_is_not_a_step(self):
        bench = self.bench(hands=("power",), pause_s=60)
        with self.assertRaises(benches.Unsupported) as nobody:
            bench.power_cycle()
        self.assertIn("nobody", str(nobody.exception))
        self.assertGreaterEqual(self.time.now, 60)

    def test_a_board_that_does_not_come_back_is_an_error_and_not_a_step_that_was_not_run(self):
        bench = self.bench(hands=("power",), plan=((0, [PICO]), (5, [])), pause_s=60)
        with self.assertRaises(PortError):
            bench.power_cycle()

    def test_the_bootsel_pause_waits_for_the_board_that_was_written(self):
        """The Pico has no port in BOOTSEL: the pause ends when the board is there, whether it had a port before or not."""
        for plan in (((0, [PICO]), (10, []), (30, [PICO])), ((0, []), (30, [PICO]))):
            bench = self.bench(hands=("bootsel",), plan=plan)
            bench.flash(Path("rpi_pico.uf2"))
            self.assertGreaterEqual(self.time.now, 30)
            self.assertIn("rpi_pico.uf2", self.said[0])
        with self.assertRaises(benches.Unsupported):  # the ESP32-S3 has no BOOTSEL: it is written before the run
            self.bench(hands=("bootsel",), board="esp32s3_devkitc").flash(Path("esp32s3_devkitc.bin"))


if __name__ == "__main__":
    unittest.main()
