---
slug: /guides/mqtt-sparkplug
id: mqtt-sparkplug
title: Publish with MQTT and Sparkplug B
sidebar_label: MQTT and Sparkplug B
description: 'Publish variables to a broker and receive values back with a generic MQTT profile or Sparkplug B, with the evidence level of each part.'
tags: [how-to, mqtt, sparkplug, communication]
---

# Publish with MQTT and Sparkplug B

Follow this page to make a controller publish variables of your program to an MQTT broker and take values back from it. It shows how to mark the variables, configure the session and read what the controller sends, for a generic broker profile and for Sparkplug B.

:::warning Evidence level: host and `native_sim`
The following were exercised on the host and on `native_sim`: the client against hostile topics and payloads under each of its five profiles, the decoding of command payloads, the function-block handlers against stand-ins, and the MQTT clients of both the simulation runtime and the controller against brokers written for the tests on a loopback socket. No session with a real broker, no TLS handshake on a board and no Sparkplug B host application is recorded. Bench and manual evidence is still open.
:::

## What you need

- A board with a network interface, and a broker you operate or trust.
- The broker's CA certificate on the device. A controller that was never configured uses TLS on port 8883 and checks the broker's certificate, and MQTT stays off with no broker until an operator names one ([Secure defaults](../runtime/connectivity.md#secure-defaults)).
- To try the program without a board, use the simulation. The application and `zplc-cli test` start an MQTT broker on the loopback interface for the session, so `MQTT_PUBLISH` and `MQTT_SUBSCRIBE` can run against it ([In simulation](../runtime/communication-function-blocks.md#in-simulation)). That broker is for the program, not a test of your real one. The simulator on Windows has no MQTT: there every block answers `STATUS` 3 ([known limit](../getting-started/install.md#known-limit-on-windows-simulator-communication)).

## 1. Mark the variables

Put `{publish}` after the type of a variable the controller sends, and `{subscribe}` after one it receives into.

```st runnable expect="Pressure=2.5" scans=2 scan_ms=10
PROGRAM Line
VAR
    Pressure : REAL {publish};
    Setpoint : REAL {subscribe};
END_VAR

Pressure := Setpoint + 2.5;
END_PROGRAM
```

A value that arrives for a `{subscribe}` variable is written into the process image through the same force-aware interface as every other outside write. A variable you forced keeps its forced value, and the write takes effect at the next scan. The acknowledgement that the broker gets says that the message arrived, not that the value was written ([A write that waits when the scans end](../runtime/scheduler.md#a-write-that-waits-when-the-scans-end)).

What happens to a command that the controller had not confirmed when the link was lost depends on `cleanSession`, with `subscribeQos` 1 or 2:

- **`true`, the default**: the broker forgets the session, so the command can be lost. Send it again after the controller is back.
- **`false`**: the broker keeps the session and sends the command again. The controller does not keep a list of the messages it had, so the same value may be written twice, with 2 as well as with 1. Send values that may be repeated, such as a setpoint, and not steps to add.

In the firmware 2.0.0 and 2.0.1 do not use 2: the controller does not confirm those messages, and at the limit of the broker the commands stop arriving.

## 2. Configure the session

```json zplc-fragment
{
  "communication": {
    "mqtt": {
      "enabled": true,
      "profile": "sparkplug-b",
      "protocolVersion": "3.1.1",
      "transport": "tls",
      "broker": "broker.example.org",
      "port": 8883,
      "clientId": "zplc-line-1",
      "keepAliveSec": 60,
      "cleanSession": true,
      "sessionExpirySec": 0,
      "groupId": "Plant1",
      "topicNamespace": "plant1",
      "publishIntervalMs": 1000,
      "publishQos": 0,
      "subscribeQos": 1,
      "publishRetain": false,
      "securityLevel": "tls-server-verify",
      "lwtEnabled": true,
      "lwtQos": 1,
      "lwtRetain": false
    },
    "bindings": [
      { "name": "Pressure", "symbol": "Pressure", "type": "REAL", "mode": "publish" },
      { "name": "Setpoint", "symbol": "Setpoint", "type": "REAL", "mode": "subscribe" }
    ]
  }
}
```

The documentation check merges this fragment into a project and builds it. Choose the `profile`:

| `profile`               | Use it for                     | Messages                                                                                    |
| ----------------------- | ------------------------------ | ------------------------------------------------------------------------------------------- |
| `sparkplug-b`           | A Sparkplug B host application | Birth, data and death messages with a protobuf payload                                      |
| `generic-broker`        | Any MQTT broker                | One JSON telemetry message                                                                  |
| `aws-iot-core`          | AWS IoT Core                   | The generic messages; AWS IoT Core authenticates a device with a client certificate and key |
| `azure-iot-hub`         | Azure IoT Hub                  | Device-to-cloud messages on the hub's topics                                                |
| `azure-event-grid-mqtt` | Azure Event Grid MQTT          | Telemetry on the topic you name in `azureEventGridTopic`, or on the generic topic           |

Keep `securityLevel` at `tls-server-verify` or stronger. Turning verification off is an explicit setting that a release image refuses, and an image that allows it shows `tls-verify: OFF` in the status ([Connectivity](../runtime/connectivity.md#secure-defaults)).

## 3. Put the settings and the certificate on the board

You put the settings on the board yourself: a deploy does not carry the settings of `communication.mqtt`. Connect the board and type them in [its shell](../operations/shell.md#read-and-change-the-configuration), from a serial terminal or from the **Terminal** tab of ZPLC. For the fragment above, those that differ from the defaults of the firmware ([Secure defaults](../runtime/connectivity.md#secure-defaults)) are:

```bash
zplc config set mqtt_broker broker.example.org
zplc config set mqtt_client_id zplc-line-1
zplc config set mqtt_topic_namespace plant1
zplc config set mqtt_group_id Plant1
zplc config set mqtt_protocol 0
zplc config set mqtt_publish_interval 1000
zplc config set mqtt_subscribe_qos 1
zplc config set mqtt_lwt_enabled 1
zplc config set mqtt_lwt_qos 1
zplc config set mqtt_enabled 1
zplc config save
zplc sys reboot
```

`mqtt_protocol` is 0 for MQTT 3.1.1 and 1 for 5.0. `mqtt_profile` is 0, the default, for `sparkplug-b`, 1 for `generic-broker`, 2 for `aws-iot-core`, 3 for `azure-iot-hub` and 4 for `azure-event-grid-mqtt`. Check what the device holds with:

```bash
zplc mqtt status
zplc cert status
```

`zplc mqtt status` shows the broker, the client identifier and `tls-verify`. A certificate is uploaded in chunks with `zplc cert begin`, `zplc cert chunk` and `zplc cert commit`, as the [device shell guide](../operations/shell.md#install-tls-certificates) describes. No command prints a stored certificate, key or password.

## 4. What the controller sends

`<device>` is the client identifier, or the host name when no client identifier is set. These shapes are read from the firmware and may change, so read them as the contract of this release.

| Profile                          | Telemetry                                          | Commands to a variable                          |
| -------------------------------- | -------------------------------------------------- | ----------------------------------------------- |
| `sparkplug-b`                    | `spBv1.0/<groupId>/DDATA/<device>`, after `NBIRTH` | `spBv1.0/<groupId>/DCMD/<device>/tag_<address>` |
| `generic-broker`, `aws-iot-core` | `<topicNamespace>/telemetry/<device>`              | `<topicNamespace>/cmd/<device>/tag_<address>`   |
| `azure-iot-hub`                  | `devices/<device>/messages/events/`                | `devices/<device>/messages/devicebound/#`       |

A generic message is JSON: `{"profile":"...","ts":<uptime in ms>,"metrics":{"tag_00a0":1.5}}`. A metric is keyed by `tag_` and the four-digit hexadecimal address of the variable in work memory, **not by its name**. The address is in the debug map of the build. The last-will message is published to `.../status/<device>` or, for Sparkplug B, as `NDEATH`.

A Sparkplug B node publishes `NBIRTH` after it connects, with sequence number 0 and a `bdSeq` metric that matches the one in its last will. A rebirth command makes it publish its birth messages again and nothing else.

## Use the function blocks instead

`MQTT_CONNECT` reports the state of the session that the device configuration opens (it does not open it). `MQTT_PUBLISH` sends one message to a topic for each rising edge of `EN`. `MQTT_SUBSCRIBE` keeps a subscription and delivers its messages.

```st runnable expect="Failed=TRUE Code=3" scans=3 scan_ms=10
PROGRAM Alarm
VAR
    Send : MQTT_PUBLISH;
    Failed : BOOL;
    Code : DINT;
END_VAR

Send(EN := TRUE, QOS := 0, RETAIN := FALSE, TOPIC := 'plant1/alarms', PAYLOAD := 'overpressure');
Failed := Send.ERROR;
Code := Send.STATUS;
END_PROGRAM
```

The documentation check runs this program on the bare native runtime, which has no handler for the block, so it ends with `ERROR` TRUE and `STATUS` 3. That shows the block compiles and reports a status, not that a message was delivered. In a ZPLC session the block uses the loopback broker. With the communication blocks on and no broker available, the block answers `STATUS` 10 (not available). `STATUS` 4 means the session is not connected, and 5 means every request slot is in use.

The blocks follow the one handshake of the twelve communication blocks ([Communication function blocks](../runtime/communication-function-blocks.md#the-handshake)):

- `MQTT_PUBLISH` sends one message for each rising edge of `EN`. While `EN` stays TRUE after the result, the result is held and nothing is sent again. Let `EN` fall for one scan to send another. A request in flight completes even if `EN` falls.
- `DONE` means the client accepted the message for sending. The acknowledgement of a QoS 1 or 2 message is not waited for.
- A publish with no result after 5 s is `ERROR` with `STATUS` 2, and a late result is dropped. A message that was queued when the session went down is failed, not sent on the next session.
- `MQTT_CONNECT`, `MQTT_SUBSCRIBE` and `AZURE_C2D_RECV` are service blocks. While `EN` is TRUE they report the state of the session on every scan, and a lost session is `ERROR` with `STATUS` 4 on the scan after the client notices (within the keep-alive interval for a silent loss). `VALID` of `MQTT_SUBSCRIBE` is TRUE for exactly one scan for each new message, and `PAYLOAD` keeps the last one.
- After a loss the client makes one reconnection attempt at a time. It waits up to 5 s for the broker's answer, then 2 s, doubling up to 60 s, before the next attempt.

## What is verified, and what is not

| Part                                                                                                                                                                  | Verified                                                                                                                             | Level                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| Hostile topics and payloads cannot change run state, forces or the loaded program, under all five profiles                                                            | Test of the product's client with spies on every authority                                                                           | Host and `native_sim` |
| Command payloads of every supported type decode, and a malformed one is refused                                                                                       | Unit test of the decoder                                                                                                             | Host and `native_sim` |
| Block handlers: pins, handshake, status codes, bounds, hand-over to the client thread                                                                                 | Test with a stand-in client                                                                                                          | Host and `native_sim` |
| The MQTT client of the controller: session, publish once per request, subscription, refused connection, lost session, reset while busy                                | Run on `native_sim` against a broker written for the test on loopback                                                                | `native_sim`          |
| The MQTT client of the simulation runtime: session, publish, subscribe, loss of the session, reconnection, silent loss, a message published while the session is down | Run against a broker written for the test on loopback, on real sockets, under the address, undefined-behaviour and thread sanitizers | Host                  |
| TLS refuses a non-cryptographic random generator at build time                                                                                                        | Build rule                                                                                                                           | Target build          |
| A session with a real broker, a TLS handshake, a Sparkplug B host application, QoS 1 delivery                                                                         | Not tested                                                                                                                           | None                  |

## See also

- [Connectivity](../runtime/connectivity.md): secure defaults, credentials and what a message can do.
- [Use the cloud blocks](./cloud-blocks.md): provisioning and the Azure and AWS blocks.
- [Project file](../reference/project-file.md): every field of `communication.mqtt`.
- [Safety and limitations](../safety-and-limitations.md).
