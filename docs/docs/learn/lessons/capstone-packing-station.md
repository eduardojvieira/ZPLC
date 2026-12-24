---
title: "Capstone: a packing station, from description to tested program"
sidebar_label: "capstone-packing-station"
description: "The lesson capstone-packing-station: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Capstone: a packing station, from description to tested program

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/capstone-packing-station. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Turn a written description of a small packing station into a Structured Text program: a belt that stays on and stops for every reason the description gives, a batch of three parts and a fault for a blocked sensor, and prove it with a scenario that also checks what must not happen.

## Facts

- Module: [11](../modules/module-11.md)
- Level: Advanced
- Estimated time: 60 minutes
- Languages: ST
- Tracks: Simulation
- Reading page: yes
- Plant: none
- Prerequisites: [temporal-assertions-jam-fault](./temporal-assertions-jam-fault.md)

## Objectives

- Turn five written requirements into one Structured Text program: a belt that stays on and stops for every reason the description gives, a batch of three parts, and a fault for a blocked sensor.
- Read a scenario that checks both what must happen and what must not happen, and use its failed assertions to find the requirement you missed.

## Stages

1. **Objective**
2. **Predict**
3. **Edit**
4. **Run**
5. **Observe**
6. **Reflect**

## What the evidence covers

Passing means your program behaved correctly in the simulator on this computer. It says nothing about a real machine, its timing or its safety, and it does not show packing-line requirements, safety function behaviour, sensor timing or any real machine behaviour.

## On a board

The station reads five digital inputs (Start, Stop, EStop, Part and Reset), and the learner boards have four. Complete it in Simulation: its grade is the same each time and needs no board.

{/* <<< END GENERATED: learn/lessons/capstone-packing-station <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
