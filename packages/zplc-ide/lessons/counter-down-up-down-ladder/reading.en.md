## Counts that go both ways

Some counts only go up: the strokes of a press since its last oiling. Others go down: the snacks left in a vending machine, the labels left on a roll. And some go both ways: the cars in a car park, the boxes on a shelf that is filled and emptied. The lesson of counting one event at a time, with the rising edge, still holds. What changes is the direction, and what the machine does when the count reaches its ends.

Every counter keeps a number, the **current value**, written `CV`. Each one also has a **preset value**, written `PV`, that marks its other end, and one or two outputs that say when the count has arrived at an end. In a rung a counter is a block, like the CTU of the pulse counter lesson: you place it, bind it to an instance, feed one input from the contacts before it and set the other pins. If you have read the ST lesson on CTD and CTUD, these are the same blocks drawn as rungs.

## Counting down: the CTD

The **CTD**, the down counter, has three inputs and two outputs. The block is called on every scan, and the rung after it reads its output.

- **CD**, count down, a BOOL. Each rising edge of CD takes one away from CV.
- **LD**, load, a BOOL. While LD is TRUE, CV is PV.
- **PV**, the preset value, an INT: the number that CV takes when it is loaded.
- **Q**, a BOOL, TRUE while CV is zero or below.
- **CV**, an INT: the count now.

A CTD that has never been loaded starts with CV at zero, so its Q is TRUE from the first scan: it says "empty" until something loads it.

## Worked example

A vending machine holds four snacks. A sensor in the tray, `Dropped`, is TRUE while a snack falls. When the operator refills the machine a key switch, `Refill`, is turned. The lamp `SoldOut` is ON when no snack is left. In the rung, the contact of `Dropped` feeds `CD` of the block `Stock`, `LD` is wired to `Refill`, `PV` is four and the coil `SoldOut` takes `Q`.

```ld-figure
src: reading/snack-machine.ld.json
caption: Dropped feeds CD of the CTD block Stock, Refill loads it with four, and Q drives SoldOut
```

Try it in the lab: turn `Refill`, press `Dropped` four times and then once more.

```ld-try
src: reading/snack-machine.ld.json
inputs:
  - { name: Dropped, kind: push }
  - { name: Refill, kind: push }
outputs: [SoldOut]
timing: [Dropped, Refill, SoldOut]
caption: A refill loads four; the fourth sale lights SoldOut
```

ZPLC ran this program against a scenario with five signals at the tray and two refills. `SoldOut` was ON from the first scan, because nothing had loaded the counter yet. The first refill, at {{t:100}} ms, loaded four and `SoldOut` went OFF at once. The sales at {{t:400}}, {{t:800}} and {{t:1200}} ms took the count to three, two and one. The third sensor signal lasted {{t:300}} ms and still counted once. The fourth sale, at {{t:1700}} ms, took CV to zero and `SoldOut` came ON.

The scenario then sent a fifth signal, at {{t:2100}} ms, as if a hand had passed the tray. CV went to minus one and `SoldOut` stayed ON: the counter does not stop at zero, and `Q` is TRUE while CV is zero or below. The second refill, at {{t:2500}} ms, loaded four again and `SoldOut` went OFF.

```timing
span: 2800
signals:
  - { name: Refill, edges: [100, 200, 2500, 2600] }
  - { name: Dropped, edges: [400, 500, 800, 900, 1200, 1500, 1700, 1800, 2100, 2200] }
  - { name: SoldOut, edges: [0, 100, 1700, 2500] }
marks:
  - { from: 100, to: 1700, label: 'CV 4 → 0' }
  - { from: 2100, to: 2500, label: 'CV -1' }
caption: A refill loads four, four sales take the count to zero, and a fifth signal takes it below zero
```

## Counting both ways: the CTUD

The **CTUD**, the up and down counter, is a CTU and a CTD in one block, with one CV and one PV. It has five inputs and three outputs.

- **CU**, count up, a BOOL. Each rising edge of CU adds one to CV.
- **CD**, count down, a BOOL. Each rising edge of CD takes one away.
- **R**, reset, a BOOL. While R is TRUE, CV is zero.
- **LD**, load, a BOOL. While LD is TRUE, CV is PV.
- **PV**, the preset value, an INT: the top of the count.
- **QU**, a BOOL, TRUE while CV is at PV or above.
- **QD**, a BOOL, TRUE while CV is zero or below.
- **CV**, an INT: the count now.

