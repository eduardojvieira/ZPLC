## A chart is a list of output combinations in a safe order

Many machines show one combination of outputs at a time: a set of lamps, a valve and a pump, a gate and a horn. Between two combinations there is an order, and the order matters. A pump that runs against a closed valve damages itself, so the valve must open before the pump starts and close after the pump stops.

In a sequential function chart, as in the lesson on steps, each combination is a **step**, the **action** of the step writes the combination, and the **transitions** are the only way from one step to the next. The chart therefore is the list of combinations of the machine, in the order the machine goes through them. To check that the order is safe, you do not read code: you read the steps and the arrows between them.

## Two questions for every step

Read a chart one step at a time and ask two questions.

- **What does this step show?** Its action should write every output of the machine, so that the step is exactly one combination and does not depend on the step before it.
- **What ends this step?** Its transition holds a condition, and the condition is any expression that is TRUE or FALSE. It can use the clock of the step, `step_name.T`, as in the lesson on steps, and it can use an input, or both.

A step that nothing ends stays active for ever, and its action keeps writing the same combination.

A step does not last exactly the time in its condition. The condition is checked once per scan, and the next step begins one scan after it is TRUE.

## Worked example

A pump station waters one bed. `ValveA` opens the valve of the bed and `Pump` starts the pump. The valve must be open whenever the pump runs. The cycle waits, opens the valve, runs the pump, stops the pump and only then closes the valve.

| Step                     | `ValveA` | `Pump` | Leaves when       |
| ------------------------ | -------- | ------ | ----------------- |
| `IDLE`, the initial step | OFF      | OFF    | `IDLE.T >= T#2s`  |
| `PRIME`                  | ON       | OFF    | `PRIME.T >= T#1s` |
| `WATER`                  | ON       | ON     | `WATER.T >= T#3s` |
| `DRAIN`                  | ON       | OFF    | `DRAIN.T >= T#1s` |

Every action writes both outputs. The steps follow the order of the table, and `DRAIN` leads back to `IDLE`. The order keeps the pump behind the valve: no step turns the pump on with the valve off, and no transition jumps from `WATER` to `IDLE`.

ZPLC ran this chart with a scan of 0.1 s, for 12 s. `ValveA` came ON at 2.1 s, so `IDLE` lasted 2.1 s: its 2 s and one scan. `Pump` came ON at 3.2 s, 1.1 s after the valve, and went OFF at 6.3 s, after 3.1 s of `WATER`. `ValveA` went OFF at 7.4 s, 1.1 s after the pump. `Pump` was never ON while `ValveA` was OFF.

```timing
span: 8000
signals:
  - { name: IDLE, edges: [0, 2100, 7400] }
  - { name: PRIME, edges: [2100, 3200] }
  - { name: WATER, edges: [3200, 6300] }
  - { name: DRAIN, edges: [6300, 7400] }
  - { name: ValveA, edges: [2100, 7400] }
  - { name: Pump, edges: [3200, 6300] }
caption: The valve opens before the pump starts and closes after it stops
```

In a second run the transition out of `WATER` was missing. `Pump` came ON at 3.2 s and stayed ON until the end of the run at 12 s.

## Common mistakes

- Leaving a step with no way out. The chart stops there, with the combination of that step still on. In the second run of the example the pump never stopped.
- Writing in an action only the outputs that change. The outputs it does not write keep the value of the step before, and the step is no longer one combination.
- Joining two steps whose combinations must not follow each other. Put a step between them that shows a safe combination.
- Counting a timed step as exactly its time. It lasts its time and one scan more: `PRIME.T >= T#1s` kept the valve open 1.1 s before the pump started, with a scan of 0.1 s.

> [!NOTE]
> A chart makes the order of a machine easy to read. A scenario shows that the order held in the situations it ran, and nothing more.

## Check yourself

```quiz
question: In the pump station, how long is the valve open before the pump starts?
options:
  - { text: '1.1 s: the 1 s of PRIME and one scan', correct: true, feedback: 'Yes. In the run ValveA came ON at 2.1 s and Pump at 3.2 s.' }
  - { text: '1 s exactly, the time in the condition', feedback: 'The step lasts its time and one scan more. In the run the gap was 1.1 s.' }
  - { text: '2.1 s, the time IDLE lasted', feedback: 'The valve opens when IDLE ends. 2.1 s is how long IDLE lasted, not how long the valve was open before the pump started.' }
```

```quiz
question: In the pump station, the transition out of WATER is missing. What does Pump do?
options:
  - { text: 'It stays ON for ever, because nothing ends WATER', correct: true, feedback: 'Right. In the run without that transition, Pump came ON at 3.2 s and stayed ON to the end of the run at 12 s.' }
  - { text: 'It goes OFF after 3 s, the time in the condition of WATER', feedback: 'The time belongs to the missing transition. Without the transition nothing reads it, so the step is never left.' }
  - { text: 'It goes OFF when DRAIN ends', feedback: 'DRAIN is only reached through the missing transition, so it never becomes active.' }
```

## What you will do in the practice

The chart of the practice has one step for each phase of the crossing, and its timed transitions are drawn. You will make the crossing run its sequence of lamps once the plant raises PedRequest at {{t:10}} ms, then press {{ui:learn.check}}. The scenario checks the lamps at {{t:0}}, {{t:20}}, {{t:40}}, {{t:60}}, {{t:90}} and {{t:110}} ms, and that WALK never shows with a green lamp.
