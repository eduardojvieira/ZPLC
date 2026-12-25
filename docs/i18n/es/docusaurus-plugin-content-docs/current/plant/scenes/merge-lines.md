---
title: 'Fusión de dos líneas'
sidebar_label: 'Fusión de dos líneas'
description: 'La escena merge-lines: su meta, componentes, señales y lo que comprueba su escenario, generados de sus archivos.'
tags: [plant, scenes, generated]
displayed_sidebar: docsSidebar
---

# Fusión de dos líneas

{/* >>> GENERATED (tools/docs/generate_scene_pages.ts): plant/scenes/merge-lines. Do not edit. >>> */}

{/* capture-pending: plant/scenes/merge-lines.png (SR-18) */}

Dos líneas de alimentación cargan tres cajas cada una y se encuentran en una zona de fusión. El programa concede la zona a una línea a la vez, primero la línea A. El tope vuelve a cerrar el paso detrás de la caja, para que ninguna otra la siga, y la concesión termina cuando la caja salió de la zona.

## Qué enseña

Compartir un recurso entre dos solicitantes, de modo que dos cajas nunca coincidan en la zona.

## Componentes

| Componente | Cantidad |
| --- | --- |
| Cinta transportadora | 3 |
| Emisor de piezas | 2 |
| Tope retráctil | 2 |
| Sensor óptico difuso | 3 |
| Retirador de piezas | 1 |
| Pulsador | 1 |
| Piloto luminoso | 1 |

## Señales

| Señal | Dirección | Tipo | Punto |
| --- | --- | --- | --- |
| `StartButton.pressed` | sensor | BOOL | `MergeLines.Start` |
| `EyeA.detect` | sensor | BOOL | `MergeLines.WaitA` |
| `EyeB.detect` | sensor | BOOL | `MergeLines.WaitB` |
| `EyeZone.detect` | sensor | BOOL | `MergeLines.Zone` |
| `FeedA.run` | orden | BOOL | `MergeLines.RunA` |
| `FeedB.run` | orden | BOOL | `MergeLines.RunB` |
| `Outfeed.run` | orden | BOOL | `MergeLines.RunOut` |
| `EmitterA.emit` | orden | BOOL | `MergeLines.EmitA` |
| `EmitterB.emit` | orden | BOOL | `MergeLines.EmitB` |
| `BladeA.extend` | orden | BOOL | `MergeLines.HoldA` |
| `BladeB.extend` | orden | BOOL | `MergeLines.HoldB` |
| `DoneLight.lit` | orden | BOOL | `MergeLines.Done` |

## El escenario

- Ciclo: 10 ms
- Duración del escenario: 40 s
- Pulso más corto (`shortestPulseMs`): 800 ms

### Qué comprueba el escenario

| Cuándo | Condición |
| --- | --- |
| a los 100 ms | `MergeLines.HoldA = false`, `MergeLines.HoldB = false`, `MergeLines.Done = false` |
| a los 1000 ms | `MergeLines.HoldA = true`, `MergeLines.HoldB = true`, `fact:itemsRemoved = false` |
| desde 0 ms, dentro de 40000 ms | `fact:delivered:Remover1 = true`, `fact:emitted:EmitterA = true`, `fact:emitted:EmitterB = true` |
| a los 40000 ms | `MergeLines.Done = true`, `MergeLines.HoldA = true`, `MergeLines.HoldB = true` |
| siempre | `fact:itemsDropped = false`, `fact:itemsCollided = false` |
| nunca, todas a la vez | `fact:count:EyeB = 2`, `fact:count:EyeZone = 1`, `MergeLines.HoldB = false` |
| nunca, todas a la vez | `fact:count:EyeA = 1`, `fact:count:EyeZone = 2`, `MergeLines.HoldA = false` |

## Lecciones que usan esta escena

- [Fusionar dos líneas](../../learn/lessons/plant-merge-lines.md)
- [Modificar una escena: alimentar la segunda línea](../../learn/lessons/plant-change-scene.md)
- [Fusionar dos líneas en diagrama de escalera](../../learn/lessons/plant-merge-lines-ladder.md)
- [Modificar una escena: alimentar la segunda línea](../../learn/lessons/plant-change-scene-ladder.md)

## Lo que no se afirma

La escena corre en el núcleo de la planta sin interfaz. Esta página no da tasa de cuadros ni latencia para ella: aún no se han medido en las máquinas de referencia.

## Consulte también

- [El reloj de la planta](../clock.md)
- [Formato del archivo de escena](../scene-format.md)
- [Referencia de componentes de la planta](../parts.md)

{/* <<< END GENERATED: plant/scenes/merge-lines <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
