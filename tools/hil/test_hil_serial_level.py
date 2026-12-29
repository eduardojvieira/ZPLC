#!/usr/bin/env python3
"""The level `serial-hil`: a run on the real board that a program made and that nobody watched.

It sits between `cross-build` and `human-hil`. Its record says who made the run and under which exception, it never holds
what only a person can say, and nothing of it, edited or copied, raises a board to `human-hil`. A record of an emulator
or of the host stays what it is.
"""
# ---- HIL-009, IO-015: the level of a record that a program made on a real board, and what it never becomes ----
import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

import hil_record

ROOT = Path(__file__).resolve().parents[2]
sys.path += [str(ROOT / "firmware/zephyr/scripts"), str(ROOT / "tools/docs")]
import zplc_boards  # noqa: E402

EXCEPTION = {"by": "the coordinator", "order": "bench by serial port, version 2", "date": "2026-12-28"}
EMULATOR = {"name": "rp2040js", "version": "1", "patch_sha256": None}


def run_record(level="serial-hil", **changes):
    value = hil_record.new_record("chain", level, {"id": "rpi_pico", "board_id": "rpi-pico-rp2040"}, EXCEPTION["by"],
                                  emulator=EMULATOR if level == "emulated" else None,
                                  exception=EXCEPTION if level == "serial-hil" else None)
    value["device"] = {"reported_board": "rpi_pico", "link": "serial", "zephyr_version": "4.5.1"}
    value["firmware"] = {"commit": "0123456789abcdef0123456789abcdef01234567", "version": "2.1.0", "dirty": False, "image_sha256": "a" * 64, "options_hash": "0" * 8}
    value["steps"] = [{"id": "output-pins", "title": "Outputs", "kind": "automatic", "result": "pass"}]
    value["result"] = "pass"
    value.update(changes)
    return value


def flat(**changes):
    summary, reason = hil_record.evidence_summary(run_record(), "run.json")
    assert summary is not None, reason
    return {**summary, **changes}


def level_of(*records):
    return zplc_boards.support_level_from_records("rpi-pico-rp2040", [(f"r{i}.json", r) for i, r in enumerate(records)])["level"]


class RunRecord(unittest.TestCase):
    def test_it_is_valid_and_says_who_and_under_which_exception(self):
        value = run_record()
        self.assertEqual(hil_record.validate(value), [])
        self.assertEqual((value["evidence"], value["evidence_level"], value["exception"]), ("serial-hil", "serial-hil", EXCEPTION))

    def test_without_its_exception_it_is_refused(self):
        value = run_record()
        del value["exception"]
        self.assertTrue(any("exception" in p for p in hil_record.validate(value)))
        for key in EXCEPTION:
            value = run_record(exception={k: v for k, v in EXCEPTION.items() if k != key})
            self.assertTrue(any(key in p for p in hil_record.validate(value)), key)
        self.assertTrue(hil_record.validate(run_record(exception={**EXCEPTION, "date": "yesterday"})))
        self.assertTrue(hil_record.validate(run_record(exception={**EXCEPTION, "by": ""})))

    def test_the_level_follows_what_ran_both_ways(self):
        for evidence, level in (("serial-hil", "hardware"), ("serial-hil", "community-reported"), ("serial-hil", None), ("hardware", "serial-hil"),
                                ("emulated", "serial-hil"), ("host-runtime", "serial-hil"), ("fake", "serial-hil")):
            value = run_record(evidence=evidence, evidence_level=level)
            self.assertTrue(any("evidence_level" in p for p in hil_record.validate(value)), (evidence, level))
        self.assertTrue(hil_record.validate(run_record(evidence="human-hil", evidence_level="human-hil")), "no record carries the name of a support level that a person gives")

    def test_nobody_confirmed_a_step_of_it(self):
        for key, said in (("confirmed_at", "2026-12-28T10:00:00Z"), ("confirmed_identity", "rpi_pico")):
            value = run_record()
            value["steps"][0][key] = said
            self.assertTrue(any("confirm" in p for p in hil_record.validate(value)), key)
        value = run_record()
        value["steps"][0]["measurements"] = {"confirmed_by": "person"}
        self.assertTrue(any("confirm" in p for p in hil_record.validate(value)))

    def test_only_it_carries_an_exception_and_it_names_no_emulator(self):
        for level in ("hardware", "emulated"):
            self.assertTrue(any("exception" in p for p in hil_record.validate({**run_record(level), "exception": EXCEPTION})), level)
        self.assertTrue(any("emulator" in p for p in hil_record.validate({**run_record(), "emulator": EMULATOR})))

    def test_it_comes_through_a_serial_link(self):
        for link in ("host-runtime", "fake"):
            value = run_record()
            value["device"]["link"] = link
            self.assertTrue(any("link" in p for p in hil_record.validate(value)), link)


