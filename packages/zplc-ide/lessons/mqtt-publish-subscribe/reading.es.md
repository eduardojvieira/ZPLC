## Mensajes a través de un broker

**MQTT** permite que los dispositivos se pasen mensajes cortos sin hablar entre sí. Un servidor llamado **broker** está en el medio. Un **mensaje** tiene un **tema**, un nombre como `greenhouse/vent`, y un **contenido** (payload), un texto como `OPEN`. Un dispositivo **publica** un contenido en un tema. Lo recibe todo dispositivo cuya **suscripción** a ese tema esté activa en ese momento. Un mensaje publicado antes no se entrega a una suscripción que empieza después.

Un programa de PLC usa tres bloques, y son de dos clases:

- `MQTT_CONNECT` es un **bloque de servicio**. Mientras su `EN` esté en TRUE, informa en cada ciclo de escaneo si la sesión con el broker está activa: `DONE` está en TRUE mientras lo está.
- `MQTT_SUBSCRIBE` también es un bloque de servicio. `DONE` está en TRUE mientras la suscripción a su `TOPIC` se mantiene. `VALID` está en TRUE durante exactamente un ciclo de escaneo por cada mensaje que llega, y `PAYLOAD` conserva el texto del último mensaje.
- `MQTT_PUBLISH` es un **bloque de solicitud**. Un flanco ascendente de su `EN` envía un mensaje, con su `TOPIC` y su `PAYLOAD`, y `DONE` indica que el cliente lo aceptó. Mientras `EN` siga en TRUE el resultado se mantiene y no se envía nada más.

Los tres tienen además `ERROR`. En este curso `QOS` vale 0 y `RETAIN` vale FALSE. El broker atiende un mensaje en tiempo real mientras la simulación reproduce su tiempo más rápido, así que la respuesta llega uno o muchos ciclos de escaneo después de la llamada, y cuántos cambia de una ejecución a otra. En la simulación el programa habla con un broker que ZPLC inicia en este equipo.

## Un texto es un valor

Un `TOPIC` y un `PAYLOAD` son textos, y un texto tiene su propio tipo, `STRING`. Un texto escrito en el programa, un literal, va entre comillas simples, como `'OPEN'`. Un pin de tipo `STRING`, como el `PAYLOAD` de `MQTT_SUBSCRIBE`, guarda un texto, y una variable `Msg : STRING;` puede conservar una copia: ZPLC compiló y ejecutó un programa con `Msg := Watch.PAYLOAD;`.

`=` es TRUE cuando dos textos tienen los mismos caracteres en el mismo orden, y `<>` es TRUE cuando difieren. Las mayúsculas cuentan: en una ejecución, `'open' = 'OPEN'` fue FALSE, y `'OPEN' <> 'SHUT'` fue TRUE. La lección sobre el texto de una alarma, más adelante en este módulo, sigue con los textos.

## Ejemplo resuelto

Un controlador de invernadero tiene un pulsador `Report`. Al pulsarlo, el programa publica `OPEN` en el tema `greenhouse/vent`, y el mismo programa se suscribe a ese tema, así que el mensaje vuelve. `Online` muestra la sesión, `Watching` la suscripción, `Sent` la publicación y `Got` la llegada de `OPEN`. `Fault` se enciende cuando falla cualquier bloque.

```st
PROGRAM Greenhouse
VAR_INPUT Report AT %I0.0 : BOOL; END_VAR
VAR_OUTPUT Online AT %Q0.0 : BOOL; Watching AT %Q0.1 : BOOL; Sent AT %Q0.2 : BOOL; Got AT %Q0.3 : BOOL; Fault AT %Q0.4 : BOOL; END_VAR
VAR Link : MQTT_CONNECT; Watch : MQTT_SUBSCRIBE; Say : MQTT_PUBLISH; END_VAR

Link(EN := TRUE);
Watch(EN := Link.DONE, QOS := 0, TOPIC := 'greenhouse/vent');
Say(EN := Report, QOS := 0, RETAIN := FALSE, TOPIC := 'greenhouse/vent', PAYLOAD := 'OPEN');
Online := Link.DONE;
Watching := Watch.DONE;
Sent := Say.DONE;
Got := Watch.VALID AND (Watch.PAYLOAD = 'OPEN');
Fault := Link.ERROR OR Watch.ERROR OR Say.ERROR;
END_PROGRAM
```

