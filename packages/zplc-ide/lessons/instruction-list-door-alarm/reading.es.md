## Una salida que recuerda

Una máquina suele tener que recordar algo cuando su causa ya pasó: una lámpara que sigue encendida cuando el nivel ya se recuperó, una bocina que sigue sonando cuando la puerta ya se cerró. Un programa no tiene un lugar aparte para esa memoria. En lista de instrucciones la memoria es una variable de salida, porque una variable conserva su valor de un ciclo de escaneo al siguiente.

Eso le da a cada línea otra clase de valor para leer. Una línea como `LD Lamp` no lee un sensor: carga el valor que `Lamp` recibió al final del ciclo de escaneo anterior, porque el `ST Lamp` que lo escribe está más abajo en la lista. Un programa que lee su propia salida cerca del principio y la escribe al final empieza cada ciclo de escaneo con el resultado del ciclo anterior.

Ya sabe que cada línea trabaja sobre el resultado actual que dejan las líneas de arriba, y que el orden de las líneas es el orden del trabajo. Las mismas líneas en otro orden pueden describir otra máquina.

## Ejemplo resuelto

Un tanque tiene un interruptor `LowLevel`, TRUE mientras el nivel es demasiado bajo, y una lámpara de aviso `Lamp` que el operador apaga con el pulsador `Ack`. La lámpara debe encenderse cuando el nivel es bajo y seguir encendida cuando el nivel ya se recuperó, hasta que el operador pulse `Ack`. Mientras el nivel siga bajo, la lámpara debe seguir encendida haga lo que haga `Ack`.

```il
PROGRAM Tank
VAR_INPUT
    LowLevel AT %I0.0 : BOOL;
    Ack AT %I0.1 : BOOL;
END_VAR
VAR_OUTPUT
    Lamp AT %Q0.0 : BOOL;
END_VAR

        LD    Lamp
        ANDN  Ack
        OR    LowLevel
        ST    Lamp
END_PROGRAM
```

Léalo desde arriba. `LD Lamp` carga la lámpara como la dejó el ciclo de escaneo anterior. `ANDN Ack` borra ese valor mientras el pulsador está pulsado. `OR LowLevel` vuelve a encender el resultado mientras el nivel es bajo, y `ST Lamp` lo guarda para el ciclo siguiente. La línea OR va después de la línea ANDN, así que el nivel tiene la última palabra.

ZPLC ejecutó este programa con un escenario. `LowLevel` pasó a TRUE a 1 s y `Lamp` pasó a ON en el mismo ciclo de escaneo. `LowLevel` pasó a FALSE a 2 s y `Lamp` siguió en ON, sostenida por su propio valor anterior. `Ack` se pulsó a 3 s y `Lamp` pasó a OFF; siguió en OFF cuando se soltó `Ack` a 4 s. El nivel volvió a ser bajo a 5 s y `Lamp` pasó a ON. `Ack` se pulsó a 6 s con el nivel aún bajo y `Lamp` siguió en ON. El nivel se recuperó a 7 s, con `Ack` todavía pulsado, y `Lamp` pasó a OFF.

```timing
span: 9000
signals:
  - { name: LowLevel, edges: [1000, 2000, 5000, 7000] }
  - { name: Ack, edges: [3000, 4000, 6000, 8000] }
  - { name: Lamp, edges: [1000, 3000, 5000, 7000] }
caption: La lámpara se mantiene cuando el nivel se recupera, hasta que se pulsa Ack
```

## Errores comunes

- No leer nunca la salida. Con `LD LowLevel` y `ST Lamp` como únicas líneas, `Lamp` siguió al nivel: ON a 1 s, OFF a 2 s, ON a 5 s y OFF a 7 s, y `Ack` no tuvo efecto.
- Guardar antes de completar la condición. Con `LD Lamp`, `OR LowLevel`, `ST Lamp` y después `ANDN Ack`, la última línea solo cambió el resultado actual y nada lo guardó. `Lamp` pasó a ON a 1 s y nunca volvió a OFF.
- Usar AND donde hace falta ANDN. Con `AND Ack` en lugar de `ANDN Ack`, el valor anterior pasaba solo mientras el pulsador estaba pulsado, así que `Lamp` pasó a OFF a 2 s, apenas se recuperó el nivel.

## Compruebe lo aprendido

```quiz
question: En el programa del tanque, LowLevel es FALSE, Ack es FALSE y Lamp estaba en ON al final del ciclo de escaneo anterior. ¿Cuánto vale Lamp después de este ciclo de escaneo?
options:
  - { text: 'ON', correct: true, feedback: 'Sí. LD Lamp carga el valor anterior, ANDN Ack lo conserva porque Ack es FALSE y OR LowLevel no agrega nada. En la ejecución, Lamp siguió en ON entre 2 s y 3 s.' }
  - { text: 'OFF, porque LowLevel es FALSE', feedback: 'LowLevel solo enciende la lámpara. Nada en el programa la apaga salvo Ack.' }
  - { text: 'Depende del ciclo de escaneo anterior al último', feedback: 'Solo se lee el valor guardado al final del ciclo de escaneo anterior. Los anteriores ya no existen.' }
```

```quiz
question: En la ejecución, Ack se pulsó a 6 s con el nivel aún bajo. ¿Por qué siguió Lamp en ON?
options:
  - { text: 'La línea OR LowLevel va después de ANDN Ack y vuelve a encender el resultado', correct: true, feedback: 'Sí. ANDN Ack borró el valor sostenido, y la línea siguiente volvió a encender el resultado mientras el nivel era bajo.' }
  - { text: 'Ack no se lee cuando Lamp está en ON', feedback: 'Ack se lee en cada ciclo de escaneo. A 3 s la misma pulsación apagó la lámpara, porque el nivel ya no era bajo.' }
  - { text: 'El programa guarda Lamp antes de leer Ack', feedback: 'La línea ST es la última. Todas las líneas de arriba se ejecutaron antes de guardar el valor.' }
```

## Qué hará en la práctica

Una alarma de puerta tiene una entrada `Armed`, un contacto de puerta `DoorOpen` y un pulsador `Silence`, y maneja una sirena. El proyecto inicial hace que `Siren` siga a la puerta. Usted hará que la sirena suene cuando la alarma esté armada y se abra la puerta, siga sonando cuando la puerta se cierre y se apague al pulsar `Silence`, aunque la puerta siga abierta. Una puerta que se abre con la alarma desarmada no debe activarla. El escenario dura {{t:120}} ms. Después pulse {{ui:learn.check}}.
