---
title: "Scaling a pressure transmitter in Ladder: a compressor between two limits"
sidebar_label: "pressure-scaling-ladder"
description: "The lesson pressure-scaling-ladder: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Scaling a pressure transmitter in Ladder: a compressor between two limits

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/pressure-scaling-ladder. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Draw every rung of an air tank from its declarations: scale a 4 to 20 mA pressure transmitter to tenths of a bar, run the compressor between 6.0 and 8.0 bar, and light a lamp below 3.5 bar.

## Facts

- Module: [4](../modules/module-4.md)
- Level: Intermediate
- Estimated time: 30 minutes
- Languages: LD
- Tracks: Simulation
- Reading page: yes
- Plant: none
- Prerequisites: [ld-analog-scaling](./ld-analog-scaling.md)

## Objectives

- Scale the counts of a transmitter with a live zero to engineering units: take the zero away, multiply by the span of the result, then divide by the span of the counts.
- Act on the scaled value with two limits, so that a machine starts at one value and stops at another instead of starting and stopping on every scan.

## Stages

1. **Objective**
2. **Predict**
3. **Edit**
4. **Run**
5. **Observe**
6. **Reflect**

## What the evidence covers

Passing means your program behaved correctly in the simulator on this computer. It says nothing about a real machine, its timing or its safety. The scenario sets only BOOL inputs, so two rungs of your program stand in for the transmitter and the tank: the lesson does not show how accurate, noisy or well calibrated a real transmitter is, or how it is wired.

## On a board

The lesson stands in for the pressure transmitter and the air tank with rungs of the program, and it ships no wiring for the learner boards. Complete it in Simulation, which gives the same result each time and needs no board.

{/* <<< END GENERATED: learn/lessons/pressure-scaling-ladder <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
