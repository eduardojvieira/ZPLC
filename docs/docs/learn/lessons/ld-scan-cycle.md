---
title: "The scan cycle: why the order of the rungs matters"
sidebar_label: "ld-scan-cycle"
description: "The lesson ld-scan-cycle: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# The scan cycle: why the order of the rungs matters

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/ld-scan-cycle. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Learn that a PLC reads its inputs, solves the rungs from top to bottom and then writes its outputs, and fix a program whose lamp follows the button one scan too late.

## Facts

- Module: [1](../modules/module-1.md)
- Level: Foundation
- Estimated time: 15 minutes
- Languages: LD
- Tracks: Simulation
- Reading page: yes
- Plant: none
- Prerequisites: [ld-what-is-a-plc](./ld-what-is-a-plc.md)

## Objectives

- Describe the scan cycle: read the inputs, solve the rungs from top to bottom, write the outputs, and repeat.
- Find why an output lags one scan behind its input, fix it without changing a contact or a coil, and see the difference of one scan in the recorded trace.

## Stages

1. **Objective**
2. **Predict**
3. **Edit**
4. **Run**
5. **Observe**
6. **Reflect**

## What the evidence covers

Passing means your program behaved correctly in the simulator on this computer. It says nothing about a real machine, its timing or its safety, and it does not measure how long a scan takes on a real controller.

## On a board

The order of the rungs is graded scan by scan, and a board cannot show a one-scan difference without instruments; the simulation records every scan. Complete it in Simulation, where every scan is recorded and the result is the same each time.

{/* <<< END GENERATED: learn/lessons/ld-scan-cycle <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
