---
title: "Conveyor sorting as a chart"
sidebar_label: "conveyor-sorting-sfc"
description: "The lesson conveyor-sorting-sfc: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Conveyor sorting as a chart

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/conveyor-sorting-sfc. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Describe a sorting conveyor as a chart of stopped, running and fault steps: sort metal parts while running, and lock the belt out when the plant reports a jam.

## Facts

- Module: [5](../modules/module-5.md)
- Level: Intermediate
- Estimated time: 30 minutes
- Languages: SFC
- Tracks: Simulation
- Reading page: yes
- Plant: [`conveyor-v1`](../plants.md)
- Prerequisites: [sfc-fill-mix-sequence](./sfc-fill-mix-sequence.md)

## Objectives

- Describe a conveyor as three steps, with the sorting memory kept in a local variable that the running action updates.
- Stop the belt and light the fault lamp when the plant reports a jam, and leave the fault only when Reset is pressed and the jam is gone.

## Stages

1. **Objective**
2. **Predict**
3. **Edit**
4. **Run**
5. **Observe**
6. **Reflect**

## What the evidence covers

Passing means your program behaved correctly in the simulator on this computer. It says nothing about a real machine, its timing or its safety, and it does not show a physical conveyor or jam clearance.

## On a board

The chart reads seven inputs where the learner boards have four, and its parts and its jam come from the simulated conveyor plant. Complete it in Simulation, where the conveyor and the jam are part of the scenario.

{/* <<< END GENERATED: learn/lessons/conveyor-sorting-sfc <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
