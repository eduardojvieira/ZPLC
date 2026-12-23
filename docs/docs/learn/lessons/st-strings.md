---
title: "Build an alarm text and check that it fits"
sidebar_label: "st-strings"
description: "The lesson st-strings: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Build an alarm text and check that it fits

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/st-strings. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Build the text of an alarm from a name and a number with CONCAT, and say with LEN whether the text fits the line of a panel.

## Facts

- Module: [10](../modules/module-10.md)
- Level: Advanced
- Estimated time: 25 minutes
- Languages: ST
- Tracks: Simulation
- Reading page: yes
- Plant: none
- Prerequisites: [types-arithmetic-comparison](./types-arithmetic-comparison.md), [st-if-then-else](./st-if-then-else.md), [function-block-pump-pair](./function-block-pump-pair.md)

## Objectives

- Write, from its declarations, a program that builds a STRING with CONCAT from the name that a function block gives, a hyphen and the number that it gives, written with two digits.
- Say whether a text fits in a STRING of a given size, knowing what a STRING does with a text that does not fit.

## Stages

1. **Objective**
2. **Predict**
3. **Edit**
4. **Run**
5. **Observe**
6. **Reflect**

## What the evidence covers

Passing means your program behaved correctly in the simulator on this computer. It says nothing about a real machine, its timing or its safety.

## On a board

The lesson builds the alarm text of a machine for a panel line; a learner board has no panel, and a block of the project stands for the machine while the scenario presses the switches that choose the alarms. Complete it in Simulation, where the switches and the alarms they choose are part of the scenario.

{/* <<< END GENERATED: learn/lessons/st-strings <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
