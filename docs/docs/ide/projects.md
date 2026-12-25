---
slug: /ide/projects
id: projects
title: 'Projects, files and libraries'
sidebar_label: 'Projects and files'
description: 'Create and open a project, come back to it, work with its files and libraries, and move it to another computer.'
tags: [ide, user-guide]
---

# Projects, files and libraries

A project is a folder that you choose. This page shows how to create one and open it again, how to work with its files and its libraries, and how to move it to another computer as one file.

## Create and open projects

**New project**, on the Welcome screen and in the File menu, asks for four things: the project name, the folder it goes in, the target (the simulation on this computer, or a board of the manifest) and the language of the first program. The name starts as the name of the folder you choose, until you type another. The folder holds the project itself: ZPLC creates no folder inside it, and refuses a folder that already holds a `zplc.json`, a `.gitignore`, the first program or a `src/globals.st`. The new project has `src/main` in the chosen language, `src/globals.st`, empty, for its global variables, a main task that runs that program and the chosen target, and it builds without a change.

The Welcome screen also offers **Open project**, **Learn** and the bundled examples, grouped by topic and, inside a topic with several levels, by level (Beginner, Intermediate, Advanced). A project that cannot be opened is reported on the screen, next to the action, never in a system message box.

Evidence level: host. `packages/zplc-ide/src/project/newProject.test.ts` builds the first program of every language and checks the task that runs it, and journey 2b drives the dialog in the real application.

## Recent projects and session restore

Under **Recent**, the Welcome screen lists up to ten folders you opened before, most recent first, each with its name and when it was last opened. Choosing one reopens it without a folder dialog. A folder that was moved, deleted or replaced by a link is shown as not found, with a **Forget** button. Only a folder you chose through the system folder dialog is ever remembered.

For each project, ZPLC also remembers the open tabs, the active tab, the cursor and scroll position of each file, and the size of the editor and lower panels, and puts them back the next time the folder opens. Only paths and positions are stored in the session; unsaved text is kept separately and offered back only after a crash. A tab whose file no longer exists is dropped without a message. The list and the sessions live in ZPLC's private user-data directory, never in the project folder, and the session of a project that leaves the list is deleted the next time ZPLC starts.

Evidence level: host. `packages/zplc-ide/electron/recentProjects.test.ts` and `packages/zplc-ide/src/utils/sessionState.test.ts` cover the list and the session format, and journeys 12 and 14 of `bun run test:journeys` drive the real application.

## Files and folders in the project tree

In the Files mode of the navigator, the header has the buttons **New file** and **New folder**. A right click on a file or a folder, or `F2` for a rename, opens its actions:

| Action                         | What it does                                                                                                                                                                                                |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Rename**                     | Renames the file or folder on disk. Its open tab, unsaved text and breakpoints follow it, and a task that runs a renamed program is updated in `zplc.json` when the project settings have no unsaved edits. |
| **Duplicate**                  | Copies a file next to the original as `Name_copy.ext` (then `_copy2`, and so on), from the text the editor shows.                                                                                           |
| **Move to...**                 | Moves a file or a folder into another folder of the project. A program moved out of `src` is reported: the build reads only the files directly in `src`.                                                    |
| **Delete** / **Delete folder** | Removes it from disk after a confirmation that names any file in it with unsaved changes.                                                                                                                   |
| **New folder...**              | On a folder: makes a folder inside it.                                                                                                                                                                      |

ZPLC refuses a name that is taken, or that the build reads as the same as another program (case differences, `main.ld` and `main.ld.json`, the same name in another folder), and says so in the dialog without changing anything.

A change made outside ZPLC, by an editor, an agent or an MCP tool, is picked up while a project is open, without a restart. A file without unsaved changes reloads by itself, and a notice names it, with **What changed** (the lines that changed, as a difference) and **Restore** (writes back the version ZPLC had). A source file that was not open gets the same notice when ZPLC had indexed it. A file that was deleted closes. A file with unsaved changes asks **Keep my version** or **Load from disk** (for a deleted file, **Keep my version** or **Close file**), offers **Compare** to see both versions first, and nothing is overwritten before you answer: no save writes that file, autosave included. Each save also looks at the disk before it writes, so it asks when the change was not reported yet, in a network folder that reports none, or in a scene of `scenes`. When the `zplc.json` on disk cannot be read, ZPLC says why, keeps the settings it had and does not write over the file. A change to `zplc.json` reloads the project settings; when you have unsaved ones, the same prompt asks, with **Compare**, and so it does for `scene.json` and `plant-map.json` when the scene or its bindings have changes you have not saved. A reloaded file loses its build markers until the next build. A change under `tests/` lists the tests again, and a change to `scene.json` or `plant-map.json` reloads the plant view, returning it to live. A save made by ZPLC, including a scene save, is never taken for an outside change.

