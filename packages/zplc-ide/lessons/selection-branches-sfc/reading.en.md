## One path out of several

In a simple sequence, one transition leaves each step. Some machines have to choose: from one step the work can go to different next steps, depending on what the machine senses. A goods lift that waits for a call goes down for a call from the lower floor and up for a call from the upper floor.

In a sequential function chart you draw that choice as several transitions that leave the same step, each to a different step. It is called a **selection divergence**. The chart takes **at most one** of them on each scan: the first one whose condition is TRUE, and the others do not fire.

## When two conditions are TRUE together

The conditions of the transitions can overlap, and then two of them are TRUE on the same scan. The chart needs a rule to choose, and the rule is the **priority** of each transition: a number that you read and write when you select the transition and press A. The transition with the **lowest number** is tested first. If its condition is TRUE it fires, and the others that leave the same step do not fire on that scan.

When the transitions carry no number, the order in which they are stored in the chart file decides, and so it does when two numbers are equal. A number states the rule beside its transition, instead of leaving it to the order of the file.

A transition that does not fire is not kept for later. When the chart is back at the first step, the chart looks at the conditions as they are on that scan.

## Worked example

A goods lift runs between two floors. `Call1` is TRUE while someone presses the call button of the lower floor, and `Call2` is the same for the upper floor. `GoDown` and `GoUp` drive the motor. The car waits in `HOLD`. A call sends it to `DOWN` or `UP`, and after 3 s it is back in `HOLD`. If both calls arrive together, the lower floor is served first.

| From   | To     | Condition        | Priority |
| ------ | ------ | ---------------- | -------- |
| `HOLD` | `DOWN` | `Call1`          | 10       |
| `HOLD` | `UP`   | `Call2`          | 20       |
| `DOWN` | `HOLD` | `DOWN.T >= T#3s` | none     |
| `UP`   | `HOLD` | `UP.T >= T#3s`   | none     |

The action of `HOLD` writes both outputs OFF, the action of `DOWN` writes `GoDown` ON and `GoUp` OFF, and the action of `UP` does the opposite.

ZPLC ran this chart with a scan of 0.1 s. The upper-floor call was pressed alone at 1 s for one scan: `GoUp` came ON at 1.1 s and went OFF at 4.2 s, 3 s and one scan later. At 6 s both calls were pressed together for one scan. `GoDown` came ON at 6.1 s and went OFF at 9.2 s, and `GoUp` stayed OFF: the upper-floor call lost and was not served later, and the car stayed in `HOLD`.

```timing
span: 10000
signals:
  - { name: Call1, edges: [6000, 6100] }
  - { name: Call2, edges: [1000, 1100, 6000, 6100] }
  - { name: GoUp, edges: [1100, 4200] }
  - { name: GoDown, edges: [6100, 9200] }
caption: With both calls together the lower floor wins, and the upper call is not kept
```

Four more runs changed the numbers or the order of the file. With the numbers swapped, the car went up at 6.1 s, and `GoDown` never came ON. With no numbers and the transition for `Call2` stored first in the file, the car also went up. With the same number on both transitions, the one stored first won: down when the `Call1` transition was first, up when the `Call2` transition was first.

## Common mistakes

- Expecting two transitions of one step to fire together. At most one fires on a scan, so a selection never makes two steps active.
- Leaving the choice to the order of the file. The chart works until someone stores the transitions in another order, and then it chooses the other way, although the drawing does not show the order of the file.
- Giving two transitions the same number. The order of the file decides again.
- Expecting the call that lost to be served after the first one. The chart does not keep it: if the button is no longer pressed when the car is back in `HOLD`, nothing happens.

> [!NOTE]
> A priority settles which transition fires. It does not say whether the machine may take that path: that stays a question for the conditions.

## Check yourself

```quiz
question: In the lift, both calls arrive on the same scan. Where does the car go?
options:
  - { text: 'Down: the transition for Call1 has the lower number', correct: true, feedback: 'Yes. In the run, GoDown came ON one scan later, at 6.1 s, and GoUp stayed OFF.' }
  - { text: 'Up: the call from the upper floor is the later one', feedback: 'Neither call is later: both are TRUE on the same scan. The number decides, and the transition for Call2 has number 20.' }
  - { text: 'Down first, and then up, to serve both calls', feedback: 'A call that lost is not kept. In the run the car stayed in HOLD after the down run.' }
```

```quiz
question: The two priority numbers of the lift are swapped, 20 for Call1 and 10 for Call2. Both calls arrive together. What does the car do?
options:
  - { text: 'It goes up', correct: true, feedback: 'Right. In the run with the numbers swapped, GoUp came ON at 6.1 s and GoDown never came ON.' }
  - { text: 'It goes down, because the conditions did not change', feedback: 'The conditions did not change, but the transition for Call2 is now tested first and it fires.' }
  - { text: 'It stays in HOLD, because the two numbers cancel each other', feedback: 'A number is not a vote. The lowest one is tested first, and its condition is TRUE.' }
```

## What you will do in the practice

The chart of the practice sends parts to two bays through two gates, and only the path to the large bay is drawn. You will make every part that is not large open the small-part gate, and a large part only the large-part gate, then press {{ui:learn.check}}. A part arrives when `Start` is pressed at {{t:10}} ms with `IsLarge` off, and another at {{t:110}} ms with `IsLarge` on.
