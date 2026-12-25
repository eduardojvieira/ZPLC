---
slug: /ide/projects
id: projects
title: 'Proyectos, archivos y bibliotecas'
sidebar_label: 'Proyectos y archivos'
description: 'Crear y abrir un proyecto, volver a él, trabajar con sus archivos y bibliotecas, y llevarlo a otra computadora.'
tags: [ide, user-guide]
---

# Proyectos, archivos y bibliotecas

Un proyecto es una carpeta que usted elige. Esta página muestra cómo crear uno y volver a abrirlo, cómo trabajar con sus archivos y sus bibliotecas, y cómo llevarlo a otra computadora en un solo archivo.

## Crear y abrir proyectos

**Nuevo proyecto**, en la pantalla de bienvenida y en el menú Archivo, pide cuatro cosas: el nombre del proyecto, la carpeta donde va, el destino (la simulación en esta computadora, o una placa del manifiesto) y el lenguaje del primer programa. El nombre empieza siendo el de la carpeta que usted elige, hasta que escriba otro. La carpeta contiene el proyecto mismo: ZPLC no crea ninguna carpeta dentro de ella, y rechaza una carpeta que ya contenga un `zplc.json`, un `.gitignore`, el primer programa o un `src/globals.st`. El proyecto nuevo tiene `src/main` en el lenguaje elegido, `src/globals.st`, vacío, para sus variables globales, una tarea principal que ejecuta ese programa y el destino elegido, y se compila sin ningún cambio.

La pantalla de bienvenida ofrece además **Abrir proyecto**, **Aprender** y los ejemplos incluidos, agrupados por tema y, dentro de un tema con varios niveles, por nivel (Principiante, Intermedio, Avanzado). Un proyecto que no se puede abrir se informa en la pantalla, junto a la acción, nunca en un cuadro de mensaje del sistema.

Nivel de evidencia: host. `packages/zplc-ide/src/project/newProject.test.ts` compila el primer programa de cada lenguaje y comprueba la tarea que lo ejecuta, y el recorrido 2b controla el diálogo en la aplicación real.

## Proyectos recientes y restauración de sesión

En **Recientes**, la pantalla de bienvenida lista hasta diez carpetas que usted abrió antes, la más reciente primero, cada una con su nombre y la fecha en que se abrió por última vez. Al elegir una se vuelve a abrir sin diálogo de carpetas. Una carpeta que se movió, se borró o se reemplazó por un enlace se muestra como no encontrada, con un botón **Olvidar**. Solo se recuerda una carpeta que usted eligió mediante el diálogo de carpetas del sistema.

Para cada proyecto, ZPLC recuerda además las pestañas abiertas, la pestaña activa, la posición del cursor y del desplazamiento de cada archivo, y el tamaño de los paneles del editor y el inferior, y los restablece la próxima vez que se abre la carpeta. En la sesión solo se guardan rutas y posiciones; el texto sin guardar se conserva aparte y solo se ofrece de vuelta después de un cierre inesperado. Una pestaña cuyo archivo ya no existe se descarta sin ningún mensaje. La lista y las sesiones viven en el directorio privado de datos de usuario de ZPLC, nunca en la carpeta del proyecto, y la sesión de un proyecto que sale de la lista se borra la próxima vez que se inicia ZPLC.

Nivel de evidencia: host. `packages/zplc-ide/electron/recentProjects.test.ts` y `packages/zplc-ide/src/utils/sessionState.test.ts` cubren la lista y el formato de la sesión, y los recorridos 12 y 14 de `bun run test:journeys` controlan la aplicación real.

## Archivos y carpetas en el árbol del proyecto

En el modo Archivos del navegador, el encabezado tiene los botones **Nuevo archivo** y **Nueva carpeta**. Un clic derecho sobre un archivo o una carpeta, o `F2` para renombrar, abre sus acciones:

| Acción                              | Qué hace                                                                                                                                                                                                                                                                    |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Renombrar**                       | Renombra el archivo o la carpeta en disco. Su pestaña abierta, su texto sin guardar y sus puntos de interrupción lo siguen, y una tarea que ejecuta un programa renombrado se actualiza en `zplc.json` cuando la configuración del proyecto no tiene ediciones sin guardar. |
| **Duplicar**                        | Copia un archivo junto al original como `Nombre_copy.ext` (luego `_copy2`, y así sucesivamente), a partir del texto que muestra el editor.                                                                                                                                  |
| **Mover a…**                        | Mueve un archivo o una carpeta a otra carpeta del proyecto. Se informa de un programa movido fuera de `src`: la compilación lee solo los archivos que están directamente en `src`.                                                                                          |
| **Eliminar** / **Eliminar carpeta** | Lo borra del disco tras una confirmación que nombra cualquier archivo que contenga con cambios sin guardar.                                                                                                                                                                 |
| **Nueva carpeta…**                  | En una carpeta: crea una carpeta dentro de ella.                                                                                                                                                                                                                            |

