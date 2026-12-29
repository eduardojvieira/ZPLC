---
slug: /learn/course-outline
id: course-outline
title: Esquema del curso
sidebar_label: Esquema del curso
description: 'Cada módulo y lección del curso de Aprender, en orden, con sus lenguajes, rutas, planta y tiempo estimado, y qué lecciones existen hoy.'
tags: [learn, lessons, course]
---

# Esquema del curso

Esta página es el mapa de todo el curso: cada módulo en orden, con sus 113 lecciones, y para cada lección los lenguajes, las rutas, la planta, el tiempo y los requisitos. Úsela para elegir por dónde empezar o para ver qué necesita un módulo antes. Si nunca programó un PLC, tome la ruta de escalera de 26 de estas lecciones, _Diagrama de escalera desde cero_, o la ruta de texto estructurado de 33, _Texto estructurado desde cero_, descritas en [Aprender](./index.md).

La página sigue `packages/zplc-ide/lessons/course.json` y los paquetes de lección que lo acompañan. Una verificación de CI falla cuando falta una lección o cuando una fila no coincide con su lección. Cada módulo y cada lección tiene además su propia página generada: empiece por los [módulos del curso](./modules/index.md) y vea las [plantas de las lecciones](./plants.md) para las máquinas simuladas.

Cómo leer las tablas:

- **Simulación.** Toda lección, salvo `verify-my-board`, puede completarse en esta ruta, en su computadora y sin placa.
- **Hardware.** Una lección indica esta ruta cuando tiene una página de cableado para cada placa del estudiante y su verificación en placa está definida. Todavía no se ha registrado en una placa ninguna ejecución en hardware.
- **Sin ruta.** Una lección que no ofrece una ruta dice por qué y qué hacer en su lugar.
- **Etapas.** Cada lección tiene seis etapas (Objetivo, Prediga, Edite, Ejecute, Observe, Reflexione), y algunas agregan una propia. Cada una tiene dos niveles de pista y una solución de referencia que puede pedir ver. ZPLC registra que vio la solución.

## Por qué este orden

Primero se ve un resultado: el recorrido del módulo 0 termina con una salida que parpadea en simulación. Luego viene el ciclo de escaneo, porque sin él no se entienden la autorretención, los flancos ni los temporizadores, y enseguida sigue un primer parpadeo en diagrama de escalera y en texto estructurado. Cada módulo posterior se apoya en los anteriores, y las comunicaciones y el proyecto final llegan al final porque necesitan todo lo anterior.

Cada módulo indica a continuación por qué está donde está. La página de inicio de Aprender muestra las mismas palabras, porque ambas leen el mismo archivo del curso.

Disponibles hoy: **113**. Planeadas: **0**. En total: **113**.

## Lenguajes

Cada uno de los cinco lenguajes se presenta en una lección cuyo objetivo lo nombra, y cada uno es el lenguaje de un programa que usted edita y que se califica en al menos una lección. El primer parpadeo se ofrece dos veces en el módulo 1, en diagrama de escalera y en texto estructurado. Una prueba de los paquetes de lecciones mantiene esta tabla al día.

| Lenguaje | Se presenta en                     | Nombre                         |
| -------- | ---------------------------------- | ------------------------------ |
| ST       | `first-blink-simulation`           | texto estructurado             |
| LD       | `ld-what-is-a-plc`                 | diagrama de escalera           |
| FBD      | `boolean-logic-two-hand-guard-fbd` | diagrama de bloques de función |
| SFC      | `sfc-fill-mix-sequence`            | diagrama funcional secuencial  |
| IL       | `boolean-logic-two-hand-guard-il`  | lista de instrucciones         |

## Módulo 0: Primeros pasos: un recorrido por ZPLC, la simulación y, para hardware, la verificación de su placa

Fundamentos. Requiere el módulo: ninguno. Rutas: Simulación, Hardware.

Antes de cualquier teoría, se ve algo en movimiento: un recorrido por ZPLC y la simulación que termina en una salida que parpadea en menos de diez minutos y, para la modalidad de hardware, una verificación de su placa.

| Lección                                                                                          | Estado     | Lenguajes | Rutas      | Planta | Minutos | Requiere                 |
| ------------------------------------------------------------------------------------------------ | ---------- | --------- | ---------- | ------ | ------- | ------------------------ |
| `first-blink-simulation` Su primer parpadeo en simulación                                        | Disponible | ST        | Simulación | -      | 10      | -                        |
| `verify-my-board` Verificar mi placa ([kits del estudiante](../reference/learner-kits/index.md)) | Disponible | ST        | Hardware   | -      | 30      | `first-blink-simulation` |

Objetivos de las lecciones disponibles:

- **Su primer parpadeo en simulación**: Ejecute un programa sobre una salida simulada, sin ningún hardware. Cambie un valor en texto estructurado y vea cómo cambia la salida en la traza.
- **Verificar mi placa**: Verifique que la placa con la que se comunica ZPLC sea la que usted eligió. Vea parpadear un LED en la placa. Lea el estado de un pulsador en la placa.

## Módulo 1: Cómo piensa un PLC: el ciclo de escaneo y un primer parpadeo

Fundamentos. Requiere el módulo: 0. Rutas: Simulación, Hardware.

Un PLC repite un ciclo: leer las entradas, ejecutar el programa y escribir las salidas. Sin el ciclo de escaneo no se entienden la autorretención, los flancos ni los temporizadores, por eso va primero, y enseguida sigue un primer parpadeo en diagrama de escalera y en texto estructurado.

| Lección                                                                       | Estado     | Lenguajes | Rutas                | Planta | Minutos | Requiere                     |
| ----------------------------------------------------------------------------- | ---------- | --------- | -------------------- | ------ | ------- | ---------------------------- |
| `ld-what-is-a-plc` Qué es un PLC: su primer peldaño                           | Disponible | LD        | Simulación           | -      | 15      | -                            |
| `ld-scan-cycle` El ciclo de escaneo: por qué importa el orden de los peldaños | Disponible | LD        | Simulación           | -      | 15      | `ld-what-is-a-plc`           |
| `scan-cycle-one-scan-memory` Ciclo de escaneo y memoria de un ciclo           | Disponible | ST        | Simulación, Hardware | -      | 10      | `first-blink-simulation`     |
| `st-if-then-else` Elegir uno de tres estados con IF, ELSIF y ELSE             | Disponible | ST        | Simulación           | -      | 12      | `scan-cycle-one-scan-memory` |
| `blinky-ladder-timer-feedback` Oscilador TON y realimentación de salida       | Disponible | LD        | Simulación, Hardware | -      | 20      | `scan-cycle-one-scan-memory` |
| `blink-structured-text` Escriba un parpadeador en texto estructurado          | Disponible | ST        | Simulación, Hardware | -      | 15      | `scan-cycle-one-scan-memory` |

Objetivos de las lecciones disponibles:

- **Ciclo de escaneo y memoria de un ciclo**: Compruebe que una variable conserva su valor de un ciclo al siguiente. Construya un retardo de un ciclo y un pulso de un ciclo con una única memoria.
- **Oscilador TON y realimentación de salida**: Lea un oscilador de dos temporizadores en diagrama de escalera: cada temporizador cuenta durante un semiperíodo y pone en marcha al siguiente. Complételo con una bobina SET y una bobina RESET accionadas por las salidas Q de los temporizadores.
- **Escriba un parpadeador en texto estructurado**: Escriba el patrón de temporizador y memoria que hace cambiar una salida a intervalos fijos. Condicione una salida a una entrada para que se detenga de inmediato cuando la entrada cae.
- **Elegir uno de tres estados con IF, ELSIF y ELSE**: Escriba una instrucción IF con ramas ELSIF que elija un estado entre tres. Haga que exactamente una de tres salidas esté encendida en todo momento, sea cual sea el nivel anterior.
- **Qué es un PLC: su primer peldaño**: Nombre las tres partes de un sistema con PLC: las entradas que leen el mundo, un programa que decide y las salidas que actúan sobre el mundo. Complete un peldaño en diagrama de escalera en el que un botón pulsado enciende una lámpara, y lea el resultado en el laboratorio simulado.
- **El ciclo de escaneo: por qué importa el orden de los peldaños**: Describa el ciclo de escaneo: leer las entradas, resolver los peldaños de arriba hacia abajo, escribir las salidas y repetir. Reordene dos peldaños para que un valor se calcule antes del peldaño que lo usa, y vea en la traza registrada la diferencia de un ciclo.

## Módulo 2: Lógica booleana y retención: contactos, bobinas, autorretención, set y reset, parada segura

Fundamentos. Requiere el módulo: 1. Rutas: Simulación, Hardware.

La lógica booleana es el vocabulario de todo programa. Se enseña en diagrama de escalera junto al texto estructurado, porque la lógica de relés es la forma tradicional de introducir el tema y las dos vistas de la misma lógica se refuerzan entre sí: contactos y bobinas, luego autorretención, set y reset, y una parada segura.

