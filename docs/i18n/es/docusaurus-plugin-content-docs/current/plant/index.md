---
title: 'La planta'
sidebar_label: 'La planta'
description: 'Qué es y qué no es la planta: un modelo de una máquina contra el que corre el programa, con un solo reloj compartido con el programa.'
tags: [plant, simulation]
---

# La planta

Una planta es un modelo de una máquina pequeña: cintas, cajas, sensores, pulsadores y pilotos. Su programa lee los sensores y los pulsadores como entradas y escribe las cintas y los pilotos como salidas. Una planta permite comprobar un programa antes de que exista la máquina.

## Qué es la planta

- **Un documento del área del editor, y una actividad de la barra de actividades.** **Mostrar la planta** abre el documento de la planta junto al programa, de modo que usted ve ambos a la vez, y la actividad **Planta** de la barra de actividades enumera su escena y sus señales. La interfaz la llama "Planta". Dónde está cada control: [La planta en el entorno de trabajo](./workspace.md).
- **Un modelo con una sola verdad.** El núcleo de la planta es un modelo sin interfaz. La ejecución en vivo, la ejecución calificada y las pruebas de escenario de una [escena](./scenes.md) usan ese mismo núcleo y el mismo mapa de señales. Nada se califica a partir de píxeles.
- **Un modelo con reloj compartido.** Una escena y el programa avanzan juntos, ciclo a ciclo. Consulte [El reloj de la planta](./clock.md). Las cuatro [plantas en vivo](./live-plants.md) de las lecciones son modelos más simples que intercambian señales con el programa cada 100 ms.
- **Hecha de componentes.** Una escena lista componentes de un catálogo fijo. Consulte la [referencia de componentes](./parts.md), el [formato del archivo de escena](./scene-format.md) y las [escenas incluidas](./scenes.md).

## Qué no es la planta

- **La vista 3D es solo una vista.** Dibuja lo que calculó el núcleo de la planta. No decide nada, y una lección se puede completar y calificar sin ella.
- **No es un controlador.** La planta no tiene Ejecutar, Pausar ni Avanzar un ciclo propios. La barra de comandos es el único transporte y maneja la planta y el programa juntos. **Restablecer la planta**, en el documento de la planta, devuelve solo la planta a su estado inicial.
- **No es evidencia de hardware.** La planta es un modelo. Un resultado en la planta no dice cómo se comporta una máquina, una placa o un enlace reales.

## La vista 3D y su cámara

La vista se abre con toda la escena en el panel, con cualquier tamaño de panel. Mira desde la altura de una persona de pie o algo más arriba, desde el lado en que la máquina tapa menos sensores y mandos; entre lados que muestran lo mismo, decide la primera cámara de la escena. El objetivo y la distancia salen del tamaño de la escena y de la forma del panel. Mientras usted no haya movido la cámara, cambiar el tamaño del panel vuelve a encuadrar la escena. Arrastrar, las flechas, más y menos, y W, A, S y D mueven la cámara por su cuenta, y desde entonces un cambio de tamaño la deja donde está. La lista **Cámara** elige otra cámara guardada, y esa conserva el encuadre que le dio su autor. **Encuadrar la escena** (también en la paleta de comandos, con ese nombre) vuelve a mostrar toda la escena desde la dirección en que usted mira. Solo mueve la cámara: no toca la planta ni el programa. Si no hay una vista 3D en pantalla, el comando no encuadra nada y explica el motivo en **Salida**.

## Qué dibuja la vista 3D

