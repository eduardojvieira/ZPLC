---
title: "Accumulate and release"
sidebar_label: "plant-buffer-release"
description: "The lesson plant-buffer-release: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Accumulate and release

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/plant-buffer-release. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Model a holding station as a state machine: load five boxes, hold them at a blade, and release one per button press.

## Facts

- Module: [14](../modules/module-14.md)
- Level: Advanced
- Estimated time: 45 minutes
- Languages: SFC
- Tracks: Simulation
- Reading page: yes
- Plant: [Buffer and release](../../plant/scenes/buffer-release.md)
- Prerequisites: [sfc-fill-mix-sequence](./sfc-fill-mix-sequence.md), [plant-counted-queue](./plant-counted-queue.md)

## Objectives

- Model a station as steps and transitions, one step for each thing the station does.
- Choose between two next steps with transition conditions that exclude each other.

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

The chart reads five inputs where the learner boards have four, and the queue and its blade exist only in the simulated scene. Complete it in Simulation, where the scene and its boxes are part of the scenario.

{/* <<< END GENERATED: learn/lessons/plant-buffer-release <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
