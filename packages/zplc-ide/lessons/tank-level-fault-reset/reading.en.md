## Two level marks and a memory

A tank or a sump has a pump and two level switches. One switch tells the program that the level is low, the other that it is high. The pump starts at one mark and stops at the other.

Between the two marks the switches alone do not say what the pump should do. The reading "not low and not high" appears on the way up, when the pump must be running, and it appears again after the pump has stopped, when the pump must stay off. The program has to remember which of the two cases it is in.

A level switch also changes as soon as the level moves. The low-level signal goes FALSE just after the pump starts, because the level has risen past the mark. A pump that follows that signal alone stops almost at once, long before the high mark.

A fault is a second thing to remember. A fault input such as a pump fault or an emergency stop is TRUE only while the fault lasts, but the alarm that reports it must stay ON after the input has gone, until a person has seen it and pressed Reset. The pump must stay off while the alarm is ON.

The timing diagram below is from a run of the worked example, on a sump that drains instead of filling. Time runs to the right; a line is up while its signal is ON.

```timing
span: 100
signals:
  - { name: SumpWet, edges: [20, 90] }
  - { name: SumpHigh, edges: [40, 50] }
  - { name: DrainPump, edges: [40, 90] }
caption: The drain pump starts at the high mark and runs until the water is gone, although the high mark is lost at 50 ms
```

## Worked example

A sump collects water that a drain pump, `DrainPump`, must remove. A float switch `SumpHigh` is TRUE while the water is at or above the high float. A second float switch, `SumpWet`, is TRUE while the water is above the low float. The pump starts when the water reaches the high float and runs until the water is below the low float.

```st
PROGRAM Sump
VAR_INPUT SumpHigh AT %I0.0 : BOOL; SumpWet AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT DrainPump AT %Q0.0 : BOOL; END_VAR
VAR Draining : SR; END_VAR
Draining(S1 := SumpHigh, R := NOT SumpWet);
DrainPump := Draining.Q1;
END_PROGRAM
```

ZPLC ran this program against a scenario in which the water passes the low float going up at {{t:20}} ms, reaches the high float at {{t:40}} ms, drops below the high float at {{t:50}} ms, and drops below the low float at {{t:90}} ms.

- `DrainPump` came ON at {{t:40}} ms, when `SumpHigh` became TRUE.
- `DrainPump` stayed ON when `SumpHigh` went FALSE at {{t:50}} ms.
- `DrainPump` went OFF at {{t:90}} ms, when `SumpWet` went FALSE.

At {{t:30}} ms and at {{t:70}} ms the sump gives the same two readings: `SumpWet` TRUE and `SumpHigh` FALSE. The pump is OFF at {{t:30}} ms and ON at {{t:70}} ms, because the program remembers that it started at {{t:40}} ms. The same run with `DrainPump := SumpHigh;` switched the pump OFF at {{t:50}} ms, {{t:40}} ms before the water was down.

## Common mistakes

- Following the low-level switch alone. It goes FALSE as soon as the level has risen, so the pump stops long before the high mark.
- Using the start mark as the run condition. In the worked example `SumpHigh` is lost at {{t:50}} ms, while the water is still above the low float, so a pump that follows it alone stops too early.
- Letting an alarm follow its fault input. The alarm goes OFF when the fault does, and nobody sees it.
- Accepting a Reset that comes too early. The alarm may be released only by a Reset pressed after the fault input has cleared.
- Running the pump while the alarm is ON. A pump with a fault must stay off until the fault is reset.

## Check yourself

```quiz
question: In the sump run, SumpWet is TRUE and SumpHigh is FALSE both at 30 ms and at 70 ms. What is DrainPump at 70 ms?
options:
  - { text: 'ON', correct: true, feedback: 'Yes. The pump started at 40 ms and the program remembers it, so the same readings give ON at 70 ms and OFF at 30 ms.' }
  - { text: 'OFF, because SumpHigh is FALSE', feedback: 'That would be the program that copies SumpHigh. This one remembers that the pump started at 40 ms.' }
  - { text: 'OFF, because the readings are the same as at 30 ms', feedback: 'The readings are the same, but the pump is not: it was started at 40 ms and nothing has stopped it yet.' }
```

```quiz
question: In the practice scenario PumpFault goes FALSE at 90 ms and Reset is pressed at 100 ms. What is Alarm at 90 ms?
options:
  - { text: 'ON, until Reset is pressed', correct: true, feedback: 'Right. The fault input has gone but the alarm is still reported, and it turns OFF at 100 ms with Reset.' }
  - { text: 'OFF, because the fault has gone', feedback: 'Then nobody would see it. The alarm has to outlast the input and wait for Reset.' }
  - { text: 'OFF, because Reset was not pressed yet', feedback: 'Reset not pressed is the reason the alarm stays ON. It turns OFF only when Reset is pressed.' }
```

## What you will do in the practice

The practice has a tank whose level rises while `Pump` is ON and falls slowly while it is OFF. The starter stops `Pump` too early and never raises `Alarm`. `AutoEnable` comes ON at {{t:10}} ms and `Pump` comes ON with it, but it goes OFF at {{t:20}} ms, long before the high level. It comes ON again for one scan at {{t:40}} ms and at {{t:100}} ms, when the level has fallen. When the pump keeps running, `LevelHigh` arrives only at {{t:70}} ms.

You will make `Pump` run from {{t:10}} ms to {{t:60}} ms and stop at {{t:70}} ms, when `LevelHigh` arrives. `PumpFault` comes ON at {{t:80}} ms and `Alarm` must come ON with it. `PumpFault` goes away at {{t:90}} ms and `Alarm` must stay ON. `Reset` is pressed at {{t:100}} ms and `Alarm` goes OFF. `EStop` at {{t:120}} ms behaves the same way: `Alarm` ON at {{t:120}} ms, still ON at {{t:130}} ms when `EStop` is released, and OFF at {{t:140}} ms when `Reset` is pressed. After {{t:70}} ms the level falls slowly, and `Pump` stays OFF until `LevelLow` comes back and starts it again.

The second fault comes at {{t:370}} ms, while the pump runs and with `Reset` held down since {{t:360}} ms. `Pump` must stop and `Alarm` must come ON in that scan. `PumpFault` goes away at {{t:390}} ms with `Reset` still down: that is not a new press, so `Alarm` stays ON. `Reset` is released at {{t:410}} ms, and the press at {{t:420}} ms turns `Alarm` OFF. `Pump` and `Alarm` are never ON together. At {{t:530}} ms `AutoEnable` goes OFF, and `Pump` must be OFF from that scan, also when it was filling the tank. Then press {{ui:learn.check}}.