La sesión se llama en cada ciclo de escaneo con `EN := TRUE`, y la suscripción empieza cuando la sesión está activa. El publicador espera al pulsador. Las dos últimas salidas leen los pines de los bloques.

ZPLC ejecutó este programa contra el broker de la simulación, con `Report` pulsado a 5 s y soltado a 7 s. `Online` pasó a ON en el primer ciclo de escaneo. `Watching` pasó a ON antes de un segundo. `Sent` pasó a ON a los 5,99 s, y en ese mismo ciclo de escaneo `Got` estuvo en ON, durante un solo ciclo de escaneo; en otras ejecuciones `Got` llegó uno o dos ciclos de escaneo después de `Sent`. `Sent` siguió en ON hasta que se soltó `Report`, y `Got` no volvió a pasar a ON: el mensaje se envió una sola vez, aunque el pulsador estuvo pulsado dos segundos. `Fault` siguió en OFF. Los tiempos cambian de una ejecución a otra, porque el broker responde en tiempo real: en 28 ejecuciones `Sent` pasó a ON entre 0,03 s y 1,56 s después de la pulsación.

```timing
span: 10000
signals:
  - { name: Report, edges: [5000, 7000] }
  - { name: Watching, edges: [660] }
  - { name: Sent, edges: [5990, 7000] }
  - { name: Got, edges: [5990, 6000] }
caption: Una ejecución del invernadero. El mensaje vuelve una vez, y Got dura un ciclo de escaneo
```

## Errores comunes

- Usar `PAYLOAD` sin `VALID`. `PAYLOAD` conserva el último mensaje, así que una comprobación solo sobre él, `Watch.PAYLOAD = 'OPEN'`, estuvo en ON desde la llegada del mensaje hasta el final de la ejecución, y no dijo nada sobre un mensaje nuevo.
- Suscribirse a otro tema. Con la suscripción a `greenhouse/fan`, `Sent` pasó a ON y `Watching` pasó a ON, pero `Got` nunca lo hizo.
- Comparar con otro texto. Comparar el contenido con `'Open'` en lugar de `'OPEN'` dejó `Got` en OFF durante toda la ejecución.

## Compruebe lo aprendido

```quiz
question: En la ejecución, Report se mantuvo pulsado dos segundos. ¿Cuántas veces estuvo Got en ON?
options:
  - { text: 'Una vez, durante un solo ciclo de escaneo', correct: true, feedback: 'Sí. Un flanco ascendente de EN envía un mensaje, y VALID está en TRUE durante exactamente un ciclo de escaneo por cada mensaje.' }
  - { text: 'En cada ciclo de escaneo mientras Report estuvo pulsado', feedback: 'EN envía un mensaje solo en su flanco ascendente. Mientras siga en TRUE no se envía nada más, así que no llega nada nuevo.' }
  - { text: 'Nunca, porque el pulsador estuvo mantenido', feedback: 'El mensaje se envió en el flanco ascendente, al pulsar, y volvió una vez.' }
```

```quiz
question: Un programa se suscribe a greenhouse/fan y el pulsador publica en greenhouse/vent. ¿Qué pasa al pulsarlo?
options:
  - { text: 'El mensaje se envía, pero no se entrega a esta suscripción', correct: true, feedback: 'Sí. En la ejecución con este cambio Sent pasó a ON, y Got siguió en OFF.' }
  - { text: 'Fault pasa a ON, porque los temas son distintos', feedback: 'Dos temas distintos son válidos. Fault siguió en OFF en la ejecución: nada falló, el mensaje fue a un tema que este programa no escucha.' }
  - { text: 'El broker lo entrega a la primera suscripción que encuentra', feedback: 'Un mensaje va solo a las suscripciones a su propio tema.' }
```

## Qué hará en la práctica

Una sala de control envía la orden `START` en el tema `plant/cmd`. El proyecto inicial ya se conecta al broker y se suscribe a ese tema. Usted publicará `START` en él cuando `Send` esté en ON y la suscripción esté activa, mostrará la publicación en `Published`, y hará que `Heard` pase a ON cuando la orden vuelva y siga en ON después. `Failed` debe mostrar un error de cualquiera de los tres bloques. El escenario dura {{t:40000}} ms y da a cada paso una ventana para ocurrir, no un ciclo de escaneo exacto. Después pulse {{ui:learn.check}}.

En Windows el simulador no tiene bloques Modbus ni MQTT, así que {{ui:learn.check}} no puede ejecutar esta lección allí. Puede leerla y escribir el programa. Para ejecutarla, abra la lección en Linux o macOS.
