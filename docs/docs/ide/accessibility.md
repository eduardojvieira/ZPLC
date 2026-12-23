---
slug: /ide/accessibility
id: accessibility
title: 'Accessibility'
sidebar_label: 'Accessibility'
description: 'Using ZPLC with a keyboard and a screen reader: what the automated checks prove, and what they do not.'
tags: [ide, user-guide]
---

# Accessibility

ZPLC is built so that its main path can be used with a keyboard and a screen reader. This is what the automated checks prove, and what they do not.

- **Names.** Every field of a form has a label that a screen reader reads with it, and every icon-only button has a name. A CI rule fails the build for a field or an icon-only button without one.
- **Announcements.** Two hidden live regions, one polite for results and one assertive for faults, announce the result of a build, a save, a deploy, a test run, a connection change, and a variable forced or released. Whether the program is running is read from the status line.
- **Keyboard.** The path from opening a project to one Learn lesson can be completed with the keyboard alone: open, edit, build, simulate, watch, force, the deploy question and the lesson check. Tab and Shift+Tab walk the screen in reading order, and the command palette reaches every command. In the code editor Tab types a tab; press `Ctrl+M` (`Ctrl+Shift+M` on macOS) to make Tab move the focus out instead, and again to go back. Escape closes a dialog and gives the focus back to the control that opened it.
- **Controls and density.** Every control comes from one component kit, and a CI rule fails the build for a raw control, a native tooltip, a stock colour or text under 11 pixels. The **Density** preference resizes the controls, rows and spacing of the whole window.
- **Zoom.** `Ctrl` and plus, minus and 0 (`Cmd` on macOS) enlarge, shrink and reset the page, from the **View** menu.
- **What is checked.** Contrast is computed from the colours of the light, dark and high-contrast themes, and a check runs in the real application on Welcome, the four editors, each tab of the results panel, the sidebars, the settings, the palette, the shortcut reference and the deploy question, in each theme. It fails for text below 4.5 to 1 (3 to 1 for large text), a control without a name, a control that shows nothing when focused, a repeated identifier, a screen without a main region and a dialog without a name. These checks are structural and computed, not a test with a screen reader. Checking the main path with a screen reader on Windows and on macOS is a manual task done before the general release, and its result is recorded in the release checklist.

The evidence level of these checks is host: a window on Linux, not Windows or macOS.
