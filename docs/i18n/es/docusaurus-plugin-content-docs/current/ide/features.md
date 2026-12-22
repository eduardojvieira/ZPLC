---
slug: /ide/features
id: features
title: Entorno de trabajo de ZPLC
sidebar_label: Entorno de trabajo
description: La ventana de ZPLC, los proyectos, las preferencias, los controles de simulación, la observación y la depuración.
tags: [ide, user-guide]
---

# Entorno de trabajo de ZPLC

El entorno de trabajo es la ventana en la que usted trabaja. Esta página muestra dónde está cada cosa, cómo gestionar un proyecto y sus archivos, cómo ejecutar y observar un programa, y qué conserva la aplicación para usted entre sesiones. La edición propiamente dicha está en [Editores de texto y visuales](./editors.md).

Una barra de actividades y una barra lateral principal, a la izquierda, contienen el navegador del proyecto, la búsqueda, las pruebas, la planta y el índice del curso. Una barra lateral secundaria opcional, a la derecha, contiene el Inspector, o la guía de la lección mientras hay una lección abierta. Un panel de resultados bajo el editor contiene Salida, Problemas, Resultados de las pruebas, Traza y Observación, y Terminal mientras el destino es una placa o desde que usted la abre (**Mostrar la terminal**). Los enclavamientos son una vista de la actividad Pruebas (**Mostrar los enclavamientos**), la revisión de un cambio es un documento del área del editor (**Mostrar los cambios**) y el asistente es una vista de la barra lateral secundaria mientras haya un proveedor de IA configurado (**Mostrar el Asistente**). La planta se abre como un documento en el área del editor, junto al programa (**Mostrar la planta** en la paleta de comandos); dónde está cada uno de sus controles se ve en [La planta en el entorno de trabajo](../plant/workspace.md).

## Flujo diario

1. Trabaje en una carpeta de proyecto que usted haya elegido.
2. Compile el proyecto y resuelva los diagnósticos.
3. Ejecute una prueba de escenario o la simulación nativa, y lea su traza.
4. Verifique de qué evidencia se trata antes de sacar una conclusión de un resultado.

## Disposición, navegador y editores de configuración

De arriba abajo, la ventana tiene el menú de la aplicación, la barra de comandos (guardar, compilar, el selector de destino, los controles de ejecución, el nombre del proyecto y el botón de la paleta de comandos) y, una junto a otra, la **barra de actividades**, la **barra lateral principal**, el **área del editor** sobre el **panel de resultados** y la **barra lateral secundaria**; al final, la línea de estado.

- **Barra de actividades.** Proyecto, Buscar, Pruebas, Planta y Aprender. Al elegir una, cambia la barra lateral principal; la elegida se marca con una barra en su borde y un botón relleno, no solo con el color. Pruebas muestra además la pestaña Resultados de las pruebas del panel de resultados.
- **Barra lateral principal.** Proyecto muestra el navegador, Buscar encuentra texto y referencias en el proyecto ([Búsqueda y referencias](./find-and-references.md)), Pruebas lista las pruebas del proyecto y las ejecuta ([Pruebas y resultados](./tests.md)), Planta enumera la escena y sus señales ([La planta en el entorno de trabajo](../plant/workspace.md)), y Aprender muestra el índice del curso ([La guía de la lección](../learn/guide.md)).
- **Barra lateral secundaria.** El Inspector, la guía de la lección mientras hay una lección abierta (su título es **Lección**) y, mientras haya un proveedor de IA configurado, el Asistente, una vista a la vez. El Asistente se abre solo, con su contexto adjunto, desde un problema, una prueba fallida, la guía de la lección y la selección de un editor (véase [IA y privacidad](./ai-privacy.md)). El Inspector muestra el documento abierto, el elemento seleccionado en un diagrama o la prueba elegida en la actividad Pruebas; allí sus propiedades son de solo lectura y se cambian en el editor (**Mostrar el inspector**), salvo la **Pieza de la planta** de una escena que usted edita, cuyos ajustes se cambian en el Inspector. La barra lateral empieza oculta para que el editor conserve su ancho; se muestra o se oculta con el botón Inspector de la barra de comandos o con **Ver > Mostrar u ocultar la barra lateral secundaria**.
- **Panel de resultados.** Salida, Problemas, Resultados de las pruebas, Traza y Observación, cada una con su nombre a 1366 por 768 en inglés y en español, y Terminal mientras el destino es una placa o desde que usted la abre. El panel se oculta con **Ver > Mostrar u ocultar el panel de resultados**.

La barra lateral principal es `Ctrl+Alt+B`, la secundaria `Ctrl+Alt+I` y el panel de resultados `Ctrl+Alt+J` (⌘⌥ en macOS). **Mostrar el navegador del proyecto** es `Ctrl+Mayús+E` y **Buscar en el proyecto** es `Ctrl+Mayús+F`. Las barras laterales visibles y la actividad elegida se conservan entre sesiones. El ocultamiento de la barra lateral principal que hace una lección no se guarda.

### Navegador por objetos PLC

Un interruptor en el encabezado del navegador elige entre dos modos, y la elección se recuerda.

- **Objetos** (el modo por defecto) agrupa el proyecto como **Programas**, **Bloques de función**, **Funciones**, **Tipos de datos**, **Variables globales**, **Tareas**, **Mapeo de E/S**, **Comunicación** y **Dispositivo**. Los cinco primeros salen de la lectura que el compilador hace de los archivos de texto estructurado y, en el caso de Programas, también de los archivos de diagramas y de lista de instrucciones; un archivo que declara varios objetos aparece bajo cada tipo. Los demás salen de `zplc.json`. Al elegir un objeto se abre su archivo en su línea, o su editor de configuración.
- **Archivos** es el árbol de archivos, con la sección Declaraciones y las carpetas de biblioteca.

En el modo Objetos, el encabezado de cada grupo de objetos del proyecto tiene un botón **Nuevo** (**Nuevo en Programas**, **Nuevo en Funciones**, etc.), y un grupo vacío ofrece la acción en palabras en lugar de su línea vacía. **Nuevo programa** pregunta primero el lenguaje, uno de los cinco. El diálogo pide un nombre de letras, dígitos y guiones bajos que empiece con una letra, no sea una palabra reservada, tenga como mucho 63 caracteres y no se use ya en el proyecto, e indica qué regla no cumple un nombre. El objeto nuevo se abre con un esqueleto que compila. Una tarea nueva ejecuta el primer programa del proyecto hasta que usted la cambie. Cada objeto tiene un menú **Acciones** con **Cambiar el nombre**, **Mover el archivo**, **Duplicar** y **Eliminar**, que pregunta antes. Cerrar el proyecto es **Cerrar el proyecto** en el menú Archivo y en la paleta.

### Editores de configuración

