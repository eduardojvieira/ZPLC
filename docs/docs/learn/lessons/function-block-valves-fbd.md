---
title: "Your own function block in Function Block Diagram: two valves, one block"
sidebar_label: "function-block-valves-fbd"
description: "The lesson function-block-valves-fbd: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Your own function block in Function Block Diagram: two valves, one block

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/function-block-valves-fbd. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Edit a Function Block Diagram so that a second instance of the project's function block ValveCtl commands the drain valve, with its inputs and its output wired.

## Facts

- Module: [7](../modules/module-7.md)
- Level: Intermediate
- Estimated time: 20 minutes
- Languages: FBD
- Tracks: Simulation, Hardware
- Reading page: yes
- Plant: none
- Prerequisites: [function-block-pump-pair](./function-block-pump-pair.md), [counter-batch-fbd](./counter-batch-fbd.md)

## Objectives

- Place a function block that the project declares in Structured Text in a Function Block Diagram, and read its ports from the declaration.
- Wire a second instance of the same function block, and see that each instance keeps a memory of its own.

## Stages

1. **Objective**
2. **Predict**
3. **Edit**
4. **Run**
5. **Observe**
6. **Reflect**

## What the evidence covers

Passing means your program behaved correctly in the simulator on this computer. It says nothing about a real machine, its timing or its safety, and it does not show valve wiring, valve travel time or air supply monitoring.

## Wiring

- [Raspberry Pi Pico (RP2040)](../../reference/learner-kits/rpi-pico-rp2040/function-block-valves-fbd.md)
- [ESP32-S3-DevKitC-1 (N8R8)](../../reference/learner-kits/esp32-s3-devkitc/function-block-valves-fbd.md)

{/* <<< END GENERATED: learn/lessons/function-block-valves-fbd <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