ZPLC rechaza un nombre que ya está en uso, o que la compilación lee como igual al de otro programa (diferencias de mayúsculas, `main.ld` y `main.ld.json`, el mismo nombre en otra carpeta), y lo dice en el diálogo sin cambiar nada.

Un cambio hecho fuera de ZPLC, por un editor, un agente o una herramienta MCP, se detecta mientras hay un proyecto abierto, sin reiniciar. Un archivo sin cambios sin guardar se recarga solo, y un aviso lo nombra, con **Qué cambió** (las líneas que cambiaron, como una diferencia) y **Restaurar** (vuelve a escribir la versión que tenía ZPLC). Un archivo fuente que no estaba abierto recibe el mismo aviso cuando ZPLC lo tenía indexado. Un archivo que se borró se cierra. Un archivo con cambios sin guardar pregunta **Conservar mi versión** o **Cargar desde el disco** (para un archivo borrado, **Conservar mi versión** o **Cerrar archivo**), ofrece **Comparar** para ver antes ambas versiones, y no se sobrescribe nada antes de que usted responda: ningún guardado escribe ese archivo, tampoco el autoguardado. Además, cada guardado mira el disco antes de escribir, así que pregunta cuando el cambio todavía no se había informado, en una carpeta de red que no informa ninguno, o en una escena de `scenes`. Cuando el `zplc.json` del disco no se puede leer, ZPLC dice por qué, conserva la configuración que tenía y no escribe sobre el archivo. Un cambio de `zplc.json` recarga la configuración del proyecto; cuando usted tiene cambios sin guardar en ella, el mismo aviso pregunta, con **Comparar**, y también pregunta por `scene.json` y `plant-map.json` cuando la escena o sus enlaces tienen cambios que usted no ha guardado. Un archivo recargado pierde sus marcas de compilación hasta la siguiente compilación. Un cambio en `tests/` vuelve a listar las pruebas, y un cambio de `scene.json` o `plant-map.json` recarga la vista de la planta y la devuelve a la vista en vivo. Un guardado hecho por ZPLC, incluido el de una escena, nunca se toma por un cambio externo.

ZPLC escribe el texto en UTF-8. Un archivo que otra herramienta escribió en Windows-1252 o UTF-16 se abre con sus letras, y un aviso nombra el archivo y la codificación: al guardarlo se escribe en UTF-8. Si las letras se ven mal, cierre el archivo sin guardar; ZPLC no lo tocó.

Nivel de evidencia: host. `packages/zplc-ide/src/project/treeOperations.test.ts` y `packages/zplc-ide/electron/projectWatcher.test.ts` cubren las reglas, y los recorridos 23 y 24 de `bun run test:journeys` controlan la aplicación real.

## Declaraciones y carpetas de biblioteca

Bajo el árbol de archivos, el modo Archivos tiene una sección **Declaraciones**, cerrada hasta que usted la abre. Su encabezado muestra cuántas declaraciones hay y cuántos archivos no se compilan. Lista los programas, bloques de función, funciones, interfaces y tipos de datos que declaran los archivos de texto estructurado, agrupados bajo su archivo, y al elegir uno se abre su archivo con el cursor sobre su nombre.

La compilación lee los archivos de texto estructurado que están directamente en `src` y directamente en cada **carpeta de biblioteca** que `zplc.json` lista en `libraries`, y todo lo que declaran es visible para todos los programas:

```json
{ "libraries": ["lib", "vendor/acme"] }
```

Una biblioteca es una ruta relativa de nombres simples con `/`, dentro del proyecto y listada una sola vez; `src` y `tests` no son bibliotecas. **Carpeta de biblioteca…** en la sección Declaraciones agrega una y escribe `zplc.json`, su **x** la quita, y el árbol de archivos marca la carpeta como `library`. Las declaraciones de una biblioteca aparecen en la lista Declaraciones, en el grupo **Proyecto** de las paletas de diagrama de bloques de función y de escalera, y en el autocompletado y la ayuda emergente del editor de texto estructurado.

