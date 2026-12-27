---
title: "Analog scaling: from raw counts to a percentage"
sidebar_label: "analog-scaling-integer"
description: "The lesson analog-scaling-integer: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Analog scaling: from raw counts to a percentage

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/analog-scaling-integer. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Scale a raw count from 0 to 1000 into a percentage with integer arithmetic, and raise a warning at 50 percent and an alarm at 80 percent.

## Facts

- Module: [4](../modules/module-4.md)
- Level: Intermediate
- Estimated time: 20 minutes
- Languages: ST
- Tracks: Simulation, Hardware
- Reading page: yes
- Plant: none
- Prerequisites: [types-arithmetic-comparison](./types-arithmetic-comparison.md)

## Objectives

- Scale a raw count to engineering units with whole numbers, without losing the part of the value below the divisor.
- See that integer division drops the remainder, and choose for each variable an integer type wide enough for the largest value stored in it.

## Stages

1. **Objective**
2. **Predict**
3. **Edit**
4. **Run**
5. **Observe**
6. **Reflect**

## What the evidence covers

Passing means your program behaved correctly in the simulator on this computer. It says nothing about a real machine, its timing or its safety, and it does not show the accuracy, noise or calibration of a real analog input.

## Wiring

- [Raspberry Pi Pico (RP2040)](../../reference/learner-kits/rpi-pico-rp2040/analog-scaling-integer.md)
- [ESP32-S3-DevKitC-1 (N8R8)](../../reference/learner-kits/esp32-s3-devkitc/analog-scaling-integer.md)

{/* <<< END GENERATED: learn/lessons/analog-scaling-integer <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