**Tareas**, **Mapeo de E/S**, **Red**, **Comunicación** y **Destino** se abren cada uno como una pestaña del área del editor, desde el navegador, desde la paleta o desde **Configuración del proyecto**. Todas las pestañas editan un solo documento, `zplc.json`: **Guardar la configuración** lo escribe, y cerrar la última pestaña que lo muestra con ediciones sin guardar pregunta si desea guardar, descartar o seguir editando. **Configuración del proyecto**, desde la raíz del navegador o desde la barra de comandos, conserva los metadatos del proyecto. Contiene solo lo que pertenece al proyecto: el tema, la densidad y el idioma están en las [Preferencias](#preferencias).

### Búsqueda

La búsqueda abarca los cinco lenguajes: el texto de los archivos de texto estructurado y de lista de instrucciones, y los nombres, variables, comentarios y expresiones de los diagramas de escalera, FBD y SFC, incluidos los cambios sin guardar. Su segundo modo lista las referencias de un nombre o de una dirección de E/S. Ambos están en [Búsqueda, todas las referencias y la ubicación de un documento](./find-and-references.md).

### Mover los separadores

Cada separador entre dos regiones se ilumina bajo el puntero, se rellena mientras lo arrastra y muestra el anillo de foco cuando tiene el foco del teclado. Con el foco en un separador, las teclas de flecha lo mueven 5 puntos, Mayús con una flecha lo mueve 15, Inicio y Fin lo llevan a sus límites, y Enter contrae o restaura el panel contiguo. Un doble clic restaura el tamaño por defecto. Los tamaños de las barras laterales se conservan entre sesiones, y la división entre el editor y el panel de resultados se conserva por proyecto.

### Tamaños de ventana

La ruta principal (abrir un proyecto, editar, compilar, simular, observar) cabe en una ventana de 1366 por 768 píxeles sin ningún control recortado. La ventana puede ser tan pequeña como 1024 por 768: con 1100 píxeles de ancho o menos la barra de actividades muestra solo iconos, la barra lateral secundaria se oculta sola, y los comandos de tema, configuración y atajos pasan al menú **Más comandos** de la barra de comandos.

**Restablecer el diseño** (paleta de comandos) devuelve las regiones a como estaban en el primer inicio: las barras laterales y sus tamaños, el panel de resultados abierto en Salida y un solo grupo en el área del editor. Luego dice "El diseño volvió a sus valores iniciales. Sus preferencias y archivos no se modificaron."

Nivel de evidencia: host. Las pruebas unitarias (`packages/zplc-ide/src/layout/separatorSteps.test.ts`, `packages/zplc-ide/src/store/useShellLayout.test.ts`) y un recorrido de `bun run test:journeys` los cubren en el host de desarrollo. No se midió ninguna ventana empaquetada, de macOS ni de Windows.

## Crear y abrir proyectos

**Nuevo proyecto**, en la pantalla de bienvenida y en el menú Archivo, pide cuatro cosas: el nombre del proyecto, la carpeta donde va, el destino (la simulación en esta computadora, o una placa del manifiesto) y el lenguaje del primer programa. El nombre empieza siendo el de la carpeta que usted elige, hasta que escriba otro. La carpeta contiene el proyecto mismo: ZPLC no crea ninguna carpeta dentro de ella, y rechaza una carpeta que ya contenga un `zplc.json`, un `.gitignore` o el primer programa. El proyecto nuevo tiene `src/main` en el lenguaje elegido, una lista de variables globales, una tarea principal que ejecuta ese programa y el destino elegido, y se compila sin ningún cambio.

La pantalla de bienvenida ofrece además **Abrir proyecto**, **Aprender** y los ejemplos incluidos, agrupados por tema y, dentro de un tema con varios niveles, por nivel (Principiante, Intermedio, Avanzado). Un proyecto que no se puede abrir se informa en la pantalla, junto a la acción, nunca en un cuadro de mensaje del sistema.

Nivel de evidencia: host. `packages/zplc-ide/src/project/newProject.test.ts` compila el primer programa de cada lenguaje y comprueba la tarea que lo ejecuta, y el recorrido 2b controla el diálogo en la aplicación real.

## Proyectos recientes y restauración de sesión

En **Recientes**, la pantalla de bienvenida lista hasta diez carpetas que usted abrió antes, la más reciente primero, cada una con su nombre y la fecha en que se abrió por última vez. Al elegir una se vuelve a abrir sin diálogo de carpetas. Una carpeta que se movió, se borró o se reemplazó por un enlace se muestra como no encontrada, con un botón **Olvidar**. Solo se recuerda una carpeta que usted eligió mediante el diálogo de carpetas del sistema.

Para cada proyecto, ZPLC recuerda además las pestañas abiertas, la pestaña activa, la posición del cursor y del desplazamiento de cada archivo, y el tamaño de los paneles del editor y el inferior, y los restablece la próxima vez que se abre la carpeta. En la sesión solo se guardan rutas y posiciones; el texto sin guardar se conserva aparte y solo se ofrece de vuelta después de un cierre inesperado. Una pestaña cuyo archivo ya no existe se descarta sin ningún mensaje. La lista y las sesiones viven en el directorio privado de datos de usuario de ZPLC, nunca en la carpeta del proyecto, y la sesión de un proyecto que sale de la lista se borra la próxima vez que se inicia ZPLC.

Nivel de evidencia: host. `packages/zplc-ide/electron/recentProjects.test.ts` y `packages/zplc-ide/src/utils/sessionState.test.ts` cubren la lista y el formato de la sesión, y los recorridos 12 y 14 de `bun run test:journeys` controlan la aplicación real.

## Archivos y carpetas en el árbol del proyecto

En el modo Archivos del navegador, el encabezado tiene **Nuevo archivo** y **Nueva carpeta**. Un clic derecho sobre un archivo o una carpeta, o `F2` para renombrar, abre sus acciones:

| Acción                              | Qué hace                                                                                                                                                                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Renombrar**                       | Renombra el archivo o la carpeta en disco. Su pestaña abierta, su texto sin guardar y sus puntos de parada lo siguen, y una tarea que ejecuta un programa renombrado se actualiza en `zplc.json` cuando la configuración del proyecto no tiene ediciones sin guardar. |
| **Duplicar**                        | Copia un archivo junto al original como `Nombre_copy.ext` (luego `_copy2`, y así sucesivamente), a partir del texto que muestra el editor.                                                                                                                            |
| **Mover a…**                        | Mueve un archivo o una carpeta a otra carpeta del proyecto. Se informa de un programa movido fuera de `src`: la compilación lee solo los archivos que están directamente en `src`.                                                                                    |
| **Eliminar** / **Eliminar carpeta** | Lo borra del disco tras una confirmación que nombra cualquier archivo que contenga con cambios sin guardar.                                                                                                                                                           |
| **Nueva carpeta…**                  | En una carpeta: crea una carpeta dentro de ella.                                                                                                                                                                                                                      |

ZPLC rechaza un nombre que ya está en uso, o que la compilación lee como igual al de otro programa (diferencias de mayúsculas, `main.ld` y `main.ld.json`, el mismo nombre en otra carpeta), y lo dice en el diálogo sin cambiar nada.

Un cambio hecho fuera de ZPLC, por un editor, un agente o una herramienta MCP, se detecta mientras hay un proyecto abierto, sin reiniciar. Un archivo sin cambios sin guardar se recarga solo, y un aviso lo nombra, con **Qué cambió** (las líneas que cambiaron, como una diferencia) y **Restaurar** (vuelve a escribir la versión que tenía ZPLC). Un archivo fuente que no estaba abierto recibe el mismo aviso cuando ZPLC lo tenía indexado. Un archivo que se borró se cierra. Un archivo con cambios sin guardar pregunta **Conservar mi versión** o **Cargar desde el disco** (para un archivo borrado, **Conservar mi versión** o **Cerrar archivo**), ofrece **Comparar** para ver antes ambas versiones, y no se sobrescribe nada antes de que usted responda. Un cambio de `zplc.json` recarga la configuración del proyecto; cuando usted tiene cambios sin guardar en ella, el mismo aviso pregunta, con **Comparar**. Un archivo recargado pierde sus marcas de compilación hasta la siguiente compilación. Un cambio en `tests/` vuelve a listar las pruebas, y un cambio de `scene.json` o `plant-map.json` recarga la vista de la planta y la devuelve a la vista en vivo. Un guardado hecho por ZPLC, incluido el de una escena, nunca se toma por un cambio externo.

Nivel de evidencia: host. `packages/zplc-ide/src/project/treeOperations.test.ts` y `packages/zplc-ide/electron/projectWatcher.test.ts` cubren las reglas, y los recorridos 23 y 24 de `bun run test:journeys` controlan la aplicación real.

## Declaraciones y carpetas de biblioteca

Bajo el árbol de archivos, el modo Archivos tiene una sección **Declaraciones**, cerrada hasta que usted la abre. Su encabezado muestra cuántas declaraciones hay y cuántos archivos no se compilan. Lista los programas, bloques de función, funciones, interfaces y tipos de datos que declaran los archivos de texto estructurado, agrupados bajo su archivo, y al elegir uno se abre su archivo con el cursor sobre su nombre.

La compilación lee los archivos de texto estructurado que están directamente en `src` y directamente en cada **carpeta de biblioteca** que `zplc.json` lista en `libraries`, y todo lo que declaran es visible para todos los programas:

```json
{ "libraries": ["lib", "vendor/acme"] }
```

Una biblioteca es una ruta relativa de nombres simples con `/`, dentro del proyecto y listada una sola vez; `src` y `tests` no son bibliotecas. **Carpeta de biblioteca…** en la sección Declaraciones agrega una y escribe `zplc.json`, su **x** la quita, y el árbol de archivos marca la carpeta como `library`. Las declaraciones de una biblioteca aparecen en la lista Declaraciones, en el grupo **Proyecto** de las paletas de diagrama de bloques de función y de escalera, y en el autocompletado y la ayuda emergente del editor de texto estructurado.

Un archivo de texto estructurado que no está en `src` ni directamente en una carpeta de biblioteca no lo lee ninguna compilación. ZPLC lo dice como lo hace la compilación: el archivo se marca como `not compiled` en el árbol, la sección lista su carpeta con un botón **Incluir como biblioteca**, y **Compilar** informa `SOURCE_NOT_COMPILED`. Una carpeta dentro de una biblioteca tampoco se lee; lístela como una biblioteca propia. Una carpeta de biblioteca que se renombra o se borra sigue en la lista, marcada "not in the project", hasta que usted la quita. Un proyecto que espera que se aplique su migración desde la versión 1 no puede cambiar sus bibliotecas hasta que la migración se aplique.

Nivel de evidencia: host. `packages/zplc-ide/src/project/libraries.test.ts` y `packages/zplc-ide/src/project/unlistedSources.test.ts` cubren las reglas, y el recorrido 32 de `bun run test:journeys` lista una biblioteca en la aplicación real y compila el proyecto con ella.

## Archivos de proyecto

**Exportar archivo del proyecto** (en el menú de opciones de compilación) escribe el proyecto abierto en un único archivo zip que usted elige en el diálogo de guardado del sistema. **Importar un archivo de proyecto** (en la pantalla de bienvenida) lo lee de vuelta en un proyecto equivalente:

1. Al elegir el archivo, se lee y no se escribe nada. Un diálogo dice qué contiene (archivos, carpetas y tamaño), de quién es el proyecto y, en un proyecto de la versión 1, las líneas de `zplc.json` que cambia su migración.
2. **Elegir una carpeta e importar** pide una carpeta vacía, escribe allí los archivos byte a byte y abre el proyecto. Una carpeta que no está vacía se rechaza, y una importación que falla deja la carpeta vacía otra vez.

El archivo contiene los archivos tal como están en disco, por lo que ZPLC le pide guardar antes los archivos modificados. Deja fuera lo que el árbol del proyecto oculta (`node_modules`, `.git`, `build`, `dist` y `.vscode`) y los enlaces. Un archivo hecho en una máquina tiene los mismos bytes que uno hecho en otra: entradas ordenadas por ruta, almacenadas sin compresión, con fecha 1980-01-01 y nombres en UTF-8. ZPLC lee archivos que escribieron otras herramientas, almacenados o comprimidos, y rechaza uno que contenga una ruta absoluta, un `..`, un nombre que dos sistemas leen de forma distinta, un enlace, una entrada cifrada, dos archivos que solo difieren en las mayúsculas, un archivo que no coincide con su suma de comprobación, más de 4096 archivos, un archivo de más de 16 MiB o más de 64 MiB en total. **Exportar proyecto**, a su lado, escribe el documento JSON de los archivos y de la configuración sin sus secretos; ese documento no se importa.

Nivel de evidencia: host. `packages/zplc-ide/electron/projectArchiveZip.test.ts` cubre el formato, los rechazos y un viaje de ida y vuelta sobre carpetas reales, y el recorrido 30 de `bun run test:journeys` exporta e importa un proyecto en la aplicación real.

## Cerrar con cambios sin guardar

ZPLC nunca descarta un archivo modificado sin preguntar. Cerrar una pestaña modificada, cerrar el proyecto, cerrar la ventana y salir de la aplicación preguntan cada uno si guardar, descartar o cancelar; **Cancelar** y Escape lo dejan todo como estaba, y un guardado que falla mantiene el archivo abierto y modificado. Una pestaña y el proyecto hacen la misma pregunta, **Cambios sin guardar antes de cerrar**, con **Cancelar**, **Descartar y cerrar** y **Guardar y cerrar** para una pestaña o **Guardar todo y cerrar** para el proyecto. Los atajos de recarga (`Ctrl+R`, `Ctrl+Mayús+R`, `Cmd+R`) no existen en una compilación empaquetada.

## Recuperar trabajo sin guardar

ZPLC guarda una copia de cada archivo modificado en su directorio privado de datos de usuario un segundo después de que usted deja de escribir, y como mínimo cada pocos segundos mientras sigue escribiendo. Guardar un archivo, descartarlo, o cerrar el proyecto o la ventana y responder **Guardar** o **Descartar** elimina la copia, de modo que una salida normal no deja nada.

Si ZPLC se cerró de golpe o falló, abra el proyecto otra vez. Un diálogo **Recuperar cambios sin guardar** lista cada archivo que tenía texto modificado, con la hora en que se guardó la copia. **Restaurar** devuelve el texto al editor, todavía sin guardar; **Descartar** elimina la copia. Cerrar el diálogo no decide nada, y las copias se vuelven a ofrecer la próxima vez. Una copia igual al archivo en disco, o cuyo archivo ya no existe, se elimina sin preguntar.

Límites: un proyecto conserva copias de 64 archivos como máximo y de unos 64 MB de texto, y los cambios de la configuración del proyecto (`zplc.json`) todavía no se copian.

Nivel de evidencia: host. `packages/zplc-ide/electron/recoveryStore.test.ts` cubre el almacén, los mensajes y los tiempos, y el recorrido 19 de `bun run test:journeys` mata la aplicación real con SIGKILL, la inicia de nuevo y restaura el archivo.

## Dónde guarda ZPLC las sesiones y las copias de recuperación

La lista de proyectos recientes, la sesión de cada proyecto y las copias de recuperación viven en la carpeta de datos de usuario de ZPLC para su cuenta (`%APPDATA%\ZPLC` en Windows), nunca en la carpeta del proyecto. Importan porque una copia de recuperación guarda el texto de un archivo modificado tal como usted lo escribió, y un archivo del proyecto como `zplc.json` puede contener contraseñas. Cada sistema los protege de los demás usuarios de la computadora a su manera:

| Sistema       | Cómo se protegen los archivos                                                                                                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linux y macOS | ZPLC escribe los archivos con modo `0600` y sus carpetas con modo `0700`: solo su cuenta puede leerlos.                                                                                                           |
| Windows       | Windows no tiene esos modos. Los archivos viven dentro de su perfil de usuario y heredan su lista de acceso, que no da acceso a los demás usuarios que no son administradores. ZPLC no cambia la lista de acceso. |

En ambos, un administrador de la computadora todavía puede leerlos.

Nivel de evidencia: host en Linux; en Windows, el runner de Windows de CI, donde una medición listó solo `SYSTEM`, `Administrators` y la propia cuenta. `packages/zplc-ide/electron/sessionStore.test.ts`, `recentProjects.test.ts` y `recoveryStore.test.ts` comprueban los modos en Linux y macOS; en Windows comprueban que cada archivo está dentro de `USERPROFILE` y que la lista que imprime `icacls` no da derecho de lectura a `Users`, `Everyone` ni `Authenticated Users`. Solo leen la lista.

## Preferencias

Las preferencias son suyas, no de un proyecto: se aplican a todos los proyectos y se guardan para su cuenta de usuario. **Preferencias** es un documento propio, que se abre con o sin un proyecto: **Preferencias** en la pantalla de bienvenida, **Abrir las preferencias** en el menú Archivo (`Ctrl+,`, `Cmd+,` en macOS), o el nombre de una preferencia en la paleta de comandos, que abre el documento en ese ajuste. Contiene el único control del tema de ZPLC, el interruptor **Salida detallada** de la pestaña Salida, la preferencia **Antes de ejecutar y compilar** (**Guardar el proyecto primero** o **Preguntar antes de guardar**) y, bajo **Asistente**, el proveedor del asistente de IA opcional, con un botón **Probar la conexión** y ejemplos de direcciones, y bajo **Conectar un agente de IA (MCP)**, la conexión de Claude Code, Cursor o VS Code (también en la paleta de comandos como **Conectar un agente de IA (MCP)**). Los campos del proyecto están en **Configuración del proyecto**.

| Preferencia                                     | Opciones                                                       | Por defecto                                                                                             |
| ----------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Tema                                            | Claro, Oscuro, Alto contraste                                  | Sistema                                                                                                 |
| Tamaño de letra del editor                      | 10 a 32 px                                                     | 14 px                                                                                                   |
| Tamaño de tabulación                            | 2, 3, 4 u 8 espacios                                           | 4; la sangría propia de un archivo no la reemplaza                                                      |
| Densidad                                        | Cómoda, Compacta                                               | Cómoda; la compacta escala el espaciado de toda la ventana                                              |
| Idioma                                          | Automático, English, Español                                   | Automático: sigue el idioma del sistema operativo (vea [Idioma de la interfaz](#idioma-de-la-interfaz)) |
| Guardado automático                             | Desactivado, o después de 5, 15, 30 o 60 segundos sin escribir | Desactivado                                                                                             |
| Buscar una versión más reciente al iniciar ZPLC | Activado o desactivado, y un botón **Buscar ahora**            | Desactivado                                                                                             |

El guardado automático escribe los archivos modificados con el mismo guardado que **Guardar todo**, sin una línea en Salida por cada guardado. Un archivo que no se puede escribir sigue modificado y se informa. Junto con las copias de recuperación, un cierre inesperado cuesta como máximo lo escrito en el último segundo.

La búsqueda de actualizaciones consulta las versiones de GitHub de este proyecto para obtener la última versión publicada e indica si es más reciente que la compilación en ejecución. No envía nada sobre usted, no descarga nada y no instala nada; la respuesta es una versión y un enlace. No se ejecuta nunca hasta que usted la activa o pulsa **Buscar ahora**.

Nivel de evidencia: host. `packages/zplc-ide/src/utils/appSettings.test.ts`, `packages/zplc-ide/src/store/autosave.test.ts` y `packages/zplc-ide/electron/updateCheck.test.ts` cubren los ajustes, el guardado automático y la búsqueda de actualizaciones, y el recorrido 21 de `bun run test:journeys` los cambia en la aplicación real y la reinicia.

## Idioma de la interfaz

La preferencia **Idioma** elige el idioma de ZPLC: **Automático**, **English** o **Español**. Automático, el valor por defecto, sigue el idioma del sistema operativo (`es`, `es-AR` y `es-MX` dan español; cualquier otro idioma da inglés). La elección se aplica al instante, sin reiniciar, y fija también el idioma de las lecciones de Aprender. El texto en español es español latinoamericano neutro con formas impersonales o de "usted", como en un manual industrial.

El idioma y el tema se guardan además en un archivo pequeño del directorio privado de datos de usuario de ZPLC, de modo que el siguiente arranque ya tiene el idioma del menú y el color de ventana correctos. Un archivo ausente o dañado vuelve al inglés y al tema del sistema.

Nivel de evidencia: host. `packages/zplc-ide/src/i18n/i18n.test.tsx` y `packages/zplc-ide/electron/shellPreferences.test.ts` cubren los catálogos, el ajuste y las preferencias guardadas.

## Menú de la aplicación, paleta de comandos y atajos

ZPLC mantiene una sola lista de comandos, y cada forma de iniciar un comando la lee: el menú de la aplicación, la paleta de comandos, los atajos de teclado, las indicaciones de las descripciones emergentes y la referencia de atajos. Un comando hace, por tanto, lo mismo se inicie desde donde se inicie.

- **Menú de la aplicación.** Archivo, Edición, Ver, Proyecto, Compilación, En línea, Depurar y Ayuda, igual en Windows, Linux y macOS. El menú está en el idioma de la preferencia **Idioma**. Una compilación empaquetada no tiene elemento de recarga ni de herramientas de desarrollo. El menú Ver conserva el zoom de la página: Acercar, Alejar y Tamaño real, en `Ctrl` y más, menos y 0 (`Cmd` en macOS).
- **Paleta de comandos.** Pulse `Ctrl+Mayús+P` (`Cmd+Mayús+P` en macOS), escriba unas letras, elija con las flechas y pulse Enter. Sin letras lista los comandos. Con letras encuentra ocho tipos de cosas, en grupos y en este orden: **Comandos**, **Archivos**, **Objetos del PLC**, **Puntos de E/S**, **Editores de configuración**, **Lecciones**, **Preferencias** y **Escenas** (el `scene.json` y los `scenes/*.scene.json` de la carpeta del proyecto abierto). Un grupo muestra sus ocho mejores coincidencias y una fila como **Mostrar los 12 de Archivos** para el resto. Todos los comandos están en la paleta, así que cada uno es accesible desde el teclado aunque no tenga atajo. Un comando que no se aplica ahora, como Cargar sin una conexión, se lista como no disponible y no se ejecuta.
- **Referencia de atajos.** Abra **Ayuda** > **Atajos de teclado**, o pulse `Ctrl+K` y luego `Ctrl+S`, para ver cada comando con su atajo.

| Atajo                          | Comando                               |
| ------------------------------ | ------------------------------------- |
| `Ctrl+S`                       | Guardar                               |
| `Ctrl+B`                       | Compilar el proyecto                  |
| `F5`                           | Ejecutar, o reanudar si está en pausa |
| `Mayús+F5`                     | Detener                               |
| `F6`                           | Pausar                                |
| `F10`                          | Avanzar un ciclo                      |
| `F8`                           | Reiniciar el runtime                  |
| `Ctrl+Mayús+P`                 | Paleta de comandos                    |
| `Ctrl+,`                       | Abrir las preferencias                |
| `Ctrl+Mayús+T`                 | Ejecutar todas las pruebas            |
| `Ctrl+Alt+C`                   | Ir a la barra de comandos y volver    |
| `F12`                          | Ir a la definición                    |
| `Mayús+F12`                    | Buscar todas las referencias          |
| `Alt+Izquierda`, `Alt+Derecha` | Ir atrás, Ir adelante                 |
| `Ctrl+K`, luego `Ctrl+S`       | Atajos de teclado                     |

`Cmd` reemplaza a `Ctrl` en macOS. En macOS, Ir atrás e Ir adelante son `Ctrl+-` y `Ctrl+Mayús+-` (con la tecla Control misma), porque `Opción+Izquierda` y `Opción+Derecha` mueven el cursor por palabras en el texto. Los atajos que actúan sobre un programa (`F5`, `F6`, `F10`, `F8`, `Mayús+F5`) dejan a un campo de texto sus propias teclas. `Ctrl+S` también funciona en un campo: primero aplica lo que usted escribió en él, como al salir del campo, luego guarda el documento activo, y el foco queda en el campo. Un valor que el campo no acepta queda en él y no se guarda nada: ZPLC indica qué campo lo rechazó. Con un editor de configuración o **Configuración del proyecto** activos, Guardar guarda esa configuración (`zplc.json` o el mapa de la planta), no el programa que está detrás.

**Comandos que actúan sobre un dispositivo.** Conectar, Desconectar, Cargar, Ejecutar, Pausar, Detener, Avanzar y Reiniciar ejecutan la misma acción que el botón de la barra de herramientas del mismo nombre, con las mismas comprobaciones y la misma confirmación: Cargar sigue preguntando antes de enviar un programa. Son controles para la persona que está ante el teclado. Las herramientas MCP y el proveedor de IA opcional no tienen acceso a ellos, y no pueden grabar firmware, cargar, forzar, ejecutar ni detener nada en un equipo ni en una sesión que maneja una persona.

Nivel de evidencia: host. `packages/zplc-ide/src/commands/commands.test.ts` y `packages/zplc-ide/electron/appMenu.test.ts` comprueban que ningún par de comandos comparte un atajo, que cada elemento de menú y cada entrada de la paleta es un comando registrado, que cada comando tiene un título en ambos idiomas, y la forma del menú en Windows, Linux y macOS con un sustituto de la plataforma. El menú nativo no se ha ejecutado en Windows ni en macOS.

## Simulación y hardware

La simulación nativa es la forma de ejecutar un programa en su computadora. Necesita la aplicación de escritorio, que incluye el runtime nativo. Donde el runtime nativo no puede arrancar, la simulación se ejecuta en el runtime WebAssembly; la línea de estado lo dice y lista lo que no tiene (sin bloques de comunicación, sin serie, sin pines, el tiempo de la ventana de la aplicación). Vea [Runtime de software](../runtime/browser-runtime.md).

Ejecutar es una sola acción. En simulación, **Ejecutar** (F5) guarda el proyecto, lo compila si la compilación está desactualizada e inicia el programa, y no hay **Conectar**: la sesión de la simulación es implícita. El selector de destino de la barra de comandos, rotulado «Adónde va la ejecución», elige entre la simulación y la placa del proyecto, y pregunta antes de detener un programa en ejecución. **Conectar**, **Desconectar** y **Cargar** aparecen solo para una placa. Que Ejecutar guarde primero o pregunte lo decide la preferencia **Antes de ejecutar y compilar**, y **Guardar todo** (paleta de comandos) guarda de una vez todos los documentos modificados.

Las acciones de hardware son aparte: compilar el firmware del runtime, grabarlo, cargar un programa compilado, y luego ejecutar y depurar. Una persona inicia cada una de ellas. Vea [Cargar un programa](./deployment.md).

## Pausa, reanudación, paso y Stop

La pausa, la reanudación y el paso mantienen el estado lógico del programa donde está, y Detener lo descarta. La tabla vale para la simulación nativa y para el planificador de Zephyr de una placa conectada.

| Acción           | Imagen de salida                          | Forzados     | El ciclo                                                                                            |
| ---------------- | ----------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------- |
| Pausar           | Se conserva                               | Se conservan | Pausa entre ciclos.                                                                                 |
| Avanzar un ciclo | Se conserva, y muestra el ciclo ejecutado | Se conservan | Ejecuta un ciclo completo, o termina el ciclo detenido en un punto de parada.                       |
| Reanudar         | Se conserva                               | Se conservan | Un ciclo detenido en un punto de parada continúa desde allí.                                        |
| Detener          | A cero                                    | Se borran    | Cada tarea vuelve a su punto de entrada, y se descarta un ciclo que interrumpió un punto de parada. |

Una falla borra la imagen y los forzados igual que Detener. En una placa, la pausa, el paso y Detener además llevan las salidas físicas a su estado seguro, apagadas. [Pausa, reanudación, paso y parada](../runtime/scheduler.md#pausa-reanudación-paso-y-parada) tiene la tabla completa y las pruebas de Zephyr que la respaldan, ejecutadas en `native_sim` y QEMU sin medir ninguna placa. Para la simulación nativa, las comprobaciones están en `firmware/lib/zplc_core/tests/test_native_runtime_session.c`, donde Detener también pone a cero la imagen de entrada.

## La tabla de observación

Agregue una variable a la tabla de observación escribiendo su nombre; el campo ofrece las variables y los miembros del programa cargado mientras escribe. Para editar un valor, dele el foco y pulse Enter o `F2`, o haga doble clic. **Enter** escribe el valor, **Mayús+Enter** lo prepara, y **Escribir los valores preparados** escribe de una vez todo lo preparado (**Descartar lo preparado** lo descarta). Un valor preparado nunca se escribe por sí solo. La lista **Formato de visualización** muestra los valores por tipo, en decimal, hexadecimal, binario, como real o como tiempo, y un valor escrito como `16#FF`, `2#101` o `T#1s500ms` se lee en esa notación. El encabezado de una columna ordena las filas, y una tercera pulsación restaura el orden en que se agregaron las variables. **Liberar todos los forzados** se ofrece mientras hay forzados activos.

Nivel de evidencia: host. `packages/zplc-ide/src/components/watchTable.test.ts` cubre los formatos, los valores escritos, el orden y el autocompletado.

## E/S en vivo

Durante una simulación nativa, la pestaña **Observación** se abre sola y empieza con **E/S en vivo**, el panel del programa en ejecución. Lee el mapa de E/S del programa cargado, así que lista cada entrada y cada salida con su propio nombre. Las entradas son cada variable asociada a la imagen de entrada (`AT %IX0.3`, `AT %IW2`) y cada `VAR_INPUT` de un programa; las salidas son cada variable asociada a la imagen de salida (`AT %QX0.5`). Cada fila tiene su tipo, su dirección y su valor en vivo, con el mismo vocabulario que la tabla de observación: TRUE, FALSE y un valor que no se ha leído son cada uno un glifo y una palabra, y un valor forzado dice que está forzado.

Una entrada se opera con el control que corresponde a su tipo:

- Un `BOOL` tiene un interruptor (**Poner TRUE** y **Poner FALSE**) que cambia solo su propio bit, y un pulsador (**Mantener**) que lo deja en TRUE mientras se pulsa, con el ratón o con Espacio o Enter.
- Un entero de hasta 16 bits tiene un control deslizante sobre el rango de su tipo.
- Cada otro tipo numérico tiene una casilla numérica con **Aplicar**.
- Un valor que no cabe en el tipo se rechaza con un mensaje antes de escribir nada.

Un cambio llega al programa en un límite de ciclo, nunca dentro de uno: el runtime pone la escritura en cola y la aplica cuando empieza el ciclo siguiente. La fila dice **Pendiente hasta el próximo ciclo** desde que usted actúa hasta que el runtime tiene el valor, y luego **Aplicado** un momento. Cuando el runtime no puede aplicar un cambio (la simulación está detenida, en pausa o en falla, o el simulador no informa la capacidad), los controles se deshabilitan y el panel dice por qué. Un programa en pausa se edita desde la tabla de observación, cuya escritura se toma al instante. **Forzar** mantiene una entrada en su valor actual, y **Aplicar** cambia entonces el valor forzado, en los tipos de hasta 32 bits; liberar el forzado devuelve la entrada.

Ni el agente ni el servidor MCP pueden operar el panel de E/S en vivo. En hardware, las entradas se fuerzan desde la tabla de observación.

Nivel de evidencia: host, simulación POSIX nativa, no hardware. `packages/zplc-ide/src/runtime/declaredInputs.test.ts` y `packages/zplc-ide/src/components/Faceplate.test.tsx` cubren las listas, la codificación de cada tipo numérico y lo que dice el panel, `test_native_runtime_session.c` demuestra que una escritura espera al inicio del ciclo siguiente, y el recorrido 50 de `bun run test:journeys` opera un interruptor, un pulsador y un control deslizante en la aplicación real.

## Plantas en vivo

El documento de la planta muestra la **Planta en vivo**: el motor, la cinta transportadora, el tanque o el cruce peatonal de una lección, funcionando en lazo cerrado con el programa simulado. Una planta se dibuja como un esquema bidimensional. Lee las salidas del programa y maneja los sensores que el programa lee como entradas, una vez por ciclo: la planta avanza con el contador de ciclos y nunca con un reloj, así que sigue al programa y no a la frecuencia de refresco de la ventana.

Una planta se asocia al programa mediante una asignación explícita, un archivo de datos `plant-map.json` que cada lección que nombra una planta incluye junto a su proyecto inicial. Ninguna señal se encuentra adivinando el nombre de una variable. El panel de E/S en vivo está bajo la planta, así que usted opera una entrada y ve reaccionar a la planta.

Una asignación en el esquema 2 tipa cada señal: `{"schemaVersion": 2, "target": {"plant": "motor-v1"}, "signals": {"command": {"direction": "command", "type": "BOOL", "point": "Motor.Cmd"}}}`. El `target` nombra una planta de la 2.0 o una escena (`{"scene": "<id>"}`). Una señal tiene una `direction` (`command`: del programa a la planta; `sensor`: de la planta al programa), un `type` (`BOOL`, `INT` para el entero de 16 bits, o `REAL`) y el `point` del programa (`Programa.Nombre`). Una señal `INT` o `REAL` tiene además un `range` con su escalado, con la misma forma que los canales analógicos de la descripción de una placa: `raw_min`, `raw_max` (la variable del programa), `eng_min`, `eng_max` y `unit` (el valor de la planta). Una señal `BOOL` no tiene rango. La asociación comprueba cada señal contra el mapa de E/S del programa: un punto que el programa no declara, o una señal `BOOL` sobre una variable numérica (o al revés), se informa con un mensaje ubicado. Las asignaciones del esquema 1 (`reads` y `drives`) se siguen cargando sin cambios y se leen como señales `BOOL`. Una asignación cuyo destino es una escena (`{"scene": "<name>"}`) se comprueba contra las señales que esa escena declara mientras el mapa de la planta está abierto en el editor: una señal que la escena no tiene, una señal sin punto del programa, una discrepancia de tipo o una escala que falta se listan en la pestaña **Problemas** bajo **Planta**, y al activarla se abre la fila de su señal.

La planta no tiene controles de ejecución propios: **Ejecutar** y **Pausar** de la barra de comandos manejan juntos el programa y la planta. **Reiniciar la planta** y las acciones de falla son botones, de modo que el teclado llega a todos. Las acciones de falla son: bloquear el motor; atascar la cinta y hacer que la pieza siguiente sea metálica; hacer fallar la bomba; una persona peatona pulsa el botón y bloquear el cruce. Cada lámpara del dibujo es un glifo y una palabra, nunca solo un color, y nada brilla ni pulsa. El equivalente en texto del estado es el nombre accesible del dibujo y se anuncia cuando cambia la situación, no en cada ciclo.

La planta es determinista: usa aritmética entera en milésimas con un paso fijo, y ningún reloj, número aleatorio ni coma flotante, así que el mismo programa y el mismo guion de entradas dan la misma traza en todas las plataformas. La planta en vivo es el mismo modelo que ejecuta el evaluador de escenarios (el motor está a velocidad desde 1000 milésimas, el tanque empieza en 200, la cinta se atasca sola cuando una pieza llega a la transferencia y toda pieza en el clasificador se lee como metálica), así que un programa que funciona en el panel en vivo pasa su verificación; las acciones de falla son la única adición y no cambian nada hasta que usted pulsa una. La ejecución registrada de un escenario sigue estando en **Repetición de una ejecución registrada**, que dice que es una repetición de una ejecución registrada del host POSIX nativo.

Nivel de evidencia: host, simulación POSIX nativa, no hardware. `packages/zplc-ide/src/plants/plantEngine.test.ts` cubre cada planta y las trazas de referencia, y el recorrido 51 de `bun run test:journeys` ejecuta la lección del motor en la aplicación real solo con el teclado. Las trazas de referencia son las mismas en Linux, macOS (arm64) y Windows (x64) (pruebas del IDE de la ejecución nocturna 51067437015 del 2026-12-22, commit `28f2cc76d`).

## Límite de la depuración

Las observaciones, las trazas, los puntos de parada y los forzados muestran solo lo que el adaptador conectado puede informar. Una traza del host no es evidencia de hardware, y forzar o ejecutar y detener en un sistema físico necesita autoridad humana explícita y un procedimiento de seguridad de la instalación. Las herramientas de IA y MCP no pueden forzar valores ni cambiar ejecutar y detener en un equipo ni en una sesión que maneja una persona; vea [IA y privacidad](./ai-privacy.md).

## Cobertura de enclavamientos declarados

Un proyecto puede declarar pares de salidas que nunca deben estar activas a la vez, en `safety.incompatibleOutputs` de `zplc.json`. La vista **Enclavamientos** de la actividad Pruebas (**Mostrar los enclavamientos**) comprueba que los escenarios guardados afirmen cada par con un `NEVER` exacto, y lista cada par como **Cubierto** o **Falta la cobertura exacta de NEVER**. Necesita un proyecto guardado abierto en la aplicación de escritorio y dice qué hacer cuando no puede ejecutarse. Comprueba los escenarios, no la máquina: no establece seguridad física, tiempo ni certificación. `zplc-cli safety-check` y la herramienta MCP `safety_check` dan la misma respuesta.

Nivel de evidencia: host. `packages/zplc-ide/src/components/InterlockCoverage.test.tsx` renderiza la vista, y el recorrido 33 de `bun run test:journeys` ejecuta la comprobación en la aplicación real.

## Un resultado desde la aplicación, la CLI y las herramientas MCP

Una prueba de escenario da el mismo resultado se ejecute donde se ejecute. La actividad **Pruebas**, `zplc-cli test`, `zplc-cli scenario-run` y las herramientas MCP `tests_run` y `scenario_run` llaman todas a la misma API de herramientas sobre el mismo runtime nativo con el mismo reloj virtual, de modo que una aserción temporal (`AT`, `WITHIN`, `FOR`, `EVENTUALLY`, `ALWAYS`, `NEVER`, `UNTIL`, `RISING`, `FALLING`) se juzga sobre las mismas muestras. El veredicto, el hash del programa compilado y el hash y la longitud de la traza registrada de cada escenario son iguales, y una aserción que falla falla igual desde cada una, con la CLI saliendo con el código 1.

Un escenario con un bloque `scene` se ejecuta del mismo modo, sin vista: el núcleo de la planta lee el `scene.json` y el `plant-map.json` del proyecto, como lo hace el Check de una lección, y nunca inicia el modo de E/S de planta ni toca una placa. Una escena sobre la que el escenario no puede ejecutarse (falta una pieza que nombra, o una señal no está conectada en el mapa) da un diagnóstico en `scene.json` o `plant-map.json` en lugar de un veredicto.

Nivel de evidencia: host. `packages/zplc-ide/src/cli/scenarioParity.test.ts` ejecuta cada proyecto incluido por la API de herramientas, la CLI, el despachador MCP y el presentador, y compara los resultados. No cubre una placa.

## Notificaciones, mensajes y fallas

- **Notificaciones.** El resultado de una compilación, un guardado, una carga, un cambio de conexión y una ejecución de pruebas aparece arriba a la derecha, junto a la fila de pestañas del editor, como una notificación. Cada una dice qué pasó y tiene **Detalles**, que abre el panel con la evidencia: **Salida** para un guardado, una compilación correcta, una carga y una conexión, **Problemas** para una compilación fallida, **Resultados de las pruebas** para una ejecución de pruebas. Una falla dice qué hacer a continuación: una compilación fallida nombra el archivo y la línea y ofrece **Ir al problema**. Una operación larga muestra una barra de progreso, y una compilación y una ejecución de pruebas muestran además **Cancelar**: una compilación cancelada no conserva ningún artefacto, y una ejecución cancelada detiene su runtime nativo. Un éxito desaparece solo tras unos segundos; una falla, una advertencia y una cancelación permanecen hasta que usted las descarta.
- **Salida.** Salida muestra una línea por cada paso que usted pidió: la compilación, la ejecución, un guardado. Los errores, las advertencias y los éxitos se muestran siempre. Las demás líneas se ocultan en este nivel normal, y la pestaña dice cuántas, por ejemplo "12 líneas de detalle ocultas". El interruptor **Salida detallada** lo muestra todo.
- **Problemas.** La vista Problemas lista primero los errores, luego las advertencias y luego la información, y al activar un problema se abre su archivo en su línea y su columna. Un mensaje escrito en **Salida**, o un problema hallado, mientras otra vista está visible pone un contador en la pestaña de esa vista hasta que usted la abre.
- **Estados vacío, de carga y de error.** Un panel sin nada que mostrar dice por qué y ofrece el paso siguiente. Un indicador de carga aparece solo cuando una operación tarda más de 300 ms. Un estado de error nombra lo que salió mal y tiene un botón de recuperación.
- **Una falla se queda en su región.** Si el editor, el panel inferior o la barra de herramientas lanzan una excepción al dibujarse, esa región muestra qué se detuvo y un botón **Reintentar**, y el resto de la ventana sigue funcionando, así que todavía puede guardar. Si la falla está fuera de toda región, la ventana entera muestra el mismo mensaje con **Reintentar** y una forma de cerrar el proyecto.

Nivel de evidencia: host. `packages/zplc-ide/src/store/notifications.test.ts` y `packages/zplc-ide/src/components/ErrorBoundary.test.tsx` cubren los modelos, y los recorridos 20 y 36 de `bun run test:journeys` rompen regiones y compilaciones en la aplicación real y siguen **Detalles** hasta su panel. Una notificación de carga necesita un dispositivo y ningún recorrido la cubre.

## Accesibilidad

ZPLC está construido para que su ruta principal pueda usarse con un teclado y un lector de pantalla. Esto es lo que demuestran las comprobaciones automáticas, y lo que no.

- **Nombres.** Cada campo de un formulario tiene una etiqueta que un lector de pantalla lee con él, y cada botón que solo muestra un icono tiene un nombre. Una regla de integración continua hace fallar la compilación ante un campo o un botón de solo icono sin nombre.
- **Anuncios.** Dos regiones vivas ocultas, una cortés para los resultados y una asertiva para las fallas, anuncian el resultado de una compilación, un guardado, una carga, una ejecución de pruebas, un cambio de conexión y una variable forzada o liberada. Si el programa está en ejecución se lee en la línea de estado.
- **Teclado.** La ruta desde abrir un proyecto hasta una lección de Aprender se puede completar solo con el teclado: abrir, editar, compilar, simular, observar, forzar, la pregunta de carga y la comprobación de la lección. Tab y Mayús+Tab recorren la pantalla en el orden de lectura, y la paleta de comandos llega a todos los comandos. En el editor de código Tab escribe un tabulador; pulse `Ctrl+M` para que Tab saque el foco, y otra vez para volver. Escape cierra un diálogo y devuelve el foco al control que lo abrió.
- **Controles y densidad.** Todos los controles salen de un solo kit de componentes, y una regla de integración continua hace fallar la compilación ante un control nativo ajeno al kit, una descripción emergente nativa, un color suelto o un texto de menos de 11 píxeles. La preferencia **Densidad** cambia el tamaño de los controles, las filas y el espaciado de toda la ventana.
- **Zoom.** `Ctrl` y más, menos y 0 (`Cmd` en macOS) agrandan, reducen y restablecen la página, desde el menú **Ver**.
- **Qué se comprueba.** El contraste se calcula a partir de los colores de los temas claro, oscuro y de alto contraste, y se ejecuta una comprobación en la aplicación real en Bienvenida, los cuatro editores, cada pestaña del panel de resultados, las barras laterales, la configuración, la paleta, la referencia de atajos y la pregunta de carga, en cada tema. Falla ante un texto por debajo de 4,5 a 1 (3 a 1 para texto grande), un control sin nombre, un control que no muestra nada con el foco, un identificador repetido, una pantalla sin región principal y un diálogo sin nombre. Estas comprobaciones son estructurales y calculadas, no una prueba con un lector de pantalla. Comprobar la ruta principal con un lector de pantalla en Windows y en macOS es una tarea manual que se hace antes de la versión general, y su resultado se registra en la lista de verificación de la versión.

El nivel de evidencia de estas comprobaciones es host: una ventana en Linux, no en Windows ni en macOS.

## Aprender {#learn}

Aprender es el curso interactivo dentro de la aplicación. Tiene un **inicio de Aprender**, una página que muestra el curso y se abre sin ningún proyecto abierto y sin red, una vista **Aprender** en la barra lateral principal que muestra el índice del curso, y la guía de la lección en la barra lateral secundaria, que contiene la lección en la que usted trabaja con sus etapas, sus pistas y su botón **Comprobar** ([La guía de la lección](../learn/guide.md)). Cada lección le da un proyecto inicial en el lenguaje de la lección, recorre las etapas Objetivo, Predecir, Editar, Ejecutar, Observar y Reflexionar, y evalúa su programa guardado contra el escenario de referencia de la lección en la simulación nativa, en un proceso propio que **Cancelar** detiene. Su progreso se guarda en un solo archivo del directorio de datos de usuario, y puede exportarlo e importarlo desde el inicio de Aprender ([Pasar el progreso de un estudiante a otra computadora](../learn/educators.md#pasar-el-progreso-de-un-estudiante-a-otra-computadora)).

Un resultado en Aprender es evidencia de host de la simulación nativa, no evidencia de hardware, y Aprender nunca inicia una operación física. El curso, sus módulos y sus lecciones se describen en [Aprender](../learn/index.md); para el personal docente, vea [Educadores](../learn/educators.md).

## Las palabras de la interfaz

ZPLC usa una palabra para cada idea, en los dos idiomas, en la barra de comandos, la línea de estado, los avisos y los resultados. Los formatos de archivo conservan sus propios nombres: una prueba se guarda como un archivo de escenario.

| Idea                                      | Inglés            | Español                 | En lugar de                                                    |
| ----------------------------------------- | ----------------- | ----------------------- | -------------------------------------------------------------- |
| Aquello en lo que usted trabaja           | Project           | Proyecto                | espacio de trabajo, espacio de trabajo guardado                |
| Ejecutar en esta computadora              | Simulation        | Simulación              | sesión del simulador, runtime nativo, host, POSIX local        |
| Un controlador físico                     | Board             | Placa                   | hardware, dispositivo, controlador                             |
| Adónde va Ejecutar                        | Target            | Destino                 | modo                                                           |
| Convertir las fuentes en un programa      | Build             | Compilar                | compilación canónica                                           |
| Enviar un programa a una placa            | Deploy            | Cargar                  | subir, desplegar                                               |
| Una comprobación escrita de un programa   | Test              | Prueba                  | escenario, escenario del host, prueba del espacio de trabajo   |
| La comprobación calificada de una lección | Check             | Comprobar               | escenario verificado, evidencia de la lección                  |
| La máquina que un programa gobierna       | Plant             | Planta                  | laboratorio                                                    |
| Un resultado obtenido en simulación       | Simulation result | Resultado en simulación | solo evidencia del host, no es evidencia de hardware ni de HIL |
| Un resultado obtenido en una placa        | Board result      | Resultado en placa      |                                                                |

Los términos de la implementación (POSIX, nativo, host, espacio de trabajo, adaptador, artefacto, bytecode, SHA-256, máquina virtual) van en **Detalles**, en el Inspector, en la Terminal y en la Salida detallada. Una comprobación de CI hace fallar la compilación cuando uno de ellos aparece en el texto de la barra de comandos, la línea de estado, un aviso o el veredicto de una prueba o de la comprobación de una lección, y cuando cualquier superficie que no sea la insignia de un resultado indica su límite.
