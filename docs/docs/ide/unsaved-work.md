---
slug: /ide/unsaved-work
id: unsaved-work
title: 'Unsaved work and recovery'
sidebar_label: 'Unsaved work and recovery'
description: 'What happens to the text you have not saved when you close ZPLC or it stops, and where the copies are kept.'
tags: [ide, user-guide]
---

# Unsaved work and recovery

What happens to the text you have not saved: when you close, when ZPLC is killed or crashes, and where the copies are kept.

## Closing with unsaved changes

ZPLC never drops a modified file without asking. Closing a modified tab, closing the project, closing the window and quitting each ask to save, discard or cancel; **Cancel** and Escape keep everything as it was, and a save that fails keeps the file open and modified. A tab and the project ask the same question, **Unsaved changes before you close**, with **Cancel**, **Discard and close** and **Save and close** for a tab or **Save all and close** for the project. The reload shortcuts (`Ctrl+R`, `Ctrl+Shift+R`, `Cmd+R`) are absent from a packaged build.

## Recovering unsaved work

ZPLC keeps a copy of every modified file in its private user-data directory a second after you stop typing, and at least every few seconds while you keep typing. Saving a file, discarding it, or closing the project or the window and answering **Save** or **Discard** removes the copy, so a normal exit leaves nothing behind.

If ZPLC was killed or crashed, open the project again. A **Recover unsaved changes** dialog lists each file that had modified text, with the time the copy was kept. **Restore** puts the text back in the editor, still unsaved; **Discard** removes the copy. Closing the dialog decides nothing, and the copies are offered again next time. A copy that equals the file on disk, or whose file is gone, is removed without asking.

Limits: a project keeps copies of at most 256 files and about 64 MB of text, and changes to the project settings (`zplc.json`) are not copied yet.

Evidence level: host. `packages/zplc-ide/electron/recoveryStore.test.ts` covers the store, the messages and the timing, and journey 19 of `bun run test:journeys` kills the real application with SIGKILL, starts it again and restores the file.

## Where ZPLC keeps sessions and recovery copies

The list of recent projects, the session of each project and the recovery copies live in the user-data folder of ZPLC for your account (`%APPDATA%\ZPLC` on Windows), never in the project folder. They matter because a recovery copy holds the text of a modified file as you typed it, and a project file such as `zplc.json` can hold passwords. Each system keeps them from the other users of the computer in its own way:

| System          | How the files are protected                                                                                                                                                                                |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linux and macOS | ZPLC writes the files with mode `0600` and their folders with mode `0700`: only your account can read them.                                                                                                |
| Windows         | Windows has no such modes. The files live inside your user profile and inherit its access list, which gives no access to the other users who are not administrators. ZPLC does not change the access list. |

On both, an administrator of the computer can still read them.

Evidence level: host on Linux; on Windows, the Windows runner of CI, where a measurement listed only `SYSTEM`, `Administrators` and the account itself. `packages/zplc-ide/electron/sessionStore.test.ts`, `recentProjects.test.ts` and `recoveryStore.test.ts` check the modes on Linux and macOS; on Windows they check that each file is inside `USERPROFILE` and that the list `icacls` prints gives no read right to `Users`, `Everyone` or `Authenticated Users`. They only read the list.