class EvidenceRecord(unittest.TestCase):
    def test_it_names_the_level_the_exception_and_the_zephyr_version(self):
        value = flat()
        self.assertEqual((value["evidence"], value["evidence_level"], value["exception"], value["zephyr_version"]), ("serial-hil", "serial-hil", EXCEPTION, "4.5.1"))
        self.assertNotIn("confirmed", json.dumps(value))

    def test_an_emulated_run_stays_emulated(self):
        value, _ = hil_record.evidence_summary(run_record("emulated"), "run.json")
        self.assertEqual((value["evidence"], value["evidence_level"]), ("emulated", "emulated"))
        self.assertNotIn("exception", value)

    def test_a_run_on_the_host_gives_none(self):
        value = run_record("host-runtime")
        self.assertIsNone(hil_record.evidence_summary(value, "run.json")[0])


class SupportLevel(unittest.TestCase):
    def test_a_pass_raises_the_board_to_serial_hil_and_no_further(self):
        self.assertEqual(level_of(), "cross-build")
        self.assertEqual(level_of(flat()), "serial-hil")
        self.assertEqual(level_of(flat(), flat(), flat()), "serial-hil", "however many there are")
        self.assertEqual(level_of(flat(result="fail")), "cross-build")

    def test_a_record_of_a_person_goes_above_it(self):
        person = {**flat(evidence="hardware", evidence_level="hardware")}
        del person["exception"]
        self.assertEqual(level_of(person), "human-hil")
        self.assertEqual(level_of(flat(), person), "human-hil")
        self.assertEqual(level_of(flat(), {**person, "result": "fail"}), "serial-hil")

    def test_an_edited_or_copied_level_raises_nothing(self):
        for changes in ({"evidence_level": "hardware"}, {"evidence": "hardware", "evidence_level": "hardware"}, {"evidence_level": "human-hil"},
                        {"evidence": "hardware"}, {"evidence": "emulated"}, {"evidence_level": "emulated"}):
            self.assertEqual(level_of(flat(**changes)), "cross-build", changes)
        bare = flat()
        del bare["evidence_level"]
        self.assertEqual(level_of(bare), "cross-build", "a serial-hil record always says its level")

    def test_an_emulator_or_the_host_is_never_it(self):
        emulated, _ = hil_record.evidence_summary(run_record("emulated"), "run.json")
        for changes in ({}, {"evidence_level": "serial-hil"}, {"evidence_level": "serial-hil", "exception": EXCEPTION},
                        {"evidence": "serial-hil", "evidence_level": "serial-hil", "exception": EXCEPTION}):
            self.assertEqual(level_of({**emulated, **changes}), "cross-build", changes)
        self.assertEqual(level_of(flat(evidence="host-runtime")), "cross-build")

    def test_without_a_whole_exception_it_raises_nothing(self):
        for key in EXCEPTION:
            self.assertEqual(level_of(flat(exception={k: v for k, v in EXCEPTION.items() if k != key})), "cross-build", key)
        self.assertEqual(level_of(flat(exception=None)), "cross-build")

    def test_each_record_listed_says_its_own_level(self):
        person = flat(evidence="hardware", evidence_level="hardware")
        del person["exception"]
        listed = zplc_boards.support_level_from_records("rpi-pico-rp2040", [("s.json", flat()), ("p.json", person)])["records"]
        self.assertEqual([(r["ref"], r["level"]) for r in listed], [("s.json", "serial-hil"), ("p.json", "human-hil")])

    def test_the_hardware_watchdog_stays_off_at_this_level(self):
        """RT-020 asks for a record of the outputs that a person saw: this one does not turn the watchdog on in a shipped profile."""
        board = copy.deepcopy(next(b for b in zplc_boards.load_manifest(ROOT / "firmware/app/boards/boards.json") if b["ide_id"] == "rpi_pico"))
        with tempfile.TemporaryDirectory() as directory:
            (Path(directory) / "s.json").write_text(json.dumps(flat()))
            board["evidence_refs"] = ["s.json"]
            self.assertEqual(zplc_boards.support_level(board, Path(directory))["level"], "serial-hil")
            self.assertEqual(zplc_boards.validate_watchdog(board, Path(directory)), [])
            board["watchdog"]["enabled"] = True
            self.assertTrue(zplc_boards.validate_watchdog(board, Path(directory)))


