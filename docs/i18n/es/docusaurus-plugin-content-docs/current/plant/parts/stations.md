---
title: "Componentes de la planta: estaciones"
sidebar_label: "Estaciones"
description: "Los ajustes, las señales y las acciones de falla de cada componente de esta familia: paletizador de capas, transelevador y centro de mecanizado."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Componentes de la planta: estaciones

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/stations. Do not edit. >>> */}

El nombre de una señal en una planta es el nombre dado al componente, un punto y la señal que figura aquí.

## Paletizador de capas

`layer-palletizer`

Una estación que escuadra cajas en una capa, levanta la capa completa con una cabeza de pinza y la coloca sobre una tarima. Los ejes siguen al mundo: X es el traslado a lo largo del componente (+x local), Y es hacia arriba. La posición del componente es el punto del piso bajo la cabeza en reposo, que es el centro de la zona de formación; la base de la placa está a la altura del componente más la posición Y. La zona de formación mide columns x 0,4 m por rows x 0,3 m; placas fijas la cierran en +x y -z, y el empujador de escuadra la cierra en +z (tarda 0,4 s); las cajas llegan por una cinta en -x (punto de unión infeed). La placa es tan grande como la zona. Ponga el centro de la tarima a strokeXM a lo largo del componente. La pinza se cierra en 0,3 s y toma hasta columns x rows cajas en reposo a menos de 0,25 m bajo la placa; toma la capa solo si su masa total es a lo sumo maxLoadKg. layerReady es TRUE cuando exactamente columns x rows cajas están en reposo en la zona. Variante digital: xPlus, xMinus, yPlus, yMinus (mantener para mover) y los sensores de límite xAtMin, xAtMax, yAtMin, yAtMax; variante numérica: xSet, ySet y xPos, yPos en metros. Ambas: square, squared, layerReady, grip, gripped. Hechos: picked, placed y drops cuentan cajas; axis:&lt;Name>\:x y axis:&lt;Name>\:y son posiciones en metros. Fallas: stuckX, stuckY, squareStuck, gripFail, dropLoad, grippedStuckOn, grippedStuckOff, layerReadyStuckOff. Los ejes inician en 0, con la cabeza en su punto más bajo: levántela primero.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `variant` | lista | `digital`, `numeric` | `digital` |   |
| `strokeXM` | número | 0.8 a 3 | `1.6` | m |
| `strokeYM` | número | 0.3 a 1.5 | `0.8` | m |
| `speedMps` | número | 0.1 a 2 | `0.8` | m/s |
| `accelMps2` | número | 0.5 a 10 | `3` | m/s2 |
| `columns` | número | 1 a 3 | `2` |   |
| `rows` | número | 1 a 3 | `2` |   |
| `maxLoadKg` | número | 5 a 60 | `40` | kg |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `xPlus` | orden | BOOL |   |   |
| `xMinus` | orden | BOOL |   |   |
| `yPlus` | orden | BOOL |   |   |
| `yMinus` | orden | BOOL |   |   |
| `xAtMin` | sensor | BOOL |   |   |
| `xAtMax` | sensor | BOOL |   |   |
| `yAtMin` | sensor | BOOL |   |   |
| `yAtMax` | sensor | BOOL |   |   |
| `square` | orden | BOOL |   |   |
| `squared` | sensor | BOOL |   |   |
| `layerReady` | sensor | BOOL |   |   |
| `grip` | orden | BOOL |   |   |
| `gripped` | sensor | BOOL |   |   |

### Acciones de falla

`stuckX`, `stuckY`, `squareStuck`, `gripFail`, `dropLoad`, `grippedStuckOn`, `grippedStuckOff`, `layerReadyStuckOff`

### Variantes

| Ajuste | Valor | Señales |
| --- | --- | --- |
| `variant` | `numeric` | xSet REAL, ySet REAL, xPos REAL, yPos REAL, square BOOL, squared BOOL, layerReady BOOL, grip BOOL, gripped BOOL |

### Ecuaciones

Ley del eje por paso de 5 ms con a = accelMps2, v_max = speedMps: v se acerca a la velocidad objetivo en a * dt como máximo; p = p + v * dt, limitado a 0..carrera. Un valor de consigna frena cuando \|d - v * dt\| &lt;= v * v / (2 * a), d = objetivo - p. Empujador: el recorrido t va de 0 a 400 ms; squared cuando t = 400 ms.

## Transelevador

`stacker-crane`

