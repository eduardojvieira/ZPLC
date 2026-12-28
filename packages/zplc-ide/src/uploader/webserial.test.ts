import { describe, expect, it } from 'bun:test';

import { runChecked } from '../runtime/checkedCommand';
import { SPOIL_LINE } from '../runtime/shellText';
import { shellLine } from '../test/shellLine';
import { uploadAnswers } from '../test/uploadAnswers';
import type { SerialConnection } from './webserial';
import { connect, disconnect, uploadBytecode } from './webserial';

describe('uploadBytecode', () => {
  it('deploys legacy bytecode stopped without emitting zplc start', async () => {
    const transcript: string[] = [];
    const answer = uploadAnswers();
    const connection = {
      _rxBuffer: '',
      writer: {
        write: async (data: Uint8Array) => {
          const text = new TextDecoder().decode(data);
          const command = text.trim();
          if (command) {
            transcript.push(command);
            const mark = command.includes('zplc stop') ? (/zz\d+"/.exec(command)?.[0] ?? '') : '';
            connection._rxBuffer = mark === '' ? answer(command) : `${command}\r\n${mark}\r\n${answer(command)}`;
          }
        },
      },
    } as unknown as SerialConnection;
    const progress: string[] = [];

    await uploadBytecode(connection, new Uint8Array([0x01, 0x02]), (stage, _value, message) => {
      progress.push(`${stage}:${message}`);
    });

    expect(transcript[0]).toBe(SPOIL_LINE.trim());
    expect(transcript[1]).toBe('\x15\x15zzz"\r\nshell echo on\r\nzz1"\r\nzplc stop');
    expect(transcript.slice(2)).toEqual(['zplc load 2', 'zplc data 0102']);
    expect(transcript).not.toContain('zplc start');
    expect(progress.at(-1)).toBe('complete:Program deployed; execution remains stopped.');
  });
  it('retries its Stop when the board does not answer the first one', async () => {
    const answer = uploadAnswers();
    let stopWrites = 0;
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      writer: {
        write: async (data: Uint8Array) => {
          const text = new TextDecoder().decode(data);
          if (text.includes('zplc stop')) {
            stopWrites += 1;
            const mark = /zz\d+"/.exec(text)?.[0] ?? '';
            connection._rxBuffer = `${mark}\r\n`;
            if (stopWrites > 1) connection._rxBuffer += 'OK: Scheduler stopped\r\n';
            return;
          }
          const command = text.trim();
          if (command) connection._rxBuffer += answer(command);
        },
      },
    } as unknown as SerialConnection;
    await uploadBytecode(connection, new Uint8Array([0x01, 0x02]));
    expect(stopWrites).toBeGreaterThanOrEqual(2);
  }, 3000);
});

describe('COM-029 half a line is no answer', () => {
  /** A board whose answers come in two pieces, cut inside the number, 120 ms apart. */
  const inPieces = () => {
    const answer = uploadAnswers();
    const connection = { _rxBuffer: '', isConnected: true, writer: {} } as unknown as SerialConnection;
    const type = shellLine(
      (text) => {
        connection._rxBuffer += text;
      },
      (line) => {
        const text = answer(line);
        const cut = text.search(/\d/) < 0 ? 5 : text.search(/\d/) + 1;
        connection._rxBuffer += text.slice(0, cut);
        setTimeout(() => (connection._rxBuffer += text.slice(cut)), 120);
      },
    );
    connection.writer.write = async (data) => type(new TextDecoder().decode(data));
    return connection;
  };

  it('for a part of an upload', async () => {
    await uploadBytecode(inPieces(), new Uint8Array(20), undefined, { hasSchedulerSupport: true });
  });

  it('for a command that changes the board', async () => {
    const connection = inPieces();
    expect(await runChecked(connection, 'zplc load 136', 2000)).toBe('OK: Ready to receive 136 bytes');
  });
});

describe('disconnect', () => {
  it('leaves the connection closed and propagates a physical close failure', async () => {
    const closeError = new Error('close failed');
    const readerTerminations: string[] = [];
    const connection = {
      isConnected: true,
      _reader: null,
      _readerTask: null,
      writer: { releaseLock: () => undefined },
      port: {
        close: async () => {
          throw closeError;
        },
      },
      onReaderTerminated: (reason: string) => readerTerminations.push(reason),
    } as unknown as SerialConnection;

    await expect(disconnect(connection)).rejects.toBe(closeError);
    expect(connection.isConnected).toBe(false);
    expect(readerTerminations).toEqual([]);
  });
});

describe('connect', () => {
  it('closes a port opened without readable and writable streams', async () => {
    let closeCalls = 0;
    const port = {
      readable: null,
      writable: null,
      open: async () => undefined,
      close: async () => {
        closeCalls += 1;
      },
    } as unknown as SerialPort;

    await expect(connect(port)).rejects.toThrow('Port is not readable/writable');
    expect(closeCalls).toBe(1);
  });

  it('wakes the shell with SPOIL_LINE and not with bare newlines, so a line left before its Enter cannot run', async () => {
    const writes: string[] = [];
    const port = {
      readable: new ReadableStream<Uint8Array>(),
      writable: new WritableStream<Uint8Array>({
        write: (chunk) => {
          writes.push(new TextDecoder().decode(chunk));
        },
      }),
      open: async () => undefined,
      close: async () => undefined,
      setSignals: async () => undefined,
    } as unknown as SerialPort;
    const connection = await connect(port);
    expect(writes).toEqual([SPOIL_LINE]);
    await disconnect(connection);
  });

  it('reports an unexpected reader completion once and marks the connection closed', async () => {
    let streamController!: ReadableStreamDefaultController<Uint8Array>;
    const port = {
      readable: new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller;
        },
      }),
      writable: new WritableStream<Uint8Array>({ write: async () => undefined }),
      open: async () => undefined,
      close: async () => undefined,
      setSignals: async () => undefined,
    } as unknown as SerialPort;
    const connection = await connect(port);
    const terminations: string[] = [];
    connection.onReaderTerminated = (reason) => terminations.push(reason);

    streamController.close();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(connection.isConnected).toBe(false);
    expect(terminations).toEqual(['Serial reader terminated unexpectedly']);
  });
});
