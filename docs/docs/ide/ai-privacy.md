---
slug: /ide/ai-privacy
id: ai-privacy
title: AI, Privacy, and Human Review
sidebar_label: AI and Privacy
description: What ZPLC sends to an opted-in provider, what it redacts, and what automation cannot do.
tags: [ide, ai, privacy]
---

# AI, Privacy, and Human Review

AI is optional in ZPLC. It can explain, plan and propose a change, and it can suggest editor actions and a few display settings. It does not approve its own result, it does not save anything, and it does not operate physical equipment. Every proposal reaches you as something you review and apply with a click.

From a clean install to a failed plant scenario explained and two reviewed changes saved, one in Structured Text and one in a graphical language, the path has 15 steps: the three of [the install](../getting-started/install.md), the setup below, and the work of this page. Plan on about 30 minutes: 5 for the install, 3 for the setup, and about 20 for the assistant's work, with the time it takes you to read and review.

## Quick path

1. Set up a provider in **Preferences** and opt in before you send a request: [Set up the provider](#set-up-the-provider).
2. Read the **Context preview** of the Assistant. It names the mode, the program the host rereads and the project summary that will be sent. Remove an attached context with **Remove the attached context**; to send no program, make a document that is not a program the active one, and the preview says "No saved program is open, so none is sent."
3. Review the proposed change file by file, with the compile and scenario result of the isolated run.
4. Press **Save reviewed change** only for a change you accept.

## Set up the provider

The Assistant is offered only while a provider is configured. Open **Preferences** (`Ctrl+,`, or **Open preferences** in the command palette) and find the section **Assistant**:

1. Tick **Enabled**.
2. Enter the **Endpoint**: an `https://` address of a hosted provider, such as `https://api.openai.com`, or a model on this computer, such as `http://localhost:11434` (Ollama) or `http://localhost:1234` (another local server). ZPLC sends its requests to `<endpoint>/v1/chat/completions`, so any provider that serves that request works. [Data boundary](#data-boundary) says which addresses are allowed.
3. Enter the **Model** the provider names, then press **Save configuration**. The section says "Configuration saved."
4. For a hosted provider, type the key in **API key** and press **Store key**. The field is cleared and the section says "Key stored." The key is kept by the safe storage of the operating system and never shown again; **Clear key** removes it. On Linux that storage is the GNOME keyring (libsecret) or KWallet: without one, the section says that this computer has no safe store for the key, and no key is kept. A model on this computer needs no key.
5. Press **Test connection**. It sends the word `ping` and no project data, and answers "The connection works (120 ms)." with the time it took, or what is wrong and what to do.

Then open the Assistant with **Show the Assistant** in the command palette. It sits in the secondary sidebar.

## What the assistant reads

Every request in the in-app assistant (Ask, Plan, Edit and Debug) can carry three things. The host reads them from the saved project, never from unsaved editor content.

- **The open program**, in any of the five languages: Structured Text (`.st`), Instruction List (`.il`), Ladder (`.ld.json`), Function Block Diagram (`.fbd.json`) or Sequential Function Chart (`.sfc.json`), directly in `src`, up to 64 KiB. Edit mode needs it saved and unmodified, because the proposal is checked against it. In the other modes, a program that holds a known sensitive pattern is left out and the request goes on without it.
- **A project summary**: the list of programs in `src` (at most 128), the tasks, and `zplc.json` without its sensitive fields.
- **The context of the project**, from the same reader the MCP server uses and under the same bounds (lists of at most 64 items, text of at most 256 characters):
  - the scene's parts and the plant map's signals, the scenarios of `tests` with their timing and the signals each expectation reads, not the values it expects;
  - when you open the Assistant from a failed test, the checks that failed (at most 4 scenarios, 8 assertions of each, 8 checks of each), with what was expected and observed;
  - when you open it from a problem, that diagnostic with its message (at most 256 characters), its place and the diagram element. In Debug mode without an attached problem, the code and the place of the problems of the open Structured Text program, without their message, at most 32;
  - in a lesson, its goal, objectives and hints. The stage you are at is not sent.

  If the whole request would pass 128 KiB, ZPLC drops, in this order, the earlier turns of the conversation, the manifest, the scenarios that did not fail, the parts of the scene, the older trace samples and the tasks. The prompt, the open program, the failed checks, the diagnostics and the lesson goal stay.

Debug mode adds up to 32 samples of the last simulation. Each holds a time and the count of scans, and no variable of the program.

In a lesson the assistant gives a hint first, and a solution only when you ask for it plainly and the hide-solutions setting is off. ZPLC reads that setting in the main process, from a file in the application data folder, never from the request. When solutions are hidden, or the setting cannot be read, the context carries no solution and no last hint, and the assistant is told to give guidance only. ZPLC knows the lesson from the open folder, so this holds from every way into the Assistant and in every mode, also after you remove the attached context: an answer that comes with a change shows its explanation, and the change is not offered. The assistant never marks a lesson as passed; only **Check** does.

## Open the Assistant from where the question arises

The Assistant has one name in the whole interface and four ways in. Each opens it with its context already attached, as a chip above the request that you can remove with **Remove the attached context** before you send. The chip adds fields to the same request described above; it is not a second copy of your project.

| From                                                                                                                                  | Mode  | What is attached                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------- | ----- | ---------------------------------------------------------------------------------- |
| A row of the Problems tab, **Explain with Assistant**                                                                                 | Debug | The diagnostic: its code, message, file, line, column and diagram element          |
| A failed test in the Test results tab, **Explain this failure**                                                                       | Debug | The test, the failed expectation with its time, and what was expected and observed |
| The lesson guide, **Ask the Assistant for a hint**                                                                                    | Ask   | The lesson. The request asks for a hint and not for the solution                   |
| The context menu of a Structured Text or Instruction List editor, or **Ask the Assistant about the selection** in the command palette | Ask   | The selected lines, or in a diagram the selected rung, block, step or transition   |

The buttons appear only while an AI provider is configured. You can change the mode and edit the request before you send it.

The mode buttons are **Ask**, **Plan**, **Edit** and **Debug** (**Preguntar**, **Planificar**, **Editar** and **Depurar** in Spanish); hover over one to read when to use it. Only **Edit** offers a change to your files. When an answer of another mode comes with one, the Assistant shows the explanation, says that there was a change, and does not hand it on.

A file, a line or an element that the answer names (`src/Main.st:14`, `rung:r1`) is a button when the open project has it, and a click opens that place. Text that only looks like a place stays text. The Assistant never says that a lesson is passed: only **Check** does that.

**Explain a failed plant scenario.** After a run in the Tests activity, press **Explain this failure** on the failed test of the Test results tab, then **Send request**. The request carries the failed expectation, with its time, the signal and what was expected and observed, such as `fact:count:EyeFar: expected true, observed false` for an expectation that had to come true within 8000 ms. It carries no other value of the run: not the variables of the program, nor the other plant facts. The answer can therefore name the fact and the moment of the failure and look for the cause in the program, for example: "No box reached the far sensor within the 8000 ms the scenario allows. The program never writes BeltToSensor.Run, so the belt cannot start." The answer is the provider's explanation, not evidence; run the scenario again to know.

**Follow-up questions.** The Assistant remembers the last three exchanges of the conversation, so you can ask for a hint and then follow up without explaining again. They are kept in the window only, each at most 2 KiB, and an earlier answer that holds something that looks like a key is not sent back. **New conversation** starts again, and so does opening another project.

## What the assistant never receives

| Item                                   | Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Provider configuration and key         | The endpoint and the key are never in the messages sent to the model. The key is used only as the credential of the request. The model name is sent to the endpoint because the request needs it                                                                                                                                                                                                                                                                                                             |
| Sensitive fields of `zplc.json`        | `network.wifi.password`, `communication.mqtt.password`, `communication.mqtt.azureSasKey`, `communication.mqtt.clientKeyPath` and `communication.mqtt.awsClaimKeyPath` are removed. So is any field whose name contains password, passwd, pwd, secret, token, credential, apikey, accesskey, privatekey, saskey, clientkey, bearer or psk, or ends in pass, in any letter case, with or without a value. The rule is wider than the project's own on purpose: a harmless field with such a name is hidden too |
| Application settings                   | Autosave, update check, lesson unlock and hide-solutions are not in the context, and the assistant cannot propose them                                                                                                                                                                                                                                                                                                                                                                                       |
| Editor content that is not saved       | Not sent. The host rereads the saved file                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Terminal, serial port, device or shell | No field of a request can name one. Anything outside the fields of the request (workspace, mode, prompt, active file, diagnostics, trace, the context of the project and the last exchanges of the conversation) is refused before the provider is called                                                                                                                                                                                                                                                    |

## Every field of a request

A request to the provider has these fields and no other; a field that is not here is refused before the provider is called. The host checks each one and bounds it.

| Field             | What it carries                                                                                                                                                  | Bounds                                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `workspaceId`     | The identifier of the open project, never a path                                                                                                                 | One identifier of the form the host issued                                                                      |
| `mode`            | Ask, Plan, Edit or Debug                                                                                                                                         | One of the four                                                                                                 |
| `prompt`          | Your text                                                                                                                                                        | Not empty, at most 4 KiB; a known secret pattern rejects the request                                            |
| `activeFile`      | The open program of `src`: its identifier and path. The host rereads its saved text                                                                              | A program of the five languages, up to 64 KiB                                                                   |
| `diagnostics`     | The diagnostics: code, message, file, line, column and diagram element                                                                                           | At most 32; a message of at most 256 characters                                                                 |
| `trace`           | Samples of a host run: time, signal and value. Debug mode only. ZPLC sends the count of scans as the only signal                                                 | At most 32 samples; a time up to 24 hours; a value that is a boolean or a finite number                         |
| `failedScenarios` | The checks that failed: the scenario, each failed expectation with its time, and what was expected and observed                                                  | At most 4 scenarios, 8 expectations of each and 8 checks of each; a text value of at most 64 characters         |
| `facts`           | Plant facts, named `fact:...`. The request accepts them, and no screen of ZPLC sends any                                                                         | At most 32; each a boolean or a finite number                                                                   |
| `selection`       | The lines you selected in the open program, or one rung, block, step or transition of a diagram                                                                  | The text of lines at most 4 KiB                                                                                 |
| `lessonContext`   | The identifier of the lesson, when you ask for a hint. The request accepts a stage too, and ZPLC sends none. The goal, objectives and hints are read by the host | Two short names                                                                                                 |
| `locale`          | The interface language                                                                                                                                           | `en` or `es`                                                                                                    |
| `history`         | The earlier turns of this conversation, oldest first                                                                                                             | At most three exchanges (six turns), each text at most 2048 UTF-8 bytes, cut at a whole character; no empty one |

The host adds, from the saved project and under its own bounds, the project summary and the context of the project that [What the assistant reads](#what-the-assistant-reads) describes. The whole request is at most 128 KiB.

## Data boundary

| Item              | ZPLC behavior                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Provider endpoint | An `https://` address, or a model on this computer over `http://` at exactly `localhost`, `127.0.0.1` or `[::1]`. Any other address, a name that only starts like `localhost`, a redirect, a user name or a query is refused. A local endpoint needs no key and no key is sent unless you stored one. Examples: `https://api.openai.com`, `http://localhost:11434`, `http://localhost:1234`                                          |
| Connection test   | **Test connection** in the assistant settings sends one request of the word `ping` and one answer token to the saved endpoint, with no project data. It answers how long it took, or what is wrong and what to do: the address, the key, the model, the rate limit, the server or the network. An address that is not allowed gets a plain message: use https, or http only to localhost, 127.0.0.1 or [::1]. It never shows the key |
| Provider key      | Stored through the operating system safe-storage or vault integration                                                                                                                                                                                                                                                                                                                                                                |
| Automatic context | The open program and the project summary above, under size limits. A known sensitive pattern in the prompt, the diagnostics or the trace rejects the request before any provider call. In Edit mode the same pattern in the open program rejects it. In the other modes, the program, the tasks and the manifest that hold such a pattern are left out without a message, and the request goes on without them                       |
| Prompt warning    | ZPLC warns you not to paste secrets                                                                                                                                                                                                                                                                                                                                                                                                  |
| Candidate change  | Kept isolated until you review and save it                                                                                                                                                                                                                                                                                                                                                                                           |
| Success message   | Derived from compiler, test and simulation evidence, not from provider prose                                                                                                                                                                                                                                                                                                                                                         |

## What the assistant can propose

### A change set of up to four files

In Edit mode a proposal is one change set of at most four files. Each file replaces a program in `src`, creates a new program in `src`, or replaces `zplc.json`. Deleting a file is not offered. Before you see the set:

- A Ladder, FBD or SFC file has to load the way the editors load it. If it does not, the answer is shown as not valid, with up to five violations, and nothing is reviewed. A file that loads is rewritten in the editors' own stable form.
- `zplc.json` is rewritten the way ZPLC writes it. A change that sets a value in a sensitive field is refused, and so is a new file whose name the build reads as an existing program.
- The whole set is compiled and run against the project's scenarios on a copy of the saved project, on the host simulation. The project on disk is not touched by this run.

The review document of the editor area then shows one difference per file, marked as changed or new. A Ladder, FBD or SFC file is shown as the difference of its JSON text, in the editors' stable form; after **Save reviewed change**, open it to see the diagram drawn. The **Save reviewed change** button appears only when the isolated run passed. When it did not, the review says why: the file, the line and the message of the compiler, or the scenario that failed with what was expected and observed. A new program needs a task of its own in the `zplc.json` change of the same set, because a task runs exactly one program. The assistant is told so, but a program without a task is still allowed.

### Nothing is written before you save

Until you press **Save reviewed change**, no file is written, nothing is loaded into the editor as an unsaved change, and so autosave has nothing to save. If a file moved on disk, or you edited an affected file, after the answer arrived, the review says it is no longer current and you review again. An affected file with unsaved changes of your own must be saved first.

### Save writes file by file, and does not roll back

**Save reviewed change** writes the new programs first, then the replaced programs, and `zplc.json` last, through the same save you use yourself. If one write fails, the later files are not written and the earlier ones stay written. There is no rollback. The review document says the review could not be completed, and Output carries a line that names the file where the save stopped and says how many files were written, whether or not the file was open. The store may add its own failure line, for example `Failed to save Main.st: …`. Check the project before you build, and use your version control to return to the previous state.

### Editor actions and display settings

An answer may also carry up to six proposals, each shown as a button with a label that says what it will do:

- open a program file, go to a line of it, or select a rung, block, step or transition of a Ladder, FBD or SFC diagram;
- compile, generate Structured Text from the open diagram, or switch to the simulator, which is offered only while no device is connected;
- set the theme, the language, the density, the editor font size or the tab size. The button shows the current value and the proposed one.

Each proposal is checked against your project when it arrives. The file, the line or the element has to exist, otherwise the button is disabled and says why. Nothing runs until you click it, and then it runs the way your own click would: the same navigation as a problem in the Problems tab, the same command as the menu, the same setter as the settings screen.

Never proposable:

- any command that acts on a device (connect, disconnect, deploy, run, pause, stop, step, reset);
- the switch to the simulator while a device is connected, because it would disconnect the device;
- the download of a program, the hardware mode, the provider configuration and its key, the update check, autosave, the lesson unlock and hide-solutions.

An answer that contains one of these is shown as not trusted and offers no button. The provider cannot return tool calls: an answer that carries one is refused.

## Important limit

Known-pattern rejection is a safeguard, not a guarantee. An arbitrary secret literal that does not match a known pattern can still be sent to the selected provider. Do not enter credentials, private keys, production addresses or raw sensitive logs. Review the provider's terms and your organization's policy before you opt in.

## Physical boundary

AI and the local MCP server can inspect, validate, compile, test, simulate and read bounded trace and evidence. The MCP server also writes project files inside the project folder, checked first, and runs debugging sessions in a host simulation that it starts for the agent alone. AI and MCP never force I/O, change RUN/STOP, flash, deploy or open a serial port on hardware or on a session a person runs, and they never attach to your running simulation, enter plant I/O mode, run a shell, perform recovery or write a hardware record (AGENTS.md rule 8). An agent may set inputs and step a simulator that is private to it, one the MCP server starts for that agent alone; that is not a force, and it never reaches your simulator or your controller. Its results are host evidence, not evidence of hardware. Those physical actions stay explicit human flows in the ZPLC interface.

### No path to the device link

The tools of the local MCP server are fixed, and [the MCP reference](../reference/mcp.md) lists them all. None takes a port, a device or the session of a person (the `sessionId` of the `debug_` tools names a private simulation of the server), none opens a serial port or a socket, and the program that serves them is built without the modules that do.

A request to the AI provider carries the workspace, the mode, the prompt, the active file, diagnostics, trace samples and the context of the project (failed checks, a selection, the lesson you are in and the interface language), each validated and bounded. It never carries an address, a port, a session or the hide-solutions setting. The active file is a program of `src` in any of the five languages. Anything else is refused before it reaches the provider.

A test enumerates the registered tools and resources from the live server, checks the module graph of the server and of the provider, and runs the tools with a trap on every socket and serial entry point (`packages/zplc-ide/src/mcp/deviceLink.test.ts`, `packages/zplc-ide/electron/aiDeviceLink.test.ts`). The local MCP server also has read-only resources that return a program's source text and language, the scene, the plant map, the scenarios, the lesson goal, the file formats and your course progress. Only `workspace_write` writes, inside the project folder and after `workspace_check_write` passes; it never deletes or renames a file, writes a credential or reads outside the folder. See [Use an AI assistant and MCP safely](../guides/ai-and-mcp.md).

## Evidence before acceptance

A useful candidate includes its diagnostics, compile result, scenario result and trace where available. Provider text is explanation. Tools are the source of verification. If the evidence is missing or fails, reject or revise the candidate.

## What is verified, and what is not

| Part                                                                                                                                                                                                                                                                                      | Verified                                                                                                                                              | Level |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| The request carries the open program of each of the five languages in every mode and a project summary without credential fields, and none of the settings or provider configuration                                                                                                      | `packages/zplc-ide/electron/aiProvider.test.ts` and `electron/security.test.ts`                                                                       | Host  |
| A change set has at most four files, creates, replaces and changes `zplc.json`, and refuses a credential, a name clash, a wrong mode and a change with a field it does not know; other keys of the answer are ignored, except tool calls and a top-level `replacement`, which are refused | `electron/aiProvider.test.ts`, `electron/security.test.ts`, `src/cli/changeSet.test.ts`                                                               | Host  |
| Ladder, FBD and SFC files are validated and normalized, and the manifest is written as ZPLC writes it                                                                                                                                                                                     | `src/ai/changeSetPrepare.test.ts`, `src/components/agent/agentResponse.test.ts`                                                                       | Host  |
| The change set is compiled and scenario-tested on a copy and the base is not written                                                                                                                                                                                                      | `src/cli/changeSet.test.ts` on the native POSIX runtime                                                                                               | Host  |
| The review shows each file, nothing is written or loaded into the editor before Save, and Save writes new programs, replaced programs and the manifest in that order and stops at the first failure                                                                                       | `src/components/agent/changeSetReview.test.ts`, `src/components/ConsoleChangesTrace.dom.test.tsx`                                                     | Host  |
| A person's reviewed change is saved by a click in the running application, and ZPLC works without the assistant                                                                                                                                                                           | Journey 43 of `bun run test:journeys`                                                                                                                 | Host  |
| The security properties of the running application hold                                                                                                                                                                                                                                   | Journey 38 of `bun run test:journeys`                                                                                                                 | Host  |
| No proposal can be a physical command, the download, the hardware mode or a setting outside the five, and the switch to the simulator is not offered while a device is connected; each runs only on a click                                                                               | `src/ai/proposals.test.ts` (checked against the command registry), `src/components/agent/editorProposals.test.ts`, `ConsoleChangesTrace.dom.test.tsx` | Host  |
| The assistant cannot open the device link                                                                                                                                                                                                                                                 | `packages/zplc-ide/src/mcp/deviceLink.test.ts`, `packages/zplc-ide/electron/aiDeviceLink.test.ts`                                                     | Host  |
| A named provider or model answers in the format described here, or writes a correct change                                                                                                                                                                                                | Not verified: the tests use a fake provider, and no provider was run for this page                                                                    | None  |
| A change from the assistant is correct for your plant                                                                                                                                                                                                                                     | Never implied: only the build and the scenarios say anything, and they run on the host                                                                | None  |
