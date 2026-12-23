---
title: "MQTT: publicar un mensaje y recibirlo"
sidebar_label: "mqtt-publish-subscribe"
description: "La lección mqtt-publish-subscribe: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# MQTT: publicar un mensaje y recibirlo

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/mqtt-publish-subscribe. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Conéctese al broker de la simulación, suscríbase a un tema, publique un mensaje en él y conserve constancia del mensaje, que llega de vuelta durante un solo ciclo.

En Windows puede leer esta lección y escribir su programa, pero no comprobarlo: el simulador de ese sistema no tiene los bloques Modbus ni MQTT ([límite conocido](../../getting-started/install.md#límite-conocido-en-windows-comunicación-del-simulador)).

## Datos

- Módulo: [10](../modules/module-10.md)
- Nivel: Avanzado
- Tiempo estimado: 25 minutos
- Lenguajes: ST
- Modalidades: Simulación
- Página de lectura: sí
- Planta: ninguna
- Requisitos previos: [modbus-register-round-trip](./modbus-register-round-trip.md)

## Objetivos

- Distinga un bloque de servicio (MQTT_CONNECT, MQTT_SUBSCRIBE), que informa su estado en cada ciclo, de un bloque de solicitud (MQTT_PUBLISH), que envía una vez por cada flanco ascendente de EN.
- Publique solo cuando la suscripción ya esté activa, porque un mensaje enviado antes no se le entrega.
- Conserve un mensaje que VALID indica durante un solo ciclo, y compare su PAYLOAD.
- Indique qué muestra un broker de loopback y qué no muestra.

## Etapas

1. **Objetivo**
2. **Prediga**
3. **Edite**
4. **Ejecute**
5. **Observe**
6. **Reflexione**

## Qué cubre la evidencia

El broker MQTT de esta lección es un doble de loopback que ZPLC inicia dentro de la sesión de simulación, en este equipo. El escenario muestra cómo se comportan los bloques y su protocolo de intercambio frente a ese doble; no muestra que un broker, un servicio en la nube o un dispositivo reales acepten la misma sesión, los mismos temas o la misma calidad de servicio, y no dice nada sobre los tiempos de una red.

## En una placa

La lección se comunica con el broker MQTT que ZPLC inicia en este equipo. La Raspberry Pi Pico no tiene interfaz de red, y la ESP32-S3 necesitaría credenciales de Wi-Fi y la dirección de un broker en su firmware, que el firmware del curso no configura. Complétela en Simulación: su calificación es la misma cada vez y no necesita broker ni red.

{/* <<< END GENERATED: learn/lessons/mqtt-publish-subscribe <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
