---
slug: /ide/unsaved-work
id: unsaved-work
title: 'Trabajo sin guardar y recuperación'
sidebar_label: 'Trabajo sin guardar y recuperación'
description: 'Qué pasa con el trabajo sin guardar cuando usted cierra ZPLC o la aplicación se detiene, y dónde quedan las copias.'
tags: [ide, user-guide]
---

# Trabajo sin guardar y recuperación

Qué pasa con el trabajo que usted no ha guardado: al cerrar, cuando ZPLC se interrumpe o falla, y dónde quedan las copias.

## Cerrar con cambios sin guardar

ZPLC nunca descarta un archivo modificado sin preguntar. Cerrar una pestaña modificada, cerrar el proyecto, cerrar la ventana y salir de la aplicación preguntan cada uno si guardar, descartar o cancelar; **Cancelar** y Escape lo dejan todo como estaba, y un guardado que falla mantiene el archivo abierto y modificado. Una pestaña y el proyecto hacen la misma pregunta, **Cambios sin guardar antes de cerrar**, con **Cancelar**, **Descartar y cerrar** y **Guardar y cerrar** para una pestaña o **Guardar todo y cerrar** para el proyecto. Los atajos de recarga (`Ctrl+R`, `Ctrl+Mayús+R`, `Cmd+R`) no existen en una compilación empaquetada.

## Recuperar trabajo sin guardar

ZPLC guarda una copia de todo lo que usted no ha guardado en su directorio privado de datos de usuario: los archivos de texto modificados, las escenas que editó (`scene.json` y las de `scenes`), los enlaces de sus mapas de la planta y la configuración del proyecto (`zplc.json`). La copia se hace un segundo después de su último cambio, y como mínimo cada pocos segundos mientras usted sigue. Guardar un archivo, descartarlo, o cerrar el proyecto o la ventana y responder **Guardar** o **Descartar** elimina la copia, de modo que una salida normal no deja nada.

Si ZPLC se cerró de golpe o falló, abra el proyecto otra vez. Un diálogo **Recuperar cambios sin guardar** lista cada archivo que tenía cambios, con la hora en que se guardó la copia. **Restaurar**, que tiene el foco cuando se abre el diálogo, devuelve los cambios, todavía sin guardar: el texto a su editor, una escena y sus enlaces al documento de la planta y al mapa de la planta, y la configuración a **Configuración del proyecto**. **Descartar** elimina la copia. Cerrar el diálogo no decide nada, y las copias se vuelven a ofrecer la próxima vez. Una copia igual al archivo en disco se elimina sin preguntar, y también la de un archivo de texto que ya no existe; una escena que nunca se guardó sí se ofrece.

Si un archivo cambió en el disco después de hacerse su copia, por ejemplo porque usted actualizó el proyecto con git antes de abrirlo otra vez, **Restaurar** devuelve su versión y pregunta enseguida cuál de las dos conservar. Nada se guarda sobre la versión del disco antes de que usted responda.

Si solo falla la página que está dentro de la ventana, ZPLC pregunta si quiere recargarla. Después de **Recargar**, abra el proyecto otra vez: el mismo diálogo ofrece las copias.

Límites: un proyecto conserva copias de 256 archivos como máximo y de unos 64 MB de texto. Cuando ZPLC no puede conservar las copias, por ejemplo porque el disco está lleno, un aviso lo dice: guarde entonces su trabajo. Lo que usted hizo en el último segundo antes del cierre inesperado, el historial de deshacer y lo que escribió en un campo o un diálogo y todavía no aplicó no están en las copias.

Hay una copia por archivo. Cuando `zplc.json` tiene cambios sin guardar en su propia pestaña y en **Configuración del proyecto**, la copia guarda los de **Configuración del proyecto**, y un aviso lo dice.

Nivel de evidencia: host. `packages/zplc-ide/electron/recoveryStore.test.ts` cubre el almacén, los mensajes y los tiempos, `packages/zplc-ide/src/store/noLostWork.test.ts` cubre las escenas, los enlaces y la configuración, y dos recorridos de `bun run test:journeys` (19 y R4-14) matan la aplicación real con SIGKILL, la inician de nuevo y restauran un archivo de texto y la configuración del proyecto.

## Dónde guarda ZPLC las sesiones y las copias de recuperación

La lista de proyectos recientes, la sesión de cada proyecto y las copias de recuperación viven en la carpeta de datos de usuario de ZPLC para su cuenta (`%APPDATA%\ZPLC` en Windows), nunca en la carpeta del proyecto. La última etapa abierta en la guía de la lección es un archivo pequeño más allí, con solo el id de la lección y la clave de la etapa; permanece mientras la lección está abierta, aun cuando la guía está oculta o después de cerrar ZPLC, y se elimina al cerrar la lección o al abrir otro proyecto. Importan porque una copia de recuperación guarda el texto de un archivo modificado tal como usted lo escribió, y un archivo del proyecto como `zplc.json` puede contener contraseñas. Cada sistema los protege de los demás usuarios de la computadora a su manera:

| Sistema       | Cómo se protegen los archivos                                                                                                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linux y macOS | ZPLC escribe los archivos con modo `0600` y sus carpetas con modo `0700`: solo su cuenta puede leerlos.                                                                                                           |
| Windows       | Windows no tiene esos modos. Los archivos viven dentro de su perfil de usuario y heredan su lista de acceso, que no da acceso a los demás usuarios que no son administradores. ZPLC no cambia la lista de acceso. |

En ambos, un administrador de la computadora todavía puede leerlos.

Nivel de evidencia: host en Linux; en Windows, el runner de Windows de CI, donde una medición listó solo `SYSTEM`, `Administrators` y la propia cuenta. `packages/zplc-ide/electron/sessionStore.test.ts`, `recentProjects.test.ts` y `recoveryStore.test.ts` comprueban los modos en Linux y macOS; en Windows comprueban que cada archivo está dentro de `USERPROFILE` y que la lista que imprime `icacls` no da derecho de lectura a `Users`, `Everyone` ni `Authenticated Users`. Solo leen la lista.
