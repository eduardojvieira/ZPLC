---
title: 'Clasificación por altura con mesa giratoria'
sidebar_label: 'Clasificación por altura con mesa giratoria'
description: 'La escena height-sorting-turntable: su meta, componentes, señales y lo que comprueba su escenario, generados de sus archivos.'
tags: [plant, scenes, generated]
displayed_sidebar: docsSidebar
---

# Clasificación por altura con mesa giratoria

{/* >>> GENERATED (tools/docs/generate_scene_pages.ts): plant/scenes/height-sorting-turntable. Do not edit. >>> */}

{/* capture-pending: plant/scenes/height-sorting-turntable.webp (SR-18) */}

Clasifique cajas por altura en tres contenedores con una cortina de luz y una mesa giratoria. La cortina de luz lee la altura de cada caja al pasar; la caja se detiene sobre la mesa, que gira para enviar las bajas de frente, las medianas a la derecha del sentido de la marcha y las altas a su izquierda. La altura llega como un valor REAL.

## Qué enseña

Clasificar un número en tres clases con umbrales y encaminar cada clase a su propia salida.

## Componentes

| Componente | Cantidad |
| --- | --- |
| Cinta transportadora | 4 |
| Emisor de piezas | 1 |
| Cortina de luz | 1 |
| Tope retráctil | 1 |
| Sensor óptico difuso | 2 |
| Mesa giratoria | 1 |
| Retirador de piezas | 3 |
| Pulsador | 1 |
| Torre de luces | 1 |

## Señales

| Señal | Dirección | Tipo | Punto |
| --- | --- | --- | --- |
| `StartButton.pressed` | sensor | BOOL | `HeightSort.Start` |
| `LightArray1.detect` | sensor | BOOL | `HeightSort.ArrayBusy` |
| `EyeStop.detect` | sensor | BOOL | `HeightSort.AtBlade` |
| `EyeTable.detect` | sensor | BOOL | `HeightSort.OnTable` |
| `Table1.atCentre` | sensor | BOOL | `HeightSort.AtCentre` |
| `Table1.atLeft` | sensor | BOOL | `HeightSort.AtLeft` |
| `Table1.atRight` | sensor | BOOL | `HeightSort.AtRight` |
| `LightArray1.height` | sensor | REAL | `HeightSort.HeightCm` |
| `Infeed.run` | orden | BOOL | `HeightSort.RunIn` |
| `Table1.run` | orden | BOOL | `HeightSort.RunTable` |
| `OutCentre.run` | orden | BOOL | `HeightSort.RunCentre` |
| `OutRight.run` | orden | BOOL | `HeightSort.RunRight` |
| `OutLeft.run` | orden | BOOL | `HeightSort.RunLeft` |
| `Stop1.extend` | orden | BOOL | `HeightSort.Hold` |
| `Table1.toLeft` | orden | BOOL | `HeightSort.ToLeft` |
| `Table1.toRight` | orden | BOOL | `HeightSort.ToRight` |
| `Beacon.amber` | orden | BOOL | `HeightSort.Busy` |
| `Beacon.green` | orden | BOOL | `HeightSort.Done` |

## El escenario

- Ciclo: 10 ms
- Duración del escenario: 77 s
- Pulso más corto (`shortestPulseMs`): 800 ms

### Qué comprueba el escenario

| Cuándo | Condición |
| --- | --- |
| a los 100 ms | `HeightSort.Hold = false`, `HeightSort.Busy = false`, `HeightSort.Done = false` |
| siempre | `fact:misrouted:BinShort = false`, `fact:misrouted:BinMedium = false`, `fact:misrouted:BinTall = false`, `fact:itemsDropped = false` |
| desde 0 ms, dentro de 77000 ms | `fact:sorted:BinShort = true`, `fact:sorted:BinMedium = true`, `fact:sorted:BinTall = true` |
| a los 77000 ms | `HeightSort.Done = true`, `HeightSort.Busy = false` |

## Lecciones que usan esta escena

- [Clasificar por altura, mesa giratoria](../../learn/lessons/plant-height-turntable.md)

## Lo que no se afirma

La escena corre en el núcleo de la planta sin interfaz. Esta página no da tasa de cuadros ni latencia para ella: aún no se han medido en las máquinas de referencia.

## Consulte también

- [El reloj de la planta](../clock.md)
- [Formato del archivo de escena](../scene-format.md)
- [Referencia de componentes de la planta](../parts.md)

{/* <<< END GENERATED: plant/scenes/height-sorting-turntable <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
