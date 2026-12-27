---
slug: /ide/commands
id: commands
title: 'Application menu, command palette and shortcuts'
sidebar_label: 'Menu, palette and shortcuts'
description: 'Where every command of ZPLC is: the application menu, the command palette and the keyboard shortcuts.'
tags: [ide, user-guide]
---

# Application menu, command palette and shortcuts

ZPLC keeps one list of commands, and every way to start a command reads it: the application menu, the command palette, the keyboard shortcuts, the hints in the tooltips and the shortcut reference. A command therefore does the same thing wherever you start it.

- **Application menu.** File, Edit, View, Project, Build, Online, Debug and Help, on Windows, Linux and macOS alike; macOS adds the menu of the application and Window. The menu is in the language of the **Language** preference. A packaged build has no reload or developer-tools item. The View menu keeps page zoom: Zoom in, Zoom out and Actual size, on `Ctrl` and plus, minus and 0 (`Cmd` on macOS).
- **Command palette.** Press `Ctrl+Shift+P` (`Cmd+Shift+P` on macOS), type a few letters, choose with the arrow keys and press Enter. With no letters it lists the commands. With letters it finds eight kinds of thing, in groups in this order: **Commands**, **Files**, **PLC objects**, **I/O points**, **Configuration editors**, **Lessons**, **Preferences** and **Scenes** (the `scene.json` and the `scenes/*.scene.json` of the open project folder). A group shows its best eight matches and a row such as **Show all 12 in Files** for the rest. Every command is in the palette, so each one is reachable from the keyboard even when it has no shortcut. A command that does not apply now, such as Deploy without a connection, is listed as not available and does not run.
- **Shortcut reference.** Open **Help** > **Keyboard shortcuts**, or press `Ctrl+K` and then `Ctrl+S`, to see every command with its shortcut.

| Shortcut                | Command                            |
| ----------------------- | ---------------------------------- |
| `Ctrl+S`                | Save                               |
| `Ctrl+B`                | Compile the project                |
| `F5`                    | Run, or resume when paused         |
| `Shift+F5`              | Stop                               |
| `F6`                    | Pause                              |
| `F10`                   | Step one cycle                     |
| `F8`                    | Reset the runtime                  |
| `Ctrl+Shift+P`          | Command palette                    |
| `Ctrl+,`                | Open preferences                   |
| `Ctrl+Shift+T`          | Run all tests                      |
| `Ctrl+Alt+C`            | Go to the command bar, and back    |
| `Ctrl+Shift+E`          | Show the project navigator         |
| `Ctrl+Shift+F`          | Search in the project              |
| `Ctrl+Alt+B`            | Show or hide the primary sidebar   |
| `Ctrl+Alt+I`            | Show or hide the secondary sidebar |
| `Ctrl+Alt+J`            | Show or hide the results panel     |
| `F12`                   | Go to definition                   |
| `Shift+F12`             | Find all references                |
| `Alt+Left`, `Alt+Right` | Go back, Go forward                |
| `Ctrl+K`, then `Ctrl+S` | Keyboard shortcuts                 |

`Cmd` replaces `Ctrl` on macOS. On macOS, Go back and Go forward are `Ctrl+-` and `Ctrl+Shift+-` (with the Control key itself), because `Option+Left` and `Option+Right` move the cursor by word in text. The shortcuts that act on a program (`F5`, `F6`, `F10`, `F8`, `Shift+F5`) leave a text field its own keys. `Ctrl+S` works in a field too: it first applies what you typed there, as leaving the field does, then saves the active document, and the focus stays in the field. A value the field does not accept stays in it, and nothing is saved: ZPLC says which field refused it. With a configuration editor or **Project settings** active, Save saves that configuration (`zplc.json`, or the plant map), not the program behind it.

**Commands that act on a device.** Connect, Disconnect, Deploy, Run, Pause, Stop, Step and Reset run the same action as the toolbar button of the same name, with the same checks and the same confirmation: Deploy still asks before it sends a program. They are controls for the person at the keyboard. The MCP tools and the optional AI provider have no access to them, and cannot flash, deploy, force, run or stop anything on a device or on a session a person runs.

Evidence level: host. `packages/zplc-ide/src/commands/commands.test.ts` and `packages/zplc-ide/electron/appMenu.test.ts` check that no two commands share a shortcut, that every menu item and palette entry is a registered command, that every command has a title in both languages, and the shape of the menu on Windows, Linux and macOS with a stand-in for the platform. The native menu has not been run on Windows or macOS.
