## Una máquina en pocos pasos, y una falla que la bloquea

Muchas máquinas se pueden describir con pocos pasos: detenida, en marcha y en falla. Cada paso dice qué hace cada salida, y las transiciones dicen qué lleva la máquina de un paso a otro.

El paso de falla es un **bloqueo**. La máquina se queda allí hasta que alguien pulsa un reset, y el reset no debe funcionar mientras la causa de la falla siga presente. De lo contrario la máquina arrancaría de nuevo hacia la misma falla.

Dos salidas de un mismo paso pueden ser TRUE en el mismo ciclo de escaneo, por ejemplo un pulsador de parada y un sensor de falla. Decide la **prioridad** de cada transición: el número más bajo se comprueba primero y, cuando su condición es TRUE, se activa y la otra no. Sin números, o con números iguales, decide el orden del archivo del diagrama.

## Ejemplo resuelto

Una estación de bombeo tiene una bocina, una bomba y una lámpara de falla. `Start` hace sonar la bocina durante 2 s y luego funciona la bomba. Una sobrepresión o una bomba en seco deben detener la bomba y encender la lámpara, y la lámpara sigue encendida hasta que se pulse `Reset` con las dos causas desaparecidas. `Stop` devuelve la estación al reposo. Si una falla y `Stop` llegan en el mismo ciclo de escaneo, debe ganar la falla.

| De         | A          | Condición                                   | Prioridad |
| ---------- | ---------- | ------------------------------------------- | --------- |
| `STOPPED`  | `STARTING` | `Start`                                     | ninguna   |
| `STARTING` | `RUNNING`  | `STARTING.T >= T#2s`                        | ninguna   |
| `STARTING` | `ALARM`    | `Overpressure OR DryRun`                    | 3         |
| `STARTING` | `STOPPED`  | `Stop`                                      | 8         |
| `RUNNING`  | `ALARM`    | `Overpressure OR DryRun`                    | 3         |
| `RUNNING`  | `STOPPED`  | `Stop`                                      | 8         |
| `ALARM`    | `STOPPED`  | `Reset AND NOT Overpressure AND NOT DryRun` | ninguna   |

La acción de cada paso escribe las tres salidas: `STOPPED` todas en OFF, `STARTING` solo `Horn` en ON, `RUNNING` solo `Pump` en ON y `ALARM` solo `Lamp` en ON.

ZPLC ejecutó este diagrama con un ciclo de escaneo de 0,1 s. `Start` se pulsó al segundo 1: `Horn` pasó a ON a los 1,1 s y a OFF a los 3,2 s, cuando `Pump` pasó a ON. `Overpressure` subió a los 6 s: `Pump` pasó a OFF y `Lamp` a ON a los 6,1 s. `Reset` se pulsó a los 7 s, con `Overpressure` todavía presente, y no cambió nada. `Overpressure` terminó a los 8 s, `Reset` se pulsó otra vez a los 9 s, y `Lamp` pasó a OFF a los 9,1 s.

```timing
span: 11000
signals:
  - { name: Start, edges: [1000, 1100] }
  - { name: Horn, edges: [1100, 3200] }
  - { name: Pump, edges: [3200, 6100] }
  - { name: Overpressure, edges: [6000, 8000] }
  - { name: Reset, edges: [7000, 7100, 9000, 9100] }
  - { name: Lamp, edges: [6100, 9100] }
caption: El primer Reset se ignora mientras dura la sobrepresión, y el segundo libera el bloqueo
```

Tres ejecuciones más probaron el resto. Con `Stop` y `Overpressure` llegando en el mismo ciclo de escaneo a los 6 s, `Lamp` pasó a ON a los 6,1 s y siguió en ON. Con los dos números intercambiados, 8 para la falla y 3 para `Stop`, `Lamp` nunca pasó a ON y la estación volvió al reposo. Con `Overpressure` a los 2 s, mientras sonaba la bocina, `Lamp` pasó a ON a los 2,1 s y `Pump` nunca pasó a ON.

## Errores comunes

- Dar a una falla una salida solo desde el paso en marcha. En una ejecución en que solo `RUNNING` llevaba a `ALARM`, una sobrepresión a los 2 s, durante la bocina, dejó que `Pump` pasara a ON a los 3,2 s. Pasó a OFF un ciclo de escaneo después, cuando el diagrama tomó la alarma.
- Olvidar que el reset debe comprobar cada causa. El reset del ejemplo espera a las dos: en una ejecución en que `Overpressure` terminó a los 8 s pero `DryRun` siguió en TRUE hasta los 11 s, `Reset` a los 9 s se ignoró y `Lamp` pasó a OFF a los 12,1 s, después de un segundo `Reset` a los 12 s.
- No dar números a la parada ni a la falla. Decide entonces el orden del archivo del diagrama. Con `Stop` y `Overpressure` en el mismo ciclo de escaneo, `Lamp` pasó a ON cuando la transición de la falla estaba guardada primero, y nunca pasó a ON cuando estaba guardada primero la de `Stop`.
- Escribir la acción de falla sin apagar la bomba. En una ejecución en que la acción de `ALARM` escribía solo `Lamp`, `Pump` siguió en ON junto con la lámpara, porque nada la escribía en OFF.

> [!NOTE]
> Un paso de bloqueo en un diagrama no es una función de seguridad. Una protección o una parada de emergencia se cablea para que detenga la máquina sea cual sea el paso activo.

## Compruébelo usted

```quiz
question: La estación de bombeo está en marcha. Stop y Overpressure llegan en el mismo ciclo de escaneo, y la falla tiene el número más bajo. ¿Qué pasa?
options:
  - { text: 'La alarma: Lamp pasa a ON y la bomba se detiene', correct: true, feedback: 'Sí. En la ejecución, Lamp pasó a ON a los 6,1 s y siguió en ON.' }
  - { text: 'La estación vuelve al reposo, porque se pulsó Stop', feedback: 'Pulsar Stop no basta por sí solo. Decide el número, y la falla tiene el más bajo. Con los números intercambiados, la estación volvió al reposo.' }
  - { text: 'Los dos pasos pasan a estar activos', feedback: 'Como máximo se activa una de las transiciones que salen de un paso en cada ciclo de escaneo.' }
```

```quiz
question: La lámpara está en ON y Overpressure sigue en TRUE. Se pulsa Reset. ¿Qué pasa?
options:
  - { text: 'Nada: la lámpara sigue en ON', correct: true, feedback: 'Correcto. En la ejecución, el Reset de los 7 s se ignoró y la lámpara pasó a OFF solo después del segundo Reset, a los 9 s.' }
  - { text: 'La lámpara pasa a OFF y la estación vuelve al reposo', feedback: 'La transición que sale de ALARM necesita que las causas hayan desaparecido. En la ejecución, el primer Reset no hizo nada.' }
  - { text: 'La estación arranca de nuevo', feedback: 'Solo Start sale de STOPPED, y la estación está en ALARM.' }
```

## Qué hará en la práctica

El diagrama de la práctica mueve una cinta transportadora clasificadora entre STOPPED, RUNNING y FAULT. Un atasco mientras la cinta funciona todavía no está atendido. La cinta debe detenerse y `FaultLamp` debe encenderse cuando la planta informe un atasco, y el atasco debe ganar sobre `Stop` cuando los dos llegan en el mismo ciclo de escaneo. Luego pulse {{ui:learn.check}}. `Start` se pulsa a los {{t:10}} ms.
