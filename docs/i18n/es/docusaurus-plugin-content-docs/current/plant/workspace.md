---
title: 'La planta en el entorno de trabajo'
sidebar_label: 'La planta en el entorno de trabajo'
description: 'Dónde vive la planta en ZPLC: la actividad Planta, Agregar una planta, el editor del mapa de la planta, el Inspector de un componente, los comandos del menú Edición y las entradas que establece la planta.'
tags: [plant, workbench]
---

# La planta en el entorno de trabajo

La planta tiene un lugar en cada región del entorno de trabajo. La **actividad Planta** de la barra de actividades enumera la escena y sus señales, el **documento de la planta** del área del editor muestra la planta y la ejecuta con su programa, el **editor del mapa de la planta** enlaza sus señales con sus variables, y el **Inspector** contiene los ajustes del componente que usted selecciona mientras edita la escena. Esta página dice dónde está cada control. Qué es una planta, y qué no es, está en [La planta](./index.md); cómo construir una escena paso a paso está en [El editor de escenas](./scene-editor.md).

## La actividad Planta

Elija **Planta** en la barra de actividades, o ejecute **Mostrar la barra lateral de la planta** desde la paleta de comandos.

{/* capture-pending: screens/plant-activity-es.png (U3-D2) */}

- **Ninguna planta abierta.** La vista dice "No hay ninguna planta abierta" y ofrece **Agregar una planta**, que abre el documento de la planta.
- **Una planta abierta.** La vista nombra la escena ("Escena:" y su nombre) y tiene la lista **Escena**: **Suelo vacío**, las escenas que trae ZPLC y las escenas de su proyecto. Mientras usted edita una escena, elegir otra se rechaza con "Termine primero de editar la escena".
- **Los componentes.** Mientras se edita una escena, la vista contiene el catálogo y los componentes de la escena: **Filtrar componentes**, **Componente que agregar**, **Agregar componente**, y una fila para cada componente con **Duplicar** y **Eliminar**. Mientras no se edita ninguna escena, dice "Edite la escena para agregar componentes del catálogo."
- **Señales de la escena.** Una tabla con dos columnas. **Señal** tiene el nombre y, debajo, el tipo y la dirección (Orden o Sensor); **Enlace** tiene la variable. Un enlace es una marca y palabras, nunca solo un color: "○ Sin enlazar", "● Enlazada a BeltToSensor.Run", o "⚠ Tipo distinto" con el tipo de la variable y el tipo de la señal.

## Agregar una planta a un proyecto

En la actividad **Proyecto**, el navegador tiene un grupo **Planta**. Mientras el proyecto no tiene ninguna escena, el grupo ofrece **Agregar una planta**:

1. Elija **Agregar una planta**.
2. En **Plantilla de partida**, elija **Suelo vacío** o una de las escenas que trae ZPLC.
3. Escriba un **Nombre de la escena** y elija **Agregar**. Un nombre que el proyecto ya usa se rechaza, y el diálogo lo dice.

ZPLC guarda la escena en la carpeta `scenes` del proyecto, como `<nombre>.scene.json`, con su mapa de la planta al lado cuando la plantilla lo tiene, y la abre en el documento de la planta. Cuando el proyecto ya tiene una escena, el grupo **Planta** enumera `scene.json` y cada escena guardada, y después **Mapa de la planta**.

## El editor del mapa de la planta

El mapa de la planta es lo que enlaza cada señal de la escena con una variable de su programa. Ábralo con **Mapa de la planta** en el grupo **Planta**, o con **Abrir el mapa de la planta** (menú Proyecto y paleta de comandos). Se abre como una pestaña del área del editor, titulada **Mapa de la planta**.

{/* capture-pending: screens/plant-map-editor-es.png (U3-D2) */}

- **Aún sin planta.** La pestaña dice "Este proyecto aún no tiene planta" y ofrece **Agregar una planta**.
- **Un mapa que no se puede leer.** Cuando el archivo está cortado, tiene una clave que ZPLC no conoce o viene de una versión más nueva, el mapa de la planta y el documento de la planta lo dicen y nombran el archivo. Sus enlaces no se muestran, y ningún guardado escribe sobre él: corrija el archivo, o elimínelo para empezar un mapa nuevo. La escena se puede seguir editando y guardando.
- **Problemas del mapa de la planta.** Se enumera cada señal que no está enlazada, o que está enlazada a una variable de otro tipo: "BeltToSensor.Run no está enlazada a una variable del programa". Activar un problema lleva el foco a la fila de su señal. Los mismos problemas están en la pestaña **Problemas**, bajo **Planta**. Un enlace a una variable que el programa no tiene, o de otro tipo, se enumera y se cuenta allí también después de una compilación, con el editor del mapa de la planta cerrado.
- **Enlazar.** En la fila de una señal, escriba el punto del programa, escrito `Programa.Variable`, y pulse **Enlazar**; **Desenlazar** lo quita. ZPLC nunca enlaza una señal adivinando a partir de un nombre.
- **Crear declaraciones.** Escribe las declaraciones de las señales en el programa abierto en el editor, en su lenguaje: los nombres y los tipos, nunca una dirección. Cuando no hay ningún programa abierto, elija el lenguaje en **Lenguaje del programa**; las declaraciones se copian entonces, y ZPLC lo dice, para que usted las pegue. Cuando todas las variables ya están, ZPLC lo dice y no agrega nada.
- **Guardar el mapa de la planta.** Escribe los enlaces junto a la escena y dice "Mapa de la planta guardado." Se ofrece para la escena del proyecto y para sus escenas guardadas mientras la escena no se está editando; mientras usted edita, el mapa de la planta se guarda con la escena.

