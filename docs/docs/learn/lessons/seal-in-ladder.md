---
title: "Seal-in in Ladder: a motor that holds itself on"
sidebar_label: "seal-in-ladder"
description: "The lesson seal-in-ladder: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Seal-in in Ladder: a motor that holds itself on

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/seal-in-ladder. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Edit a Ladder rung so that a Start press keeps the motor on after the button is released, and a Stop press drops it even while Start is still pressed.

## Facts

- Module: [2](../modules/module-2.md)
- Level: Foundation
- Estimated time: 20 minutes
- Languages: LD
- Tracks: Simulation, Hardware
- Reading page: yes
- Plant: none
- Prerequisites: [boolean-logic-two-hand-guard](./boolean-logic-two-hand-guard.md)

## Objectives

- Read a Ladder rung as a path of contacts that must all pass power to reach a coil.
- Make a coil hold itself on after Start is released, in a rung where Stop always wins over Start.

## Stages

1. **Objective**
2. **Predict**
3. **Edit**
4. **Run**
5. **Observe**
6. **Reflect**

## What the evidence covers

Passing means your program behaved correctly in the simulator on this computer. It says nothing about a real machine, its timing or its safety, and it does not show how a real stop button or motor starter is wired.

## Wiring

- [Raspberry Pi Pico (RP2040)](../../reference/learner-kits/rpi-pico-rp2040/seal-in-ladder.md)
- [ESP32-S3-DevKitC-1 (N8R8)](../../reference/learner-kits/esp32-s3-devkitc/seal-in-ladder.md)

{/* <<< END GENERATED: learn/lessons/seal-in-ladder <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
