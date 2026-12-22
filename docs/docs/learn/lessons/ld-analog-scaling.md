---
title: "Analog scaling in Ladder: counts to percent with MUL, DIV and LIMIT"
sidebar_label: "ld-analog-scaling"
description: "The lesson ld-analog-scaling: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Analog scaling in Ladder: counts to percent with MUL, DIV and LIMIT

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/ld-analog-scaling. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Scale the raw counts of an analog input to a level in percent with a MUL box and then a DIV box, keep the result in range with LIMIT, and drive two level lamps with comparison boxes.

## Facts

- Module: [4](../modules/module-4.md)
- Level: Intermediate
- Estimated time: 25 minutes
- Languages: LD
- Tracks: Simulation
- Reading page: yes
- Plant: none
- Prerequisites: [ld-compare-math](./ld-compare-math.md)

## Objectives

- Scale raw analog counts to engineering units with whole numbers, without losing the small part of the value, in a type that the product fits.
- Keep a value inside its range with a LIMIT box, and compare the scaled value, not the raw counts, with the thresholds of the alarms.

## Stages

1. **Objective**
2. **Predict**
3. **Edit**
4. **Run**
5. **Observe**
6. **Reflect**

## What the evidence covers

Passing means your program behaved correctly in the simulator on this computer. It says nothing about a real machine, its timing or its safety. The scenario sets only BOOL inputs, so the lesson does not read a real analog input, and it does not show how accurate, noisy or well calibrated a real sensor is, or how it is wired.

## On a board

The lesson stands in for the analog input with blocks in the program and the lamps are graded in the native simulator, and it ships no wiring for the learner boards. Complete it in Simulation, which gives the same result each time and needs no board.

{/* <<< END GENERATED: learn/lessons/ld-analog-scaling <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