| Lección                                                                                                         | Estado     | Lenguajes | Rutas                | Planta | Minutos | Requiere                                                       |
| --------------------------------------------------------------------------------------------------------------- | ---------- | --------- | -------------------- | ------ | ------- | -------------------------------------------------------------- |
| `ld-no-nc-contacts` Contactos NA y NC: un pulsador de parada que falla en modo seguro                           | Disponible | LD        | Simulación           | -      | 20      | `blinky-ladder-timer-feedback`                                 |
| `ld-series-parallel` Serie y paralelo: AND y OR con contactos                                                   | Disponible | LD        | Simulación           | -      | 20      | `ld-no-nc-contacts`                                            |
| `boolean-logic-two-hand-guard` Lógica booleana: un mando a dos manos con protección                             | Disponible | ST        | Simulación, Hardware | -      | 15      | `blinky-ladder-timer-feedback`                                 |
| `seal-in-ladder` Autorretención en diagrama de escalera: un motor que se mantiene encendido                     | Disponible | LD        | Simulación, Hardware | -      | 20      | `boolean-logic-two-hand-guard`                                 |
| `set-reset-alarm-latch` Retener una alarma: set y reset, y cuál tiene prioridad                                 | Disponible | ST        | Simulación, Hardware | -      | 15      | `seal-in-ladder`                                               |
| `motor-start-stop-safe` Arranque y parada seguros                                                               | Disponible | ST        | Simulación, Hardware | -      | 20      | `set-reset-alarm-latch`                                        |
| `boolean-logic-two-hand-guard-ladder` Lógica booleana en escalera: un mando a dos manos                         | Disponible | LD        | Simulación, Hardware | -      | 20      | `boolean-logic-two-hand-guard`, `blinky-ladder-timer-feedback` |
| `set-reset-alarm-latch-ladder` Enclavar una alarma en escalera: bobinas SET y RESET, y el orden de los peldaños | Disponible | LD        | Simulación, Hardware | -      | 20      | `set-reset-alarm-latch`, `blinky-ladder-timer-feedback`        |
| `boolean-logic-two-hand-guard-fbd` Diagrama de bloques de función: un mando a dos manos con protección          | Disponible | FBD       | Simulación, Hardware | -      | 20      | `boolean-logic-two-hand-guard`                                 |
| `boolean-logic-two-hand-guard-il` Lista de instrucciones: el resultado actual en un mando a dos manos           | Disponible | IL        | Simulación, Hardware | -      | 15      | `boolean-logic-two-hand-guard`                                 |
| `set-reset-alarm-latch-il` Lista de instrucciones: S y R, y la línea que va al final                            | Disponible | IL        | Simulación, Hardware | -      | 15      | `set-reset-alarm-latch`, `boolean-logic-two-hand-guard-il`     |

Objetivos de las lecciones disponibles:

- **Lógica booleana: un mando a dos manos con protección**: Escriba una condición que sea verdadera solo cuando varias entradas sean verdaderas a la vez. Use NOT para una lámpara de aviso y XOR para exactamente una de dos entradas.
- **Autorretención en diagrama de escalera: un motor que se mantiene encendido**: Lea un peldaño en diagrama de escalera como un camino de contactos por el que debe pasar la energía para llegar a la bobina. Mantenga una bobina activada con un contacto de su propia salida en paralelo con Start, y deje Stop en serie para que Stop tenga prioridad.
- **Retener una alarma: set y reset, y cuál tiene prioridad**: Mantenga una alarma después de que la falla haya desaparecido, hasta que se reconozca. Distinga el bloque SR, dominante en set, del bloque RS, dominante en reset.
- **Arranque y parada seguros**: Mantenga el motor encendido tras soltar Start mediante una autorretención. Detenga el motor con Stop, EStop y Overload, y evite que un Start mantenido lo vuelva a arrancar por sí solo.
- **Lógica booleana en escalera: un mando a dos manos**: Lea los contactos en serie como AND, un contacto normalmente cerrado como NOT y dos caminos en paralelo como OR. Construya un OR exclusivo (exactamente una mano) con dos caminos en paralelo de dos contactos cada uno.
- **Enclavar una alarma en escalera: bobinas SET y RESET, y el orden de los peldaños**: Mantenga una alarma después de que la falla desaparezca con una bobina SET y bórrela solo con una bobina RESET. Decida la prioridad entre set y reset por el orden de los peldaños: gana el último que se escanea.
- **Diagrama de bloques de función: un mando a dos manos con protección**: Lea un diagrama de bloques de función (FBD): los bloques se unen con cables desde un puerto de salida hasta un puerto de entrada, y cada salida muestra el resultado de los bloques conectados a ella. Conecte bloques AND, NOT y XOR para que una salida esté en ON solo cuando varias entradas estén en ON a la vez, cuando una entrada esté en OFF o cuando exactamente una de dos entradas esté en ON.
- **Lista de instrucciones: el resultado actual en un mando a dos manos**: Lea un programa en lista de instrucciones (IL) como un resultado actual que cada instrucción combina con un operando, de arriba hacia abajo. Use LD, LDN, AND, XOR y ST para convertir tres entradas en tres salidas.
- **Lista de instrucciones: S y R, y la línea que va al final**: Retenga una alarma después de que la falla desaparece, hasta que se reconozca, con las instrucciones IL S y R. Use el orden de dos líneas para decidir si gana set o reset, y distíngalo de los bloques SR y RS.
- **Contactos NA y NC: un pulsador de parada que falla en modo seguro**: Explique por qué un pulsador de parada se cablea normalmente cerrado, y cómo ve el programa un botón NC de campo: TRUE en reposo, FALSE al pulsarlo o si se rompe el cable. Elija el tipo correcto de contacto en un peldaño: un contacto normalmente abierto deja pasar la energía cuando su variable es TRUE, y uno normalmente cerrado cuando es FALSE.
- **Serie y paralelo: AND y OR con contactos**: Explique que los contactos en serie dejan pasar la energía solo cuando todos conducen (AND), y los contactos en paralelo cuando alguno conduce (OR). Agregue un camino en paralelo a un peldaño para que una bocina suene cuando la puerta está abierta o el motor se sobrecalienta, y compruébelo con cada fila de una tabla de verdad.

## Módulo 3: Temporizadores, flancos y contadores

Fundamentos. Requiere el módulo: 2. Rutas: Simulación, Hardware.

El tiempo y los eventos vienen después de la lógica: los temporizadores retrasan o mantienen una señal, los flancos convierten un nivel en un evento y los contadores recuerdan eventos. El diagrama de bloques de función (FBD) llega aquí, porque los temporizadores y los contadores son bloques.

| Lección                                                                                                                                                      | Estado     | Lenguajes | Rutas                | Planta | Minutos | Requiere                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | --------- | -------------------- | ------ | ------- | --------------------------------------------------------------- |
| `timers-on-delay-off-delay` Temporizadores: una luz con retardo a la desconexión y un filtro con retardo a la conexión                                       | Disponible | ST        | Simulación, Hardware | -      | 15      | `motor-start-stop-safe`                                         |
| `timer-pulse-tp` Un pulso de duración fija con TP                                                                                                            | Disponible | ST        | Simulación           | -      | 15      | `timers-on-delay-off-delay`                                     |
| `ld-edges` Flancos en escalera: contactos P y N y pulsos de un escaneo                                                                                       | Disponible | LD        | Simulación           | -      | 15      | `set-reset-alarm-latch-ladder`                                  |
| `edge-counter-pulses` Flancos y contador de pulsos                                                                                                           | Disponible | ST        | Simulación, Hardware | -      | 15      | `timers-on-delay-off-delay`                                     |
| `counter-down-up-down` Contar hacia arriba y hacia abajo con CTUD                                                                                            | Disponible | ST        | Simulación           | -      | 15      | `edge-counter-pulses`                                           |
| `counter-batch-fbd` Contadores en diagrama de bloques de función: contar piezas hasta completar un lote                                                      | Disponible | FBD       | Simulación, Hardware | -      | 20      | `edge-counter-pulses`                                           |
| `timers-on-delay-off-delay-ladder` Retardo a la conexión y a la desconexión en escalera: temporizadores como bloques en un peldaño                           | Disponible | LD        | Simulación, Hardware | -      | 20      | `timers-on-delay-off-delay`, `blinky-ladder-timer-feedback`     |
| `timer-pulse-tp-ladder` Un pulso de duración fija con TP en escalera                                                                                         | Disponible | LD        | Simulación           | -      | 20      | `timer-pulse-tp`, `timers-on-delay-off-delay-ladder`            |
| `edge-counter-pulses-ladder` Contar pulsos en escalera: un CTU cuenta los flancos por sí mismo                                                               | Disponible | LD        | Simulación, Hardware | -      | 20      | `edge-counter-pulses`, `blinky-ladder-timer-feedback`           |
| `counter-down-up-down-ladder` Contar hacia arriba y hacia abajo con CTUD en escalera                                                                         | Disponible | LD        | Simulación           | -      | 20      | `counter-down-up-down`, `edge-counter-pulses-ladder`            |
| `timers-on-delay-off-delay-fbd` Temporizadores en diagrama de bloques de función: una luz con retardo a la desconexión y un filtro con retardo a la conexión | Disponible | FBD       | Simulación, Hardware | -      | 20      | `timers-on-delay-off-delay`, `boolean-logic-two-hand-guard-fbd` |
| `timers-on-delay-off-delay-il` Lista de instrucciones: llamar a un temporizador de retardo a la desconexión y a la conexión                                  | Disponible | IL        | Simulación, Hardware | -      | 15      | `timers-on-delay-off-delay`, `boolean-logic-two-hand-guard-il`  |
| `edge-counter-pulses-il` Lista de instrucciones: contar pulsos con un CTU                                                                                    | Disponible | IL        | Simulación, Hardware | -      | 15      | `edge-counter-pulses`, `boolean-logic-two-hand-guard-il`        |

Objetivos de las lecciones disponibles:

