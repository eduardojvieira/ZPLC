---
title: 'Almacén con transelevador'
sidebar_label: 'Almacén con transelevador'
description: 'La escena stacker-crane-warehouse: su meta, componentes, señales y lo que comprueba su escenario, generados de sus archivos.'
tags: [plant, scenes, generated]
displayed_sidebar: docsSidebar
---

# Almacén con transelevador

{/* >>> GENERATED (tools/docs/generate_scene_pages.ts): plant/scenes/stacker-crane-warehouse. Do not edit. >>> */}

{/* capture-pending: plant/scenes/stacker-crane-warehouse.webp (SR-18) */}

Almacene en las celdas de una estantería, con un transelevador, las cajas que llegan por una cinta de entrada, y lleve la caja de una celda a la cinta de salida cuando se pulsa su botón de solicitud.

## Qué enseña

Llevar una tabla de celdas ocupadas y una cola de solicitudes, posicionar dos ejes por número y mover una horquilla en un orden fijo.

## Componentes

| Componente | Cantidad |
| --- | --- |
| Transelevador | 1 |
| Cinta transportadora | 2 |
| Emisor de piezas | 1 |
| Retirador de piezas | 1 |
| Sensor óptico difuso | 1 |
| Pulsador | 4 |
| Torre de luces | 1 |

## Señales

| Señal | Dirección | Tipo | Punto |
| --- | --- | --- | --- |
| `StartButton.pressed` | sensor | BOOL | `Warehouse.Start` |
| `Req1.pressed` | sensor | BOOL | `Warehouse.Req1` |
| `Req2.pressed` | sensor | BOOL | `Warehouse.Req2` |
| `Req3.pressed` | sensor | BOOL | `Warehouse.Req3` |
| `InEye.detect` | sensor | BOOL | `Warehouse.InEye` |
| `Crane1.inPosition` | sensor | BOOL | `Warehouse.InPos` |
| `Crane1.raised` | sensor | BOOL | `Warehouse.Raised` |
| `Crane1.forkCentre` | sensor | BOOL | `Warehouse.Centre` |
| `Crane1.forkAtLeft` | sensor | BOOL | `Warehouse.AtLeft` |
| `Crane1.forkAtRight` | sensor | BOOL | `Warehouse.AtRight` |
| `Crane1.loaded` | sensor | BOOL | `Warehouse.Loaded` |
| `Crane1.bay` | orden | INT | `Warehouse.Bay` |
| `Crane1.level` | orden | INT | `Warehouse.Level` |
| `Crane1.raise` | orden | BOOL | `Warehouse.Raise` |
| `Crane1.forkLeft` | orden | BOOL | `Warehouse.ForkLeft` |
| `Crane1.forkRight` | orden | BOOL | `Warehouse.ForkRight` |
| `Crane1.beltRight` | orden | BOOL | `Warehouse.BeltRight` |
| `Infeed.run` | orden | BOOL | `Warehouse.RunIn` |
| `Outfeed.run` | orden | BOOL | `Warehouse.RunOut` |
| `StackLight1.green` | orden | BOOL | `Warehouse.Green` |

## El escenario

- Ciclo: 10 ms
- Duración del escenario: 90 s
- Pulso más corto (`shortestPulseMs`): 400 ms

### Qué comprueba el escenario

| Cuándo | Condición |
| --- | --- |
| siempre | `fact:blocked:Crane1 = false`, `fact:itemsDropped = false` |
| desde 0 ms, dentro de 90000 ms | `fact:stored:Crane1 = true` |
| desde 0 ms, dentro de 90000 ms | `fact:cell:Crane1:1:1 = true` |
| desde 0 ms, dentro de 90000 ms | `fact:cell:Crane1:2:1 = true` |
| desde 0 ms, dentro de 90000 ms | `fact:delivered:OutBin = true` |
| a los 90000 ms | `fact:stored:Crane1 = 1`, `fact:delivered:OutBin = 2` |
| a los 90000 ms | `Warehouse.Green = true` |

## Lecciones que usan esta escena

- [Almacenar y recuperar](../../learn/lessons/plant-warehouse.md)

## Lo que no se afirma

La escena corre en el núcleo de la planta sin interfaz. Esta página no da tasa de cuadros ni latencia para ella: aún no se han medido en las máquinas de referencia.

## Consulte también

- [El reloj de la planta](../clock.md)
- [Formato del archivo de escena](../scene-format.md)
- [Referencia de componentes de la planta](../parts.md)

{/* <<< END GENERATED: plant/scenes/stacker-crane-warehouse <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