## La ficha de un dispositivo

En la vista 3D, casi todos los dispositivos llevan una placa con su nombre en la escena, como `EyeFar`. Apunte a cualquier dispositivo para ver al lado su ficha, con su nombre. La ficha dice qué es el dispositivo en una planta real y, para cada una de sus señales, la variable del programa que enlaza el mapa de la planta, su dirección, si es una entrada o una salida del programa, y su valor en ese momento. Una orden que el programa aún no ha escrito dice "Aún sin leer", y la dirección aparece cuando el programa está compilado.

- **Puntero.** Un clic deja la ficha abierta hasta que usted hace clic en otro dispositivo o en el suelo, o pulsa Escape.
- **Teclado.** Con el foco en la vista, **Intro** pasa al dispositivo siguiente y **Mayús+Intro** al anterior; un lector de pantalla dice la ficha. **Av Pág** y **Re Pág** recorren una ficha más larga que la vista, y **Escape** la cierra.

El estado de un dispositivo también está en el propio dispositivo. La luz de un sensor está encendida mientras detecta. Una cinta que corre lo muestra en su cinta, en la junta de la cinta y en el ventilador de su motor; con movimiento reducido o alto contraste lleva, en cambio, puntas de flecha quietas. Los rodillos de un transportador en marcha giran, y la chaveta de cada uno lo muestra. Un sensor óptico difuso emite un haz de luz y detecta la pieza que devuelve parte de esa luz: la vista dibuja el haz, a trazos mientras no encuentra nada, y el punto rojo sobre la pieza que encuentra.

## El Inspector de un componente

Mientras usted edita una escena, seleccionar un componente muestra **Componente de la planta** en el Inspector, con sus **Ajustes del componente**: **Nombre**, **Posición X (m)**, **Posición Z (m)**, **Rotación (grados)** y un campo para cada ajuste del componente. Es la única sección del Inspector que usted puede editar; todo lo demás es de solo lectura. Un valor fuera de su rango se rechaza en su campo y la escena conserva su último valor válido. Mientras la planta corre, el formulario está desactivado y dice por qué: "La escena solo se puede editar con la planta detenida. Detenga la planta para editarla."

## El menú Edición

Cuatro comandos del menú **Edición**, también en la paleta de comandos, actúan sobre la planta:

- **Editar la planta** empieza a editar la escena que muestra el documento de la planta, como hace **Editar escena** de la barra **Herramientas de la planta**.
- **Terminar de editar la planta** termina la edición y reconstruye la planta a partir de la escena editada, como hace **Terminar de editar**.
- **Deshacer** y **Rehacer** recorren las ediciones de la escena mientras el documento de la planta o el editor del mapa de la planta es el documento activo y se está editando una escena; mientras la planta corre no cambian nada y dicen por qué. En un campo de texto, un editor de código o un diagrama son los propios de ese lugar; en un campo de la planta (el mapa de la planta, el formulario de un componente) son los del campo solo mientras tiene texto escrito y aún no aplicado, y después deshacen la última edición de la escena, incluido un enlace.

## Entradas que establece la planta

Mientras una [escena](./scenes.md) corre con su programa, las entradas que mueven sus sensores pertenecen a la planta. En el [panel de E/S en vivo](../learn/faceplate.md) y en la tabla de observación, una entrada así dice **Desde la planta**, con la indicación "La planta establece esta entrada. Fuércela para establecerla usted." En el panel, sus controles quedan bloqueados hasta que usted la fuerza.

Las entradas de una [planta en vivo](./live-plants.md) no se marcan ni se bloquean. Un valor que usted pone allí se mantiene hasta que cambia ese sensor de la planta.

## Alimentar una placa desde la planta

El modo E/S de planta, en el que la planta alimenta las entradas de una placa conectada, es una acción que toma una persona, en cada sesión, desde el documento de la planta o desde el menú En línea. Consulte [Modo E/S de planta](./io-mode.md).

## Evidencia

Nivel de evidencia: host. `PlantActivityView.test.tsx`, `PlantMapEditor.test.tsx`, `plantGroup.test.ts`, `PlantPartInspector.dom.test.tsx`, `Faceplate.test.tsx`, `PlantCanvas.test.tsx` y `deviceCard.test.ts`, en `packages/zplc-ide/src`, dibujan estas vistas y comprueban sus controles y su texto. No se mide ninguna tasa de fotogramas, ninguna latencia ni el tiempo para completar una tarea en ellas.
