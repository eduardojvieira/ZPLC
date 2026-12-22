---
title: "Tank level, faults, and reset"
sidebar_label: "tank-level-fault-reset"
description: "The lesson tank-level-fault-reset: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Tank level, faults, and reset

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/tank-level-fault-reset. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Walk through level control and the fault and reset latches in the Tank Level example.

## Facts

- Module: [6](../modules/module-6.md)
- Level: Intermediate
- Estimated time: 25 minutes
- Languages: ST
- Tracks: Simulation
- Reading page: yes
- Plant: [`tank-v1`](../plants.md)
- Prerequisites: [motor-plant-feedback](./motor-plant-feedback.md)

## Objectives

- Keep the pump running from LevelLow until LevelHigh, although LevelLow goes FALSE as soon as the level rises.
- Keep Alarm ON after PumpFault or EStop has gone, and release it only with a Reset pressed after the fault input has cleared.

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

The tank plant's level dynamics and its faults exist only in simulation, and the lesson reads six inputs where the learner boards have four. Complete it in Simulation, where a fault costs nothing and can be repeated.

{/* <<< END GENERATED: learn/lessons/tank-level-fault-reset <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