Un archivo de texto estructurado que no está en `src` ni directamente en una carpeta de biblioteca no lo lee ninguna compilación. ZPLC lo dice como lo hace la compilación: el archivo se marca como `sin compilar` en el árbol, la sección lista su carpeta con un botón **Incluir como biblioteca**, y **Compilar** informa `SOURCE_NOT_COMPILED`. Una carpeta dentro de una biblioteca tampoco se lee; lístela como una biblioteca propia. Una carpeta de biblioteca que se renombra o se borra sigue en la lista, marcada "no está en el proyecto", hasta que usted la quita. Un proyecto que espera que se aplique su migración desde la versión 1 no puede cambiar sus bibliotecas hasta que la migración se aplique.

### Un archivo `.gvl` de una versión anterior

Hasta la versión 2.0.1, un proyecto nuevo tenía sus variables globales en `src/globals.gvl`, un archivo que ninguna compilación lee. Si su proyecto tiene un archivo `.gvl`, **Compilar** lo dice con una advertencia, y el proyecto compila igual que antes. ZPLC nunca cambia, mueve ni borra el archivo. Una variable que solo declara un archivo `.gvl` no existe para sus programas, y los editores no la ofrecen.

Para usar sus variables:

1. Cree un archivo de texto estructurado directamente en `src`, con un nombre que no tenga otro archivo. La advertencia sugiere uno, por ejemplo `src/globals.st`.
2. Pase allí el texto del archivo `.gvl`, con su `VAR_GLOBAL` y su `END_VAR`.
3. Seleccione **Compilar**. Si un nombre está declarado dos veces, la compilación lo nombra: conserve una de las dos declaraciones.
4. Borre el archivo `.gvl` cuando ya no lo necesite. La advertencia termina con él.

Nivel de evidencia: host. `packages/zplc-ide/src/project/libraries.test.ts` y `packages/zplc-ide/src/project/unlistedSources.test.ts` cubren las reglas, y el recorrido 32 de `bun run test:journeys` lista una biblioteca en la aplicación real y compila el proyecto con ella.

## Archivos de proyecto

**Exportar el proyecto como ZIP** (en el menú de opciones de compilación y en el menú Archivo) escribe el proyecto abierto en un único archivo zip que usted elige en el diálogo de guardado del sistema. **Importar un archivo de proyecto** (en la pantalla de bienvenida) lo lee de vuelta en un proyecto equivalente:

1. Al elegir el archivo, se lee y no se escribe nada. Un diálogo dice qué contiene (archivos, carpetas y tamaño), de quién es el proyecto y, en un proyecto de la versión 1, las líneas de `zplc.json` que cambia su migración.
2. **Elegir una carpeta e importar** pide una carpeta vacía, escribe allí los archivos byte a byte y abre el proyecto. Una carpeta que no está vacía se rechaza, y una importación que falla deja la carpeta vacía otra vez.

El archivo contiene los archivos tal como están en disco, por lo que ZPLC le pide guardar antes los archivos modificados. Deja fuera lo que el árbol del proyecto oculta (`node_modules`, `.git`, `build`, `dist` y `.vscode`) y los enlaces. Un archivo hecho en una máquina tiene los mismos bytes que uno hecho en otra: entradas ordenadas por ruta, almacenadas sin compresión, con fecha 1980-01-01 y nombres en UTF-8. ZPLC lee archivos que escribieron otras herramientas, almacenados o comprimidos, y rechaza uno que contenga una ruta absoluta, un `..`, un nombre que dos sistemas leen de forma distinta, un enlace, una entrada cifrada, dos archivos que solo difieren en las mayúsculas, un archivo que no coincide con su suma de comprobación, más de 4096 archivos, un archivo de más de 16 MiB o más de 64 MiB en total. **Exportar proyecto**, a su lado (**Exportar el proyecto como JSON** en el menú Archivo), escribe el documento JSON de los archivos y de la configuración sin sus secretos; ese documento no se importa.

Nivel de evidencia: host. `packages/zplc-ide/electron/projectArchiveZip.test.ts` cubre el formato, los rechazos y un viaje de ida y vuelta sobre carpetas reales, y el recorrido 30 de `bun run test:journeys` exporta e importa un proyecto en la aplicación real.
