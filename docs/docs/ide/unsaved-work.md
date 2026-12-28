---
slug: /ide/unsaved-work
id: unsaved-work
title: 'Unsaved work and recovery'
sidebar_label: 'Unsaved work and recovery'
description: 'What happens to the work you have not saved when you close ZPLC or it stops, and where the copies are kept.'
tags: [ide, user-guide]
---

# Unsaved work and recovery

What happens to the work you have not saved: when you close, when ZPLC is killed or crashes, and where the copies are kept.

## Closing with unsaved changes

ZPLC never drops a modified file without asking. Closing a modified tab, closing the project, closing the window and quitting each ask to save, discard or cancel; **Cancel** and Escape keep everything as it was, and a save that fails keeps the file open and modified. A tab and the project ask the same question, **Unsaved changes before you close**, with **Cancel**, **Discard and close** and **Save and close** for a tab or **Save all and close** for the project. The reload shortcuts (`Ctrl+R`, `Ctrl+Shift+R`, `Cmd+R`) are absent from a packaged build.

## Recovering unsaved work

ZPLC keeps a copy of everything you have not saved in its private user-data directory: the modified text files, the scenes you edited (`scene.json` and the ones in `scenes`), the bindings of their plant maps and the project settings (`zplc.json`). The copy is made a second after your last change, and at least every few seconds while you go on. Saving a file, discarding it, or closing the project or the window and answering **Save** or **Discard** removes the copy, so a normal exit leaves nothing behind.

If ZPLC was killed or crashed, open the project again. A **Recover unsaved changes** dialog lists each file that had changes, with the time the copy was kept. **Restore**, which has the focus when the dialog opens, puts the changes back, still unsaved: the text in its editor, a scene and its bindings in the plant document and the plant map, the settings in **Project Settings**. **Discard** removes the copy. Closing the dialog decides nothing, and the copies are offered again next time. A copy that equals the file on disk is removed without asking, and so is one of a text file that is gone; a scene that was never saved is offered.

If a file changed on disk after its copy was made, for example because you updated the project with git before you opened it again, **Restore** puts your version back and asks at once which of the two to keep. Nothing is saved over the version on disk before you answer.

If only the page inside the window crashes, ZPLC asks whether to reload it. After **Reload**, open the project again: the same dialog offers the copies.

Limits: a project keeps copies of at most 256 files and about 64 MB of text. When ZPLC cannot keep the copies, for example because the disk is full, a notice says so: save your work then. What you did in the last second before a crash, the undo history, and what you typed in a field or a dialog and did not apply yet are not in the copies.

There is one copy per file. When `zplc.json` has unsaved changes in its own tab and in **Project settings**, the copy holds the ones of **Project settings**, and a notice says so.

Evidence level: host. `packages/zplc-ide/electron/recoveryStore.test.ts` covers the store, the messages and the timing, `packages/zplc-ide/src/store/noLostWork.test.ts` covers the scenes, the bindings and the settings, and two journeys of `bun run test:journeys` (19 and R4-14) kill the real application with SIGKILL, start it again and restore a text file and the project settings.

## Where ZPLC keeps sessions and recovery copies

The list of recent projects, the session of each project and the recovery copies live in the user-data folder of ZPLC for your account (`%APPDATA%\ZPLC` on Windows), never in the project folder. The last stage open in the lesson guide is one more small file there, holding only the lesson id and the stage key; it stays while the lesson is open, even when the guide is hidden or after ZPLC closes, and goes when the lesson closes or another project opens. They matter because a recovery copy holds the text of a modified file as you typed it, and a project file such as `zplc.json` can hold passwords. Each system keeps them from the other users of the computer in its own way:

| System          | How the files are protected                                                                                                                                                                                |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linux and macOS | ZPLC writes the files with mode `0600` and their folders with mode `0700`: only your account can read them.                                                                                                |
| Windows         | Windows has no such modes. The files live inside your user profile and inherit its access list, which gives no access to the other users who are not administrators. ZPLC does not change the access list. |

On both, an administrator of the computer can still read them.

Evidence level: host on Linux; on Windows, the Windows runner of CI, where a measurement listed only `SYSTEM`, `Administrators` and the account itself. `packages/zplc-ide/electron/sessionStore.test.ts`, `recentProjects.test.ts` and `recoveryStore.test.ts` check the modes on Linux and macOS; on Windows they check that each file is inside `USERPROFILE` and that the list `icacls` prints gives no read right to `Users`, `Everyone` or `Authenticated Users`. They only read the list.
