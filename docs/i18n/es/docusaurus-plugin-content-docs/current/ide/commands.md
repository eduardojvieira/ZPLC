---
slug: /ide/commands
id: commands
title: 'Menú de la aplicación, paleta de comandos y atajos'
sidebar_label: 'Menú, paleta y atajos'
description: 'Dónde está cada comando de ZPLC: el menú de la aplicación, la paleta de comandos y los atajos de teclado.'
tags: [ide, user-guide]
---

# Menú de la aplicación, paleta de comandos y atajos

ZPLC mantiene una sola lista de comandos, y cada forma de iniciar un comando la lee: el menú de la aplicación, la paleta de comandos, los atajos de teclado, las indicaciones de las descripciones emergentes y la referencia de atajos. Un comando hace, por tanto, lo mismo se inicie desde donde se inicie.

- **Menú de la aplicación.** Archivo, Edición, Ver, Proyecto, Compilación, En línea, Depuración y Ayuda, igual en Windows, Linux y macOS; macOS agrega el menú de la aplicación y Ventana. El menú está en el idioma de la preferencia **Idioma**. Una compilación empaquetada no tiene elemento de recarga ni de herramientas de desarrollo. El menú Ver conserva el zoom de la página: Acercar, Alejar y Tamaño real, en `Ctrl` y más, menos y 0 (`Cmd` en macOS).
- **Paleta de comandos.** Pulse `Ctrl+Mayús+P` (`Cmd+Mayús+P` en macOS), escriba unas letras, elija con las flechas y pulse Enter. Sin letras lista los comandos. Con letras encuentra ocho tipos de cosas, en grupos y en este orden: **Comandos**, **Archivos**, **Objetos del PLC**, **Puntos de E/S**, **Editores de configuración**, **Lecciones**, **Preferencias** y **Escenas** (el `scene.json` y los `scenes/*.scene.json` de la carpeta del proyecto abierto). Un grupo muestra sus ocho mejores coincidencias y una fila como **Mostrar los 12 de Archivos** para el resto. Todos los comandos están en la paleta, así que cada uno es accesible desde el teclado aunque no tenga atajo. Un comando que no se aplica ahora, como Cargar sin una conexión, se lista como no disponible y no se ejecuta.
- **Referencia de atajos.** Abra **Ayuda** > **Atajos de teclado**, o pulse `Ctrl+K` y luego `Ctrl+S`, para ver cada comando con su atajo.

| Atajo                          | Comando                                       |
| ------------------------------ | --------------------------------------------- |
| `Ctrl+S`                       | Guardar                                       |
| `Ctrl+B`                       | Compilar el proyecto                          |
| `F5`                           | Ejecutar, o reanudar si está en pausa         |
| `Mayús+F5`                     | Detener                                       |
| `F6`                           | Pausar                                        |
| `F10`                          | Avanzar un ciclo                              |
| `F8`                           | Restablecer el runtime                        |
| `Ctrl+Mayús+P`                 | Paleta de comandos                            |
| `Ctrl+,`                       | Abrir las preferencias                        |
| `Ctrl+Mayús+T`                 | Ejecutar todas las pruebas                    |
| `Ctrl+Alt+C`                   | Ir a la barra de comandos y volver            |
| `Ctrl+Mayús+E`                 | Mostrar el navegador del proyecto             |
| `Ctrl+Mayús+F`                 | Buscar en el proyecto                         |
| `Ctrl+Alt+B`                   | Mostrar u ocultar la barra lateral principal  |
| `Ctrl+Alt+I`                   | Mostrar u ocultar la barra lateral secundaria |
| `Ctrl+Alt+J`                   | Mostrar u ocultar el panel de resultados      |
| `F12`                          | Ir a la definición                            |
| `Mayús+F12`                    | Buscar todas las referencias                  |
| `Alt+Izquierda`, `Alt+Derecha` | Ir atrás, Ir adelante                         |
| `Ctrl+K`, luego `Ctrl+S`       | Atajos de teclado                             |

`Cmd` reemplaza a `Ctrl` en macOS. En macOS, Ir atrás e Ir adelante son `Ctrl+-` y `Ctrl+Mayús+-` (con la tecla Control misma), porque `Opción+Izquierda` y `Opción+Derecha` mueven el cursor por palabras en el texto. Los atajos que actúan sobre un programa (`F5`, `F6`, `F10`, `F8`, `Mayús+F5`) dejan a un campo de texto sus propias teclas. `Ctrl+S` también funciona en un campo: primero aplica lo que usted escribió en él, como al salir del campo, luego guarda el documento activo, y el foco queda en el campo. Un valor que el campo no acepta queda en él y no se guarda nada: ZPLC indica qué campo lo rechazó. Con un editor de configuración o **Configuración del proyecto** activos, Guardar guarda esa configuración (`zplc.json` o el mapa de la planta), no el programa que está detrás.

**Comandos que actúan sobre un dispositivo.** Conectar, Desconectar, Cargar, Ejecutar, Pausar, Detener, Avanzar y Restablecer ejecutan la misma acción que el botón de la barra de herramientas del mismo nombre, con las mismas comprobaciones y la misma confirmación: Cargar sigue preguntando antes de enviar un programa. Son controles para la persona que está ante el teclado. Las herramientas MCP y el proveedor de IA opcional no tienen acceso a ellos, y no pueden grabar firmware, cargar, forzar, ejecutar ni detener nada en un equipo ni en una sesión que maneja una persona.

Nivel de evidencia: host. `packages/zplc-ide/src/commands/commands.test.ts` y `packages/zplc-ide/electron/appMenu.test.ts` comprueban que ningún par de comandos comparte un atajo, que cada elemento de menú y cada entrada de la paleta es un comando registrado, que cada comando tiene un título en ambos idiomas, y la forma del menú en Windows, Linux y macOS con un sustituto de la plataforma. El menú nativo no se ha ejecutado en Windows ni en macOS.
