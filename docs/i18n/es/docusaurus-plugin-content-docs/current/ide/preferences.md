---
slug: /ide/preferences
id: preferences
title: 'Preferencias e idioma'
sidebar_label: 'Preferencias e idioma'
description: 'Los ajustes de ZPLC que son de usted: tema, tamaño del texto, densidad, idioma, autoguardado y aviso de versiones.'
tags: [ide, user-guide]
---

# Preferencias e idioma

Qué puede ajustar usted en ZPLC, qué valor tiene cada preferencia si no cambia nada y cómo elige ZPLC su idioma.

## Preferencias

Las preferencias son suyas, no de un proyecto: se aplican a todos los proyectos y se guardan para su cuenta de usuario. **Preferencias** es un documento propio, que se abre con o sin un proyecto: **Preferencias** en la pantalla de bienvenida, **Abrir las preferencias** en el menú Archivo (`Ctrl+,`, `Cmd+,` en macOS), o el nombre de una preferencia en la paleta de comandos, que abre el documento en ese ajuste. Contiene el único control del tema de ZPLC, el interruptor **Salida detallada** de la pestaña Salida, la preferencia **Antes de ejecutar y compilar** (**Guardar el proyecto primero** o **Preguntar antes de guardar**) y, bajo **Asistente**, el proveedor del asistente de IA opcional, con un botón **Probar la conexión** y ejemplos de direcciones, y bajo **Conectar un agente de IA (MCP)**, la conexión de Claude Code, Cursor o VS Code (también en la paleta de comandos como **Conectar un agente de IA (MCP)**). Los campos del proyecto están en **Configuración del proyecto**; con un proyecto abierto, un botón al principio de Preferencias los abre.

| Preferencia                                     | Opciones                                                       | Por defecto                                                                                             |
| ----------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Tema                                            | Sistema, Claro, Oscuro, Alto contraste                         | Sistema                                                                                                 |
| Tamaño de fuente del editor                     | 10 a 32 px                                                     | 14 px                                                                                                   |
| Tamaño de tabulación                            | 2, 3, 4 u 8 espacios                                           | 4; la sangría propia de un archivo no la reemplaza                                                      |
| Densidad                                        | Cómoda, Compacta                                               | Cómoda; la compacta escala el espaciado de toda la ventana                                              |
| Idioma                                          | Automático, English, Español                                   | Automático: sigue el idioma del sistema operativo (vea [Idioma de la interfaz](#idioma-de-la-interfaz)) |
| Autoguardado                                    | Desactivado, o después de 5, 15, 30 o 60 segundos sin escribir | Desactivado                                                                                             |
| Antes de ejecutar y compilar                    | Guardar el proyecto primero, Preguntar antes de guardar        | Guardar el proyecto primero                                                                             |
| Calidad de la planta 3D                         | Automática, Baja, Media, Alta                                  | Automática                                                                                              |
| Mostrar el minimapa en el editor de código      | Activado o desactivado                                         | Desactivado                                                                                             |
| Salida detallada                                | Activada o desactivada                                         | Desactivada                                                                                             |
| Buscar una versión más reciente al iniciar ZPLC | Activado o desactivado, y un botón **Buscar ahora**            | Desactivado                                                                                             |

El autoguardado escribe lo mismo que **Guardar todo** (los archivos modificados, las escenas, sus mapas de la planta y la configuración del proyecto), sin una línea en Salida por cada guardado. Un archivo que no se puede escribir sigue modificado y se informa. El autoguardado espera mientras ZPLC le pregunta por un archivo que cambió fuera, y le deja a usted la configuración que todavía no es válida y la de un proyecto cuya migración no ha aplicado. Junto con las copias de recuperación, un cierre inesperado cuesta como máximo lo escrito en los últimos segundos.

Cuando usted edita una planta incluida en ZPLC, o construye una desde el suelo vacío, el autoguardado crea sus archivos en la carpeta `scenes` de su proyecto, igual que **Guardar todo**: `scenes/<nombre>.scene.json` y, cuando hay algo enlazado, `scenes/<nombre>.plant-map.json`. Nunca toma el nombre de una escena que usted ya tiene: la nueva recibe un número, como `Belt to sensor 2`. Todo lo que usted cambia en una edición va a esa única escena, también lo que guarda después de **Terminar de editar**. Cuando está guardada y la edición se cerró, el documento de la planta sigue con su escena, elegida en la lista con su nombre, y la próxima edición escribe en ella. Un aviso lo dice, y la lista agrega "(su proyecto)" a una escena suya que tiene el nombre de una planta incluida. Si la planta está corriendo, eso ocurre cuando usted la detiene. La planta incluida queda en la lista como estaba: elíjala y pulse **Editar escena** para empezar otra escena suya.

La búsqueda de actualizaciones consulta las versiones de GitHub de este proyecto para obtener la última versión publicada e indica si es más reciente que la compilación en ejecución. No envía nada sobre usted, no descarga nada y no instala nada; la respuesta es una versión y un enlace. No se ejecuta nunca hasta que usted la activa o pulsa **Buscar ahora**.

Nivel de evidencia: host. `packages/zplc-ide/src/utils/appSettings.test.ts`, `packages/zplc-ide/src/store/autosave.test.ts` y `packages/zplc-ide/electron/updateCheck.test.ts` cubren los ajustes, el autoguardado y la búsqueda de actualizaciones, y el recorrido 21 de `bun run test:journeys` los cambia en la aplicación real y la reinicia.

## Idioma de la interfaz

La preferencia **Idioma** elige el idioma de ZPLC: **Automático**, **English** o **Español**. Automático, el valor por defecto, sigue el idioma del sistema operativo (`es`, `es-AR` y `es-MX` dan español; cualquier otro idioma da inglés). La elección se aplica al instante, sin reiniciar, y fija también el idioma de las lecciones de Aprender. El texto en español es español latinoamericano neutro con formas impersonales o de "usted", como en un manual industrial.

El idioma y el tema se guardan además en un archivo pequeño del directorio privado de datos de usuario de ZPLC, de modo que el siguiente arranque ya tiene el idioma del menú y el color de ventana correctos. Un archivo ausente o dañado vuelve al inglés y al tema del sistema.

Nivel de evidencia: host. `packages/zplc-ide/src/i18n/i18n.test.tsx` y `packages/zplc-ide/electron/shellPreferences.test.ts` cubren los catálogos, el ajuste y las preferencias guardadas.
