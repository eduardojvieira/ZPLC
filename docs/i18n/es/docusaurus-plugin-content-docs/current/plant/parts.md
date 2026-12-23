---
title: "Referencia de piezas de la planta"
sidebar_label: "Todas las piezas"
description: "Cada pieza del catálogo de la planta, por familia, con un enlace a sus ajustes, señales y acciones de falla."
tags: [reference, generated]
---

import Link from '@docusaurus/Link';

export const Section = (props) => <Link {...props} style={{ scrollMarginTop: '6rem' }} />;

# Referencia de piezas de la planta

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts. Do not edit. >>> */}

Cada pieza del catálogo de la planta, por familia. Elija una pieza para leer sus ajustes, señales y acciones de falla en la página de su familia.

## Elementos {#piezas}

| Pieza | Identificador | En pocas palabras |
| --- | --- | --- |
| <Section id="caja" to="/docs/plant/parts/items#caja">Caja</Section> | `box` | Una caja de 0,4 por 0,3 m con altura y masa a elegir, y un código opcional de 1 a 9 (0 significa ninguno). |
| <Section id="pieza" to="/docs/plant/parts/items#pieza">Pieza</Section> | `workpiece` | Un bloque de 0,2 por 0,2 m y 0,1 m de alto, rojo o azul, de plástico o metal, con un código opcional de 1 a 9 (0 significa ninguno) y una masa a elegir. |
| <Section id="tarima" to="/docs/plant/parts/items#tarima">Tarima</Section> | `pallet` | Una tarima de 1,2 por 0,8 m, de 0,144 m de alto y 25 kg. |
| <Section id="cajón" to="/docs/plant/parts/items#cajón">Cajón</Section> | `crate` | Un cajón abierto y apilable de 0,8 por 0,6 m y 0,25 m de alto, de 4 kg: un piso y cuatro paredes de 0,02 m en un solo cuerpo rígido. |
| <Section id="tapa" to="/docs/plant/parts/items#tapa">Tapa</Section> | `lid` | Una tapa de 0,4 por 0,3 m, de 0,04 m de alto y con masa a elegir. |
| <Section id="base" to="/docs/plant/parts/items#base">Base</Section> | `base` | Una base de 0,4 por 0,3 m, de 0,15 m de alto y con masa a elegir. |

## Fuentes

| Pieza | Identificador | En pocas palabras |
| --- | --- | --- |
| <Section id="emisor-de-piezas" to="/docs/plant/parts/sources#emisor-de-piezas">Emisor de piezas</Section> | `emitter` | Emite una pieza en cada flanco ascendente de su señal, y por sí solo cada intervalMs cuando es mayor que cero (modo aleatorio, con semilla). |
| <Section id="retirador-de-piezas" to="/docs/plant/parts/sources#retirador-de-piezas">Retirador de piezas</Section> | `remover` | Un volumen que retira cada pieza cuyo centro entra en él y las cuenta como entregadas. |

## Transportadores

| Pieza | Identificador | En pocas palabras |
| --- | --- | --- |
| <Section id="cinta-transportadora" to="/docs/plant/parts/conveyors#cinta-transportadora">Cinta transportadora</Section> | `belt` | Lleva los elementos en línea recta. |
| <Section id="transportador-de-rodillos" to="/docs/plant/parts/conveyors#transportador-de-rodillos">Transportador de rodillos</Section> | `roller` | Lleva los elementos en línea recta, como una cinta; los rodillos solo se dibujan. |
| <Section id="transportador-curvo" to="/docs/plant/parts/conveyors#transportador-curvo">Transportador curvo</Section> | `curved` | Un transportador de cuarto de vuelta con el radio de línea central indicado. |
| <Section id="transferencia-de-cadenas" to="/docs/plant/parts/conveyors#transferencia-de-cadenas">Transferencia de cadenas</Section> | `chain-transfer` | Lleva los elementos por una línea de cintas y, subida, los mueve hacia cualquiera de los lados. |
| <Section id="mesa-giratoria" to="/docs/plant/parts/conveyors#mesa-giratoria">Mesa giratoria</Section> | `turntable` | Gira un elemento a la izquierda, al centro o a la derecha y lo envía. |
| <Section id="elevador" to="/docs/plant/parts/conveyors#elevador">Elevador</Section> | `lift` | Una plataforma con superficie de cinta que se mueve en vertical entre niveles. |

## Flujo

| Pieza | Identificador | En pocas palabras |
| --- | --- | --- |
| <Section id="empujador" to="/docs/plant/parts/flow#empujador">Empujador</Section> | `pusher` | Una placa que empuja piezas hacia un lado. |
| <Section id="brazo-desviador" to="/docs/plant/parts/flow#brazo-desviador">Brazo desviador</Section> | `diverter-arm` | Una placa articulada que desvía hacia la derecha las cajas de una cinta. |
| <Section id="tope-retráctil" to="/docs/plant/parts/flow#tope-retráctil">Tope retráctil</Section> | `stop-blade` | Sube a través de una cinta para retener los elementos que llegan. |
| <Section id="alineador" to="/docs/plant/parts/flow#alineador">Alineador</Section> | `aligner` | Dos guías a los lados de una cinta, en la posición de la pieza (el centro de la superficie de la cinta), de lengthM de largo. |
| <Section id="rampa-de-deslizamiento" to="/docs/plant/parts/flow#rampa-de-deslizamiento">Rampa de deslizamiento</Section> | `chute` | Una placa fija de lengthM por widthM, inclinada tiltDeg (5 a 35) para que las piezas se deslicen a lo largo de +x, desde la entrada in en el extremo alto hasta la salida out en el extremo bajo. |

