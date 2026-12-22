---
title: "A sequence in Sequential Function Chart: fill, then mix"
sidebar_label: "sfc-fill-mix-sequence"
description: "The lesson sfc-fill-mix-sequence: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# A sequence in Sequential Function Chart: fill, then mix

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/sfc-fill-mix-sequence. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Complete a Sequential Function Chart with three steps by adding the missing timed transition, and check that the valve and the mixer never run together.

## Facts

- Module: [5](../modules/module-5.md)
- Level: Intermediate
- Estimated time: 25 minutes
- Languages: SFC
- Tracks: Simulation, Hardware
- Reading page: yes
- Plant: none
- Prerequisites: [edge-counter-pulses](./edge-counter-pulses.md)

## Objectives

- Read a Sequential Function Chart as steps that are active one at a time, actions that run while their step is active, and transitions that move the activity.
- Make a step end after it has been active for a fixed time.

## Stages

1. **Objective**
2. **Predict**
3. **Edit**
4. **Run**
5. **Observe**
6. **Reflect**

## What the evidence covers

Passing means your program behaved correctly in the simulator on this computer. It says nothing about a real machine, its timing or its safety, and it does not show how much a real tank holds, how well it mixes or how fast a real valve moves.

## Wiring

- [Raspberry Pi Pico (RP2040)](../../reference/learner-kits/rpi-pico-rp2040/sfc-fill-mix-sequence.md)
- [ESP32-S3-DevKitC-1 (N8R8)](../../reference/learner-kits/esp32-s3-devkitc/sfc-fill-mix-sequence.md)

{/* <<< END GENERATED: learn/lessons/sfc-fill-mix-sequence <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