On a shelf of boxes, the contact of `BoxIn` feeds `CU` of the block `Level`, `CD` is wired to `BoxOut`, `R` to `ClearShelf`, `LD` is FALSE and `PV` is three. The output `QU` is written to the lamp `ShelfFull` and `QD` to `ShelfEmpty`.

```ld-figure
src: reading/shelf.ld.json
caption: BoxIn feeds CU and BoxOut feeds CD of the CTUD block Level; QU lights ShelfFull and QD lights ShelfEmpty
```

ZPLC ran this program and this is what the count and its outputs did:

| What came in         | CV  | QU  | QD  |
| -------------------- | --- | --- | --- |
| Nothing yet          | 0   | OFF | ON  |
| Two edges on CU      | 2   | OFF | OFF |
| Three edges on CU    | 3   | ON  | OFF |
| Five edges on CU     | 5   | ON  | OFF |
| Then two edges on CD | 3   | ON  | OFF |
| Then one more        | 2   | OFF | OFF |
| Then two more        | 0   | OFF | ON  |
| Then two more        | -2  | OFF | ON  |

The count went past PV, up to five, and below zero, down to minus two. `QU` and `QD` follow the count: neither one stops it. Try it in the lab.

```ld-try
src: reading/shelf.ld.json
inputs:
  - { name: BoxIn, kind: push }
  - { name: BoxOut, kind: push }
  - { name: ClearShelf, kind: push }
outputs: [ShelfFull, ShelfEmpty]
timing: [BoxIn, BoxOut, ShelfFull, ShelfEmpty]
caption: 'Press BoxIn four times and BoxOut five times: the counter does not stop at either end'
```

What else the runs showed:

- A rising edge of CU and a rising edge of CD in the same scan cancel each other: CV stayed at two.
- While R was TRUE, CV was zero and the edges that came on CU were not counted. A signal that was already TRUE when R fell was not counted either: the input has to fall and rise again.
- A TRUE on LD set CV to PV, three. With R and LD both TRUE, CV was zero: R won.
- A block in a rung is called on every scan, whether or not power reaches the rung, so a reset or a load is seen even when the contacts before the block are open.

## Common mistakes

- Reading `Q` of a CTD as "there is stock". It is TRUE when CV is zero or below, which is also the state before the first load.
- Forgetting to load a CTD. It starts at zero, so it says "empty" until LD loads PV.
- Expecting the count to stop at zero or at PV. In the runs it went to minus two and to five with PV at three.
- Expecting CU or CD to win when both rise in the same scan. They cancel.
- Holding LD or R and expecting the counter to count. While one of them is TRUE it ignores the edges.

## Check yourself

```quiz
question: A CTD with PV set to four has been loaded, and then five rising edges arrive on CD. What are Q and CV?
options:
  - { text: 'Q is TRUE and CV is -1', correct: true, feedback: 'Yes. In the run of the vending machine the fourth sale took CV to zero and the fifth took it to minus one, with SoldOut still ON.' }
  - { text: 'Q is TRUE and CV is 0', feedback: 'A CTD does not stop at zero. The fifth edge took one more away.' }
  - { text: 'Q is FALSE and CV is 4', feedback: 'CV reaches four only when the counter is loaded. The edges take it down from there.' }
```

```quiz
question: A CTUD holds CV = 2. In one scan CU and CD both rise. What is CV after that scan?
options:
  - { text: '2', correct: true, feedback: 'Right. In the run the two edges cancelled and CV stayed at two.' }
  - { text: '3', feedback: 'The edge of CD counts too, so one is added and one is taken away.' }
  - { text: '1', feedback: 'The edge of CU counts too, so one is taken away and one is added.' }
```

```quiz
question: A CTD has never been loaded and its CD input has not changed. What is its Q?
options:
  - { text: 'TRUE', correct: true, feedback: 'Yes. CV starts at zero, and Q is TRUE while CV is zero or below. In the run of the vending machine SoldOut was ON before the first refill.' }
  - { text: 'FALSE', feedback: 'Q is FALSE only while CV is above zero, and nothing has loaded a value yet.' }
  - { text: 'It depends on PV', feedback: 'PV is used only when the counter is loaded. Until then CV is zero.' }
```

## What you will do in the practice

A car park has three spaces, a sensor at the entry, a sensor at the exit and a Clear button that the attendant presses at closing time. The starting program has no rung. You will make the lamps Full and Empty show what is inside, decide what the signals of the sensors may and may not change, and then press {{ui:learn.check}}. The scenario lasts {{t:2900}} ms: it sends signals at the entry and at the exit, and presses Clear once.
