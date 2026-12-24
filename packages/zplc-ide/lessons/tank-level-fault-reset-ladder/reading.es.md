## Para qué sirve

Una máquina que tiene una falla no debería olvidarla. Piense en un horno que se sobrecalienta y apaga su calefactor. Si el horno se enfría durante un minuto y el calefactor vuelve a encenderse solo, el operador nunca se entera de que algo salió mal, y la causa sigue ahí. Una máquina mejor recuerda la falla, muestra una alarma y espera a que una persona la revise y pulse un pulsador de **reset**.

Esta página explica cómo hacer que un programa recuerde una falla, por qué el reset debe ser un acto deliberado y por qué importa el orden de los peldaños. La práctica lo aplica después a la bomba de un tanque.

## La idea: una falla que permanece

La lectura de un sensor es **momentánea**: es verdadera solo mientras dura la condición. Una falla que se quiere conservar necesita un poco de **memoria**, llamada **biestable**. Un biestable es un bit que la falla pone en ON y que sigue en ON cuando la falla desaparece.

La escalera tiene dos bobinas hechas para esto.

- Una bobina **set** pone su bit en ON cuando le llega energía, y lo deja así, incluso cuando la energía desaparece.
- Una bobina **reset** pone su bit en OFF cuando le llega energía, y lo deja así.

El patrón tiene entonces dos peldaños: uno activa el biestable cuando aparece la falla y otro lo desactiva cuando una persona lo pide.

## Ejemplo resuelto

Un horno apaga su calefactor cuando se sobrecalienta. El sensor es `Overheat`, el pulsador de reset es `Reset`, el biestable de la falla es `Locked` y la lámpara de alarma es `Alarm`.

```ld-figure
src: reading/oven-latch.ld.json
caption: Un biestable de sobrecalentamiento. El peldaño 1 lo activa, el peldaño 2 lo desactiva y el peldaño 3 lo muestra en una lámpara.
```

Mire el peldaño 2. Desactiva `Locked` solo cuando se cumplen tres cosas: el biestable está en ON, el sobrecalentamiento terminó y el pulsador de reset está pulsado. La condición del medio es la importante. Sin ella, un reset pulsado mientras el sobrecalentamiento sigue presente borraría el biestable, y la alarma pasaría a OFF mientras el pulsador siguiera pulsado, aunque la falla todavía estuviera ocurriendo.

Una buena regla: **un reset nunca debe borrar una falla que sigue ocurriendo**, y un reset debe ser una **acción** de una persona, no un estado. La práctica usa la misma idea para una bomba.

## Pruébelo

Ponga `Overheat` en ON. La alarma pasa a ON. Vuelva a poner `Overheat` en OFF: la alarma sigue en ON, porque el biestable recuerda. Ahora pulse `Reset`. La alarma pasa a OFF. Después pruebe a pulsar `Reset` mientras `Overheat` sigue en ON y vea que el biestable no se borra.

```ld-try
src: reading/oven-latch.ld.json
inputs:
  - { name: Overheat, kind: switch }
  - { name: Reset, kind: push }
outputs: [Alarm]
timing: [Overheat, Alarm, Reset]
caption: Ponga Overheat en ON y en OFF, y luego pulse Reset. Pruebe Reset con Overheat en ON.
```

## Qué pasa con el tiempo

```timing
span: 6000
signals:
  - { name: Overheat, edges: [1000, 2000] }
  - { name: Alarm, edges: [1000, 3000] }
  - { name: Reset, edges: [3000, 3500] }
marks:
  - { from: 2000, to: 3000, label: Latch }
caption: El sobrecalentamiento dura un segundo. La alarma dura hasta Reset.
```

Entre el momento en que desaparece el sobrecalentamiento y el momento en que se pulsa `Reset`, la alarma está en ON aunque la entrada esté en OFF. Ese intervalo es todo el sentido del biestable: es el tiempo en que una persona puede darse cuenta.

## El orden de los peldaños importa

Un PLC resuelve los peldaños de arriba hacia abajo, un ciclo a la vez, y una variable conserva el valor que le dio el último peldaño. Por eso, cuando dos peldaños escriben el mismo bit, **gana el de abajo**.

Imagine que el peldaño 1 activa `Locked` cuando la falla está presente y el peldaño 2 lo desactiva cuando se pulsa reset. Si ambas condiciones son verdaderas en el mismo ciclo, gana el peldaño posterior, el reset, y la falla se borra aunque siga ahí. ZPLC ejecutó el horno sin la condición "el sobrecalentamiento terminó" en el peldaño 2: con el sobrecalentamiento en ON desde 1 s, la alarma pasó a OFF en cuanto se pulsó `Reset` a 1,5 s y volvió a ON cuando se soltó a 2 s. Por eso el peldaño de reset del horno necesita la condición "la falla terminó".