- **Estados, con una señal que no es el color.** Un sensor fotoeléctrico dibuja su haz: una línea fina y discontinua mientras no hay nada en él, una línea fina y continua con su lámpara de salida encendida mientras detecta. En una cinta en marcha se ven pasar las juntas de la cinta, y en un transportador de rodillos se ven girar los rodillos; con movimiento reducido o alto contraste llevan puntas de flecha quietas, y uno parado no muestra ninguna. El cabezal de un pulsador presionado se hunde en su anillo.
- **Nombres.** Casi todos los dispositivos llevan una placa con su nombre. Las placas que quedan de frente a usted cuando se abre la escena se agrandan, hasta donde hay lugar. Apunte a un componente para ver su [ficha](./workspace.md#la-ficha-de-un-dispositivo), con un recuadro alrededor del componente. Llevar el foco del teclado al control de un componente bajo la vista (un pulsador, una lista de fallas) hace lo mismo.
- **Colores.** Una pieza que la lección llama roja es roja y una que llama azul es azul, en los modos claro y oscuro. Una pieza sin color es de cartón. Una base y una tapa tienen colores propios, y cada componente conserva su propio color. El alto contraste dibuja colores planos con contornos.
- **Una nave alrededor.** Las paredes, las estanterías y las luces que hay detrás de la máquina son decorado: la simulación no sabe nada de ellas. El alto contraste muestra en su lugar un suelo liso.
- **Calidad.** **Baja** dibuja colores lisos, sin texturas, sin luz de entorno y sin sombras, para un equipo que lo necesite. **Media** y **Alta** dibujan materiales con texturas (mapas de color base, normales, rugosidad y metalicidad), luz de un entorno que genera la aplicación, sombras suaves y una curva de tonos fílmica; Alta sube el detalle de sombras y texturas. Todas las texturas vienen dentro de la aplicación: no se descarga nada. **Automática** (Preferencias, **Calidad de la planta 3D**) mide con qué rapidez su equipo dibuja cada escena la primera vez que la abre, elige el nivel más alto que dibuja con fluidez y conserva el resultado; si después la vista queda lenta durante unos segundos, baja un nivel hasta que cierre la aplicación. Un equipo sin procesador gráfico dibuja en **Baja**. Un nivel que elija usted no cambia nunca. Para medir una escena de nuevo, ábrala en la vista 3D, elija otro nivel y luego **Automática**.

Todos los componentes del catálogo están modelados en la vista 3D. La [referencia de componentes](./parts.md) los enumera por familia, con los ajustes y las señales de cada uno.

## Qué está medido

La tasa de cuadros, la latencia del enlace y las placas compatibles son afirmaciones que necesitan evidencia registrada. Aún no se han medido en las máquinas de referencia, así que esta documentación no da ninguna cifra para ellas.

## Páginas de esta sección

- [La planta en el entorno de trabajo](./workspace.md): la actividad Planta, Agregar una planta, el editor del mapa de la planta, el Inspector de un componente y el menú Edición.
- [El reloj de la planta](./clock.md): un solo reloj, y qué hace un punto de interrupción con la planta.
- [Plantas en vivo](./live-plants.md): el motor, la cinta, el tanque y el cruce de las lecciones, y el mapa que los enlaza con su programa.
- [Formato del archivo de escena](./scene-format.md): los campos, los límites y `schemaVersion`.
- [Las escenas incluidas](./scenes.md): qué enseña cada escena y qué comprueba su escenario.
- [El editor de escenas](./scene-editor.md): construya o cambie una escena, enlace sus señales a su programa y guárdela.
- [Referencia de componentes de la planta](./parts.md): cada componente, sus ajustes y sus señales.
- [Señales numéricas](./numeric-signals.md): cómo viaja un valor INT o REAL entre un componente y el programa.
- [Manipuladores y agarre](./manipulators.md): los ejes, las reglas de agarre y el paletizador por capas.
- [Clasificar y desviar](./sorting.md): propiedades de la pieza, los sensores de clasificación, los componentes desviadores y cómo califica un retirador.
- [Estaciones](./stations.md): el cajón, el elevador, el transelevador con su estante, el centro de mecanizado y los componentes de completado.
- [E/S de planta](./io-mode.md): alimentar una placa desde la planta, quién puede iniciarla y qué evidencia existe.