- **Temporizadores: una luz con retardo a la desconexión y un filtro con retardo a la conexión**: Mantenga una salida encendida durante un tiempo fijo después de que su entrada caiga, con una instancia de TOF que se llama en cada ciclo. Ignore una entrada que permanezca en ON menos de un tiempo fijo, con una instancia de TON.
- **Flancos y contador de pulsos**: Cuente tres flancos ascendentes de PulseInput con un contador CTU. Ponga a cero la cuenta y CountReached con Reset.
- **Contadores en diagrama de bloques de función: contar piezas hasta completar un lote**: Lea un diagrama de bloques de función como bloques cuyos puertos de salida se conectan a los puertos de entrada de otros bloques. Conecte un contador CTU: un flanco ascendente en CU cuenta, R lo borra y Q es TRUE cuando la cuenta llega al valor preestablecido PV.
- **Retardo a la conexión y a la desconexión en escalera: temporizadores como bloques en un peldaño**: Coloque un bloque temporizador en un peldaño, con el contacto en su entrada IN y su salida en la bobina. Distinga un retardo a la desconexión (TOF) de uno a la conexión (TON) por lo que hace cada uno cuando la entrada sube y baja.
- **Contar pulsos en escalera: un CTU cuenta los flancos por sí mismo**: Coloque un bloque contador en un peldaño y fije su preset y su reset. Explique que un contador suma uno en el flanco ascendente de su entrada, no en cada escaneo en que la entrada está en alto.
- **Temporizadores en diagrama de bloques de función: una luz con retardo a la desconexión y un filtro con retardo a la conexión**: Mantenga una salida en ON durante un tiempo fijo después de que su entrada cae, con un bloque TOF cuya entrada PT está conectada a una constante TIME. Ignore una entrada que está en ON menos de un tiempo fijo, con un bloque TON, y diga qué temporizador retrasa el inicio y cuál retrasa el final.
- **Lista de instrucciones: llamar a un temporizador de retardo a la desconexión y a la conexión**: Llame a una instancia de temporizador con CAL, pasándole su entrada y su valor preestablecido, y lea su salida con LD. Mantenga una salida encendida un tiempo fijo después de que su entrada baja, con TOF, e ignore una entrada que está en ON menos de un tiempo fijo, con TON.
- **Lista de instrucciones: contar pulsos con un CTU**: Llame a un contador CTU con CAL y lea su salida con LD Count.Q. Cuente los flancos ascendentes de PulseInput hasta un valor preestablecido de 3, y borre la cuenta con Reset.
- **Un pulso de duración fija con TP**: Encienda una salida durante un tiempo fijo con una pulsación, por mucho que se mantenga pulsado el pulsador. Haga que una pulsación inicie un pulso solo cuando se cumple una segunda condición, y que un pulso ya iniciado llegue hasta su final.
- **Flancos en escalera: contactos P y N y pulsos de un escaneo**: Use un contacto de transición positiva (P) y un contacto de transición negativa (N) para convertir un nivel en un pulso de un escaneo. Explique por qué una entrada retenida debe contarse una sola vez y qué escaneo ve el pulso.
- **Contar hacia arriba y hacia abajo con CTUD**: Cuente los autos que entran y los autos que salen con un solo contador que cuenta hacia arriba y hacia abajo, de modo que una señal que dura varios ciclos de escaneo cuente una vez. Muestre cuándo la cuenta está en su tope y cuándo está en cero, y mantenga correcta la cuenta cuando un sensor da una señal sin que pueda contarse ningún auto.

## Módulo 4: Datos: tipos, aritmética, comparación y escalado analógico

Intermedio. Requiere el módulo: 3. Rutas: Simulación, Hardware.

Las señales reales son números, no solo encendido y apagado. Los tipos, la aritmética, la comparación y el escalado analógico preparan para los procesos que siguen.

| Lección                                                                                                                     | Estado     | Lenguajes | Rutas                | Planta | Minutos | Requiere                                                          |
| --------------------------------------------------------------------------------------------------------------------------- | ---------- | --------- | -------------------- | ------ | ------- | ----------------------------------------------------------------- |
| `ld-variables-and-types` Variables, tipos y direcciones en escalera: bits de memoria, valores TIME y el mapa de E/S         | Disponible | LD        | Simulación           | -      | 20      | `edge-counter-pulses-ladder`                                      |
| `ld-compare-math` Bloques de comparación y de cálculo en escalera: una alarma de tanque y una división segura               | Disponible | LD        | Simulación           | -      | 25      | `ld-variables-and-types`                                          |
| `ld-analog-scaling` Escalado analógico en escalera: de cuentas a porcentaje con MUL, DIV y LIMIT                            | Disponible | LD        | Simulación           | -      | 25      | `ld-compare-math`                                                 |
| `pressure-scaling-ladder` Escalado de un transmisor de presión en escalera: un compresor entre dos límites                  | Disponible | LD        | Simulación           | -      | 30      | `ld-analog-scaling`                                               |
| `types-arithmetic-comparison` Tipos, aritmética y comparación: un total y tres bandas                                       | Disponible | ST        | Simulación, Hardware | -      | 20      | `edge-counter-pulses`                                             |
| `st-real-numbers` Promedie lecturas en REAL y redondee el resultado a INT                                                   | Disponible | ST        | Simulación           | -      | 20      | `types-arithmetic-comparison`                                     |
| `analog-scaling-integer` Escalado analógico: de cuentas crudas a un porcentaje                                              | Disponible | ST        | Simulación, Hardware | -      | 20      | `types-arithmetic-comparison`                                     |
| `analog-scaling-fbd` Escalado analógico en diagrama de bloques de función: una alarma de nivel alto                         | Disponible | FBD       | Simulación, Hardware | -      | 20      | `analog-scaling-integer`, `counter-batch-fbd`                     |
| `st-bits-and-words` Guarde alarmas en los bits de una WORD                                                                  | Disponible | ST        | Simulación           | -      | 25      | `types-arithmetic-comparison`, `st-if-then-else`                  |
| `types-arithmetic-comparison-fbd` Tipos, aritmética y comparación en diagrama de bloques de función: un total y tres bandas | Disponible | FBD       | Simulación, Hardware | -      | 25      | `types-arithmetic-comparison`, `boolean-logic-two-hand-guard-fbd` |
| `types-arithmetic-comparison-il` Lista de instrucciones: aritmética, comparación y un salto en un flanco ascendente         | Disponible | IL        | Simulación, Hardware | -      | 20      | `types-arithmetic-comparison`, `edge-counter-pulses-il`           |

Objetivos de las lecciones disponibles:

- **Tipos, aritmética y comparación: un total y tres bandas**: Use una variable INT para un número y una variable BOOL para un sí o un no, y vea que una comparación convierte un número en un BOOL. Sume a un número solo en el flanco ascendente de una entrada, para que un botón mantenido varios ciclos cuente una vez.
- **Escalado analógico: de cuentas crudas a un porcentaje**: Escale una cuenta cruda a unidades de ingeniería con una multiplicación seguida de una división, en ese orden. Vea que la división entera descarta el resto, y elija un tipo entero con rango suficiente para el producto intermedio.
- **Escalado analógico en diagrama de bloques de función: una alarma de nivel alto**: Escale cuentas analógicas en bruto a unidades de ingeniería con bloques aritméticos: multiplique por el rango de las unidades y luego divida por el rango de las cuentas. Mantenga un valor escalado dentro de su rango con un bloque LIMIT, y compare con un umbral el valor en unidades de ingeniería, no en cuentas crudas.
- **Tipos, aritmética y comparación en diagrama de bloques de función: un total y tres bandas**: Use una variable INT para un número: un bloque ADD calcula el valor siguiente, los bloques SEL eligen entre el total anterior, el nuevo y cero, y los bloques LT, EQ y GT convierten el número en resultados BOOL. Sume a un número solo en el flanco ascendente de una entrada, con un bloque R_TRIG, de modo que un botón mantenido durante varios ciclos cuente una sola vez.
- **Lista de instrucciones: aritmética, comparación y un salto en un flanco ascendente**: Use ADD sobre un número en el resultado actual, y LT, EQ y GT para convertir un número en un BOOL. Salte un grupo de líneas con JMPCN para que un número cambie solo en el flanco ascendente de una entrada.
- **Variables, tipos y direcciones en escalera: bits de memoria, valores TIME y el mapa de E/S**: Distinga un bit de memoria de una variable conectada a una entrada o salida física mediante su dirección. Elija el tipo que corresponde a un valor (BOOL, INT, REAL, TIME) y fije el valor de una variable TIME.
- **Bloques de comparación y de cálculo en escalera: una alarma de tanque y una división segura**: Use un bloque de comparación como condición en serie y elija entre GT y GE para un límite. Calcule con bloques matemáticos que se ejecutan solo mientras su peldaño tiene energía, y proteja una división con una comparación NE para que el divisor nunca sea cero.
- **Escalado analógico en escalera: de cuentas a porcentaje con MUL, DIV y LIMIT**: Escale cuentas analógicas crudas a unidades de ingeniería multiplicando por el rango de las unidades y luego dividiendo entre el rango de las cuentas, en un tipo donde quepa el producto. Mantenga un valor dentro de su rango con una caja LIMIT y compare el valor escalado, no las cuentas crudas, con los umbrales de las alarmas.
- **Promedie lecturas en REAL y redondee el resultado a INT**: Divida una suma de lecturas INT sin perder la fracción y redondee el resultado de vuelta a un INT. Promedie solo las sondas que funcionan.
- **Guarde alarmas en los bits de una WORD**: Guarde varias alarmas en los bits de una sola WORD, cada una en un bit propio. Lea y cambie algunos bits de una WORD sin alterar los demás.

## Módulo 5: Máquinas de estado y secuencias

Intermedio. Requiere el módulo: 3. Rutas: Simulación, Hardware.

Una máquina que hace cosas en orden es una máquina de estados. Las secuencias se escriben como estados en texto estructurado, y con ellas llega el diagrama funcional secuencial (SFC), como pasos.

| Lección                                                                                                              | Estado     | Lenguajes | Rutas                | Planta        | Minutos | Requiere                                              |
| -------------------------------------------------------------------------------------------------------------------- | ---------- | --------- | -------------------- | ------------- | ------- | ----------------------------------------------------- |
| `ld-sequence-step-bits` Una secuencia en escalera: los bits de paso llevan un tanque de llenado a mezcla y a vaciado | Disponible | LD        | Simulación           | -             | 25      | `ld-analog-scaling`                                   |
| `step-sequence-ladder` Una secuencia completa en escalera: el ciclo de una lavadora de piezas                        | Disponible | LD        | Simulación           | -             | 30      | `ld-sequence-step-bits`                               |
| `pedestrian-crossing-states` Cruce peatonal y estados seguros                                                        | Disponible | ST        | Simulación           | pedestrian-v1 | 25      | `edge-counter-pulses`                                 |
| `sfc-fill-mix-sequence` Una secuencia en diagrama funcional secuencial: llenar y luego mezclar                       | Disponible | SFC       | Simulación, Hardware | -             | 25      | `edge-counter-pulses`                                 |
| `pedestrian-crossing-sfc` Cruce peatonal como diagrama funcional secuencial                                          | Disponible | SFC       | Simulación           | pedestrian-v1 | 25      | `pedestrian-crossing-states`, `sfc-fill-mix-sequence` |
| `selection-branches-sfc` Ramas de selección: un camino entre dos                                                     | Disponible | SFC       | Simulación           | -             | 25      | `sfc-fill-mix-sequence`                               |
| `simultaneous-branches-sfc` Ramas simultáneas: llenar y calentar a la vez                                            | Disponible | SFC       | Simulación           | -             | 30      | `sfc-fill-mix-sequence`                               |
| `step-times-sfc` Tiempos de paso: una bocina antes de abrir la puerta                                                | Disponible | SFC       | Simulación           | -             | 20      | `sfc-fill-mix-sequence`                               |
| `conveyor-sorting-sfc` Clasificación en un transportador como diagrama                                               | Disponible | SFC       | Simulación           | conveyor-v1   | 30      | `sfc-fill-mix-sequence`                               |

