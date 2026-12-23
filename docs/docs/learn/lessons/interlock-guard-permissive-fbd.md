---
title: "Interlocks and permissives in Function Block Diagram: a guard that stops the motor"
sidebar_label: "interlock-guard-permissive-fbd"
description: "The lesson interlock-guard-permissive-fbd: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Interlocks and permissives in Function Block Diagram: a guard that stops the motor

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/interlock-guard-permissive-fbd. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Make a motor run only while its guard is closed, so that an open guard stops it and Start cannot bring it back, and check it against the motor plant and its speed feedback.

## Facts

- Module: [6](../modules/module-6.md)
- Level: Intermediate
- Estimated time: 25 minutes
- Languages: FBD
- Tracks: Simulation
- Reading page: yes
- Plant: [`motor-v1`](../plants.md)
- Prerequisites: [interlock-guard-permissive](./interlock-guard-permissive.md), [boolean-logic-two-hand-guard-fbd](./boolean-logic-two-hand-guard-fbd.md)

## Objectives

- Tell a permissive, a condition that must be TRUE for the output to be ON, from a command.
- Make an open guard drop a running motor and keep Start from starting it while the guard stays open.

## Stages

1. **Objective**
2. **Predict**
3. **Edit**
4. **Run**
5. **Observe**
6. **Reflect**

## What the evidence covers

Passing means your program behaved correctly in the simulator on this computer. It says nothing about a real machine, its timing or its safety, and it does not show a safety function, guard wiring or stopping time.

## On a board

The run feedback of this Function Block Diagram comes from the simulated motor plant; a learner board has no motor to give it. Complete it in Simulation, which provides the motor and its run feedback to the Function Block Diagram.

{/* <<< END GENERATED: learn/lessons/interlock-guard-permissive-fbd <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
