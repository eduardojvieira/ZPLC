---
title: "Conveyor classification and safe jam"
sidebar_label: "conveyor-classification-jam"
description: "The lesson conveyor-classification-jam: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Conveyor classification and safe jam

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/conveyor-classification-jam. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Walk through part classification and the safe jam lockout in the Conveyor 01 example.

## Facts

- Module: [8](../modules/module-8.md)
- Level: Advanced
- Estimated time: 25 minutes
- Languages: ST
- Tracks: Simulation
- Reading page: yes
- Plant: [`conveyor-v1`](../plants.md)
- Prerequisites: [motor-plant-feedback](./motor-plant-feedback.md), [tank-level-fault-reset](./tank-level-fault-reset.md)

## Objectives

- Stop the belt and light FaultLamp while the plant reports JamDetected.
- Keep Reset from releasing the fault while the jam is still present.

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

The parts and the jam come from the simulated conveyor plant, and the lesson reads seven inputs where the learner boards have four. Complete it in Simulation, where the conveyor and the jam are part of the scenario.

{/* <<< END GENERATED: learn/lessons/conveyor-classification-jam <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
