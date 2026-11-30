## A chart that stops on a fault

A machine that meets a fault must do three things: stop what it is doing, tell somebody, and stay stopped. In a chart, a **fault step** does the first two. Its action turns the outputs off and the alarm on. Two questions decide how the whole chart behaves. How does it get into the fault step, and how does it get out?

**Getting in.** Every working step has its own transition to the fault step, and the condition of that transition is the fault signal. A working step often has a second transition too, for example one that waits for a timer. When both conditions are TRUE on the same scan, the chart takes only one of them: the one with the lower **priority** number. Priority 1 is looked at before priority 2, so a fault transition that must win is given the lower number. The priority is a number stored with the transition in the chart file; Studio neither shows it nor edits it.

**Getting out.** A step stays active until a transition that leaves it fires. A fault step that no transition leaves keeps the chart in the fault for ever, and its action keeps running.

## Worked example

A bottle filler has a valve, `Valve`, and a siren, `Siren`. A press of `Start` opens the valve. The valve closes by itself after three seconds. If a bottle overflows, the signal `Overflow` turns TRUE: the valve must close at once and the siren must sound until a supervisor turns a key switch, `Key`.

Three phases give three steps: WAIT, the initial step, FILL and STOPPED. Each action writes both outputs, so each step says the whole state of the machine.

| Step    | Its action writes                 |
| ------- | --------------------------------- |
| WAIT    | `Valve := FALSE; Siren := FALSE;` |
| FILL    | `Valve := TRUE; Siren := FALSE;`  |
| STOPPED | `Valve := FALSE; Siren := TRUE;`  |

| From    | To      | Condition                | Priority |
| ------- | ------- | ------------------------ | -------- |
| WAIT    | FILL    | `Start AND NOT Overflow` |          |
| FILL    | STOPPED | `Overflow`               | 1        |
| FILL    | WAIT    | `FILL.T >= T#3s`         | 2        |
| STOPPED | WAIT    | `Key`                    |          |

ZPLC ran this chart against a scenario in which the operator presses `Start` at 1 s, a bottle overflows at 2 s, the overflow is gone at 3 s, the supervisor turns the key at 4 s, and the operator presses `Start` again at 5 s.

```timing
span: 9000
signals:
  - { name: Start, edges: [1000, 1100, 5000, 5100] }
  - { name: Overflow, edges: [2000, 3000] }
  - { name: Key, edges: [4000, 4100] }
  - { name: Valve, edges: [1010, 2010, 5010, 8020] }
  - { name: Siren, edges: [2010, 4010] }
marks:
  - { from: 5010, to: 8020, label: 'T#3s' }
caption: The overflow stops the filling at once, and only the key ends the stop
```

- `Valve` came ON one scan after `Start`, at 1 s.
- `Valve` went OFF and `Siren` came ON one scan after the overflow, at 2 s. The fault was gone at 3 s, but `Siren` stayed ON: nothing in the chart reads the overflow once the chart is in STOPPED.
- `Siren` went OFF one scan after the key, at 4 s, and the chart was back in WAIT.
- The second fill ran for its three seconds and the valve closed by itself, a little after 8 s.

Two more runs showed what the chart depends on. With the transition out of STOPPED removed, `Siren` stayed ON from 2 s to the end of the run, and the second `Start` at 5 s did nothing. And with the overflow rising on the very scan on which `FILL.T >= T#3s` became TRUE, the chart went to STOPPED and the siren sounded. With the two priorities swapped, the same run went back to WAIT, the valve closed as if nothing had happened, and the siren never sounded.

The supervisor's key is this machine's way out of a stop. The practice asks what a different machine needs before it may leave its fault step.

## Common mistakes

- Drawing a fault step with no way out. The chart stays in it for ever, its action keeps running, and no new cycle can start.
- Giving the fault transition a higher priority number than the timer. A fault that arrives on the very scan a timer runs out then loses, and the machine carries on as if nothing had happened.
- Writing an output only in the step that turns it on. When the step ends its action stops running, and the output keeps its last value. Let every action write every output the sequence drives.
- Leading to the fault step from only some of the working steps. A step with no transition to it cannot react to the fault.

> [!NOTE]
> A chart shows the order of a machine, not its protection. A guard or an emergency stop is wired so that it stops the machine whatever step is active.

## Check yourself

```quiz
question: The filler is in FILL and Overflow turns TRUE. What are Valve and Siren one scan later?
options:
  - { text: 'Valve is OFF and Siren is ON', correct: true, feedback: 'Yes. The transition to STOPPED fires, and the action of STOPPED writes both outputs.' }
  - { text: 'Valve stays ON until the three seconds are over', feedback: 'The timer is only the second way out of FILL. The overflow transition fires as soon as its condition is TRUE.' }
  - { text: 'Valve is OFF and Siren stays OFF until the key is turned', feedback: 'The action of STOPPED turns the siren on as soon as the step is active. The key ends the stop; it does not start the siren.' }
```

```quiz
question: A filler has no transition leaving STOPPED. After an overflow, the supervisor presses Start. What does Valve do?
options:
  - { text: 'It stays OFF, because STOPPED is still the active step', correct: true, feedback: 'Right. Only a transition that leaves STOPPED can end it, and Start is not read by any such transition.' }
  - { text: 'It opens, because Start is the command to fill', feedback: 'Start is read by the transition out of WAIT, and WAIT is not active.' }
  - { text: 'It opens when the overflow is gone', feedback: 'Nothing in the chart reads the overflow once STOPPED is active.' }
```

```quiz
question: Overflow turns TRUE on the same scan on which FILL.T >= T#3s turns TRUE. The transition to STOPPED has priority 1 and the transition to WAIT has priority 2. Which step is active on the next scan?
options:
  - { text: 'STOPPED', correct: true, feedback: 'Yes. Both conditions are TRUE, and the chart takes the transition with the lower priority number.' }
  - { text: 'WAIT', feedback: 'That is the transition with priority 2. The one with priority 1 is looked at first.' }
  - { text: 'Both, and the chart waits one scan', feedback: 'In a simple sequence exactly one step is active at a time, so only one transition fires.' }
```

## What you will do in the practice

The chart of the practice already has the steps IDLE, FEEDING, PRESSING and FAULTED, their actions, and the transitions that run the cycle. A fault enters FAULTED from FEEDING and from PRESSING, ahead of their timers. FAULTED has no way out, so once a fault comes, `Alarm` stays ON and no new cycle can start.

You will make the chart leave FAULTED. `Start` at {{t:10}} ms brings `Feeder` ON at {{t:20}} ms, and the press follows at {{t:60}} ms. A fault appears at {{t:80}} ms, while the press is on: at {{t:90}} ms `Feeder` and `Press` are OFF and `Alarm` is ON. `Reset` at {{t:110}} ms, with the fault still present, must change nothing. The fault clears at {{t:130}} ms and `Alarm` stays ON. `Reset` at {{t:150}} ms turns `Alarm` OFF at {{t:160}} ms, and a new `Start` at {{t:180}} ms runs a full cycle again: `Feeder` ON at {{t:190}} ms and `Press` ON at {{t:230}} ms. Then press {{ui:learn.check}}.
