---
title: 'Control de nivel de un tanque'
sidebar_label: 'Control de nivel de un tanque'
description: 'La escena tank-level-control: su meta, componentes, señales y lo que comprueba su escenario, generados de sus archivos.'
tags: [plant, scenes, generated]
displayed_sidebar: docsSidebar
---

# Control de nivel de un tanque

{/* >>> GENERATED (tools/docs/generate_scene_pages.ts): plant/scenes/tank-level-control. Do not edit. >>> */}

{/* capture-pending: plant/scenes/tank-level-control.webp (SR-18) */}

Mantenga el nivel de un tanque en un valor de consigna con un lazo PID. La consigna viene de un potenciómetro en metros, un segundo potenciómetro abre la válvula de descarga como perturbación y un indicador numérico muestra el nivel. El nivel y la consigna llegan como valores crudos INT y las válvulas reciben porcentajes REAL.

## Qué enseña

Cerrar un lazo de control sobre señales numéricas, escalar cuentas crudas y mantener una consigna frente a una perturbación.

## Componentes

| Componente | Cantidad |
| --- | --- |
| Tanque | 1 |
| Potenciómetro | 2 |
| Indicador numérico | 1 |
| Torre de luces | 1 |

## Señales

| Señal | Dirección | Tipo | Punto |
| --- | --- | --- | --- |
| `Tank1.level` | sensor | INT | `TankLevel.LevelRaw` |
| `SetPoint.value` | sensor | INT | `TankLevel.SetPointRaw` |
| `DrainPot.value` | sensor | INT | `TankLevel.DrainRaw` |
| `Tank1.fill` | orden | REAL | `TankLevel.FillCmd` |
| `Tank1.drain` | orden | REAL | `TankLevel.DrainCmd` |
| `LevelDisplay.value` | orden | REAL | `TankLevel.LevelShown` |
| `StackLight1.green` | orden | BOOL | `TankLevel.Green` |

## El escenario

- Ciclo: 10 ms
- Duración del escenario: 90 s
- Pulso más corto (`shortestPulseMs`): 200 ms

### Qué comprueba el escenario

| Cuándo | Condición |
| --- | --- |
| desde 30000 ms, durante 8000 ms | `fact:inBand:Tank1 = true` |
| desde 40000 ms, dentro de 20000 ms | `fact:inBand:Tank1 = true` |
| desde 60000 ms, durante 8000 ms | `fact:inBand:Tank1 = true` |
| desde 85000 ms, durante 5000 ms | `fact:inBand:Tank1 = false` |
| siempre | `fact:spilledL:Tank1 = false` |

## Lecciones que usan esta escena

- [Leer el nivel](../../learn/lessons/plant-tank-level-scaling.md)
- [Mantener el nivel con PID](../../learn/lessons/plant-tank-pid.md)
- [El mismo lazo con bloques de función](../../learn/lessons/plant-tank-pid-fbd.md)
- [Leer el nivel en diagrama de escalera](../../learn/lessons/plant-tank-level-scaling-ladder.md)

## Lo que no se afirma

La escena corre en el núcleo de la planta sin interfaz. Esta página no da tasa de cuadros ni latencia para ella: aún no se han medido en las máquinas de referencia.

## Consulte también

- [El reloj de la planta](../clock.md)
- [Formato del archivo de escena](../scene-format.md)
- [Referencia de componentes de la planta](../parts.md)

{/* <<< END GENERATED: plant/scenes/tank-level-control <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
