## A request that answers later

**Modbus TCP** is a way for a PLC to ask another device for a number. The PLC is the client. The device, a drive or a meter, is the server, and it keeps numbered **holding registers**. A request either reads one register or writes one.

A program cannot stop and wait for the network: the scan has to finish. So a communication block never waits. It starts the request, and the answer shows up in a later scan. The Modbus blocks share these pins:

| Pin      | Direction | Meaning                                                               |
| -------- | --------- | --------------------------------------------------------------------- |
| `EN`     | Input     | A rising edge starts one request.                                     |
| `BUSY`   | Output    | TRUE from the request until its result.                               |
| `DONE`   | Output    | TRUE when the request finished without error.                         |
| `ERROR`  | Output    | TRUE when the request failed.                                         |
| `STATUS` | Output    | The code of the last request: 0 is OK, and it is not 0 while it runs. |
| `VALUE`  | In or out | The register value: an input to write, an output after a read.        |

`MB_READ_HREG` reads one holding register and gives it in `VALUE`. `MB_WRITE_HREG` writes `VALUE` into one. Both are told where to go by `PROTO` (1 for TCP), `SLAVE_ID`, `ADDR` (the register number), `COUNT` (1: one register per request), `HOST` and `PORT`. Declare the block as an instance in `VAR` and call it on every scan, as you do with a timer.

Three rules cover the handshake. One rising edge of `EN` makes one request, and while `EN` stays TRUE the result is held and nothing is asked again. When `EN` falls, `DONE` and `ERROR` are cleared. Use `VALUE` only while `DONE` is TRUE.

In the simulation the program talks to a Modbus server that ZPLC starts on this computer. Every request reaches it, whatever address the block names.

## Worked example

A conveyor drive keeps its actual speed in register 40. The program reads it when the operator raises `Poll`, tells the operator that the drive answered, lights `Stopped` when the drive reports a speed of 0, and lights `Fault` when the request fails.

```st
PROGRAM DriveWatch
VAR_INPUT Poll AT %I0.0 : BOOL; END_VAR
VAR_OUTPUT Answered AT %Q0.0 : BOOL; Stopped AT %Q0.1 : BOOL; Fault AT %Q0.2 : BOOL; END_VAR
VAR Speed : MB_READ_HREG; END_VAR

Speed(EN := Poll, PROTO := 1, SLAVE_ID := 3, ADDR := 40, COUNT := 1, HOST := '192.168.0.20', PORT := 502);
Answered := Speed.DONE;
Stopped := Speed.DONE AND (Speed.VALUE = 0);
Fault := Speed.ERROR;
END_PROGRAM
```

The first line makes the request when `Poll` rises. The next three read the pins of the block after the call: `Stopped` needs both the answer and a value of 0.

ZPLC ran this program against the server of the simulation, which holds 0 in a register that nobody has written. `Poll` rose at 1 s. `BUSY` was TRUE in the scan where `Poll` rose, and in a later scan `Answered` and `Stopped` went ON. They stayed ON while `Poll` stayed TRUE and went OFF in the scan where `Poll` fell, at 3 s. A pulse of `Poll` one scan long at 4 s still got its answer: `Answered` was ON for one scan, just after the pulse ended. `Fault` stayed OFF. The server answers in real time, so in other runs the answer came two or three scans after the edge.

```timing
span: 6000
signals:
  - { name: Poll, edges: [1000, 3000, 4000, 4010] }
  - { name: Answered, edges: [1010, 3000, 4010, 4020] }
  - { name: Stopped, edges: [1010, 3000, 4010, 4020] }
caption: In this run each read answered one scan after the rising edge of Poll
```

## Common mistakes

- Reading `VALUE` without `DONE`. With `Stopped := Speed.VALUE = 0`, `Stopped` was ON from the first scan, before any request had been made, because `VALUE` starts at 0.
- Expecting a held `EN` to read again. In a run where another block wrote 5 into register 40 at 2 s, while `Poll` was still TRUE, `Stopped` stayed ON until `Poll` fell. The new request at 4 s read 5.
- Asking for more than one register. With `COUNT := 2`, `Fault` went ON in the same scan as the rising edge of `Poll`, and `Answered` never did.

## Check yourself

```quiz
question: Poll rises at 1 s and stays TRUE until 3 s. What does Answered do?
options:
  - { text: 'It goes ON one or a few scans after 1 s, when the answer comes, and stays ON until Poll falls', correct: true, feedback: 'Yes. The result is held while EN stays TRUE, and it is cleared in the scan where EN falls.' }
  - { text: 'It goes ON in the same scan as Poll', feedback: 'The answer comes in a later scan. In the run BUSY was TRUE in the scan where Poll rose, and Answered went ON in a later scan.' }
  - { text: 'It pulses ON every scan, because the block asks again each time', feedback: 'One rising edge makes one request. While Poll stays TRUE nothing is asked again.' }
```

```quiz
question: Why does Stopped use Speed.DONE AND (Speed.VALUE = 0), and not Speed.VALUE = 0 alone?
options:
  - { text: 'VALUE is 0 before any request has finished, so it says nothing until DONE is TRUE', correct: true, feedback: 'Yes. Without DONE, Stopped was ON from the first scan of the run.' }
  - { text: 'Because VALUE can only be read together with BUSY', feedback: 'BUSY does not gate VALUE. The pin that says the value is valid is DONE.' }
  - { text: 'Because comparisons in Structured Text need an AND', feedback: 'A comparison stands alone. The AND is there to wait for the answer.' }
```

## What you will do in the practice

A test bench writes the number 1234 into register 8 when `Send` turns ON. The starting program already makes that write and shows it in `Written`. You will read the register back, with no button to press, as soon as the write has finished. `Match` must turn ON when the value that came back is 1234, and `Failed` must turn ON when either request reports an error. The scenario runs for {{t:20000}} ms and gives `Written` and `Match` a window to turn ON, not one exact scan. `Written` comes first: the read is an exchange of its own, so there must be a moment with `Written` ON and `Match` still OFF. Then press {{ui:learn.check}}.

On Windows the simulator has no Modbus or MQTT blocks, so {{ui:learn.check}} cannot run this lesson there. You can read it and write the program. To run it, open the lesson on Linux or macOS.