Objetivos de las lecciones disponibles:

- **Cruce peatonal y estados seguros**: Modele el cruce como estados numerados, cada uno con una combinación de salidas explícita. Muestre WALK solo mientras los vehículos están en rojo.
- **Una secuencia en diagrama funcional secuencial: llenar y luego mezclar**: Lea un diagrama funcional secuencial como pasos que se activan de uno en uno, acciones que se ejecutan mientras su paso está activo y transiciones que trasladan la actividad. Agregue una transición temporizada que use el tiempo transcurrido de un paso.
- **Cruce peatonal como diagrama funcional secuencial**: Convierta las fases de un cruce peatonal en los pasos de un diagrama, cada uno con una acción que escribe todas las luces. Salga del paso verde con una transición sobre la solicitud de la planta y recorra las demás fases con transiciones temporizadas.
- **Ramas de selección: un camino entre dos**: Lea una divergencia de selección como varias transiciones que salen de un paso, de las cuales se activa como máximo una. Use la prioridad de una transición para decidir qué rama gana cuando se cumple más de una condición.
- **Ramas simultáneas: llenar y calentar a la vez**: Lea una divergencia simultánea como una transición que activa varios pasos a la vez, de modo que se ejecuten en paralelo. Escriba una convergencia como una transición que sale de todos los pasos que espera y se activa solo cuando todos están activos.
- **Tiempos de paso: una bocina antes de abrir la puerta**: Use el tiempo transcurrido de un paso, escrito step.T, como condición de una transición. Compruebe que el tiempo de un paso vuelve a cero cada vez que el paso se activa, de modo que dos ciclos duren lo mismo.
- **Clasificación en un transportador como diagrama**: Describa un transportador con tres pasos, con la memoria de clasificación en una variable local que actualiza la acción de marcha. Pase de RUNNING a FAULT con el sensor de atasco, y salga de FAULT solo cuando se pulse Reset y el atasco haya desaparecido.
- **Una secuencia en escalera: los bits de paso llevan un tanque de llenado a mezcla y a vaciado**: Explique una secuencia como bits de paso, de los cuales exactamente uno está en ON a la vez y una transición pasa la secuencia al siguiente. Escriba una transición en escalera como dos acciones en el mismo ciclo: activar el bit del paso siguiente y desactivar el del paso actual.

## Módulo 6: Realimentación, fallas y enclavamientos

Intermedio. Requiere el módulo: 5. Rutas: Simulación, Hardware.

Una orden no es un hecho: la planta debe confirmarla. Cuando un programa ya puede ejecutar una secuencia, la realimentación, las fallas y los enclavamientos le enseñan a desconfiar de lo que pidió.

| Lección                                                                                                                             | Estado     | Lenguajes | Rutas                | Planta   | Minutos | Requiere                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------- | -------------------- | -------- | ------- | ---------------------------------------------------------------- |
| `motor-plant-feedback` Orden, realimentación y velocidad                                                                            | Disponible | ST        | Simulación           | motor-v1 | 20      | `pedestrian-crossing-states`                                     |
| `interlock-guard-permissive` Enclavamientos y permisivos: una protección que detiene el motor                                       | Disponible | ST        | Simulación           | motor-v1 | 20      | `pedestrian-crossing-states`                                     |
| `tank-level-fault-reset` Nivel de tanque, fallas y reset                                                                            | Disponible | ST        | Simulación           | tank-v1  | 25      | `motor-plant-feedback`                                           |
| `interlock-reversing-ladder` Enclavamientos en diagrama de escalera: un motor con inversión de giro                                 | Disponible | LD        | Simulación, Hardware | -        | 20      | `interlock-guard-permissive`, `seal-in-ladder`                   |
| `tank-level-fault-reset-ladder` Nivel de tanque, fallas y reset en escalera: enclavamientos y orden de los peldaños                 | Disponible | LD        | Simulación           | tank-v1  | 30      | `tank-level-fault-reset`, `blinky-ladder-timer-feedback`         |
| `interlock-guard-permissive-fbd` Enclavamientos y permisivos en diagrama de bloques de función: una protección que detiene el motor | Disponible | FBD       | Simulación           | motor-v1 | 25      | `interlock-guard-permissive`, `boolean-logic-two-hand-guard-fbd` |
| `fault-stop-reset-sfc` Fallas, parada y reinicio en un diagrama                                                                     | Disponible | SFC       | Simulación           | -        | 25      | `sfc-fill-mix-sequence`, `tank-level-fault-reset`                |
| `interlock-guard-permissive-il` Lista de instrucciones: una protección como permisivo de toda la condición                          | Disponible | IL        | Simulación           | motor-v1 | 20      | `interlock-guard-permissive`, `boolean-logic-two-hand-guard-il`  |

Objetivos de las lecciones disponibles:

- **Orden, realimentación y velocidad**: Separe la orden al motor de la confirmación de que está en marcha. Retenga la solicitud hasta Stop y deje que Running siga a la solicitud solo cuando llegue AtSpeed.
- **Enclavamientos y permisivos: una protección que detiene el motor**: Distinga un permisivo, una condición que debe ser verdadera para que la salida esté encendida, de una orden. Ponga un permisivo en la misma condición que mantiene el motor, para que lo apague y además impida que Start lo vuelva a arrancar.
- **Nivel de tanque, fallas y reset**: Mantenga la bomba encendida desde LevelLow hasta LevelHigh con una retención. Retenga la alarma con PumpFault o EStop y libérela solo con un nuevo Reset, después de que la falla haya desaparecido.
- **Enclavamientos en diagrama de escalera: un motor con inversión de giro**: Distinga un enclavamiento, un contacto que mantiene una salida apagada mientras otra está encendida, de un permisivo, un contacto que debe estar cerrado para que una salida funcione. Haga que dos bobinas se excluyan mutuamente con un contacto normalmente cerrado de cada una en el peldaño de la otra, en serie con Stop y el permisivo.
- **Nivel de tanque, fallas y reset en escalera: enclavamientos y orden de los peldaños**: Mantenga la bomba encendida desde LevelLow hasta LevelHigh con una autorretención, con todas las condiciones de parada en serie. Enclave la alarma con PumpFault o EStop mediante una bobina SET y libérela con una bobina RESET a la que solo llegue una nueva pulsación de Reset.
- **Enclavamientos y permisivos en diagrama de bloques de función: una protección que detiene el motor**: Distinga un permisivo, una condición que debe ser TRUE para que la salida esté en ON, de una orden. Conecte el permisivo al reinicio de un biestable RS, que es dominante al reinicio, para que una protección abierta suelte el motor y además impida que Start lo rearranque.
- **Fallas, parada y reinicio en un diagrama**: Agregue un paso de falla al que pueda llegar todo paso de trabajo, con una transición de mayor prioridad que las temporizadas. Devuelva el diagrama a su paso inicial con un Reset que funciona solo cuando la falla ha desaparecido.
- **Lista de instrucciones: una protección como permisivo de toda la condición**: Distinga un permisivo, una condición que debe ser verdadera para que la salida esté en ON, de una orden, y escríbalo como una línea AND más. Coloque el permisivo después de las líneas que retienen el motor, para que lo apague y también impida que Start lo reinicie.

## Módulo 7: Estructura de programas: funciones, bloques de función, estructuras, arreglos y tareas

Intermedio. Requiere el módulo: 4. Rutas: Simulación, Hardware.

Los programas crecen. Cuando ya se trabaja con datos, las funciones, los bloques de función, las estructuras, los arreglos y las tareas mantienen un programa legible y reutilizable.

Las lecciones siguientes cubren funciones de usuario, bloques de función, también llamados desde un diagrama de bloques de función, estructuras, arreglos, bucles y variables globales; todavía ninguna lección calificada cubre las tareas, porque un escenario ejecuta una sola tarea.

| Lección                                                                                                            | Estado     | Lenguajes | Rutas                | Planta | Minutos | Requiere                                                      |
| ------------------------------------------------------------------------------------------------------------------ | ---------- | --------- | -------------------- | ------ | ------- | ------------------------------------------------------------- |
| `st-user-function` Escriba una función que mantiene una consigna dentro de su rango                                | Disponible | ST        | Simulación           | -      | 25      | `types-arithmetic-comparison`, `st-if-then-else`              |
| `ld-function-blocks` Su propio bloque de función en escalera: dos bombas, un bloque                                | Disponible | LD        | Simulación           | -      | 25      | `tank-level-fault-reset-ladder`                               |
| `function-block-pump-pair` Bloques de función: un biestable, dos bombas                                            | Disponible | ST        | Simulación, Hardware | -      | 25      | `types-arithmetic-comparison`                                 |
| `st-arrays-for` Encontrar el mayor y la suma de cinco niveles con FOR                                              | Disponible | ST        | Simulación           | -      | 25      | `types-arithmetic-comparison`, `st-if-then-else`              |
| `st-while-repeat` Encontrar el primer hueco libre con WHILE y REPEAT                                               | Disponible | ST        | Simulación           | -      | 25      | `st-if-then-else`, `st-arrays-for`                            |
| `st-structures` Conserve la lectura que tenía un motor cuando se disparó                                           | Disponible | ST        | Simulación           | -      | 25      | `function-block-pump-pair`                                    |
| `spray-booth-ladder` Tres bloques para una cabina de pintura en escalera                                           | Disponible | LD        | Simulación           | -      | 25      | `ld-function-blocks`                                          |
| `structures-arrays-call-panel` Estructuras y arreglos: un panel de tres llamadas                                   | Disponible | ST        | Simulación, Hardware | -      | 25      | `function-block-pump-pair`                                    |
| `st-global-variables` Compartir una cuenta entre un programa y su bloque de función                                | Disponible | ST        | Simulación           | -      | 30      | `function-block-pump-pair`                                    |
| `function-block-valves-fbd` Su propio bloque de función en diagrama de bloques de función: dos válvulas, un bloque | Disponible | FBD       | Simulación, Hardware | -      | 20      | `function-block-pump-pair`, `counter-batch-fbd`               |
| `function-block-call-il` Lista de instrucciones: llamar a un bloque de función y leer sus salidas                  | Disponible | IL        | Simulación, Hardware | -      | 25      | `function-block-pump-pair`, `boolean-logic-two-hand-guard-il` |

