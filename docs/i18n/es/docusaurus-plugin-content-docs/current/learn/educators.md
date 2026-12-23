---
slug: /learn/educators
id: educators
title: Docentes
sidebar_label: Docentes
description: 'Lo que Aprender ofrece a un docente: un ajuste de aula que oculta las soluciones de referencia, un comando que verifica el progreso exportado de un estudiante contra los hashes de las lecciones y un esquema imprimible del curso. Sin cuenta y sin servidor.'
tags: [learn, lessons, educators, classroom]
---

# Docentes

Esta página es para un docente que da el curso de Aprender a un grupo. Ofrece tres herramientas: un ajuste que oculta las soluciones de referencia, un comando que revisa el archivo de progreso exportado por un estudiante y un esquema imprimible del curso. También explica cómo un grupo sigue una ruta y cómo el progreso de un estudiante pasa a otra computadora. Todo se ejecuta en su propia computadora. Aprender no necesita cuenta ni servidor, y nada de lo que sigue envía datos de un estudiante a ninguna parte.

## De una instalación limpia a un grupo

El recorrido completo tiene 11 pasos y lleva unos 45 minutos:

1. Descargue ZPLC ([Instalar](../getting-started/install.md#descarga)).
2. Verifique la descarga ([Verificar la descarga](../getting-started/install.md#verificar-la-descarga)).
3. Abra ZPLC y elija **Aprender** en la pantalla de bienvenida.
4. Lea lo que contiene el curso ([Aprender](./index.md#qué-es-el-curso)).
5. Imprima el esquema del curso ([Imprimir el esquema del curso](#imprimir-el-esquema-del-curso)).
6. Elija una ruta para el grupo ([Elegir una ruta para el grupo](#elegir-una-ruta-para-el-grupo)).
7. Active **Aula: ocultar las soluciones de referencia** ([Ocultar las soluciones de referencia](#ocultar-las-soluciones-de-referencia)).
8. Un estudiante trabaja y elige **Exportar progreso**.
9. Revise el archivo del estudiante ([Revisar el archivo de progreso de un estudiante](#revisar-el-archivo-de-progreso-de-un-estudiante)).
10. Importe el archivo en otra computadora ([Pasar el progreso de un estudiante a otra computadora](#pasar-el-progreso-de-un-estudiante-a-otra-computadora)).
11. Vea allí las lecciones del estudiante como **Aprobada**.

El tiempo es la suma de sus partes: unos 5 minutos para la instalación (pasos 1 a 3), 15 para leer el curso, imprimir el esquema y elegir una ruta, 1 para el ajuste de aula, 10 para la primera lección de un estudiante (su propia estimación) y la exportación, 10 para obtener los dos comandos y revisar el archivo, y 4 para pasarlo a otra computadora.

## Obtener los dos comandos

Los dos comandos necesitan [Bun](https://bun.sh) y el código fuente de su versión de ZPLC; la aplicación ZPLC sola no los ejecuta, y no hace falta un entorno de desarrollo:

1. Instale Bun.
2. En la [versión de GitHub](https://github.com/eduardojvieira/ZPLC/releases) que instaló, descargue **Source code (zip)** y descomprímalo.
3. Abra una terminal en la carpeta descomprimida y ejecute allí los comandos que siguen. Leen el índice de lecciones de esa versión, que es el que tiene su ZPLC, y no necesitan nada más instalado.

## Elegir una ruta para el grupo

1. Abra el inicio de Aprender. En **Rutas de aprendizaje** enumera cuatro rutas: _Diagrama de escalera desde cero_, _Texto estructurado desde cero_, _Texto estructurado con plantas simuladas_ y _Diagrama de escalera con plantas simuladas_.
2. Abra una ruta para ver sus lecciones en orden. Las rutas se describen en [Aprender](./index.md#empiece-desde-cero-la-ruta-de-escalera).
3. Diga al grupo qué ruta seguir. Cada estudiante la abre en su propio inicio de Aprender y elige **Continuar la ruta:** seguido del título de su próxima lección. En una ruta, una lección se abre cuando se aprueba la anterior.

ZPLC no fija una ruta para un grupo ni mantiene a un estudiante en ella: la elección es del estudiante, en cada computadora.

## Ocultar las soluciones de referencia

1. Abra el inicio de Aprender.
2. Active **Aula: ocultar las soluciones de referencia**.

Mientras el ajuste está activo, la guía de la lección no ofrece ninguna solución de referencia y dice que el ajuste de aula la oculta. Las pistas anteriores siguen disponibles, pero la última pista de cada lección también se oculta, porque es la que más se acerca a la respuesta y puede darla; la guía, el asistente y la lección que lee un agente de IA por MCP (`zplc://lesson/current`) la omiten. El ajuste pertenece a esa computadora y viene desactivado; se desactiva en el mismo lugar.

## Revisar el archivo de progreso de un estudiante

1. El estudiante abre el inicio de Aprender y elige **Exportar progreso**.
2. El estudiante le entrega el archivo.
3. Usted ejecuta:

```text
bun tools/ci/learn-educator.ts verify progreso-estudiante.json
```

El comando imprime una línea por lección, con la forma `<id de la lección>: <resultado>`, y un detalle entre paréntesis cuando hay un `mismatch`. La última línea dice `ok: no grade record disagrees with the lesson hashes` o `failed: see the lines above`.

| Resultado        | Significado                                                                                                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `verified`       | La lección está aprobada y su registro de calificación se tomó en simulación contra el escenario vigente de la lección: mismo id de escenario, mismo SHA-256 y mismo número de aserciones. |
| `mismatch`       | El registro de calificación se tomó contra otro escenario, otra ruta u otro número de aserciones. El detalle dice cuál.                                                                    |
| `unverified`     | La lección está aprobada sin registro de calificación, como en el progreso migrado de la primera versión.                                                                                  |
| `in-progress`    | La lección se inició y no se aprobó.                                                                                                                                                       |
| `unknown-lesson` | El archivo nombra una lección que esta compilación no tiene. Se conserva y se ignora.                                                                                                      |

### Códigos de salida

| Código | Cuándo                                                                                                                   |
| ------ | ------------------------------------------------------------------------------------------------------------------------ |
| 0      | Ninguna lección es `mismatch`.                                                                                           |
| 1      | Una lección es `mismatch`, el archivo no es un archivo de progreso o no se puede leer.                                   |
| 2      | La línea de comandos es incorrecta: falta el nombre del archivo tras `verify`, o el comando no es `verify` ni `outline`. |

Agregue `--strict` para que una lección `unverified` también falle (código 1).

:::note Lo que demuestra la revisión
Compara los registros de calificación con los hashes de las lecciones. No protege contra un estudiante que edita el archivo a mano: un registro de calificación es evidencia de lo que ZPLC registró en la computadora del estudiante. Cuando el resultado importe, pida al estudiante que pulse **Comprobar** en su presencia.
:::

## Pasar el progreso de un estudiante a otra computadora

1. En la primera computadora, el estudiante abre el inicio de Aprender y elige **Exportar progreso**. ZPLC guarda el archivo `zplc-learn-progress.v2.json`.
2. El archivo se lleva a la otra computadora.
3. Allí, el estudiante abre el inicio de Aprender, elige **Importar progreso** y selecciona el archivo. El inicio dice **Progreso importado y combinado.**

La importación combina, no reemplaza: una lección aprobada en cualquiera de las dos computadoras queda aprobada, las pistas y la solución consultadas en cualquiera de ellas quedan registradas, y el progreso que ya había en esa computadora se conserva. Las lecciones del archivo se muestran entonces como **Aprobada** en el inicio de Aprender y en sus rutas. El ajuste de aula y **Desbloquear todas las lecciones** no están en el archivo; se ajustan en cada computadora.

Un archivo que ZPLC rechaza deja el progreso sin cambios, y el inicio dice por qué:

| El inicio dice                                                                                  | Cuándo                                                          |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| El archivo es más grande de lo que puede ser un archivo de progreso. Su progreso no cambió.     | El archivo es demasiado grande para ser un archivo de progreso. |
| El archivo no es un JSON válido, así que no es un archivo de progreso. Su progreso no cambió.   | El archivo no es JSON.                                          |
| El archivo no es un archivo de progreso del curso. Su progreso no cambió.                       | El archivo es JSON de otro tipo.                                |
| El archivo es de la versión _n_, que esta versión de ZPLC no puede leer. Su progreso no cambió. | El archivo viene de un ZPLC más nuevo.                          |
| El archivo de progreso está dañado y no se importó. Su progreso no cambió.                      | El archivo es de progreso y tiene una entrada dañada.           |
| No se pudo importar ni guardar el progreso.                                                     | El progreso no se pudo escribir en esta computadora.            |

## Imprimir el esquema del curso

Solo con la aplicación ZPLC, abra la página [Esquema del curso](./course-outline.md) de esta documentación en un navegador e imprímala: enumera cada módulo y cada lección en orden con sus lenguajes, rutas, duración y requisitos.

Con los comandos ([Obtener los dos comandos](#obtener-los-dos-comandos)) también puede generar una página propia que agrega los objetivos de cada lección:

```text
bun tools/ci/learn-educator.ts outline --locale es --format html > curso.html
```

El esquema enumera cada módulo y, debajo, cada lección en el orden del curso con su duración, lenguajes, rutas, requisitos y objetivos.

| Opción     | Valores            | Valor predeterminado |
| ---------- | ------------------ | -------------------- |
| `--locale` | `en`, `es`         | `en`                 |
| `--format` | `markdown`, `html` | `markdown`           |

Cualquier otro valor en cualquiera de las dos opciones termina con el código 2. La página HTML es autónoma: tiene estilos de impresión, ningún script y ningún archivo externo, de modo que puede abrirla en un navegador e imprimirla.

## Lo que no existe

No hay lista de clase, ni panel compartido, ni recolección automática del progreso. El progreso de un estudiante queda en su propia carpeta de datos de usuario hasta que lo exporta.

## Evidencia

Nivel de evidencia: host. `tools/ci/learn-educator.test.ts` cubre el verificador y el esquema. El ajuste de aula lo cubren `src/components/LearnHomeView.test.tsx` y el recorrido de Aprender.