## Sensores

| Pieza | Identificador | En pocas palabras |
| --- | --- | --- |
| <Section id="sensor-óptico-difuso" to="/docs/plant/parts/sensors#sensor-óptico-difuso">Sensor óptico difuso</Section> | `sensor-diffuse` | Detecta cualquier pieza que entre en su haz. |
| <Section id="sensor-óptico-retrorreflectivo" to="/docs/plant/parts/sensors#sensor-óptico-retrorreflectivo">Sensor óptico retrorreflectivo</Section> | `sensor-retro` | Un haz hasta un reflector a rangeM de distancia; detecta una pieza que corte el haz. |
| <Section id="sensor-inductivo" to="/docs/plant/parts/sensors#sensor-inductivo">Sensor inductivo</Section> | `sensor-inductive` | Detecta solo piezas metálicas; las piezas de plástico, las cajas y las paletas pasan sin ser vistas. |
| <Section id="sensor-capacitivo" to="/docs/plant/parts/sensors#sensor-capacitivo">Sensor capacitivo</Section> | `sensor-capacitive` | Detecta cualquier pieza o paleta, sea metálica o no. |
| <Section id="sensor-de-color" to="/docs/plant/parts/sensors#sensor-de-color">Sensor de color</Section> | `sensor-colour` | Sensor de color con aprendizaje: detect es TRUE con cualquier pieza en su haz y match es TRUE cuando esa pieza tiene el color de target (rojo o azul); una pieza sin color nunca coincide. |
| <Section id="cortina-de-luz" to="/docs/plant/parts/sensors#cortina-de-luz">Cortina de luz</Section> | `light-array` | Mide la altura de los elementos que cruzan su fila de haces. |
| <Section id="báscula" to="/docs/plant/parts/sensors#báscula">Báscula</Section> | `scale` | Una báscula estática: suma las masas de las piezas y palés cuyo centro está dentro de su volumen de pesaje (lengthM a lo largo de la pieza, widthM a lo ancho, heightM hacia arriba). |
| <Section id="sensor-de-visión" to="/docs/plant/parts/sensors#sensor-de-visión">Sensor de visión</Section> | `vision-sensor` | Lee la identidad de la pieza a la vista como un código, no como una imagen. |
| <Section id="final-de-carrera" to="/docs/plant/parts/sensors#final-de-carrera">Final de carrera</Section> | `limit-switch` | Indica que hay un elemento en su palanca, sin detenerlo. |

## Panel

| Pieza | Identificador | En pocas palabras |
| --- | --- | --- |
| <Section id="pulsador" to="/docs/plant/parts/panel#pulsador">Pulsador</Section> | `push-button` | Un pulsador que una persona pulsa en la vista 3D o por guion. |
| <Section id="piloto-luminoso" to="/docs/plant/parts/panel#piloto-luminoso">Piloto luminoso</Section> | `indicator-light` | Una luz que el programa enciende. |
| <Section id="selector" to="/docs/plant/parts/panel#selector">Selector</Section> | `selector-switch` | Un selector rotativo de 2 a 4 posiciones. |
| <Section id="paro-de-emergencia" to="/docs/plant/parts/panel#paro-de-emergencia">Paro de emergencia</Section> | `emergency-stop` | Un botón de seta con enclavamiento. |
| <Section id="potenciómetro" to="/docs/plant/parts/panel#potenciómetro">Potenciómetro</Section> | `potentiometer` | Una perilla que una persona gira entre min y max. |
| <Section id="torre-de-luces" to="/docs/plant/parts/panel#torre-de-luces">Torre de luces</Section> | `stack-light` | Una torre de tres luces que el programa enciende. |
| <Section id="indicador-numérico" to="/docs/plant/parts/panel#indicador-numérico">Indicador numérico</Section> | `numeric-display` | Un indicador que muestra un número que envía el programa, limitado a su rango, con sus decimales y su unidad. |

## Proceso

| Pieza | Identificador | En pocas palabras |
| --- | --- | --- |
| <Section id="tanque" to="/docs/plant/parts/process#tanque">Tanque</Section> | `tank` | Un tanque que se llena por una válvula de entrada y se vacía por gravedad por una válvula de salida. |

## Manipuladores

| Pieza | Identificador | En pocas palabras |
| --- | --- | --- |
| <Section id="manipulador-de-dos-ejes" to="/docs/plant/parts/manipulators#manipulador-de-dos-ejes">Manipulador de dos ejes</Section> | `pick-place` | Un manipulador de dos ejes con pinza de vacío o de mordazas (ajuste gripper). |
| <Section id="pórtico-de-tres-ejes" to="/docs/plant/parts/manipulators#pórtico-de-tres-ejes">Pórtico de tres ejes</Section> | `gantry` | Un manipulador de tres ejes con pinza de vacío o de mordazas (ajuste gripper). |

## Estaciones

| Pieza | Identificador | En pocas palabras |
| --- | --- | --- |
| <Section id="paletizador-de-capas" to="/docs/plant/parts/stations#paletizador-de-capas">Paletizador de capas</Section> | `layer-palletizer` | Una estación que escuadra cajas en una capa, levanta la capa completa con una cabeza de pinza y la coloca sobre una tarima. |
| <Section id="transelevador" to="/docs/plant/parts/stations#transelevador">Transelevador</Section> | `stacker-crane` | Una grúa que guarda cajas en un estante y las saca de nuevo. |
| <Section id="centro-de-mecanizado" to="/docs/plant/parts/stations#centro-de-mecanizado">Centro de mecanizado</Section> | `machining-centre` | Una estación que convierte una pieza en una tapa o en una base. |

{/* <<< END GENERATED: plant/parts <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
