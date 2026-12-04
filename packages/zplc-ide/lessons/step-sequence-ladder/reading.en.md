## From a list of steps to a program

In the lesson on step bits the sequence was almost written: you added one transition to a program that already had every other rung. On a machine you start from the other end. Someone tells you what the machine does, step by step, and you get a list of declared names: the inputs, the outputs, one step bit for each step and one timer for each timed step. The rungs are yours to write.

A sequence written with step bits always has the same kinds of rungs, so you can plan it before you draw anything:

- **One start rung.** The start condition and a normally closed contact of every step bit, so that it can only begin from the idle state, and a set coil on the first step bit.
- **Two rungs for each transition.** The current step bit and the condition that ends it, once with a set coil on the next step bit and once with a reset coil on the current one. The set rung comes first, so that the next step is already on when the current one goes off.
- **One rung that ends the last step.** Its step bit and its condition, with a reset coil: the machine is idle again.
- **One timer rung for each timed step.** The step bit before a TON. The timer runs only while its step is active, so it starts from zero each time the step begins, and its `Q` is the condition of the transition.
- **One rung for each output.** The step bit, or the step bits, in which the output must be ON, and a plain coil on the output.

A step does not need an output. A machine that waits, for a part to cool or for water to run off, has a step in which nothing is switched: its step bit and its timer are still there, and the next step comes only when its time is over.

## Worked example

A coffee machine has a grind step and a brew step. The button `Order` starts a cup, but only while the cup sensor `CupPresent` sees a cup under the spout. The grinder runs for two seconds, then the pump runs for three. If someone takes the cup away while the pump runs, the brew must end at once.

The list of rungs follows the plan above: a start rung with `Order` and `CupPresent`, two rungs for the change from grind to brew, a rung that ends the brew step, two timer rungs and two output rungs. The rung that ends the brew step has two ways to reset `StepBrew`: the time is over, or the cup is gone.

```ld-figure
src: reading/coffee-machine.ld.json
caption: StepGrind and StepBrew run the grinder and the pump; rung 4 ends the brew by its time or by a normally closed contact of CupPresent on a parallel branch
```

Try it in the lab: press `Order` with no cup, then set `CupPresent` and press `Order` again. Press `Order` while the grinder runs, and take the cup away while the pump runs.

```ld-try
src: reading/coffee-machine.ld.json
inputs:
  - { name: Order, kind: push }
  - { name: CupPresent, kind: switch }
outputs: [Grinder, Pump]
timing: [Order, CupPresent, Grinder, Pump]
caption: Order starts a cup only when a cup is in place; taking the cup away ends the brew
```

ZPLC ran this program against a scenario of thirteen seconds. The press of `Order` at 0.5 s did nothing, because no cup was in place yet. The cup arrived at 1 s, and the press at 1.5 s started the grind. The press at 2.5 s came while the grinder ran and changed nothing. The grinder went OFF and the pump went ON in the same scan, at 3.51 s, and the pump went OFF at 6.52 s, three seconds later. A second cup was ordered at 7.5 s. Its pump went ON at 9.51 s, and when the cup was taken away at 11 s, the pump went OFF in that scan.

```timing
span: 12000
signals:
  - { name: Order, edges: [500, 600, 1500, 1600, 2500, 2600, 7500, 7600] }
  - { name: CupPresent, edges: [1000, 11000] }
  - { name: Grinder, edges: [1500, 3510, 7500, 9510] }
  - { name: Pump, edges: [3510, 6520, 9510, 11000] }
marks:
  - { from: 1500, to: 6520, label: 'StepGrind → StepBrew' }
  - { from: 9510, to: 11000, label: 'CupPresent → OFF' }
caption: The first cup runs both steps to their end; the second brew ends when the cup is taken away
```

## One set coil and one reset coil

ZPLC accepts one set coil and one reset coil for the same variable, in two different rungs. A second set coil, or a second reset coil, on a step bit is refused with the message `Multiple writers target`. So when a step can end in more than one way, the ways do not get a rung each: they are parallel paths in front of the one reset coil of that step, as the time and the cup are in rung 4 of the coffee machine.

## Common mistakes

- Putting the reset rung of a transition before its set rung. The step bit is already off when the set rung reads it, so the next step never begins and the sequence stops.
- Leaving a step bit out of the start rung. A press during that step starts the first step next to it, and two steps are on at once.
- Starting a timer from the button instead of from its step bit. The timer then runs only while the button is held, and the step never ends by its time.
- Ending a step in a second rung with a second reset coil. ZPLC refuses it: the second way goes on a parallel branch of the same rung.
- Forgetting a step that has no output. Watching the outputs alone does not show that its step bit is still on.

## Check yourself

```quiz
question: A sequence has three steps, each with a time. How many rungs does it need for the start, the transitions and the end of the last step?
options:
  - { text: 'Six: one start rung, two rungs for each of the two transitions and one rung that ends the last step', correct: true, feedback: 'Yes. Then come one timer rung for each step and one rung for each output.' }
  - { text: 'Three: one rung for each step', feedback: 'Each change from one step to the next needs a set rung and a reset rung.' }
  - { text: 'Four: one start rung and one rung for each step', feedback: 'A step bit that is set must also be reset, by a rung of its own.' }
```

```quiz
question: In the coffee machine, the cup is taken away while the grinder runs. What happens with the program of the figure?
options:
  - { text: 'The grind goes on, and the brew step starts and ends in the same scan', correct: true, feedback: 'Right. Only the reset rung of StepBrew reads CupPresent. When the grind time is over, rung 2 sets StepBrew and rung 4 resets it at once, so the pump never runs.' }
  - { text: 'The grinder stops at once', feedback: 'No rung that resets StepGrind reads CupPresent.' }
  - { text: 'The pump runs for three seconds', feedback: 'Rung 4 resets StepBrew in every scan while the cup is gone.' }
```

```quiz
question: Why does the set rung of a transition come before its reset rung?
options:
  - { text: 'So that the set rung still reads the current step bit as on', correct: true, feedback: 'Yes. If the reset rung came first, the set rung would read the step bit as off and the next step would never begin.' }
  - { text: 'Because ZPLC refuses a reset coil above a set coil', feedback: 'ZPLC accepts them in any order; the order changes what the second rung reads.' }
  - { text: 'It does not matter in which order they are', feedback: 'The rungs run from top to bottom, so the second one reads what the first one wrote.' }
```

## What you will do in the practice

A parts washer washes, lets the water run off and dries. The starting program declares the buttons Start and Stop, the outputs SprayPump and DryFan, three step bits and three timers, and holds no rung. You will write the whole sequence, decide how a press of Stop reaches each step, and then press {{ui:learn.check}}. The scenario lasts {{t:3400}} ms: it runs four cycles, presses Start during a wash, a drip and a dry step, and presses Stop during a wash, a drip and a dry step.