Lo mismo vale para un peldaño que lee un bit. Ve lo que escribieron en este ciclo los peldaños de arriba, y lo que escribieron en el ciclo anterior los peldaños de abajo. ZPLC ejecutó el horno con el peldaño de la lámpara movido encima de los dos peldaños del biestable: `Alarm` pasó a ON a 1,01 s en lugar de 1 s, un ciclo de escaneo tarde.

## Errores comunes

> [!WARNING]
> Una alarma retenida en pantalla no hace segura a una máquina. Una parada de emergencia se cablea en hardware y nunca depende del programa del PLC, y ZPLC no hace ninguna afirmación de seguridad. El biestable es una comodidad para el operador.

- Usar una bobina simple para una falla. La bobina sigue a la entrada, y la falla desaparece con ella.
- Dejar que el reset borre la falla mientras la causa sigue presente.
- Dejar que un pulsador de reset que ya está mantenido pulsado borre el biestable en el mismo instante en que la falla desaparece. En una ejecución del horno con `Reset` mantenido desde 0,5 s, la alarma pasó a OFF a 2 s, cuando terminó el sobrecalentamiento, y nadie había pulsado nada después de la falla. Un buen reset necesita una pulsación nueva después de que la falla terminó, es decir, el pulsador debe soltarse y volver a pulsarse. Un contacto que conduce solo en el ciclo de la pulsación lo consigue: el contacto P, un contacto de transición positiva, sobre `Reset`.
- Leer un bit en un peldaño que está encima de los peldaños que lo escriben. El peldaño ve el valor del ciclo anterior.

## Compruebe lo aprendido

```quiz
question: Overheat sigue en ON y el operador pulsa Reset. El peldaño de reset no comprueba Overheat. ¿Qué ocurre en el mismo ciclo?
options:
  - { text: 'El biestable se borra aunque la falla sigue ahí, así que la alarma pasa a OFF mientras se mantiene Reset.', correct: true, feedback: 'Correcto. Un reset no debe actuar sobre una falla que sigue ocurriendo.' }
  - { text: 'Nada, porque una bobina set siempre gana a una bobina reset.', feedback: 'No en un PLC. Decide el peldaño que se resuelve último.' }
```

```quiz
question: Dos peldaños escriben el mismo bit en el mismo ciclo. ¿Qué valor tiene el bit al final?
options:
  - { text: 'El valor escrito por el peldaño más abajo en el programa.', correct: true, feedback: 'Correcto. Los peldaños se resuelven de arriba hacia abajo, así que gana el último.' }
  - { text: 'El valor escrito por el peldaño más arriba en el programa.', feedback: 'El peldaño de arriba se ejecuta primero y es sobrescrito.' }
  - { text: 'Uno al azar.', feedback: 'Un ciclo es determinista. Decide el orden de los peldaños.' }
```

## Qué hará en la práctica

El proyecto inicial tiene un peldaño de la bomba y uno de la alarma. El peldaño de la alarma enciende `Alarm` mientras `EStop` o `PumpFault` están en ON, así que `Alarm` cae en cuanto la entrada de falla desaparece. En el escenario la bomba arranca a los {{t:10}} ms y se detiene a los {{t:70}} ms. `PumpFault` pasa a ON a los {{t:80}} ms y desaparece a los {{t:90}} ms. `Reset` se pulsa a los {{t:100}} ms, cuando la falla ya desapareció. `EStop` pasa a ON a los {{t:120}} ms y desaparece a los {{t:130}} ms, y `Reset` se pulsa otra vez a los {{t:140}} ms.

Usted hará que `Alarm` siga en ON desde la falla hasta la pulsación de `Reset` que la sigue: ON a los {{t:80}} ms, OFF a los {{t:100}} ms, ON otra vez a los {{t:120}} ms y OFF a los {{t:140}} ms. `Pump` y `Alarm` nunca están en ON a la vez. Un `Reset` mantenido pulsado mientras hay una falla presente no debe borrarla. El programa del horno con los nombres de esta práctica no basta: conserva solo una de las dos fallas, y un `Reset` mantenido la borra en cuanto la falla desaparece.

El escenario prueba las dos cosas. A los {{t:130}} ms `EStop` ya desapareció y `Alarm` debe seguir en ON. La segunda falla de la bomba llega a los {{t:370}} ms, con la bomba en marcha y con `Reset` pulsado desde los {{t:360}} ms: `Pump` debe detenerse y `Alarm` debe pasar a ON en ese ciclo de escaneo. `PumpFault` desaparece a los {{t:390}} ms con `Reset` todavía pulsado. No es una pulsación nueva, así que `Alarm` sigue en ON. `Reset` se suelta a los {{t:410}} ms, y la pulsación de los {{t:420}} ms pasa `Alarm` a OFF. A los {{t:530}} ms `AutoEnable` pasa a OFF mientras la bomba llena el tanque, y `Pump` debe estar en OFF desde ese ciclo de escaneo. Después pulse {{ui:learn.check}}.