Objetivos de las lecciones disponibles:

- **Bloques de función: un biestable, dos bombas**: Escriba un bloque de función con entradas, una salida y una memoria que se conserva entre llamadas. Vea que dos instancias del mismo bloque de función guardan memorias separadas.
- **Estructuras y arreglos: un panel de tres llamadas**: Declare una estructura con miembros con nombre y un arreglo de esa estructura, y llegue a un elemento con un índice y un nombre de miembro. Reemplace tres copias del mismo código por un solo bucle FOR sobre el arreglo.
- **Su propio bloque de función en diagrama de bloques de función: dos válvulas, un bloque**: Coloque en un diagrama de bloques de función un bloque de función que el proyecto declara en texto estructurado, y lea sus puertos en la declaración. Conecte una segunda instancia del mismo bloque de función, y vea que cada instancia conserva una memoria propia.
- **Lista de instrucciones: llamar a un bloque de función y leer sus salidas**: Llame a una instancia de bloque de función con CAL, pasando sus entradas por nombre, y lea su salida con LD Instancia.Salida. Vea que dos instancias del mismo bloque de función guardan memorias separadas.
- **Su propio bloque de función en escalera: dos bombas, un bloque**: Coloque en un peldaño de escalera un bloque de función que el proyecto declara en texto estructurado, y conecte sus entradas y su salida. Explique que cada instancia de un bloque de función guarda su propia memoria, por lo que dos bombas necesitan dos instancias de un mismo bloque.
- **Escriba una función que mantiene una consigna dentro de su rango**: Declare una FUNCTION con entradas, dele un valor de retorno y llámela dentro de una expresión. Explique por qué una función no conserva nada de una llamada a la siguiente, y cuándo hace falta en su lugar un bloque de función.
- **Encontrar el mayor y la suma de cinco niveles con FOR**: Declare un ARRAY y lea cada uno de sus elementos por su índice. Recorra todos los elementos con un solo bucle FOR y conserve un resultado de una vuelta del bucle a la siguiente.
- **Encontrar el primer hueco libre con WHILE y REPEAT**: Escriba un bucle WHILE o REPEAT que mire los huecos de una estantería uno tras otro. Haga que el bucle termine en cada ciclo de escaneo, sea cual sea el contenido de la estantería, también cuando no queda ningún hueco libre.
- **Conserve la lectura que tenía un motor cuando se disparó**: Declare un tipo STRUCT, lea y escriba sus miembros, y asigne una estructura completa a otra del mismo tipo. Entregue una estructura a un bloque de función como un solo valor, y explique qué recibe el bloque.
- **Compartir una cuenta entre un programa y su bloque de función**: Declare un valor en un bloque VAR_GLOBAL en su propio archivo y úselo en un programa y en un bloque de función. Diga qué declara VAR_EXTERNAL y qué declara una variable RETAIN.
- **Tres bloques para una cabina de pintura en escalera**: Coloque instancias declaradas de bloques de función estándar en peldaños de escalera, alimente la entrada que energiza el peldaño, ajuste sus otros pines y vincule las salidas que la máquina necesita. Alimente la entrada de un bloque con la salida de otro, de modo que cada bloque guarde su propia memoria de la máquina.

## Módulo 8: Pruebas y diagnóstico: pruebas de escenario, aserciones temporales, traza y puntos de interrupción

Avanzado. Requiere el módulo: 6. Rutas: Simulación.

Las pruebas llegan cuando ya hay programas que vale la pena probar. Las pruebas de escenario, las aserciones temporales, las trazas y los puntos de interrupción convierten una suposición en evidencia.

| Lección                                                                                                                           | Estado     | Lenguajes | Rutas      | Planta      | Minutos | Requiere                                         |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------- | ---------- | ----------- | ------- | ------------------------------------------------ |
| `ld-diagnosis-debugger` Diagnóstico de un programa en escalera en simulación: observación, punto de interrupción, forzado y traza | Disponible | LD        | Simulación | -           | 40      | `ld-function-blocks`                             |
| `conveyor-two-parts-diagnosis` Diagnóstico reproducible: dos piezas, una decisión                                                 | Disponible | ST        | Simulación | -           | 20      | `motor-plant-feedback`, `tank-level-fault-reset` |
| `conveyor-classification-jam` Cinta de clasificación y atasco seguro                                                              | Disponible | ST        | Simulación | conveyor-v1 | 25      | `conveyor-two-parts-diagnosis`                   |
| `temporal-assertions-jam-fault` Aserciones temporales y falla por atasco                                                          | Disponible | ST        | Simulación | -           | 25      | `conveyor-classification-jam`                    |

Objetivos de las lecciones disponibles:

- **Cinta de clasificación y atasco seguro**: Detenga la cinta y encienda FaultLamp mientras la planta informa JamDetected. Evite que Reset libere la falla mientras el atasco siga presente.
- **Aserciones temporales y falla por atasco**: Retenga la falla por atasco y compruebe su temporización con aserciones temporales. Exija un nuevo Start antes de que la cinta vuelva a moverse tras liberar la falla.
- **Diagnóstico reproducible: dos piezas, una decisión**: Distinga una pieza metálica de una no metálica con una memoria que se conserva entre dos sensores. Lea una línea de tiempo de entradas programadas y prediga las salidas antes de ejecutarla.
- **Diagnóstico de un programa en escalera en simulación: observación, punto de interrupción, forzado y traza**: Usar la tabla de observación, un punto de interrupción en un peldaño, una entrada forzada y la traza para encontrar la causa de un programa en escalera que no se comporta como se describe. Corregir el peldaño para que el paro y la sobrecarga detengan el motor, y liberar todos los forzados antes de comprobar.

## Módulo 9: Lista de instrucciones y una misma lógica en cinco lenguajes

Avanzado. Requiere el módulo: 7. Rutas: Simulación, Hardware.

La lista de instrucciones llega tarde, como una forma de leer código de bajo nivel y heredado. Completa el conjunto de lenguajes, y luego la misma lógica se escribe en los cinco.

| Lección                                                                                                   | Estado     | Lenguajes            | Rutas                | Planta | Minutos | Requiere                      |
| --------------------------------------------------------------------------------------------------------- | ---------- | -------------------- | -------------------- | ------ | ------- | ----------------------------- |
| `instruction-list-door-alarm` Lista de instrucciones: el resultado actual y el orden de las instrucciones | Disponible | IL                   | Simulación, Hardware | -      | 20      | `function-block-pump-pair`    |
| `one-logic-five-languages` Una lógica en cinco lenguajes: un portón que se mantiene abierto               | Disponible | ST, LD, FBD, SFC, IL | Simulación, Hardware | -      | 30      | `instruction-list-door-alarm` |

Objetivos de las lecciones disponibles:

- **Lista de instrucciones: el resultado actual y el orden de las instrucciones**: Lea un programa en lista de instrucciones como un resultado actual que cada instrucción combina con un operando, de arriba hacia abajo. Use LD, AND, OR, ANDN y ST, y vea que mover una instrucción cambia la lógica.
- **Una lógica en cinco lenguajes: un portón que se mantiene abierto**: Mantenga una salida encendida después de soltar su solicitud, y deje que la orden de cierre tenga prioridad, en texto estructurado. Reconozca la misma condición, (Request OR Open) AND NOT Close, en lista de instrucciones, diagrama de escalera, diagrama de bloques de función y diagrama funcional secuencial.

## Módulo 10: Comunicaciones: fundamentos de Modbus y MQTT

Avanzado. Requiere el módulo: 7. Rutas: Simulación, Hardware.

Las comunicaciones llegan al final porque necesitan todo lo anterior. En simulación, Modbus y MQTT funcionan con servicios que ZPLC inicia en este equipo, así que no se necesita red ni placa.

| Lección                                                                                           | Estado     | Lenguajes | Rutas      | Planta | Minutos | Requiere                                                                     |
| ------------------------------------------------------------------------------------------------- | ---------- | --------- | ---------- | ------ | ------- | ---------------------------------------------------------------------------- |
| `modbus-register-round-trip` Modbus TCP: escribir un registro y volver a leerlo                   | Disponible | ST        | Simulación | -      | 25      | `structures-arrays-call-panel`                                               |
| `mqtt-publish-subscribe` MQTT: publicar un mensaje y recibirlo                                    | Disponible | ST        | Simulación | -      | 25      | `modbus-register-round-trip`                                                 |
| `st-strings` Arme un texto de alarma y compruebe que cabe                                         | Disponible | ST        | Simulación | -      | 25      | `types-arithmetic-comparison`, `st-if-then-else`, `function-block-pump-pair` |
| `modbus-coil-fbd` Modbus en diagrama de bloques de función: escribir una bobina y volver a leerla | Disponible | FBD       | Simulación | -      | 25      | `modbus-register-round-trip`, `counter-batch-fbd`                            |

Las lecciones de este módulo se califican con un servidor Modbus TCP y un broker MQTT que ZPLC inicia dentro de la sesión de simulación, en esta computadora, así que no hace falta red, broker instalado ni placa. Son dobles de protocolo: muestran cómo se comportan los bloques y su protocolo de intercambio, y no muestran que un dispositivo, un broker o un servicio en la nube reales acepten el mismo intercambio. No tienen pista de hardware porque no se ha registrado una traza de un dispositivo real.

Objetivos de las lecciones disponibles:

