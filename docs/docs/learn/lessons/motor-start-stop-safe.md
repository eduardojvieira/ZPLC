---
title: "Safe motor start-stop"
sidebar_label: "motor-start-stop-safe"
description: "The lesson motor-start-stop-safe: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Safe motor start-stop

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/motor-start-stop-safe. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Walk through a motor with seal-in, stop, and overload handling using the Motor Start Stop example.

## Facts

- Module: [2](../modules/module-2.md)
- Level: Foundation
- Estimated time: 20 minutes
- Languages: ST
- Tracks: Simulation, Hardware
- Reading page: yes
- Plant: none
- Prerequisites: [set-reset-alarm-latch](./set-reset-alarm-latch.md)

## Objectives

- Hold the motor on after Start is released with a seal-in.
- Drop the motor out on Stop, EStop and Overload, and never let a held Start restart it by itself.

## Stages

1. **Objective**
2. **Predict**
3. **Edit**
4. **Run**
5. **Observe**
6. **Reflect**

## What the evidence covers

Passing means your program behaved correctly in the simulator on this computer. It says nothing about a real machine, its timing or its safety.

## Wiring

- [Raspberry Pi Pico (RP2040)](../../reference/learner-kits/rpi-pico-rp2040/motor-start-stop-safe.md)
- [ESP32-S3-DevKitC-1 (N8R8)](../../reference/learner-kits/esp32-s3-devkitc/motor-start-stop-safe.md)

{/* <<< END GENERATED: learn/lessons/motor-start-stop-safe <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
