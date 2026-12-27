---
slug: /ide/preferences
id: preferences
title: 'Preferences and language'
sidebar_label: 'Preferences and language'
description: 'The settings of ZPLC that belong to you: theme, text size, density, language, autosave and the update check.'
tags: [ide, user-guide]
---

# Preferences and language

What you can set in ZPLC for yourself, what each preference is when you change nothing, and how ZPLC chooses its language.

## Preferences

Preferences belong to you, not to a project: they apply to every project and are kept for your user account. **Preferences** is a document of its own, open with or without a project: **Preferences** on the Welcome screen, **Open preferences** in the File menu (`Ctrl+,`, `Cmd+,` on macOS), or the name of a preference in the command palette, which opens the document at that setting. It holds the only theme control of ZPLC, the **Detailed output** switch of the Output tab, the preference **Before running and building** (**Save the project first** or **Ask before saving**) and, under **Assistant**, the provider of the optional AI assistant, with a **Test connection** button and examples of addresses, and under **Connect an AI agent (MCP)**, the connection of Claude Code, Cursor or VS Code (also in the command palette as **Connect an AI agent (MCP)**). The fields of the project are in **Project settings**; while a project is open, a button at the top of Preferences opens them.

| Preference                                 | Choices                                              | Default                                                                                                    |
| ------------------------------------------ | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Theme                                      | System, Light, Dark, High contrast                   | System                                                                                                     |
| Editor font size                           | 10 to 32 px                                          | 14 px                                                                                                      |
| Tab size                                   | 2, 3, 4 or 8 spaces                                  | 4; a file's own indentation does not override it                                                           |
| Density                                    | Comfortable, Compact                                 | Comfortable; compact scales the spacing of the whole window                                                |
| Language                                   | Automatic, English, Español                          | Automatic: it follows the language of the operating system (see [Interface language](#interface-language)) |
| Autosave                                   | Off, or after 5, 15, 30 or 60 seconds without typing | Off                                                                                                        |
| Before running and building                | Save the project first, Ask before saving            | Save the project first                                                                                     |
| Quality of the 3D plant                    | Automatic, Low, Medium, High                         | Automatic                                                                                                  |
| Show the minimap in the code editor        | On or off                                            | Off                                                                                                        |
| Detailed output                            | On or off                                            | Off                                                                                                        |
| Check for a newer release when ZPLC starts | On or off, and a **Check now** button                | Off                                                                                                        |

Autosave writes what **Save all** writes (the modified files, the scenes, their plant maps and the project settings), without a line in Output for each save. A file that cannot be written stays modified and is reported. Autosave waits while ZPLC asks you about a file that changed outside, and it leaves to you the settings that are not valid yet and those of a project whose migration you have not applied. Together with the recovery copies, a crash costs at most the typing of the last few seconds.

When you edit a plant that ships with ZPLC, or build one from the empty floor, autosave creates its files in the `scenes` folder of your project, as **Save all** does: `scenes/<name>.scene.json` and, once something is bound, `scenes/<name>.plant-map.json`. It never takes the name of a scene you already have: the new one gets a number, such as `Belt to sensor 2`. All that you change in one edit goes to that one scene, also what you save after **Done editing**. Once it is saved and the edit is closed, the plant document goes on with your scene, chosen in the list under its name, and the next edit writes to it. A notice says so, and the list adds "(your project)" to a scene of yours that has the name of an included plant. If the plant is running, that happens when you stop it. The included plant stays in the list as it was: choose it and press **Edit scene** to begin another scene of your own.

The update check asks the GitHub releases of this project for the latest published release and says whether it is newer than the running build. It sends nothing about you, downloads nothing and installs nothing; the answer is a version and a link. It never runs until you turn it on or press **Check now**.

Evidence level: host. `packages/zplc-ide/src/utils/appSettings.test.ts`, `packages/zplc-ide/src/store/autosave.test.ts` and `packages/zplc-ide/electron/updateCheck.test.ts` cover the settings, autosave and the update check, and journey 21 of `bun run test:journeys` changes them in the real application and restarts it.

## Interface language

The **Language** preference chooses the language of ZPLC: **Automatic**, **English** or **Español**. Automatic, the default, follows the language of the operating system (`es`, `es-AR` and `es-MX` give Spanish; every other language gives English). The choice applies at once, without a restart, and also sets the language of the Learn lessons. The Spanish text is neutral Latin American Spanish with impersonal or "usted" forms, as in an industrial manual.

The language and the theme are also kept in a small file in ZPLC's private user-data directory, so the next start already has the right menu language and window colour. A missing or damaged file falls back to English and the system theme.

Evidence level: host. `packages/zplc-ide/src/i18n/i18n.test.tsx` and `packages/zplc-ide/electron/shellPreferences.test.ts` cover the catalogs, the setting and the stored preferences.