class GeneratedReference(unittest.TestCase):
    """The board table of the hardware support page, with a manifest that lists records nobody has made yet."""

    def table(self, spanish, **levels):
        import generate_board_reference as generator  # noqa: PLC0415

        boards = generator.load_boards()
        given = {b["ide_id"]: {"level": levels.get(b["ide_id"], "cross-build"),
                               "records": [{"ref": "r.json", "level": levels[b["ide_id"]], "firmware_version": "2.1.0", "commit": "0123456789", "result": "pass"}]
                               if b["ide_id"] in levels else []} for b in boards}
        before, generator.support = generator.support, lambda board: given[board["ide_id"]]
        try:
            return generator.render_support_table(boards, spanish), generator.render_board_reference(boards, spanish)
        finally:
            generator.support = before

    def test_a_serial_hil_board_is_not_counted_as_one_with_a_hardware_record_of_a_person(self):
        table, page = self.table(False, rpi_pico="serial-hil")
        row = next(line for line in table.splitlines() if "`rpi_pico`" in line)
        self.assertIn("| `serial-hil` | serial-hil: pass on 2.1.0 (`0123456`) |", row)
        self.assertIn("1 of 7 boards ran by serial port only (`serial-hil`): the chip read its own pins, and nobody measured an output from outside.", table)
        self.assertNotIn("human-hil", table)
        self.assertNotIn("have a passing hardware record", table)
        self.assertIn("- **Support level:** serial-hil", page)
        self.assertIn("`r.json`: serial-hil, firmware 2.1.0", page)

    def test_both_levels_are_told_apart_in_both_languages(self):
        table, _ = self.table(False, rpi_pico="serial-hil", esp32s3_devkitc="human-hil")
        self.assertIn("1 of 7 boards have a hardware record that a person made and that passed (`human-hil`).", table)
        self.assertIn("1 of 7 boards ran by serial port only", table)
        table, page = self.table(True, rpi_pico="serial-hil", esp32s3_devkitc="human-hil")
        self.assertIn("1 de 7 placas tienen un registro de hardware hecho por una persona y que pasó (`human-hil`).", table)
        self.assertIn("1 de 7 placas corrieron solo por puerto serie (`serial-hil`): el chip leyó sus propios pines y nadie midió una salida desde afuera.", table)
        self.assertIn("serial-hil: pass en 2.1.0", table)
        self.assertIn("- **Nivel de compatibilidad:** serial-hil", page)


if __name__ == "__main__":
    unittest.main()
