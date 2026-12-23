---
slug: /learn/educators
id: educators
title: Educators
sidebar_label: Educators
description: "What Learn offers a teacher: a classroom setting that hides the reference solutions, a command that verifies a student's exported progress against the lesson hashes, and a printable course outline. No account, no server."
tags: [learn, lessons, educators, classroom]
---

# Educators

This page is for a teacher who runs the Learn course for a class. It gives you three tools: a setting that hides the reference solutions, a command that checks a student's exported progress file, and a printable outline of the course. It also says how a class takes a path and how a student's progress moves to another computer. All of it runs on your own computer. Learn needs no account and no server, and nothing here sends a student's data anywhere.

## From a clean install to a class

The whole way takes 11 steps and about 45 minutes:

1. Download ZPLC ([Install](../getting-started/install.md#download)).
2. Check the download ([Verify the download](../getting-started/install.md#verify-the-download)).
3. Open ZPLC and choose **Learn** on the Welcome screen.
4. Read what the course holds ([Learn](./index.md#what-the-course-is)).
5. Print the course outline ([Print the course outline](#print-the-course-outline)).
6. Choose a path for the class ([Choose a path for the class](#choose-a-path-for-the-class)).
7. Turn on **Classroom: hide reference solutions** ([Hide the reference solutions](#hide-the-reference-solutions)).
8. A student works and chooses **Export progress**.
9. Check the student's file ([Check a student's progress file](#check-a-students-progress-file)).
10. Import the file on another computer ([Move a student's progress to another computer](#move-a-students-progress-to-another-computer)).
11. See the student's lessons as **Passed** there.

The time is the sum of its parts: about 5 minutes for the install (steps 1 to 3), 15 for reading the course, printing the outline and choosing a path, 1 for the classroom setting, 10 for the first lesson of a student (its own estimate) and the export, 10 to get the two commands and check the file, and 4 to move it.

## Get the two commands

The two commands need [Bun](https://bun.sh) and the source code of your ZPLC release; the ZPLC application alone does not run them, and no development setup is needed:

1. Install Bun.
2. On the [GitHub release](https://github.com/eduardojvieira/ZPLC/releases) of the version you installed, download **Source code (zip)** and unpack it.
3. Open a terminal in the unpacked folder and run the commands below there. They read the lesson index of that release, which is the one your ZPLC has, and need nothing else installed.

## Choose a path for the class

1. Open the Learn home. Under **Learning paths** it lists four paths: _Ladder diagram from zero_, _Structured Text from zero_, _Structured Text on simulated plants_ and _Ladder diagram on simulated plants_.
2. Open a path to see its lessons in order. The paths are described in [Learn](./index.md#start-from-zero-the-ladder-path).
3. Tell the class which path to take. Each student opens it on their own Learn home and chooses **Continue the path:** followed by the title of its next lesson. In a path, a lesson opens when the one before it is passed.

ZPLC does not set a path for a class and does not keep a student on it: the choice is the student's, on each computer.

## Hide the reference solutions

1. Open the Learn home.
2. Turn on **Classroom: hide reference solutions**.

While the setting is on, the lesson guide offers no reference solution and says that the classroom setting hides it. The earlier hints still work, but the last hint of each lesson is hidden too, because it goes closest to the answer and may give it; the guide, the assistant and the lesson an AI agent reads over MCP (`zplc://lesson/current`) all leave it out. The setting belongs to that computer and is off by default; turn it off in the same place.

## Check a student's progress file

1. The student opens the Learn home and chooses **Export progress**.
2. The student gives you the file.
3. You run:

```text
bun tools/ci/learn-educator.ts verify student-progress.json
```

The command prints one line per lesson, in the form `<lesson id>: <result>`, with a detail in parentheses for a mismatch. A last line says `ok: no grade record disagrees with the lesson hashes` or `failed: see the lines above`.

| Result           | Meaning                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `verified`       | The lesson is passed and its grade record was taken in simulation against the lesson's current scenario: same scenario id, same SHA-256, same number of assertions. |
| `mismatch`       | The grade record was taken against another scenario, another track or another number of assertions. The detail says which.                                          |
| `unverified`     | The lesson is passed with no grade record, as in progress migrated from the first release.                                                                          |
| `in-progress`    | The lesson was started and not passed.                                                                                                                              |
| `unknown-lesson` | The file names a lesson this build does not have. It is kept and ignored.                                                                                           |

### Exit codes

| Code | When                                                                                                    |
| ---- | ------------------------------------------------------------------------------------------------------- |
| 0    | No lesson is a `mismatch`.                                                                              |
| 1    | A lesson is a `mismatch`, the file is not a progress file, or the file cannot be read.                  |
| 2    | The command line is wrong: no file name after `verify`, or a command other than `verify` and `outline`. |

Add `--strict` to make an `unverified` lesson fail too (exit 1).

:::note What the check proves
It compares the grade records with the lesson hashes. It does not defend against a student who edits the file by hand: a grade record is evidence of what ZPLC recorded on the student's computer. When the result matters, ask the student to press **Check** in front of you.
:::

## Move a student's progress to another computer

1. On the first computer, the student opens the Learn home and chooses **Export progress**. ZPLC saves the file `zplc-learn-progress.v2.json`.
2. The file is taken to the other computer.
3. There, the student opens the Learn home, chooses **Import progress** and selects the file. The home says **Progress imported and merged.**

The import merges, it does not replace: a lesson passed on either computer is passed, the hints and the solution looked at on either one stay recorded, and the progress already on that computer is kept. The lessons of the file then show as **Passed** on the Learn home and in its paths. The classroom setting and **Unlock all lessons** are not in the file; set them on each computer.

A file ZPLC refuses leaves the progress unchanged, and the home says why:

| The home says                                                                                | When                                                |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| The file is larger than a progress file can be. Your progress is unchanged.                  | The file is too large to be a progress file.        |
| The file is not valid JSON, so it is not a progress file. Your progress is unchanged.        | The file is not JSON.                               |
| The file is not a Learn progress file. Your progress is unchanged.                           | The file is JSON of another kind.                   |
| The file is version _n_, which this version of ZPLC cannot read. Your progress is unchanged. | The file comes from a newer ZPLC.                   |
| The progress file is damaged and was not imported. Your progress is unchanged.               | The file is a progress file with a damaged entry.   |
| Progress could not be imported or saved.                                                     | The progress could not be written on this computer. |

## Print the course outline

With the ZPLC application only, open the [Course outline](./course-outline.md) page of this documentation in a browser and print it: it lists every module and lesson in order with its languages, tracks, time and prerequisites.

With the commands ([Get the two commands](#get-the-two-commands)), you can also make a page of your own that adds the objectives of every lesson:

```text
bun tools/ci/learn-educator.ts outline --locale es --format html > curso.html
```

The outline lists every module and, under it, every lesson in course order with its time, languages, tracks, prerequisites and objectives.

| Option     | Values             | Default    |
| ---------- | ------------------ | ---------- |
| `--locale` | `en`, `es`         | `en`       |
| `--format` | `markdown`, `html` | `markdown` |

Another value for either option exits with code 2. The HTML page is self-contained: it has print styles, no script and no external file, so you can open it in a browser and print it.

## What there is not

There is no class roster, no shared dashboard and no automatic collection of progress. A student's progress stays in their own user-data folder until they export it.

## Evidence

Evidence level: host. `tools/ci/learn-educator.test.ts` covers the verifier and the outline. The classroom setting is covered by `src/components/LearnHomeView.test.tsx` and the Learn journey.
