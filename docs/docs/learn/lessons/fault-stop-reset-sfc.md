---
title: "Faults, stop and reset in a chart"
sidebar_label: "fault-stop-reset-sfc"
description: "The lesson fault-stop-reset-sfc: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Faults, stop and reset in a chart

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/fault-stop-reset-sfc. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Stop a feed and press cycle the moment a fault appears, keep the alarm on until the fault is gone and somebody resets it, and then allow a new cycle.

## Facts

- Module: [6](../modules/module-6.md)
- Level: Intermediate
- Estimated time: 25 minutes
- Languages: SFC
- Tracks: Simulation
- Reading page: yes
- Plant: none
- Prerequisites: [sfc-fill-mix-sequence](./sfc-fill-mix-sequence.md), [tank-level-fault-reset](./tank-level-fault-reset.md)

## Objectives

- Tell how a chart stops from every working step when a fault appears, and why the fault transitions come ahead of the timers.
- Return the chart to its initial step with a Reset that cannot hide a fault that is still present.

## Stages

1. **Objective**
2. **Predict**
3. **Edit**
4. **Run**
5. **Observe**
6. **Reflect**

## What the evidence covers

Passing means your program behaved correctly in the simulator on this computer. It says nothing about a real machine, its timing or its safety, and it does not show a safe stop, a safety function or press behaviour.

## On a board

The press cell reads a start button, a fault sensor and a reset button and drives a feeder, a press and an alarm lamp; its stop and reset are graded in the native simulator, and this lesson ships no wiring for the learner boards. Complete it in Simulation, which gives the same result each time and needs no board.

{/* <<< END GENERATED: learn/lessons/fault-stop-reset-sfc <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
