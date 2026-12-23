## Llamar a un bloque desde una columna de líneas

Un bloque de función es lógica escrita una sola vez, con memoria propia: tiene entradas, salidas y variables que conservan su valor entre llamadas, y un programa lo usa mediante una **instancia**, una variable cuyo tipo es el bloque. Usted conoció los bloques en texto estructurado, donde una llamada es una sola instrucción. Un programa en lista de instrucciones llama a los mismos bloques, con las mismas reglas, una línea por vez.

El programa declara la instancia en su sección `VAR`, como cualquier otra variable. Después la usan tres líneas:

- `CAL Edge1(In := Door1)` llama a la instancia. Primero va el nombre de la instancia, y las entradas van entre paréntesis, cada una escrita como `Entrada := valor`.
- `LD Edge1.Pulse` carga la salida `Pulse` de la instancia, escrita con el nombre de la instancia, un punto y el nombre de la salida. La llamada no devuelve ningún valor: la salida se lee después, como el valor de una variable.
- `ST Chime` guarda el resultado actual en una variable del programa, como en cualquier programa en IL.

La llamada ejecuta una vez el cuerpo del bloque, y cada instancia conserva sus propias variables. Una salida mantiene el valor de la última llamada, así que un `LD` antes del `CAL` en el mismo ciclo de escaneo lee el valor que dejó el ciclo anterior.

## Ejemplo resuelto

Una tienda tiene dos puertas y un solo timbre. El timbre debe sonar durante un ciclo de escaneo cada vez que se abre una puerta, y no mientras permanece abierta. El proyecto declara un bloque `Rise`, cuya salida `Pulse` es TRUE durante un ciclo de escaneo cuando `In` sube, y el programa llama a una instancia por puerta y une sus salidas con OR.

```st
FUNCTION_BLOCK Rise
VAR_INPUT In : BOOL; END_VAR
VAR_OUTPUT Pulse : BOOL; END_VAR
VAR Last : BOOL; END_VAR
Pulse := In AND NOT Last;
Last := In;
END_FUNCTION_BLOCK
```

```il
PROGRAM Doors
VAR_INPUT
    Door1 AT %I0.0 : BOOL;
    Door2 AT %I0.1 : BOOL;
END_VAR
VAR_OUTPUT
    Chime AT %Q0.0 : BOOL;
END_VAR
VAR
    Edge1 : Rise;
    Edge2 : Rise;
END_VAR

        CAL   Edge1(In := Door1)
        CAL   Edge2(In := Door2)
        LD    Edge1.Pulse
        OR    Edge2.Pulse
        ST    Chime
END_PROGRAM
```

Dos líneas llaman a las dos instancias, y las tres siguientes calculan el timbre: cargan el primer pulso, unen el segundo con OR y guardan el resultado.

ZPLC ejecutó este programa con un escenario. `Door1` se abrió a los {{t:10}} ms y `Chime` estuvo en ON durante un ciclo de escaneo. `Door2` se abrió a los {{t:30}} ms, con `Door1` todavía abierta, y `Chime` volvió a estar en ON durante un ciclo de escaneo, porque `Edge2` tenía su propio `Last`. Las dos puertas se cerraron, a los {{t:50}} ms y a los {{t:70}} ms, sin sonido. `Door1` se abrió otra vez a los {{t:90}} ms y `Chime` estuvo en ON durante un ciclo de escaneo.

```timing
span: 110
signals:
  - { name: Door1, edges: [10, 50, 90] }
  - { name: Door2, edges: [30, 70] }
  - { name: Chime, edges: [10, 20, 30, 40, 90, 100] }
caption: El timbre está en ON durante un ciclo de escaneo en cada apertura, con dos instancias de un mismo bloque
```

## Errores comunes

- Leer la salida antes de la llamada. Con las líneas `LD` y `OR` colocadas antes de las dos líneas `CAL`, `Chime` sonó un ciclo de escaneo tarde: a los {{t:20}}, {{t:40}} y {{t:100}} ms en lugar de a los {{t:10}}, {{t:30}} y {{t:90}} ms.
- No llamar a la instancia. Una instancia declarada que ningún `CAL` ejecuta no hace nada. En una ejecución sin las dos líneas `CAL`, `Chime` nunca pasó a ON.
- Escribir mal el nombre de una entrada. Con `Inn` en lugar de `In`, ZPLC rechazó el programa e informó `'Inn' is not a parameter of 'Rise' (instance 'Edge1')`.

## Compruébelo usted

```quiz
question: ¿Qué hace la línea LD Edge1.Pulse?
options:
  - { text: 'Carga la salida Pulse de la instancia Edge1 en el resultado actual', correct: true, feedback: 'Sí. La salida se lee después de la llamada, como el valor de una variable.' }
  - { text: 'Llama a la instancia Edge1 y carga lo que devuelve', feedback: 'LD no llama a nada. Solo CAL ejecuta la instancia, y no devuelve nada: la salida se lee después.' }
  - { text: 'Guarda el resultado actual en Edge1.Pulse', feedback: 'Eso sería ST. LD lee un valor; nunca lo escribe.' }
```

```quiz
question: En la tienda, Door1 está abierta cuando se abre Door2. ¿Suena el timbre?
options:
  - { text: 'Sí, durante un ciclo de escaneo', correct: true, feedback: 'Sí. En la ejecución Door2 se abrió a los 30 ms con Door1 todavía abierta y el timbre sonó, porque cada instancia recuerda solo su propia puerta.' }
  - { text: 'No, porque el timbre ya está en ON', feedback: 'El timbre estaba en OFF a los 30 ms: su pulso por Door1 había durado un solo ciclo de escaneo, de los 10 ms a los 20 ms.' }
  - { text: 'No, porque las dos instancias comparten un solo Last', feedback: 'Cada instancia tiene su propio Last. Por eso Door2 dio su propio pulso.' }
```

## Qué hará en la práctica

Una estación de bombeo tiene dos bombas. El proyecto inicial ya llama a una instancia de un bloque llamado `Latch` para la bomba A y copia su salida a `RunA`, y declara una segunda instancia, `PumpB`, pero la bomba B nunca funciona. Usted hará que la bomba B siga sus propios pulsadores de arranque y de parada y muestre su estado en `RunB`, y después pulsará {{ui:learn.check}}. El escenario dura {{t:110}} ms.
