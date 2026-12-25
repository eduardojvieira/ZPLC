---
slug: /guides/retained-variables
id: retained-variables
title: Keep values across restarts
sidebar_label: Retained variables
description: 'Declare variables that keep their value when the program stops or the runtime restarts, and see what is saved, when, and what discards it.'
tags: [how-to, retain, persistence]
---

# Keep values across restarts

A retained variable keeps its value when the program stops and when the runtime starts again with the same program. Use one for a counter or a setpoint that must not fall back to its declared value after a restart.

:::warning Status of this page
Verified on the host, on the simulator and by build-time checks. On a board, no power cut has been put under test. Do not rely on retained values for recovery-critical state until the hardware record of your exact board exists ([Persistence and retained memory](../runtime/persistence.md#limits)).
:::

## 1. Declare the variable

Declare it in a `VAR RETAIN` block, or in `VAR_GLOBAL RETAIN` for a global:

```st runnable expect="Count=3" scans=3 scan_ms=10
PROGRAM Counter
VAR RETAIN
    Count : INT;
END_VAR

Count := Count + 1;
END_PROGRAM
```

The compiler places the variable in the retentive region of the process memory (4 KB by default). The declared initial value applies only when the region holds no saved state. The documentation check runs this program from a clean state: after three cycles `Count` is 3.

## 2. See it keep its value in the simulator

The native runtime of the simulator saves the region and restores it when you load the same program again.

1. Build the project and run it in the simulator, as in [Blink without hardware](../tutorials/blink-without-hardware.md).
2. Press **Stop**. The region is stored with the values of the last complete cycle.
3. Press **Run** again, or close and reopen ZPLC and run the same program. The counter continues from the value it had.

ZPLC keeps the store in the `native-simulation` folder of its user-data folder: `~/.config/ZPLC` on Linux, `~/Library/Application Support/ZPLC` on macOS and `%APPDATA%\ZPLC` on Windows. A `zplc_runtime` that you start yourself uses the folder that `ZPLC_PERSIST_ROOT` names, or the `.zplc` folder of your home directory. While the program runs, the region is stored at most once per interval (30 seconds by default) and only when it changed. The environment variable `ZPLC_RETAIN_SAVE_INTERVAL_MS` of the process that starts the runtime sets the interval. `0` turns periodic saves off, and a stop and a shutdown still store.

## 3. What discards the values

| Event                                                                             | Retained values                                                           |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **Stop** (Shift+F5) and **Run** again, with the same program                      | Restored                                                                  |
| ZPLC or the board starts again, with the same program                             | Restored, as they were the last time the region was stored                |
| A change that alters the built program, even one that only moves code             | Discarded: the program has another identity                               |
| A rebuild that gives the same program: nothing changed, or only comments or names | Restored, by place in memory and not by name                              |
| **Reset** (F8) in the simulation                                                  | Discarded: it is a cold restart, and they go back to their initial values |
| **Reset** (F8) on a board, or `zplc reset` in [its shell](../operations/shell.md) | Kept: the runtime stores them when it stops the program and restores them |
| Another program loaded                                                            | Discarded: the stored record belongs to the other program                 |
| A fault                                                                           | A stop of a faulted runtime stores nothing                                |

:::warning Two retained variables that exchange their names also exchange their values
The built program holds addresses, not names. If you exchange the names of two retained variables everywhere they appear, in the declarations and in the code, the built program is the same, and each variable starts with the value that the other one had. The `reason` is `restored`, so nothing warns you. To avoid it, add a statement to the program in the same change: it is then another program, and both variables start with their initial values. If you need the old values, write them down before you deploy. For the same reason, a variable that you rename keeps its value.
:::

The status of the runtime says which of these happened, with a `reason` such as `restored`, `none`, `identity_mismatch` or `layout_mismatch`. Read it in the field `retain` of the session status, or with `zplc sched status` on a board.

:::warning A board with the firmware of 2.0.0 or 2.0.1 can keep the values of another program
That firmware does not notice a changed program whose code has the same size as the one before, for example when only a constant changed. It restores the old values into the new program, and the `reason` is `restored`.

- To correct it, flash the firmware of a later release ([Flash the firmware](./flash-firmware.md)) and deploy the program again. The first start with the new firmware discards the retained values once, with the `reason` `identity_mismatch`, because the old record does not say which program wrote it. Write down the values you need before you flash.
- A program built with a later release is noticed even by that firmware: a changed program of the same size discards the values, with the `reason` `identity_mismatch`. The first program that you build with the later release and deploy discards them once, even if you changed nothing.
- The new firmware and the first build with the later release each discard the values. If the program runs between the two, whichever comes first, you lose them twice: the second time, you lose the values stored since the first. To lose them only once, flash the firmware and deploy the new build before you start the program.
- With a program built with 2.0.0 or 2.0.1, look at the `reason` after you deploy a changed program and before you start it. If it is `restored`, add a statement to the program, so that its code has another size, and deploy it again. Then look at the `reason` again: it is `identity_mismatch`, unless the new size is the size of the other record on the board, and then it is still `restored`. In that case, change the size once more.
- **Reset** does not help: on a board it keeps the values, and no command of the board clears them. The board keeps two records, so going back to a build of an earlier size can bring back the values of that size.
- A board that goes back from a later firmware to 2.0.0 or 2.0.1 depends on how many times the later firmware stored the region. If it stored it once or not at all, a record from before the update is still there: the board restores those old values, with the `reason` `restored`. If it stored it twice or more, both records are new, and the values start from zero, with the `reason` `identity_mismatch`. Look at the `reason` before you start the program.

The simulation of ZPLC 2.0.0 and 2.0.1 does the same, and there **Reset** (F8) discards the values.
:::

## 4. On a board

The profile of every shipped board sets `CONFIG_ZPLC_RETAIN_PERSIST=y`, so the retentive region comes back after a power cycle. A build without the option initialises the region at every start.

```ini
# firmware/app/boards/<board>.conf (set in every shipped board)
CONFIG_ZPLC_RETAIN_PERSIST=y
```

The write path has been tested on `native_sim`, and no board has been measured. A flash write can stall instruction fetch on a part that runs code from the same flash, and the erases per day are bounded by the flash budget of the board. A running program stores the region at most once per `CONFIG_ZPLC_RETAIN_SAVE_INTERVAL_S` (3600 s by default; every shipped board sets its own, from 60 to 600 s; 0 stores only on stop), and the build fails if the interval would wear the flash out. [Persistence and retained memory](../runtime/persistence.md#flash-wear-budget-per-board) has the wear budget of each board.

The Nucleo-H743ZI keeps its records in ZMS, which only `native_sim` has run. If the backend fails on a board, the region is initialised at every start and the status says `io_error`.

## What is verified, and what is not

| Part                                                          | Verified                                     | Level                 |
| ------------------------------------------------------------- | -------------------------------------------- | --------------------- |
| The record format, the alternating slots, restore and reasons | Tests with failures injected at every step   | Host and `native_sim` |
| Values survive a stop and a start of the native runtime       | Test of the native session                   | Host                  |
| **Reset** discards the values in the simulation               | One run of the native runtime, by hand       | Host                  |
| **Reset** keeps the values on a board                         | Read in the code of the firmware, not tested | None                  |
| A power cut on a board                                        | Not tested                                   | None                  |
| How long a flash write delays a cycle                         | Not measured                                 | None                  |

## See also

- [Persistence and retained memory](../runtime/persistence.md): the record, the reasons and the wear budget.
- [Safety and limitations](../safety-and-limitations.md).
