# Bench record, ZPLC 2.1

**Write no computer name, user, network name, password, user name, certificate or key chunk, token, passphrase, address or serial number; for a file, only its name. Initials are enough for the person. The bench scripts show secret values as `***`; the Terminal of ZPLC does not (see the sheet).**

One copy of this file for each board. The steps are in `tools/hil/BENCH-2.1.md`. Write **yes** when all of "Must be seen" was seen, **no** when
something was not, and **not done** for a step that you left out. After a **no**, write what you saw.

- Board:
- Date and initials:
- Commit of ZPLC and of the firmware (`zplc version`):
- `Dirty:`
- Echo program, the `SHA-256` of the file:
- Echo program, the `Identity`:
- Operating system:
- Second power source, and how it was checked:

| Step      | Yes, no or not done | What to write down                                                              | Value | Time |
| --------- | ------------------- | ------------------------------------------------------------------------------- | ----- | ---- |
| Echo must |                     | The run of 20 ms: PASSED or FAILED, and the name of the file                    |       |      |
| Echo can  |                     | The runs of 10 and 50 ms: the same                                              |       |      |
| Power     |                     | DO0 stayed on with the data cable out                                           |       |      |
| 1 must    |                     |                                                                                 |       |      |
| 2 must    |                     |                                                                                 |       |      |
| 3 must    |                     | How many boxes came                                                             |       |      |
| 4 must    |                     | The four times of the status bar                                                |       |      |
| 5 must    |                     | How long DO0 was on, and how many flashes of DO1                                |       |      |
| 6 must    |                     |                                                                                 |       |      |
| 7 must    |                     | Whether the mode went on                                                        |       |      |
| 8 must    |                     | From the pull to the LEDs off                                                   |       |      |
| 9 must    |                     | From the minimize to the LEDs off                                               |       |      |
| 10 must   |                     | From the pull to the LEDs off, and whether the window stayed open               |       |      |
| 11 must   |                     | From the answer to the LEDs off                                                 |       |      |
| B1 must   |                     |                                                                                 |       |      |
| B2 must   |                     | From the release to DO1 off                                                     |       |      |
| B3 can    |                     |                                                                                 |       |      |
| B4 must   |                     |                                                                                 |       |      |
| B5 must   |                     | The text of the notice                                                          |       |      |
| B6 can    |                     |                                                                                 |       |      |
| B7 must   |                     | The text of the notice, and whether DO0 stayed on                               |       |      |
| B8 can    |                     |                                                                                 |       |      |
| B9 must   |                     | From the pull to DO1 off, and whether DO0 stayed on                             |       |      |
| B10 once  |                     | How long DO1 stayed on with the window minimised, and which board it was        |       |      |
| R1 must   |                     | `Kept` and `Lost`                                                               |       |      |
| R2 must   |                     | `Kept`, `Lost` and the reason                                                   |       |      |
| R3 can    |                     | `Kept`, `Lost` and the reason                                                   |       |      |
| R4 must   |                     | The reason, `Kept` and `Lost`                                                   |       |      |
| S1 must   |                     | `Kept` before the cut and after, `Setpoint`, the reason, `save_errors`          |       |      |
| S2 must   |                     | `Order` with the same program, and with the other one                           |       |      |
| S3 must   |                     | The line `longest:`, the lines after it, and the name of the file               |       |      |
| S4 can    |                     | The notices, and how long each one stayed                                       |       |      |
| S5 can    |                     | What the writer printed, and `Order` with each program                          |       |      |
| S6 can    |                     | The first command of the first deploy and of the last, and the name of the file |       |      |

Everything else that you saw:
