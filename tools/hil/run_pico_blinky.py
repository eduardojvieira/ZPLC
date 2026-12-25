"""Upload the pico_blinky project through the scheduler commands, start it and watch the output image for five seconds.

Exits non-zero when the program does not run or the output never changes (HIL-004).
"""
from zplc_tester import UploadError, ZPLCTester, cli

PROJECT = "packages/zplc-ide/projects/pico_blinky"


def run(tester=None):
    tester = tester or ZPLCTester()
    bytecode = tester.compile_project(PROJECT)
    print("Uploading bytecode to the scheduler...")
    tester.send("zplc stop")
    try:
        tester.send_program(bytecode, "zplc sched")
    except UploadError as error:
        tester.check("the program is accepted", False, str(error))
        tester.close()
        return tester.finish()
    tester.check("the program is accepted", True)
    states = []
    with tester.left_stopped():
        tester.send("zplc start")
        for _ in range(5):
            states.append(tuple(tester.peek(0x1000, 2)))
            tester.sleep(1.0)
    print("Output image while it runs:", states)
    tester.check("the output image has data", all(len(state) == 2 for state in states))
    tester.check("the output changes while it runs", len(set(states)) > 1, f"saw only {set(states)}")
    tester.close()
    return tester.finish()


if __name__ == "__main__":
    cli(run)
