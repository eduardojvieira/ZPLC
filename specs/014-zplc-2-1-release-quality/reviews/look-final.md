# Review: final look, over the sheets of the last visual run

**Area**: the final look (UXV-005). **Date**: 2026-12-30. **Reviewer**: outside the run (REV-001).
**Source**: the run `uxv-2026-12-30-ae959e256` (1,872 captures) and the code at `78f00e36c`. **Evidence level**: host, pictures of the application in development on Linux.

This is not UXV-009 closed: that one is over the candidate and its installers. It is the look that finds what has to change before the candidate.

## 1. Answer

**The application looks finished and holds together** in the four themes, the two languages and the sizes looked at. **One blocker by the rule of false statements, and it is one line of code.** Four visible findings are cheap and are seen in the first hour of use.

## 2. Method

- The 10 defects that the run measured, one by one. I agree with the explanation of each: a program name, a program comment that the course keeps in English, a row of Watch under its fixed head, and 2 to 4 px of empty space in the Assistant.
- Contact sheets of the Studio surfaces: all of 1024x768 light in Spanish (13 sheets, 111 captures), and a sample of 1440x900 high contrast in English (5 of 13), 1440x900 dark in Spanish (3 of 13) and 1920x1080 light in English (3 of 11).
- Two captures at full size, the code behind each finding, and two counts by script.
- The lessons were looked at in the course review and in `planta.md`; here only their notes.

**Not checked:** the sheets that the sample leaves out, the packaged windows, Windows and macOS, movement, and the 119 states with no capture.

## 3. Findings

| Id | Severity | Finding | Measure | Place |
|---|---|---|---|---|
| **LF-01** | blocker (a false statement) | **The monitor of a function block says "Live", with its green dot, while the program is stopped.** The state is called offline, the four values are `---` and the status bar says Stopped. | 7 of 7 captures of `editor.fbInstance--offline` | `packages/zplc-ide/src/editors/fbd/InstanceMonitor.tsx:148-149` asks only if there is a debug mode, and the mode stays after a stop. It has to ask if the program runs. A paused program holds real values: say Paused |
| **LF-02** | visible | **"Running in simulation" stays beside "Stopped".** The notice of a run that started lasts 6 s, and nothing takes it away when the program stops before that. A person who runs and stops at once reads two opposite states in one line. The clock of the captures is fixed, so the notice never expires there, and it would be in the pictures of the documentation. | at least 18 captures at 1024x768 in Spanish: 14 by comparing pixels, 4 more by eye | `src/store/notifications.ts:112-116` has no rule for a stop. `dismissKind('run')` exists: use it in Stop, for a success |
| **LF-03** | visible | **In a lesson, the Learn view can be an empty column.** Press Project in the rail and then Learn: 280 px with the word "Learn" and nothing under it, beside a program that lacks room. When the lesson opens the column is hidden, and that part works. | 8 states in 6 conditions at 1440x900: 48 captures. The two presses are read in the test, not made by hand | `src/shell/views.ts:36-45`, `LearnBody` returns an empty region. The course outline fits there, and it is what the small window already offers. The test at `WorkbenchShell.dom.test.tsx:841` accepts the empty column today |
| **LF-04** | visible | **A right answer in a self-check says it twice**: "Correct. Yes. The circuit is closed at rest", "Correcto. Correcto. El circuito está cerrado". | **269 of 276** right answers in English (145 begin with Yes, 124 with Right) and 269 of 276 in Spanish (139 with Correcto, 130 with Sí) | `src/learn/reading/Quiz.tsx:65` puts the verdict before a text that already has it. One change in the component, that does not repeat the verdict when the text begins with it, is better than 538 texts. A test over all the lessons |
| **LF-05** | visible | **The refusal of a deploy shows an English sentence twice in the Spanish dialog, and in neither language does it say what to do**: "Program was built for contract draft 5, this runtime is draft 6". It is journey 2, in the moment of doubt. It is rare: 2.0.0, 2.0.1 and 2.1 share the number. | `dialog.deploy--failed`, the 2 Spanish conditions looked at; the measure of a wrong language does not see it | `src/runtime/draftCounter.ts:22-24`, used by `src/components/deployComparison.ts:129`. Proposal: "This program and the firmware of the board are of different versions. Update the firmware of the board, or build the project again with the ZPLC of that firmware." Keep the two numbers in the table |
| **LF-06** | later | In Spanish, **Nuevo proyecto** offers "Structured Text" and **Nuevo programa** offers "Texto estructurado". | 1 | `src/components/NewProjectDialog.tsx:99` uses `fullName` of `src/types/index.ts:36`; the text exists in the catalogue |
| **LF-07** | later | The list of shortcuts shows the name of the key in code, `Alt+ArrowLeft`; the documentation says `Alt+Left`. | 2 rows | `formatShortcut` in `src/commands/shortcuts.ts` gives back the parsed name |

## 4. For the run over the candidate

- **The end of 42 pages has no picture.** The run takes the first 8 pictures of a page and 80 notes say that a page needs from 9 to 13. They are the readings of the longest lessons. Raise the limit to 16.
- The two pairs of twin lessons that count as not reached are the owner's point 58, already answered: compare the whole page.
- Close LF-01 and LF-02 before the captures of the documentation. If not, 2.1 publishes pictures that say Stopped and Running at the same time.

## State, by the run that corrected them (2026-12-30)

Each finding was reproduced in the code before it was corrected. The corrections of train 33 (#56) were read by another run.

| Finding | State |
| --- | --- |
| LF-01 | corrected, 40bc01570 and 15d5b6040 |
| LF-02 | corrected, 40bc01570 and 15d5b6040: also for a program that a breakpoint pauses in its first scan |
| LF-03 | corrected, 40bc01570: the course outline |
| LF-04 | corrected, 40bc01570, with a test over every answer of the course |
| LF-05 | reproduced in part: the refusal already said what to do in both languages. The English sentence was in its brackets and in one row, and the capture script passed it raw. Corrected, 76fd9df04 |
| LF-06, LF-07 | left to 2.2: `ideas-2-2.md`, by the owner's order of 2026-12-30 ("later" findings do not enter 2.1) |
| Section 4, sixteen pictures a page | done, a8c54323c |
