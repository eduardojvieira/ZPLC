---
title: "Share one count between a program and its function block"
sidebar_label: "st-global-variables"
description: "The lesson st-global-variables: level, time, languages and objectives, generated from its package."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Share one count between a program and its function block

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/st-global-variables. Do not edit. >>> */}

This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page says what the lesson is about.

Keep the number of bottles of a carton in a variable declared in its own file, so that two instances of a function block and the program that lights the lamps work on the same count.

## Facts

- Module: [7](../modules/module-7.md)
- Level: Intermediate
- Estimated time: 30 minutes
- Languages: ST
- Tracks: Simulation
- Reading page: yes
- Plant: none
- Prerequisites: [function-block-pump-pair](./function-block-pump-pair.md)

## Objectives

- Write a program and a function block that use a value declared in a VAR_GLOBAL block in its own file.
- Say what VAR_EXTERNAL declares and what a RETAIN variable declares.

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

The lesson counts the bottles of a carton packer; a learner board has no packer, and the scenario operates the two sensors and the clear push button. Complete it in Simulation, where the sensors and the clear push button are part of the scenario.

{/* <<< END GENERATED: learn/lessons/st-global-variables <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
