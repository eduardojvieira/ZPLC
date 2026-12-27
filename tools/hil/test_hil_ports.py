#!/usr/bin/env python3
"""HIL-007: the serial port is a parameter or is detected from USB identifiers; no port is opened here."""
# ---- HIL-007: the serial port is a parameter or is found from USB identifiers ----
import os
import socket
import sys
import tempfile
import unittest
from types import SimpleNamespace
from unittest import mock

import hil_ports
from hil_ports import DeviceRefused, PortError, require_board_serial_port, resolve_port

PICO = ("/dev/ttyACM0", 0x2E8A, 0x000A, "ZPLC Runtime")
ESP32S3 = ("/dev/ttyACM1", 0x303A, 0x1001, "USB JTAG/serial debug unit")
OTHER = ("/dev/ttyUSB0", 0x10C4, 0xEA60, "CP2102 USB to UART Bridge")


def lister(*ports):
    return lambda: list(ports)


class ResolvePortTests(unittest.TestCase):
    def test_an_explicit_port_wins_without_listing_anything(self):
        def boom():
            raise AssertionError("the explicit port must not trigger a scan")

        self.assertEqual(resolve_port("COM7", board="rpi_pico", env={"ZPLC_SERIAL_PORT": "COM9"}, lister=boom), "COM7")

    def test_the_environment_names_the_port_when_no_argument_does(self):
        self.assertEqual(resolve_port(None, env={"ZPLC_SERIAL_PORT": "/dev/cu.usbmodem11"}, lister=lister()), "/dev/cu.usbmodem11")

    def test_the_board_is_found_by_its_usb_identifiers(self):
        self.assertEqual(resolve_port(None, board="rpi_pico", env={}, lister=lister(OTHER, PICO)), "/dev/ttyACM0")

    def test_board_identifiers_are_read_from_the_tracked_table(self):
        self.assertEqual(hil_ports.board_usb_ids("rpi_pico"), [(0x2E8A, 0x000A)])
        self.assertEqual(hil_ports.board_usb_ids("no_such_board"), [])

    def test_two_matching_devices_are_ambiguous_and_both_are_named(self):
        second = ("/dev/ttyACM1", 0x2E8A, 0x000A, "ZPLC Runtime")
        with self.assertRaises(PortError) as caught:
            resolve_port(None, board="rpi_pico", env={}, lister=lister(PICO, second))
        self.assertIn("/dev/ttyACM0", str(caught.exception))
        self.assertIn("/dev/ttyACM1", str(caught.exception))
        self.assertIn("--port", str(caught.exception))

    def test_the_two_macos_names_of_one_device_are_one_device(self):
        tty = ("/dev/tty.usbmodem1101", 0x2E8A, 0x000A, "ZPLC Runtime")
        cu = ("/dev/cu.usbmodem1101", 0x2E8A, 0x000A, "ZPLC Runtime")
        self.assertEqual(resolve_port(None, board="rpi_pico", env={}, lister=lister(tty, cu)), "/dev/cu.usbmodem1101")

    def test_no_match_lists_what_was_seen_instead_of_guessing(self):
        with self.assertRaises(PortError) as caught:
            resolve_port(None, board="rpi_pico", env={}, lister=lister(OTHER))
        self.assertIn("/dev/ttyUSB0", str(caught.exception))

    def test_a_board_without_known_identifiers_needs_an_explicit_port(self):
        with self.assertRaises(PortError) as caught:
            resolve_port(None, board="no_such_board", env={}, lister=lister(PICO, OTHER))
        self.assertIn("ZPLC_SERIAL_PORT", str(caught.exception))

    def test_the_esp32s3_is_found_by_its_usb_serial_jtag_identifiers(self):
        """The image's console is the chip's native USB-Serial/JTAG (the board overlay), which Espressif identifies as 303A:1001."""
        self.assertEqual(resolve_port(None, board="esp32s3_devkitc", env={}, lister=lister(PICO, OTHER, ESP32S3)), "/dev/ttyACM1")

    def test_a_missing_pyserial_is_reported_as_a_port_error(self):
        def missing():
            raise PortError("pyserial is not installed")

        with self.assertRaises(PortError):
            resolve_port(None, board="rpi_pico", env={}, lister=missing)

    def test_the_missing_pyserial_message_names_the_interpreter_and_the_workspace_python(self):
        import importlib.util  # noqa: PLC0415
        import sys  # noqa: PLC0415
        from unittest import mock  # noqa: PLC0415

        # a fresh copy of the module: other test files replace list_serial_ports on the imported one
        spec = importlib.util.spec_from_file_location("hil_ports_fresh", hil_ports.__file__)
        fresh = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(fresh)
        with mock.patch.dict(sys.modules, {"serial": None, "serial.tools": None, "serial.tools.list_ports": None}):
            with self.assertRaises(fresh.PortError) as caught:
                fresh.list_serial_ports()
        self.assertIn(sys.executable, str(caught.exception))
        self.assertIn(".venv/bin/python3", str(caught.exception))