- **Modbus TCP: escribir un registro y volver a leerlo**: Escriba un registro de retención con MB_WRITE_HREG y vuelva a leerlo con MB_READ_HREG, en ese orden, usando la salida DONE del primer bloque como disparo del segundo. Compare el valor leído con el valor escrito, e informe un ERROR de cualquiera de los dos bloques. Indique qué muestra un doble de loopback y qué no muestra.
- **MQTT: publicar un mensaje y recibirlo**: Distinga un bloque de servicio (MQTT_CONNECT, MQTT_SUBSCRIBE), que informa su estado en cada ciclo, de un bloque de solicitud (MQTT_PUBLISH), que envía una vez por cada flanco ascendente de EN. Publique solo cuando la suscripción ya esté activa, porque un mensaje enviado antes no se le entrega. Conserve un mensaje que VALID indica durante un solo ciclo, y compare su PAYLOAD. Indique qué muestra un broker de loopback y qué no muestra.
- **Modbus en diagrama de bloques de función: escribir una bobina y volver a leerla**: Llame a un bloque cliente Modbus en un diagrama de bloques de función, con sus entradas alimentadas desde constantes que comparten los dos bloques, para que la escritura y la lectura nombren el mismo servidor y la misma bobina. Encadene dos solicitudes con un cable desde la salida DONE del primer bloque hasta la entrada EN del segundo.
- **Arme un texto de alarma y compruebe que cabe**: Arme un STRING con CONCAT a partir de un nombre, un guion y un número escrito con dos dígitos. Diga si un texto cabe en un STRING de un tamaño dado, sabiendo qué hace un STRING con un texto que no cabe.

## Módulo 11: Proyecto final: una máquina pequeña, de la descripción al programa probado

Avanzado. Requiere el módulo: 8. Rutas: Simulación, Hardware.

El curso termina con una máquina pequeña, llevada de una descripción escrita a un programa probado, con todo lo anterior.

| Lección                                                                                                       | Estado     | Lenguajes | Rutas      | Planta | Minutos | Requiere                                            |
| ------------------------------------------------------------------------------------------------------------- | ---------- | --------- | ---------- | ------ | ------- | --------------------------------------------------- |
| `capstone-packing-station` Proyecto final: una estación de empaque, de la descripción al programa probado     | Disponible | ST        | Simulación | -      | 60      | `temporal-assertions-jam-fault`                     |
| `packing-station-sfc` Proyecto final: una estación de empaque como diagrama                                   | Disponible | SFC       | Simulación | -      | 60      | `capstone-packing-station`, `sfc-fill-mix-sequence` |
| `ld-final-project` Proyecto final en escalera: una estación de empaque, de la descripción al programa probado | Disponible | LD        | Simulación | -      | 60      | `ld-diagnosis-debugger`                             |

Objetivos de las lecciones disponibles:

- **Proyecto final: una estación de empaque, de la descripción al programa probado**: Convierta cinco requisitos escritos en un solo programa en texto estructurado que combine una autorretención, un paro de emergencia, un contador, un temporizador y una falla retenida. Lea un escenario que comprueba tanto lo que debe ocurrir como lo que no debe ocurrir, y use sus aserciones fallidas para encontrar el requisito que pasó por alto.
- **Proyecto final: una estación de empaque como diagrama**: Convierta cinco requisitos escritos en un diagrama de pasos, transiciones y acciones, y decida qué comportamiento es un paso y cuál es una transición. Lea un escenario que comprueba tanto lo que debe ocurrir como lo que no debe ocurrir, y use sus aserciones fallidas para encontrar el requisito que omitió.
- **Proyecto final en escalera: una estación de empaque, de la descripción al programa probado**: Convertir cinco requisitos escritos en un programa en escalera que combine una autorretención, paros normalmente cerrados, un contador, un temporizador y una falla retenida. Leer un escenario que verifica tanto lo que debe ocurrir como lo que no debe ocurrir, y usar sus aserciones fallidas para encontrar el requisito que omitió.

## Módulo 12: Primeras plantas: mover una caja con un sensor, una retención y un contador

Avanzado. Requiere el módulo: 3. Modalidades: Simulación.

Sus primeros programas ahora mueven piezas. Cada uno lee un sensor y gobierna una cinta o una compuerta en una planta que se puede observar, con las habilidades de set, reset, flancos y contadores del módulo 3.

| Lección                                                                                      | Estado     | Lenguajes | Modalidades | Planta                                                      | Minutos | Requiere                                         |
| -------------------------------------------------------------------------------------------- | ---------- | --------- | ----------- | ----------------------------------------------------------- | ------- | ------------------------------------------------ |
| `plant-belt-to-sensor` Mover una caja hasta un sensor                                        | Disponible | ST        | Simulación  | [`belt-to-sensor`](../plant/scenes/belt-to-sensor.md)       | 20      | `motor-start-stop-safe`                          |
| `plant-belt-to-sensor-ladder` Mover una caja hasta un sensor en diagrama de escalera         | Disponible | LD        | Simulación  | [`belt-to-sensor`](../plant/scenes/belt-to-sensor.md)       | 20      | `motor-start-stop-safe`                          |
| `plant-latch-two-sensors` Llevar un cajón de un sensor a otro                                | Disponible | ST        | Simulación  | [`latch-two-sensors`](../plant/scenes/latch-two-sensors.md) | 20      | `plant-belt-to-sensor`                           |
| `plant-latch-two-sensors-ladder` Llevar un cajón de un sensor a otro en diagrama de escalera | Disponible | LD        | Simulación  | [`latch-two-sensors`](../plant/scenes/latch-two-sensors.md) | 20      | `plant-belt-to-sensor`                           |
| `plant-counted-queue` Contar un lote de tres cajas                                           | Disponible | ST        | Simulación  | [`counted-queue`](../plant/scenes/counted-queue.md)         | 30      | `plant-latch-two-sensors`, `edge-counter-pulses` |
| `plant-counted-queue-ladder` Contar un lote de tres cajas en diagrama de escalera            | Disponible | LD        | Simulación  | [`counted-queue`](../plant/scenes/counted-queue.md)         | 30      | `plant-latch-two-sensors`, `edge-counter-pulses` |

Objetivos de las lecciones disponibles:

- **Mover una caja hasta un sensor**: Arranque un actuador con la pulsación de un pulsador y recuerde que está en marcha. Detenga el actuador cuando un sensor ve la caja.
- **Mover una caja hasta un sensor en diagrama de escalera**: Arranque un actuador con la pulsación de un pulsador y recuerde que está en marcha. Detenga el actuador cuando un sensor ve la caja.
- **Llevar un cajón de un sensor a otro**: Use un set y un reset para mantener una salida entre dos eventos. Explique por qué un sensor que se apaga no puede mantener la salida por sí solo.
- **Llevar un cajón de un sensor a otro en diagrama de escalera**: Mantenga una salida activa entre dos eventos de sensor sin una variable de memoria aparte. Explique por qué un sensor que se apaga no puede mantener la salida por sí solo.
- **Contar un lote de tres cajas**: Cuente piezas con un contador de valor preestablecido. Use un contador para dejar de cargar y otro para saber que el lote terminó.
- **Contar un lote de tres cajas en diagrama de escalera**: Cuente piezas con un contador de valor preestablecido. Use un contador para dejar de cargar y otro para saber que el lote terminó.

## Módulo 13: Temporizadores y control de procesos: retardos, escalado de nivel y un lazo PID

Avanzado. Requiere el módulo: 12. Modalidades: Simulación.

Las plantas tienen tiempo y valores continuos. Los temporizadores, el escalado analógico y el lazo PID van después de las primeras plantas porque necesitan una planta en movimiento para verse trabajar.

| Lección                                                                              | Estado     | Lenguajes | Modalidades | Planta                                                        | Minutos | Requiere                                     |
| ------------------------------------------------------------------------------------ | ---------- | --------- | ----------- | ------------------------------------------------------------- | ------- | -------------------------------------------- |
| `plant-timed-tank` Llenar y vaciar con temporizadores                                | Disponible | ST        | Simulación  | [`timed-tank`](../plant/scenes/timed-tank.md)                 | 30      | `timers-on-delay-off-delay`                  |
| `plant-timed-tank-ladder` Llenar y vaciar con temporizadores en diagrama de escalera | Disponible | LD        | Simulación  | [`timed-tank`](../plant/scenes/timed-tank.md)                 | 30      | `timers-on-delay-off-delay`                  |
| `plant-tank-level-scaling` Leer el nivel                                             | Disponible | ST        | Simulación  | [`tank-level-control`](../plant/scenes/tank-level-control.md) | 30      | `analog-scaling-integer`, `plant-timed-tank` |
| `plant-tank-level-scaling-ladder` Leer el nivel en diagrama de escalera              | Disponible | LD        | Simulación  | [`tank-level-control`](../plant/scenes/tank-level-control.md) | 30      | `analog-scaling-integer`, `plant-timed-tank` |
| `plant-tank-pid` Mantener el nivel con PID                                           | Disponible | ST        | Simulación  | [`tank-level-control`](../plant/scenes/tank-level-control.md) | 40      | `plant-tank-level-scaling`                   |
| `plant-tank-pid-fbd` El mismo lazo con bloques de función                            | Disponible | FBD       | Simulación  | [`tank-level-control`](../plant/scenes/tank-level-control.md) | 40      | `plant-tank-pid`                             |

Objetivos de las lecciones disponibles:

- **Llenar y vaciar con temporizadores**: Temporice los pasos de un proceso de modo que cada paso temporizado dure su propio tiempo. Use un temporizador como límite de seguridad en un paso que normalmente termina con un sensor, y deje que el paro de emergencia aborte el ciclo.
- **Llenar y vaciar con temporizadores en diagrama de escalera**: Mida un paso de un proceso con un temporizador de retardo a la conexión (TON), con un temporizador para cada paso. Use un temporizador como límite de seguridad en un paso que normalmente termina con un sensor, y deje que el paro de emergencia aborte el ciclo.
- **Leer el nivel**: Escale un valor analógico a unidades de ingeniería de modo que se conserven las fracciones de una unidad. Lea el mapa de la planta para hallar el rango crudo de cada señal, y vea qué hace una escala errónea en el proceso.
- **Leer el nivel en diagrama de escalera**: Escale con cajas un valor analógico a unidades de ingeniería de modo que se conserven las fracciones de una unidad. Lea el mapa de planta para hallar el rango crudo de cada señal, y vea qué hace al proceso una escala equivocada.
- **Mantener el nivel con PID**: Ejecute un lazo PID con PID_Compact: consigna, variable de proceso, ganancias, tiempo de ciclo y límites de la salida. Ajuste las ganancias a partir de la respuesta del nivel y distinga el efecto de los términos proporcional, integral y derivativo.
- **El mismo lazo con bloques de función**: Cablee un bloque de función PID_Compact en un diagrama: consigna, variable de proceso, ganancias, tiempo de ciclo y límites de salida a la izquierda, la salida a la derecha. Siga un valor por el diagrama, desde el número entero crudo del nivel hasta metros y de ahí a la válvula de entrada.

