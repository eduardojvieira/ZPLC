## Messages through a broker

**MQTT** lets devices pass short messages without talking to each other. A server called the **broker** sits in the middle. A **message** has a **topic**, a name such as `greenhouse/vent`, and a **payload**, a piece of text such as `OPEN`. A device **publishes** a payload to a topic. Every device whose **subscription** to that topic holds at that moment receives it. A message published earlier is not delivered to a subscription that starts later.

A PLC program uses three blocks, and they come in two kinds:

- `MQTT_CONNECT` is a **service block**. While its `EN` is TRUE, it reports on every scan whether the session with the broker is up: `DONE` is TRUE while it is.
- `MQTT_SUBSCRIBE` is a service block too. `DONE` is TRUE while the subscription to its `TOPIC` holds. `VALID` is TRUE for exactly one scan for each message that arrives, and `PAYLOAD` keeps the text of the last message.
- `MQTT_PUBLISH` is a **request block**. One rising edge of its `EN` sends one message, with its `TOPIC` and `PAYLOAD`, and `DONE` says that the client accepted it. While `EN` stays TRUE the result is held and nothing is sent again.

All three also have `ERROR`. In this course `QOS` is 0 and `RETAIN` is FALSE. The broker handles a message in real time while the simulation plays its time faster, so the answer comes one or many scans after the call, and how many changes from one run to the next. In the simulation the program talks to a broker that ZPLC starts on this computer.

## A text is a value

A `TOPIC` and a `PAYLOAD` are texts, and a text has its own type, `STRING`. A text written in the program, a literal, goes between single quotes, such as `'OPEN'`. A pin of type `STRING`, such as the `PAYLOAD` of `MQTT_SUBSCRIBE`, holds a text, and a variable `Msg : STRING;` can keep a copy of it: ZPLC compiled and ran a program with `Msg := Watch.PAYLOAD;`.

`=` is TRUE when two texts have the same characters in the same order, and `<>` is TRUE when they differ. The case counts: in a run, `'open' = 'OPEN'` was FALSE, and `'OPEN' <> 'SHUT'` was TRUE. The lesson on the text of an alarm, later in this module, goes further with texts.

## Worked example

A greenhouse controller has a button `Report`. When it is pressed, the program publishes `OPEN` to the topic `greenhouse/vent`, and the same program subscribes to that topic, so the message comes back. `Online` shows the session, `Watching` the subscription, `Sent` the publish and `Got` the arrival of `OPEN`. `Fault` lights when any block fails.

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

The session is called on every scan with `EN := TRUE`, and the subscription starts once the session is up. The publisher waits for the button. The last two outputs read the pins of the blocks.

ZPLC ran this program against the broker of the simulation, with `Report` pressed at 5 s and released at 7 s. `Online` went ON in the first scan. `Watching` went ON within a second. `Sent` went ON at 5.99 s, and `Got` was ON in that same scan, for a single scan; in other runs `Got` came one or two scans after `Sent`. `Sent` stayed ON until `Report` was released, and `Got` did not come ON again: the message was sent once, although the button was held for two seconds. `Fault` stayed OFF. The times change from one run to the next, because the broker answers in real time: in 28 runs `Sent` went ON from 0.03 s to 1.56 s after the press.

```timing
span: 10000
signals:
  - { name: Report, edges: [5000, 7000] }
  - { name: Watching, edges: [660] }
  - { name: Sent, edges: [5990, 7000] }
  - { name: Got, edges: [5990, 6000] }
caption: One run of the greenhouse. The message comes back once, and Got lasts one scan
```

## Common mistakes

- Using `PAYLOAD` without `VALID`. `PAYLOAD` keeps the last message, so a check on it alone, `Watch.PAYLOAD = 'OPEN'`, was ON from the arrival of the message until the end of the run, and said nothing about a new message.
- Subscribing to another topic. With the subscription on `greenhouse/fan`, `Sent` went ON and `Watching` went ON, but `Got` never did.
- Comparing with other text. Comparing the payload with `'Open'` instead of `'OPEN'` left `Got` OFF for the whole run.

## Check yourself

```quiz
question: In the run, Report was held for two seconds. How many times was Got ON?
options:
  - { text: 'Once, for a single scan', correct: true, feedback: 'Yes. One rising edge of EN sends one message, and VALID is TRUE for exactly one scan for each message.' }
  - { text: 'On every scan while Report was held', feedback: 'EN sends a message only on its rising edge. While it stays TRUE nothing is sent again, so nothing new arrives.' }
  - { text: 'Never, because the button was held', feedback: 'The message was sent on the rising edge, when the button was pressed, and it came back once.' }
```

```quiz
question: A program subscribes to greenhouse/fan and the button publishes to greenhouse/vent. What happens when the button is pressed?
options:
  - { text: 'The message is sent, but it is not delivered to this subscription', correct: true, feedback: 'Yes. In the run with this change Sent went ON, and Got stayed OFF.' }
  - { text: 'Fault goes ON, because the topics differ', feedback: 'Two topics are valid. Fault stayed OFF in the run: nothing failed, the message simply went to a topic that this program does not listen to.' }
  - { text: 'The broker delivers it to the first subscription it finds', feedback: 'A message goes only to subscriptions to its own topic.' }
```

## What you will do in the practice

A control room sends the command `START` on the topic `plant/cmd`. The starting program already joins the broker and subscribes to that topic. You will publish `START` to it when `Send` is ON and the subscription holds, show the publish in `Published`, and make `Heard` come ON when the command comes back and stay ON afterwards. `Failed` must show an error of any of the three blocks. The scenario runs for {{t:40000}} ms and gives each step a window to happen, not one exact scan. Then press {{ui:learn.check}}.

On Windows the simulator has no Modbus or MQTT blocks, so {{ui:learn.check}} cannot run this lesson there. You can read it and write the program. To run it, open the lesson on Linux or macOS.
