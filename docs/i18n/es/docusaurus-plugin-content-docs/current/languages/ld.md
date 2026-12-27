---
description: Cree peldaños en el editor de escalera de ZPLC, use las cajas de función con EN y ENO y evite los errores más comunes.
tags: [languages, ladder, ld]
---

# Escribir un diagrama de escalera

Esta guía muestra cómo crear un programa en diagrama de escalera en el editor de ZPLC: cómo se arma un peldaño, qué elementos ofrece la paleta, cómo se comportan las cajas de función con EN y ENO y qué errores rechaza la compilación. La lista completa de elementos, con la prueba de cada uno, está en la [referencia generada del diagrama de escalera](../reference/language-ld.md).

Un archivo de escalera es un modelo de peldaños, no texto. La compilación lo valida y lo traduce a texto estructurado, que es una salida de solo lectura; después el compilador lo trata como cualquier otro programa ([Flujo del compilador](../ide/compiler.md)).

## Armar un peldaño

1. Abra un archivo de escalera del proyecto, o cree uno con **Nuevo archivo**. Un proyecto nuevo también puede empezar con un programa en escalera.
2. Declare las variables que usa el peldaño en la tabla encima del diagrama, con su tipo y, para una entrada o salida física, su dirección (`%IX0.0`, `%QX0.0`; vea la [tabla de direcciones](../reference/language-ld.md#direccionamiento-de-es)). [Declarar las variables](#declarar-las-variables) dice cómo; también puede declarar cada una cuando un contacto o una bobina la pide.
3. Elija **Agregar peldaño**. El cursor es un marco azul sobre una celda del peldaño.
4. Ponga un contacto a la izquierda y una bobina a la derecha. Pulse un elemento de la caja de herramientas para insertarlo en el cursor, arrástrelo a la cuadrícula o use las teclas: `C` inserta un contacto, `N` un contacto invertido y `O` una bobina; `Insert` o `I` abre la paleta como una lista de búsqueda.
5. Pulse `F2` sobre un elemento para enlazarlo a una variable declarada, o a una nueva que la lista declara. Un contacto o una bobina soltados desde la caja de herramientas muestran `???` hasta que se enlazan.
6. Para dar a la energía un segundo camino alrededor de un contacto, seleccione el contacto y pulse **Agregar una rama paralela** en el peldaño, la tecla `B` o **Rama** en la caja de herramientas. El camino nuevo queda unido a ambos lados del contacto y el cursor espera en él el elemento siguiente. `Alt+Derecha` ensancha la rama sobre la columna siguiente, y `Mayús+B` la quita con lo que hay en su camino. Use **Subir el peldaño**, **Bajar el peldaño** y **Eliminar el peldaño** para ordenar los peldaños.
7. Compile el proyecto (`Ctrl+B`) y lea la pestaña Problemas. Un problema nombra el peldaño y la celda a los que se refiere, y al activarlo se selecciona ese elemento.

Cada acción también se puede hacer con el teclado; la [referencia de teclado](../reference/visual-editor-keyboard.md) lista las teclas.

## Declarar las variables

Las variables del programa están en un panel encima del diagrama. El botón **Variables** lo abre y lo cierra, y también la tecla `D`; en un programa que no declara nada está abierto.

- **Agregar variable** crea una fila con un nombre para reemplazar. Cada celda se aplica con Enter o al salir de ella, y Escape devuelve el valor anterior. Cada cambio es un paso de deshacer.
- La **sección** es Entrada, Salida o Local. El **tipo** es uno de los elementales, un bloque de función de la biblioteca o un tipo que el proyecto declara.
- La **dirección** sigue a la sección: una Entrada lleva una dirección `%I`, una Salida una `%Q` y una Local una `%M`. Para escribir una salida física, cambie la sección a Salida y después escriba la dirección.
- Solo una Local lleva **valor inicial**; un bloque de función no lleva dirección ni valor inicial.
- La compilación juzga cada cambio antes de que el programa lo tome. Un nombre, un tipo, una dirección o un valor que ella rechazaría no se toma, y el panel dice cuál es y por qué. Una salida en la dirección de una entrada, o una entrada en la dirección de una salida, tampoco se toma. Dos variables que escriben la misma salida, y una dirección de otro tamaño que el tipo, se toman, y el panel lo advierte.
- Un nombre nuevo se cambia también en el diagrama. Los miembros de otros bloques, el texto entre comillas y los comentarios con la misma palabra quedan como están. El mapa de planta, las pruebas y la tabla de observación nombran la variable por su cuenta: cámbiela también allí.
- Al eliminar una variable que el diagrama usa, primero se dice en cuántos lugares. Esos lugares conservan el nombre, y la compilación los rechaza hasta que usted la declare de nuevo o los cambie.

También puede declarar mientras dibuja. Cuando un contacto, una bobina o un operando pide su variable, escriba un nombre nuevo y elija **Declarar _Start_ como BOOL**: el nombre se declara como Local, con el tipo del lugar que lo pide, y se enlaza en el mismo paso de deshacer. Un nombre declarado que empieza con lo que usted escribió queda primero en la lista.

Las variables globales que declaran los archivos de texto estructurado del proyecto están en la misma lista. Un contacto o un operando lee cualquiera de ellas; una bobina o una salida no escribe una `VAR_GLOBAL CONSTANT`. La instancia de un bloque de función es siempre una variable del programa.

Una variable `BYTE`, `WORD`, `DWORD` o `LWORD` admite un valor inicial comprobado frente a su tipo: un entero decimal no negativo, un literal con base 2, 8 o 16 (con separadores `_` opcionales, como `16#FF`), o un literal con el prefijo del mismo tipo (como `BYTE#16#FF` o `LWORD#16#FFFF_FFFF`), dentro del rango del tipo (0 a 255 para `BYTE`, 65535 para `WORD`, 4294967295 para `DWORD` y 18446744073709551615 para `LWORD`). Se rechazan al compilar los valores negativos, los valores por encima del máximo, los literales con el prefijo de otro tipo, las bases no admitidas y los valores no enteros.

## Los elementos de la paleta

| Grupo              | Elementos                                                                                                                                                                                                  |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contactos          | normalmente abierto, normalmente cerrado, flanco ascendente, flanco descendente                                                                                                                            |
| Bobinas            | normal, negada, de activación, de desactivación, flanco ascendente, flanco descendente                                                                                                                     |
| Estructura         | la rama paralela                                                                                                                                                                                           |
| Bloques de función | los temporizadores, contadores, disparadores, biestables y bloques de proceso, Modbus, MQTT y nube de la biblioteca, y los bloques de función que declaran los archivos de texto estructurado del proyecto |
| Funciones          | toda función del compilador (297, las conversiones de tipo incluidas) como caja con EN y ENO, descrita más abajo                                                                                           |

Los bloques de comunicación `COMM_CONNECT`, `COMM_PUBLISH`, `COMM_SUBSCRIBE` y `COMM_MODBUS` no se ofrecen: un archivo de escalera no puede declarar una instancia de ellos. Una función del proyecto no se coloca en un peldaño; llámela desde un diagrama de bloques de función o desde texto estructurado. Los saltos y las etiquetas no se admiten, y la compilación los rechaza con un mensaje.

## Cómo fluye la energía

Lea un peldaño desde el riel izquierdo hacia el derecho. Los contactos en serie son un AND, los contactos en ramas paralelas son un OR, y una bobina toma la energía que llega a su propia posición. Lo que se coloque después de un bloque de función con una salida `Q` (un temporizador, un contador, un detector de flanco, `SR` y `RS`) sigue esa salida. Un bloque sin esa salida, como uno que declara su proyecto, deja pasar la energía que le llega.

## Pines y alimentación de los bloques de función

Un bloque de función colocado en un peldaño recibe la energía del peldaño por su entrada predeterminada (`IN` en `TON`, `TOF` y `TP`; `CLK` en `R_TRIG` y `F_TRIG`; `CU` en `CTU` y `CTUD`; `CD` en `CTD`; `S1` en `SR`; `S` en `RS`; `EN` en los bloques de comunicación) siempre que esa entrada no tenga un valor asignado y ninguna otra entrada tome la energía del peldaño.

En el panel **Propiedades del elemento**, se pueden editar todos los pines de entrada y salida del bloque de función seleccionado (incluidos los bloques de función del proyecto). Lo que escribe queda en el diagrama al momento, así que guardar, compilar y ejecutar lo usan, y **Deshacer** lo quita:

- En cada pin de entrada, puede dejarlo vacío (la entrada predeterminada toma la energía del peldaño), elegir **Energía del peldaño** en una entrada `BOOL` para alimentarla desde el peldaño (el archivo lo guarda como `CONNECTED`), o escribir un literal o una variable declarada. Al vaciar un campo, el valor se elimina. Un temporizador con `PT` vacío funciona con `T#0s`, así que fije el tiempo antes de ejecutarlo.
- En cada pin de salida, puede escribir una variable declarada para guardar esa salida (`Q`, `ET`, `QU`, `QD`, `CV`, etc.).
- Un contacto puede leer cualquier salida `BOOL` de una instancia de bloque de función (como `T1.Q`, `C1.QU`, `C1.QD` o una salida `BOOL` de un bloque del proyecto).

El peldaño siguiente tiene un contacto, una caja de comparación, una caja de suma y una bobina. La compilación lo traduce al texto estructurado de abajo, que esta página completa con declaraciones para que la integración continua pueda ejecutarlo con `Start` activo y `Level` en 110:

```st runnable expect="Lamp=TRUE Sum=113" scans=1 scan_ms=10
PROGRAM Rungs
VAR
    Start : BOOL := TRUE;
    Level : INT := 110;
    Lamp : BOOL;
    Sum : INT;
    _rung1_result : BOOL;
    _rung1_result_2 : BOOL;
END_VAR
_rung1_result := Level > 100;
_rung1_result_2 := Start AND _rung1_result;
IF _rung1_result_2 THEN Sum := Level + 3; END_IF;
Lamp := _rung1_result_2;
END_PROGRAM
```

## Cajas de función con EN y ENO

Una caja de función se coloca en el peldaño como un contacto. Su cable izquierdo es EN, la energía que llega a ella, y su cable derecho es ENO, la energía que sale de ella. Elija la caja en el grupo **Funciones** de la paleta; el número de operandos sigue a la función elegida, y el campo Función del elemento la cambia después.

- La **comparación** (`GT`, `GE`, `EQ`, `NE`, `LE`, `LT`) es una condición en serie. La energía pasa por ella cuando la energía que llega está activa y la comparación se cumple. No tiene salida.
- Las **operaciones matemáticas** (`ADD`, `SUB`, `MUL`, `DIV`, `MOD`), la **copia** (`MOVE`) y la **selección** (`LIMIT`, `MIN`, `MAX`) se ejecutan mientras EN está activo. Escriben el resultado en su variable de salida y dejan pasar la energía. Mientras EN está inactivo no se ejecutan, su salida conserva el valor y ENO está inactivo.
- Cada operando es una variable declarada o un literal que usted escribe. La salida es una variable declarada que no es una entrada.
- La caja no detecta ningún error, por eso ENO nunca informa de uno. Un resultado entero que no cabe en su tipo se desborda y da la vuelta.
- `DIV` y `MOD` con divisor cero ponen la VM en falla: el ciclo termina en falla, la salida no se escribe y la imagen de salidas `%Q` se borra, así que una salida asignada lee 0. Lo mismo vale para `REAL` con `0.0` o `-0.0`. Proteja el divisor con una caja de comparación en serie.

- Para convertir un `REAL`, coloque un bloque de conversión como `REAL_TO_INT`; las conversiones son bloques como cualquier otra función.
- `MUX` admite como máximo ocho entradas, y **Agregar entrada** se desactiva en el límite. `SEL` y `MUX` no seleccionan cadenas: con `STRING` la compilación las rechaza e indica usar un `IF` en texto estructurado.
- En un operando literal `STRING`, una comilla dentro de la cadena se escribe `''`, y no admite saltos de línea.
- Un literal con tipo de 64 bits como `LWORD#16#FF`, `ULINT#1` o `LINT#1` se acepta como `IN` de `SHL`, `SHR`, `ROL` y `ROR`.

Los pines de operandos de los primeros quince bloques son `IN1` e `IN2` para las comparaciones, las operaciones matemáticas, `MIN` y `MAX`; `IN` para `MOVE`; y `MN`, `IN` y `MX` para `LIMIT`.

## Quién puede escribir una variable

| Escritores de una variable                                            | Resultado                                                                                                                              |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Varias cajas de función                                               | Se permite. Cada una escribe mientras su EN está activo, y gana la última en el orden del ciclo.                                       |
| Una bobina                                                            | Se permite.                                                                                                                            |
| Una bobina de activación en un peldaño y una de desactivación en otro | Se permite.                                                                                                                            |
| Dos bobinas normales, o cualquier otro par de bobinas                 | Se rechaza: `Multiple writers target ...`. También una de activación y una de desactivación en el mismo peldaño, y una tercera bobina. |
| Una bobina y una caja de función                                      | Se rechaza, y el mensaje nombra ambas posiciones.                                                                                      |

## Errores comunes

| Error                                                      | Qué ocurre                                                                                                                                                                                                                | Qué hacer                                                                                                     |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Dos bobinas gobiernan la misma salida                      | La compilación lo rechaza con `Multiple writers target ...`.                                                                                                                                                              | Combine las condiciones en un peldaño, o use una bobina de activación y una de desactivación en dos peldaños. |
| Una caja y una bobina escriben una variable                | La compilación lo rechaza y nombra ambos elementos.                                                                                                                                                                       | Dé a la caja su propia variable de salida y léala con un contacto.                                            |
| `DIV` o `MOD` con un divisor que puede ser cero            | La VM entra en falla y las salidas se borran.                                                                                                                                                                             | Ponga en serie, antes de la caja, un `NE` con el divisor y 0.                                                 |
| Una caja con un operando o una salida vacíos               | La compilación informa de la caja por peldaño y celda.                                                                                                                                                                    | Pulse `F2` sobre la caja y enlace cada ranura.                                                                |
| Un contacto o una bobina siguen mostrando `???`            | No están enlazados a una variable.                                                                                                                                                                                        | Pulse `F2` y elija un símbolo declarado.                                                                      |
| Un archivo antiguo tiene un elemento en una fila sin cable | Un aviso sobre el peldaño nombra la celda, y la compilación lo rechaza. ZPLC 2.0.1 pudo ignorar un contacto en ese lugar, aunque lo siguiera una bobina o un bloque. Una bobina o un bloque en ese lugar sí se ejecutaba. | Verifique qué debe hacer el peldaño. Después mueva el elemento a un cable, o elimínelo.                       |
| Un camino de una rama es solo un cable                     | Los contactos de los otros caminos no tienen efecto, y un aviso sobre el peldaño lo dice.                                                                                                                                 | Ponga un elemento en ese cable, o quite la rama.                                                              |
| Un salto o una etiqueta                                    | La compilación lo rechaza con un mensaje.                                                                                                                                                                                 | Use una rama, o mueva la lógica a un programa de texto estructurado.                                          |

## Verla en ejecución

Mientras un programa se ejecuta o está en pausa en la simulación, el cable verde y más grueso es continuo desde el riel izquierdo hasta el primer elemento que no deja pasar la energía, y neutro a partir de ahí; cada camino de una rama muestra su propia energía. Un bloque con una salida `Q` entrega esa salida al cable de su derecha, así que después de un `TOF` o de un contador el cable puede estar activo sin energía a la izquierda del bloque. Los valores se leen después del ciclo, así que un contacto se dibuja con el último valor de su variable. Después de Detener todos los cables son neutros, y también los de un peldaño que usted edita mientras el programa se ejecuta, hasta que compile y ejecute de nuevo. Una caja muestra el valor de cada operando que es una variable, de su salida, y de EN y ENO. Un valor que no se leyó se muestra como no disponible, nunca como FALSE. Vea [Editores de texto y visuales](../ide/editors.md#valores-en-línea-desde-el-mapa-de-depuración) para saber qué muestra cada editor, y [Ejecutar y observar un programa](../ide/run-and-watch.md#pausa-reanudación-paso-y-stop) para pausar y avanzar paso a paso.

Nivel de evidencia: host. `packages/zplc-ide/src/transpiler/ldFunctions.test.ts` comprueba las instrucciones de cada caja, las reglas de escritura y los rechazos, y los casos de conformidad de la referencia ejecutan las cajas en el runtime nativo. No se usó ninguna placa.