## Módulo 14: Control de flujo: máquinas de estados y fusión de dos líneas

Avanzado. Requiere el módulo: 12. Modalidades: Simulación.

Cuando las piezas comparten un camino, el orden importa. Las máquinas de estados y la fusión de dos líneas organizan ese flujo, a partir de las primeras plantas.

| Lección                                                                | Estado     | Lenguajes | Modalidades | Planta                                                | Minutos | Requiere                                            |
| ---------------------------------------------------------------------- | ---------- | --------- | ----------- | ----------------------------------------------------- | ------- | --------------------------------------------------- |
| `plant-buffer-release` Acumular y liberar                              | Disponible | SFC       | Simulación  | [`buffer-release`](../plant/scenes/buffer-release.md) | 45      | `sfc-fill-mix-sequence`, `plant-counted-queue`      |
| `plant-merge-lines` Fusionar dos líneas                                | Disponible | ST        | Simulación  | [`merge-lines`](../plant/scenes/merge-lines.md)       | 45      | `plant-counted-queue`, `interlock-guard-permissive` |
| `plant-merge-lines-ladder` Fusionar dos líneas en diagrama de escalera | Disponible | LD        | Simulación  | [`merge-lines`](../plant/scenes/merge-lines.md)       | 45      | `plant-counted-queue`, `interlock-guard-permissive` |

Objetivos de las lecciones disponibles:

- **Acumular y liberar**: Modele una estación con pasos y transiciones, un paso por cada cosa que hace la estación. Elija entre dos pasos siguientes con condiciones de transición que se excluyen entre sí.
- **Fusionar dos líneas**: Arbitre dos solicitudes con una prioridad: la línea A gana cuando ambas esperan. Enclave dos salidas para que nunca estén activas juntas y libere la concesión solo cuando la caja haya despejado la fusión.
- **Fusionar dos líneas en diagrama de escalera**: Arbitre dos solicitudes con una prioridad: la línea A gana cuando ambas esperan. Enclave dos salidas para que nunca estén activas juntas y libere la concesión solo cuando la caja haya despejado la fusión.

## Módulo 15: Manipuladores y ensamblaje: tomar, colocar y secuenciar

Avanzado. Requiere el módulo: 14. Modalidades: Simulación.

Los manipuladores agregan pasos que deben ocurrir en orden. Tomar, colocar y ensamblar usan las máquinas de estados del control de flujo.

| Lección                                                                                 | Estado     | Lenguajes | Modalidades | Planta                                                                      | Minutos | Requiere                                                  |
| --------------------------------------------------------------------------------------- | ---------- | --------- | ----------- | --------------------------------------------------------------------------- | ------- | --------------------------------------------------------- |
| `plant-belt-transfer` Tomar de una cinta y dejar en otra                                | Disponible | ST        | Simulación  | [`belt-to-belt-transfer`](../plant/scenes/belt-to-belt-transfer.md)         | 40      | `plant-counted-queue`                                     |
| `plant-belt-transfer-ladder` Tomar de una cinta y dejar en otra en diagrama de escalera | Disponible | LD        | Simulación  | [`belt-to-belt-transfer`](../plant/scenes/belt-to-belt-transfer.md)         | 40      | `plant-counted-queue`                                     |
| `plant-assembler` Poner una tapa en cada base                                           | Disponible | SFC       | Simulación  | [`two-axis-assembly`](../plant/scenes/two-axis-assembly.md)                 | 50      | `sfc-fill-mix-sequence`, `plant-belt-transfer`            |
| `plant-assembler-numeric` Lo mismo con posiciones numéricas                             | Disponible | ST        | Simulación  | [`two-axis-assembly-numeric`](../plant/scenes/two-axis-assembly-numeric.md) | 40      | `plant-belt-transfer`                                     |
| `plant-layer-palletizer` Paletizar por capas                                            | Disponible | ST        | Simulación  | [`layer-palletizer`](../plant/scenes/layer-palletizer.md)                   | 50      | `structures-arrays-call-panel`, `plant-assembler-numeric` |
| `plant-xyz-palletizing` Paletizar con un pórtico                                        | Disponible | ST        | Simulación  | [`three-axis-palletizing`](../plant/scenes/three-axis-palletizing.md)       | 50      | `plant-layer-palletizer`                                  |

Objetivos de las lecciones disponibles:

- **Tomar de una cinta y dejar en otra**: Secuencie un tomar y colocar de modo que cada movimiento empiece solo cuando el anterior haya terminado. Eleve una caja solo cuando la pinza informa que la sostiene, y deje cada caja sin molestarla.
- **Tomar de una cinta y dejar en otra en diagrama de escalera**: Ordene en secuencia los movimientos de tomar y colocar, de modo que cada movimiento empiece solo cuando el anterior haya terminado. Eleve una caja solo cuando la pinza informa que la sostiene, y deje cada caja sin molestarla.
- **Poner una tapa en cada base**: Coordine dos ejes y una ventosa en una sola secuencia, con un paso por movimiento. Elija entre dos pasos siguientes con condiciones de transición que se excluyen entre sí.
- **Lo mismo con posiciones numéricas**: Envíe un eje a una posición con nombre mediante una consigna y lea su posición de vuelta. Decida que un movimiento terminó cuando la posición está dentro de una tolerancia de la consigna, no cuando es igual a ella.
- **Paletizar por capas**: Forme una capa contando pares de cajas y escuádrela antes de que la pinza la tome. Guarde el descenso de cada capa en un arreglo y llénelo con un bucle FOR, de modo que cada capa se coloque una altura de caja más arriba que la inferior.
- **Paletizar con un pórtico**: Ordene tres ejes con cuentas enteras y haga que cada movimiento espere a que cada eje haya llegado. Elija el lugar de cada caja a partir de su número: el hueco en la capa y la altura de la capa.

## Módulo 16: Clasificación: decidir una ruta según lo que informan los sensores

Avanzado. Requiere el módulo: 14. Modalidades: Simulación.

La clasificación convierte combinaciones de sensores en rutas. Reutiliza las habilidades de control de flujo y prepara las estaciones que siguen.

| Lección                                                                                             | Estado     | Lenguajes | Modalidades | Planta                                                                    | Minutos | Requiere                                                 |
| --------------------------------------------------------------------------------------------------- | ---------- | --------- | ----------- | ------------------------------------------------------------------------- | ------- | -------------------------------------------------------- |
| `plant-colour-separation` Enviar cada color a su cinta                                              | Disponible | ST        | Simulación  | [`colour-separation`](../plant/scenes/colour-separation.md)               | 45      | `plant-counted-queue`                                    |
| `plant-colour-separation-ladder` Enviar cada color a su cinta en diagrama de escalera               | Disponible | LD        | Simulación  | [`colour-separation`](../plant/scenes/colour-separation.md)               | 45      | `plant-counted-queue`                                    |
| `plant-colour-separation-il` La misma clasificación en Lista de instrucciones                       | Disponible | IL        | Simulación  | [`colour-separation`](../plant/scenes/colour-separation.md)               | 50      | `plant-colour-separation`, `instruction-list-door-alarm` |
| `plant-weight-sorting` Clasificar por peso                                                          | Disponible | ST        | Simulación  | [`weight-sorting`](../plant/scenes/weight-sorting.md)                     | 50      | `plant-colour-separation`, `plant-tank-level-scaling`    |
| `plant-weight-sorting-ladder` Clasificar por peso en diagrama de escalera                           | Disponible | LD        | Simulación  | [`weight-sorting`](../plant/scenes/weight-sorting.md)                     | 50      | `plant-colour-separation`, `plant-tank-level-scaling`    |
| `plant-height-chain` Clasificar por altura, transferencia de cadenas                                | Disponible | ST        | Simulación  | [`height-sorting-chain`](../plant/scenes/height-sorting-chain.md)         | 60      | `plant-colour-separation`                                |
| `plant-height-chain-ladder` Clasificar por altura, transferencia de cadenas en diagrama de escalera | Disponible | LD        | Simulación  | [`height-sorting-chain`](../plant/scenes/height-sorting-chain.md)         | 60      | `plant-colour-separation`                                |
| `plant-height-turntable` Clasificar por altura, mesa giratoria                                      | Disponible | ST        | Simulación  | [`height-sorting-turntable`](../plant/scenes/height-sorting-turntable.md) | 60      | `plant-height-chain`                                     |
| `plant-vision-sorting` Clasificar por código de identidad                                           | Disponible | ST        | Simulación  | [`vision-sorting`](../plant/scenes/vision-sorting.md)                     | 50      | `plant-colour-separation`                                |

Objetivos de las lecciones disponibles:

