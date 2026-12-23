---
title: "Pedestrian crossing as a chart"
sidebar_label: "pedestrian-crossing-sfc"
description: "The lesson pedestrian-crossing-sfc: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Pedestrian crossing as a chart

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/pedestrian-crossing-sfc. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Draw the pedestrian crossing as a Sequential Function Chart with one step per phase, and check that WALK shows only while the vehicles are red.

## Facts

- Module: [5](../modules/module-5.md)
- Level: Intermediate
- Estimated time: 25 minutes
- Languages: SFC
- Tracks: Simulation
- Reading page: yes
- Plant: [`pedestrian-v1`](../plants.md)
- Prerequisites: [pedestrian-crossing-states](./pedestrian-crossing-states.md), [sfc-fill-mix-sequence](./sfc-fill-mix-sequence.md)

## Objectives

- Turn the phases of a pedestrian crossing into the steps of a chart, each with an action that sets every light.
- Make the crossing leave the green step when a pedestrian asks to cross, and run through the other phases in order.

## Stages

1. **Objective**
2. **Predict**
3. **Edit**
4. **Run**
5. **Observe**
6. **Reflect**

## What the evidence covers

Passing means your program behaved correctly in the simulator on this computer. It says nothing about a real machine, its timing or its safety, and it does not show a physical crossing or real phase durations.

## On a board

The chart drives five lamps and the learner boards have four LED outputs; its pedestrian requests come from the simulated crossing plant. Complete it in Simulation, which models the crossing and gives the same result each time.

{/* <<< END GENERATED: learn/lessons/pedestrian-crossing-sfc <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