class SerialTransportTests(unittest.TestCase):
    """The port has one owner, and a Stop to a port that takes nothing ends instead of blocking without a limit."""

    def test_the_port_is_opened_exclusive_and_with_a_write_timeout(self):
        import hil_devices  # noqa: PLC0415

        created = []

        class FakeSerial:
            def __init__(self, *args, **kwargs):
                created.append((args, kwargs, []))
                self.port = args[0]
                self.writes = created[-1][2]

            def write(self, data):
                self.writes.append(data)
                return len(data)

            def close(self):
                pass

        with mock.patch.dict(os.environ), mock.patch.dict(sys.modules, {"serial": SimpleNamespace(Serial=FakeSerial, SerialTimeoutException=OSError)}):
            os.environ.pop("ZPLC_HIL_FORBID_SERIAL", None)
            hil_devices.SerialTransport("/dev/ttyACM9")
        self.assertEqual(len(created), 1)
        _args, kwargs, writes = created[0]
        self.assertIs(kwargs.get("exclusive"), True)
        self.assertEqual(kwargs.get("write_timeout"), 2)
        self.assertEqual(writes[:1], [hil_devices.SPOIL_LINE], "the line another program left typed is cleared before any command")

    def test_a_stop_that_the_port_does_not_take_ends_and_says_the_program_may_be_running(self):
        import hil_devices  # noqa: PLC0415
        import zplc_tester  # noqa: PLC0415
        from zplc_tester import ZPLCTester  # noqa: PLC0415

        class Full:
            kind = "serial"
            in_waiting = 0
            port = "/dev/fake"

            def write(self, data):
                raise OSError("Write timeout")

            def read(self, size=1):
                return b""

            def reset_input_buffer(self):
                pass

            def close(self):
                pass

        ticks = iter(range(100))
        self.assertFalse(zplc_tester.leave_stopped(ZPLCTester(transport=Full()), None, 3, lambda: next(ticks), lambda _: None))
        self.assertIn("THE PROGRAM MAY BE RUNNING", zplc_tester.MAY_BE_RUNNING)
        self.assertIsInstance(hil_devices.SerialTransport, type)


class BoardSerialPortTests(unittest.TestCase):
    """Only a real serial port can carry level hil evidence (LNK-014)."""

    def test_a_pseudo_terminal_is_not_a_board_serial_port(self):
        master, slave = os.openpty()
        self.addCleanup(os.close, master)
        self.addCleanup(os.close, slave)
        path = os.ttyname(slave)
        self.assertTrue(path.startswith("/dev/pts/"))
        with self.assertRaises(DeviceRefused) as caught:
            require_board_serial_port("serial", path)
        self.assertIn("pseudo-terminal", str(caught.exception))

    def test_a_link_to_a_pseudo_terminal_is_refused_after_resolving_it(self):
        master, slave = os.openpty()
        self.addCleanup(os.close, master)
        self.addCleanup(os.close, slave)
        target = os.ttyname(slave)
        with tempfile.TemporaryDirectory() as folder:
            link = os.path.join(folder, "board-port")
            os.symlink(target, link)
            with self.assertRaises(DeviceRefused) as caught:
                require_board_serial_port("serial", link)
        self.assertIn("pseudo-terminal", str(caught.exception))
        self.assertIn(target, str(caught.exception))

    def test_a_socket_is_not_a_board_serial_port(self):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "board.sock")
            server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            self.addCleanup(server.close)
            server.bind(path)
            with self.assertRaises(DeviceRefused) as caught:
                require_board_serial_port("serial", path)
        self.assertIn("socket", str(caught.exception))

    def test_the_fake_device_and_the_host_runtime_are_refused(self):
        for kind in ("fake", "null", "host-runtime"):
            with self.subTest(kind=kind), self.assertRaises(DeviceRefused) as caught:
                require_board_serial_port(kind, None)
            self.assertIn(kind, str(caught.exception))


if __name__ == "__main__":
    unittest.main()