- **Enviar cada color a su cinta**: Decida una ruta a partir del resultado de un sensor cuando la pieza está quieta. Ejecute un empuje como una secuencia corta: extender hasta Extended, retraer hasta Retracted.
- **Enviar cada color a su cinta en diagrama de escalera**: Decida una ruta a partir del resultado de un sensor cuando la pieza está quieta. Ejecute un empuje como una secuencia corta: extender hasta Extended, retraer hasta Retracted.
- **La misma clasificación en Lista de instrucciones**: Convierta los estados de una secuencia de clasificación en bloques de comparar y saltar. Llame a un TON desde Lista de instrucciones con CAL y lea su salida Q.
- **Clasificar por peso**: Clasifique una pieza comparando un valor analógico con un límite. Lea el valor solo cuando la báscula indica que es estable.
- **Clasificar por peso en diagrama de escalera**: Clasifique una pieza comparando un valor analógico con un límite. Lea el valor solo cuando la báscula indica que es estable.
- **Clasificar por altura, transferencia de cadenas**: Decida una ruta a partir de una combinación de dos sensores. Recuerde una decisión mientras la caja siguiente ya pasa por los sensores de altura.
- **Clasificar por altura, transferencia de cadenas en diagrama de escalera**: Decida una ruta a partir de una combinación de dos sensores. Recuerde una decisión mientras la caja siguiente ya pasa por los sensores de altura.
- **Clasificar por altura, mesa giratoria**: Distinga cajas de tres alturas con una cortina de luz que informa una altura solo mientras hay una caja en ella. Haga que una mesa giratoria trabaje con la caja que gira, de modo que cada caja salga por la cinta de su clase.
- **Clasificar por código de identidad**: Encamine piezas por un código entero y no por un interruptor. Sincronice un actuador con el recorrido de una pieza ya leída.

## Módulo 17: Estaciones: varias máquinas que trabajan como una

Avanzado. Requiere el módulo: 16. Modalidades: Simulación.

Una estación agrupa clasificación, transferencia y secuencia en una sola unidad. Va después de la clasificación porque combina sus decisiones.

| Lección                                                    | Estado     | Lenguajes | Modalidades | Planta                                                                    | Minutos | Requiere                                          |
| ---------------------------------------------------------- | ---------- | --------- | ----------- | ------------------------------------------------------------------------- | ------- | ------------------------------------------------- |
| `plant-three-level-lifts` Mover cajas entre tres niveles   | Disponible | SFC       | Simulación  | [`three-level-lifts`](../plant/scenes/three-level-lifts.md)               | 50      | `plant-buffer-release`                            |
| `plant-lift-stacking` Reunir piezas en un cajón            | Disponible | ST        | Simulación  | [`lift-stacking`](../plant/scenes/lift-stacking.md)                       | 45      | `plant-counted-queue`                             |
| `plant-warehouse` Almacenar y recuperar                    | Disponible | SFC       | Simulación  | [`stacker-crane-warehouse`](../plant/scenes/stacker-crane-warehouse.md)   | 60      | `plant-three-level-lifts`                         |
| `plant-production-line` Equilibrar una línea de producción | Disponible | ST        | Simulación  | [`balanced-production-line`](../plant/scenes/balanced-production-line.md) | 50      | `function-block-pump-pair`, `plant-lift-stacking` |

Objetivos de las lecciones disponibles:

- **Mover cajas entre tres niveles**: Describa cada elevador como un ciclo de pasos propio que vuelve al punto de partida. Haga que ambos elevadores trabajen a la vez y se encuentren solo en la cinta que hay entre ellos.
- **Reunir piezas en un cajón**: Combine un conteo, un elevador y un cajón en una sola secuencia de pasos. Mueva el elevador solo con su superficie detenida y alimente la pieza siguiente solo después de que la anterior haya aterrizado.
- **Almacenar y recuperar**: Escriba las secuencias de almacenar y de recuperar de un transelevador como cadenas de pasos. Lleve una tabla de celdas ocupadas y las solicitudes que esperan, y elija el trabajo siguiente a partir de ellas.
- **Equilibrar una línea de producción**: Mueva el control de una máquina a un bloque de función y use una instancia para cada máquina. Dé a dos máquinas de distinta velocidad el mismo control, para que cada una termine cuatro ciclos.

## Módulo 18: Máquinas seguras y diagnosticables: enclavamientos, manual y automático, y fallas

Avanzado. Requiere el módulo: 17. Modalidades: Simulación.

Una máquina debe detenerse de forma segura y mostrar qué falló. Los enclavamientos, los modos y el diagnóstico de fallas se enseñan sobre estaciones que ya se conocen.

| Lección                                                                                     | Estado     | Lenguajes | Modalidades | Planta                                                            | Minutos | Requiere                                            |
| ------------------------------------------------------------------------------------------- | ---------- | --------- | ----------- | ----------------------------------------------------------------- | ------- | --------------------------------------------------- |
| `plant-estop-interlocks` Paro de emergencia y enclavamientos                                | Disponible | ST        | Simulación  | [`three-level-lifts`](../plant/scenes/three-level-lifts.md)       | 40      | `plant-lift-stacking`, `interlock-guard-permissive` |
| `plant-estop-interlocks-ladder` Paro de emergencia y enclavamientos en diagrama de escalera | Disponible | LD        | Simulación  | [`three-level-lifts`](../plant/scenes/three-level-lifts.md)       | 40      | `plant-lift-stacking`, `interlock-guard-permissive` |
| `plant-manual-auto` Modos manual y automático                                               | Disponible | ST        | Simulación  | [`two-axis-assembly`](../plant/scenes/two-axis-assembly.md)       | 45      | `plant-assembler-numeric`, `plant-estop-interlocks` |
| `plant-manual-auto-ladder` Modos manual y automático                                        | Disponible | LD        | Simulación  | [`two-axis-assembly`](../plant/scenes/two-axis-assembly.md)       | 45      | `plant-assembler-numeric`, `plant-estop-interlocks` |
| `plant-fault-actions` Encontrar la falla                                                    | Disponible | ST        | Simulación  | [`height-sorting-chain`](../plant/scenes/height-sorting-chain.md) | 45      | `plant-height-chain`                                |

Objetivos de las lecciones disponibles:

- **Paro de emergencia y enclavamientos**: Detenga todas las salidas mientras el paro de emergencia está pulsado. Recuerde el paro, de modo que soltar el pulsador no reinicie la línea.
- **Paro de emergencia y enclavamientos en diagrama de escalera**: Detenga todas las salidas mientras el paro de emergencia está pulsado. Recuerde el paro, de modo que soltar el pulsador no reinicie la línea.
- **Modos manual y automático**: Cambie entre manual y automático con cada pulsación del pulsador de modo, y arranque en manual. Mueva el brazo con los pulsadores de avance solo en manual, sin pasar de un final de carrera, y arranque el ciclo con Start solo en automático.
- **Modos manual y automático**: Cambie entre manual y automático con cada pulsación del pulsador de modo, y arranque en manual. Mueva el brazo con los pulsadores de avance solo en manual, sin pasar de un final de carrera, y arranque el ciclo con Start solo en automático.
- **Encontrar la falla**: Diagnostique un sensor atascado a partir de un hecho que el programa puede leer, no del propio sensor. Elija una reacción que se ajuste a la máquina: detener lo que trae cajas nuevas y dejar llegar las que ya se mueven.

## Módulo 19: Construya sus propias escenas: colocar piezas, enlazar señales y ejecutar

Avanzado. Requiere el módulo: 18. Modalidades: Simulación.

El curso termina construyendo la propia planta: piezas, señales y un programa que corre sobre ellas, con todo lo anterior.

| Lección                                                                            | Estado     | Lenguajes | Modalidades | Planta                                                | Minutos | Requiere                                             |
| ---------------------------------------------------------------------------------- | ---------- | --------- | ----------- | ----------------------------------------------------- | ------- | ---------------------------------------------------- |
| `plant-build-belt-scene` Construir una escena de cinta desde el suelo vacío        | Disponible | ST        | Simulación  | [`belt-to-sensor`](../plant/scenes/belt-to-sensor.md) | 25      | `plant-belt-to-sensor`, `plant-fault-actions`        |
| `plant-build-belt-scene-ladder` Construir una escena de cinta desde el suelo vacío | Disponible | LD        | Simulación  | [`belt-to-sensor`](../plant/scenes/belt-to-sensor.md) | 25      | `plant-belt-to-sensor`, `plant-fault-actions`        |
| `plant-change-scene` Modificar una escena: alimentar la segunda línea              | Disponible | ST        | Simulación  | [`merge-lines`](../plant/scenes/merge-lines.md)       | 20      | `plant-build-belt-scene`, `plant-merge-lines`        |
| `plant-change-scene-ladder` Modificar una escena: alimentar la segunda línea       | Disponible | LD        | Simulación  | [`merge-lines`](../plant/scenes/merge-lines.md)       | 20      | `plant-build-belt-scene-ladder`, `plant-merge-lines` |

Objetivos de las lecciones disponibles:

- **Construir una escena de cinta desde el suelo vacío**: Coloque los componentes de una escena por su nombre y enlace cada señal del mapa de la planta con una variable del programa. Ejecute un programa sobre la escena que usted construyó y vea que Comprobar califica esa escena, no una copia.
- **Construir una escena de cinta desde el suelo vacío**: Coloque los componentes de una escena por su nombre y enlace cada señal del mapa de la planta con una variable del programa. Ejecute un programa sobre la escena que usted construyó y vea que Comprobar califica esa escena, no una copia.
- **Modificar una escena: alimentar la segunda línea**: Lea una escena terminada frente al programa y al escenario que se ejecutan sobre ella, y encuentre lo que la escena necesita. Cambie una escena en el editor de escenas y su mapa de planta, dejando el programa sin cambios.
- **Modificar una escena: alimentar la segunda línea**: Lea una escena terminada frente al programa y al escenario que se ejecutan sobre ella, y encuentre lo que la escena necesita. Cambie una escena en el editor de escenas y su mapa de planta, y deje el programa sin cambios.

## Páginas de cableado por placa

Cada placa del estudiante tiene una página de kit con su mapa de pines, lista de materiales, firmware y límite de tensión: la [Raspberry Pi Pico (RP2040)](../reference/learner-kits/rpi-pico-rp2040.md) y la [ESP32-S3-DevKitC-1 (N8R8)](../reference/learner-kits/esp32-s3-devkitc.md). Cada lección de la ruta Hardware tiene una página de cableado para cada placa, con un diagrama y una tarjeta de cableado, enlazada desde la página del kit y desde la página de la lección. Esas páginas se generan a partir de `firmware/app/boards/boards.json`, `packages/zplc-ide/lessons/kit.json` y el archivo de cableado de cada lección. La página de [kits del estudiante](../reference/learner-kits/index.md) explica cómo una lección declara su cableado. Todavía no se ha registrado ninguna ejecución en hardware en una placa.