Una grúa que guarda cajas en una estantería y las saca de nuevo. Los ejes siguen al mundo: X recorre el pasillo (+x local), Y es el mástil, la horquilla se mueve a lo ancho (z local) y un pequeño eje de elevación la sube 0,06 m. La posición del componente es el punto del piso bajo la grúa en la bahía 0. La consigna INT bay (0 a columns) lleva X a bay x bayPitchM y la consigna INT level (0 a levels) lleva Y a level x levelPitchM; inPosition es TRUE cuando ambos están a menos de 5 mm y en reposo. El nivel 0 es el muelle: los niveles 1 en adelante son los estantes. La parte superior de la horquilla está 0,03 m bajo la parte superior del estante del nivel indicado, y 0,03 m sobre ella mientras raise es TRUE (raised). Ponga las cintas del muelle con su superficie a 0,13 m sobre la posición del componente, terminando en la punta de la horquilla (puntos de unión dockIn en -z y dockOut en +z). forkLeft extiende la horquilla hacia -z y forkRight hacia +z (mantener para extender, soltar para centrar, ambas la mantienen); forkCentre, forkAtLeft y forkAtRight informan su posición. La superficie de la horquilla es una cinta: beltRight la mueve hacia +z, beltLeft hacia -z (ambas no hacen nada). La estantería está del lado +z: la columna c (1 a columns) y el nivel l (1 a levels) son un par de rieles, separados 0,24 m, cuyas partes superiores están a l x levelPitchM + 0,1 m sobre la posición del componente; una caja de 0,3 m de ancho (x) y 0,4 m de largo (z) descansa sobre ambos rieles y la horquilla de 0,16 m de ancho pasa entre ellos. Guardar: suba la horquilla cargada, extiéndala a la derecha, bájela y recójala. Retirar: extiéndala baja, súbala y recójala. X e Y se detienen mientras la horquilla está afuera (o la carga supera maxLoadKg), y blocked cuenta cada solicitud rechazada una vez. La horquilla atraviesa los rieles: extiéndala solo con inPosition. loaded es TRUE mientras una caja descansa en el centro de la horquilla. Hechos: stored:&lt;Name> cuenta las celdas con una caja en reposo, cell:&lt;Name>:&lt;c>:&lt;l> es TRUE en cada celda ocupada, blocked:&lt;Name> cuenta las solicitudes rechazadas y axis:&lt;Name>\:x, \:y y \:z son posiciones en metros (z con signo, 0 en el centro). Fallas: stuckX, stuckY, forkStuck, loadedStuckOff, beltStall. Límites conocidos: una estantería, de un solo lado, una caja de fondo; la grúa inicia en la bahía 0, nivel 0, con la horquilla abajo.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `columns` | número | 1 a 8 | `4` |   |
| `levels` | número | 1 a 4 | `3` |   |
| `bayPitchM` | número | 0.7 a 1.5 | `1` | m |
| `levelPitchM` | número | 0.4 a 1 | `0.6` | m |
| `forkStrokeM` | número | 0.6 a 1 | `0.8` | m |
| `speedXMps` | número | 0.2 a 1.5 | `1` | m/s |
| `speedYMps` | número | 0.2 a 1 | `0.5` | m/s |
| `forkSpeedMps` | número | 0.1 a 0.8 | `0.4` | m/s |
| `beltSpeedMps` | número | 0.1 a 0.8 | `0.4` | m/s |
| `accelMps2` | número | 0.5 a 3 | `1.5` | m/s2 |
| `maxLoadKg` | número | 5 a 30 | `10` | kg |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `bay` | orden | INT | bay | 0 a 4 |
| `level` | orden | INT | level | 0 a 3 |
| `inPosition` | sensor | BOOL |   |   |
| `raise` | orden | BOOL |   |   |
| `raised` | sensor | BOOL |   |   |
| `forkLeft` | orden | BOOL |   |   |
| `forkRight` | orden | BOOL |   |   |
| `forkCentre` | sensor | BOOL |   |   |
| `forkAtLeft` | sensor | BOOL |   |   |
| `forkAtRight` | sensor | BOOL |   |   |
| `beltLeft` | orden | BOOL |   |   |
| `beltRight` | orden | BOOL |   |   |
| `loaded` | sensor | BOOL |   |   |

### Acciones de falla

`stuckX`, `stuckY`, `forkStuck`, `loadedStuckOff`, `beltStall`

## Centro de mecanizado

`machining-centre`

Una estación que convierte una pieza en una tapa o en una base. Su posición es el centro de la superficie superior de su cinta integrada, que corre a lo largo de +x mientras feed es TRUE; la cámara mide lengthM por widthM, con una puerta en cada extremo que sube en 0,4 s. Una pieza en bruto es una pieza con color y sin etiqueta (las cajas, las tapas y las bases no lo son). ready es TRUE cuando exactamente una pieza en bruto está en reposo en la cámara y nada más lo está, así que detenga primero la cinta. Un flanco ascendente de start con ready cierra las puertas e inicia un ciclo de cycleMs: la cinta se detiene y busy es TRUE. Al final del ciclo la pieza en bruto se retira y un producto (una tapa o una base, según product, 1 kg) aparece en su lugar en el centro de la cámara en el mismo paso, las puertas bajan y done es TRUE hasta que el producto sale de la cámara o hasta el siguiente start. Este cambio es un evento del modelo, no física: cambia lo que es la pieza, no dónde está, como el nivel de un tanque es un modelo; todo lo demás lo llevan, lo bloquean y lo empujan la física. Un start sin ready solo suma uno a misfires. Límites: una pieza en bruto a la vez. Señales: feed, start, ready, busy, done, doorClosed. Hechos: produced cuenta los ciclos terminados; misfires cuenta los flancos de start rechazados. Fallas: doorStuck, cycleSlow, readyStuckOff, stall.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `product` | lista | `lid`, `base` | `lid` |   |
| `cycleMs` | número | 1000 a 30000 | `4000` | ms |
| `lengthM` | número | 0.8 a 1.4 | `1` | m |
| `widthM` | número | 0.5 a 0.8 | `0.6` | m |
| `speedMps` | número | 0.2 a 1 | `0.5` | m/s |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `feed` | orden | BOOL |   |   |
| `start` | orden | BOOL |   |   |
| `ready` | sensor | BOOL |   |   |
| `busy` | sensor | BOOL |   |   |
| `done` | sensor | BOOL |   |   |
| `doorClosed` | sensor | BOOL |   |   |

### Acciones de falla

`doorStuck`, `cycleSlow`, `readyStuckOff`, `stall`

{/* <<< END GENERATED: plant/parts/stations <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