ZPLC writes text in UTF-8. A file that another tool wrote in Windows-1252 or UTF-16 opens with its letters, and a notice names the file and the encoding: saving it writes it in UTF-8. If the letters look wrong, close the file without saving; ZPLC did not touch it.

Evidence level: host. `packages/zplc-ide/src/project/treeOperations.test.ts` and `packages/zplc-ide/electron/projectWatcher.test.ts` cover the rules, and journeys 23 and 24 of `bun run test:journeys` drive the real application.

## Declarations and library folders

Under the file tree, the Files mode has a **Declarations** section, closed until you open it. Its heading shows how many declarations there are and how many files are not compiled. It lists the programs, function blocks, functions, interfaces and data types that the Structured Text files declare, grouped under their file, and choosing one opens its file with the cursor on its name.

The build reads the Structured Text files directly in `src` and directly in each **library folder** that `zplc.json` lists under `libraries`, and everything they declare is visible to every program:

```json
{ "libraries": ["lib", "vendor/acme"] }
```

A library is a relative path of plain names with `/`, inside the project and listed once; `src` and `tests` are not libraries. **Library folder...** in the Declarations section adds one and writes `zplc.json`, its **x** takes it away, and the file tree marks the folder `library`. The declarations of a library appear in the Declarations list, in the **Project** group of the Function Block Diagram and Ladder palettes, and in the completion and hover of the Structured Text editor.

A Structured Text file that is neither in `src` nor directly in a library folder is read by no build. ZPLC says so as the build does: the file is marked `not compiled` in the tree, the section lists its folder with a **List as library** button, and **Build** reports `SOURCE_NOT_COMPILED`. A folder inside a library is not read either; list it as a library of its own. A library folder that is renamed or deleted stays in the list, marked "not in the project", until you remove it. A project that waits for its version 1 migration cannot change its libraries until the migration is applied.

### A `.gvl` file from an earlier version

Up to version 2.0.1, a new project had its global variables in `src/globals.gvl`, a file that no build reads. If your project has a `.gvl` file, **Build** says so with a warning, and the project builds as before. ZPLC never changes, moves or deletes the file. A variable that only a `.gvl` file declares does not exist for your programs, and the editors do not offer it.

To use its variables:

1. Create a Structured Text file directly in `src` with a name that no other file has. The warning suggests one, for example `src/globals.st`.
2. Move the text of the `.gvl` file there, with its `VAR_GLOBAL` and `END_VAR`.
3. Select **Build**. If a name is declared twice, the build names it: keep one of the two declarations.
4. Delete the `.gvl` file when you no longer need it. The warning ends with it.

Evidence level: host. `packages/zplc-ide/src/project/libraries.test.ts` and `packages/zplc-ide/src/project/unlistedSources.test.ts` cover the rules, and journey 32 of `bun run test:journeys` lists a library in the real application and builds the project with it.

## Project archives

**Export project archive** (in the Build options menu and the File menu) writes the open project to one zip file that you choose in the system save dialog. **Import a project archive** (on the Welcome screen) reads one back into an equivalent project:

1. Choosing the archive reads it and writes nothing. A dialog says what it holds (files, folders and size), whose project it is and, for a version 1 project, the lines that migrating it changes in `zplc.json`.
2. **Choose a folder and import** asks for an empty folder, writes the files there byte for byte and opens the project. A folder that is not empty is refused, and an import that fails leaves the folder empty again.

The archive holds the files as they are on disk, so ZPLC asks you to save modified files first. It leaves out what the project tree hides (`node_modules`, `.git`, `build`, `dist` and `.vscode`) and links. An archive made on one machine is the same bytes as one made on another: entries sorted by path, stored without compression, dated 1980-01-01, names in UTF-8. ZPLC reads archives that other tools wrote, stored or deflated, and refuses one that holds an absolute path, a `..`, a name two systems read differently, a link, an encrypted entry, two files that differ only by case, a file that does not match its checksum, more than 4096 files, a file over 16 MiB or more than 64 MiB in all. **Export project**, next to it (**Export the project as JSON** in the File menu), writes the JSON document of the files and the configuration without its secrets; that document does not import.

Evidence level: host. `packages/zplc-ide/electron/projectArchiveZip.test.ts` covers the format, the refusals and a round trip on real folders, and journey 30 of `bun run test:journeys` exports and imports a project in the real application.
