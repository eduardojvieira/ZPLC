/**
 * WebSerial Uploader for ZPLC
 *
 * Implements the serial communication protocol for uploading bytecode
 * to a ZPLC-enabled Zephyr device.
 *
 * Protocol:
 *   1. Stop any running program: "zplc stop" (sent blind and repeated until confirmed)
 *   2. Prepare buffer: "zplc load <size>\n"
 *   3. Send hex chunks: "zplc data <hex>\n" (max 32 bytes per chunk = 64 hex chars)
 * The program remains stopped after transfer. Execution is a separate,
 * explicit operator action.
 *
 * Each command returns "OK: ..." on success or "ERROR: ..." on failure.
 */

// Type augmentation for WebSerial API
declare global {
  interface Navigator {
    serial: Serial;
  }

  interface Serial {
    requestPort(options?: SerialPortRequestOptions): Promise<SerialPort>;
    getPorts(): Promise<SerialPort[]>;
  }

  interface SerialPortRequestOptions {
    filters?: SerialPortFilter[];
  }

  interface SerialPortFilter {
    usbVendorId?: number;
    usbProductId?: number;
  }

  interface SerialPort {
    readable: ReadableStream<Uint8Array> | null;
    writable: WritableStream<Uint8Array> | null;
    open(options: SerialOptions): Promise<void>;
    close(): Promise<void>;
    getInfo(): SerialPortInfo;
    setSignals(signals: SerialOutputSignals): Promise<void>;
    getSignals(): Promise<SerialInputSignals>;
  }

  interface SerialOutputSignals {
    dataTerminalReady?: boolean;
    requestToSend?: boolean;
    break?: boolean;
  }

  interface SerialInputSignals {
    dataCarrierDetect: boolean;
    clearToSend: boolean;
    ringIndicator: boolean;
    dataSetReady: boolean;
  }

  interface SerialOptions {
    baudRate: number;
    dataBits?: number;
    stopBits?: number;
    parity?: 'none' | 'even' | 'odd';
    bufferSize?: number;
    flowControl?: 'none' | 'hardware';
  }

  interface SerialPortInfo {
    usbVendorId?: number;
    usbProductId?: number;
  }
}

import { STORING_TIMEOUT_MS } from '../runtime/link/deviceLink';
import { commandTimeoutMs } from '../runtime/serialAdapterTypes';
import { getUploadCommandSet, isPartTaken, isReadyFor } from '../runtime/uploadProtocol';
import { runStop } from '../runtime/stopText';
import { SPOIL_LINE } from '../runtime/shellText';
import { abortable, sleepFor } from '../runtime/abortable';
import { DeployInterruptedError, StopCancelledError, StopInterruptedError } from '../runtime/stopErrors';
import { t } from '../i18n';
import { SERIAL_VENDORS } from './serialVendors';
import { formatChunkTrace, sanitizeUploadTraceCommand, sanitizeUploadTraceText, type UploadTraceCallback } from '../runtime/uploadTrace';

/** Maximum bytes per data chunk (16 bytes = 32 hex characters) - reduced for stability */
const MAX_CHUNK_SIZE = 16;

/**
 * Connection state for the serial port
 */
export interface SerialConnection {
  port: SerialPort;
  writer: WritableStreamDefaultWriter<Uint8Array>;
  isConnected: boolean;
  // Internal: accumulated receive buffer
  _rxBuffer: string;
  // Internal: reader running in background
  _readerTask: Promise<void> | null;
  // Internal: reader used to stop the background task during disconnect
  _reader: ReadableStreamDefaultReader<Uint8Array> | null;
  // Internal: abort controller to stop reader
  _abortController: AbortController;
  // Internal: live data listeners for non-destructive stream observation
  _dataListeners: Set<(chunk: string) => void>;
  // Internal: a command of this connection got no answer in time, and its answer can still come (receivedFor)
  gaveUp?: boolean;
  // Internal (checkedCommand.ts): something can stand on the line of the shell, or an earlier echo can still come; and the marks typed
  lineUnknown?: boolean;
  marks?: number;
  /** The refused mark of the closing line, until the next job sees its echo. */
  lineMark?: string;
  // Internal: one-shot notification for an unexpected reader termination
  onReaderTerminated?: (reason: string) => void;
}

/**
 * What the board sent for `command`. The shell echoes a command when it takes it, before its answer, so once a command got no answer in
 * time only what follows the echo of this one counts: the answer that was missed can still come. A long echo is wrapped by the shell.
 */
export function receivedFor(connection: SerialConnection, command: string): string {
  const received = connection._rxBuffer;
  if (!connection.gaveUp) return received;
  const letters = [...command].map((letter) => letter.replace(/[\\^$.*+?()[\]{}|]/, '\\$&'));
  const last = [...received.matchAll(new RegExp(`${letters.join('(?:\\r\\n)?')}(?=\\r?\\n)`, 'g'))].at(-1);
  return last ? received.slice(last.index + last[0].length) : '';
}

/**
 * A command of `connection` got no answer in time. From here on an answer is known by the echo of its command, so the echo is asked for:
 * somebody can have turned it off in the Terminal. The board runs this line after the command that it did not answer yet. If the Enter of
 * that command is what was lost, the two are one line, which the shell refuses.
 */
export function giveUpOn(connection: SerialConnection | null): void {
  if (!connection?.isConnected) return;
  connection.gaveUp = true;
  connection.lineUnknown = true;
  connection.writer.write(new TextEncoder().encode('shell echo on\r\n')).catch(() => undefined); // the port can be lost by now
}

export interface UploadBytecodeOptions {
  hasSchedulerSupport?: boolean;
  trace?: UploadTraceCallback;
  onStoring?: () => void;
  signal?: AbortSignal;
}

/**
 * Upload progress callback
 */
export type ProgressCallback = (
  stage: 'connecting' | 'stopping' | 'loading' | 'sending' | 'complete' | 'error',
  progress: number,
  message: string,
) => void;

/**
 * Check if WebSerial is supported in this browser
 */
export function isWebSerialSupported(): boolean {
  return 'serial' in navigator;
}

/**
 * Request user to select a serial port
 * @returns SerialPort or null if cancelled
 */
export async function requestPort(): Promise<SerialPort | null> {
  if (!isWebSerialSupported()) {
    throw new Error('WebSerial is not supported in this browser. Use Chrome or Edge.');
  }

  try {
    const port = await navigator.serial.requestPort({
      filters: SERIAL_VENDORS.map((vendor) => ({ usbVendorId: vendor.id })),
    });
    return port;
  } catch (e) {
    if (e instanceof Error && e.name === 'NotFoundError') {
      return null;
    }
    throw e;
  }
}

/**
 * Start a background task that continuously reads from the port
 * and accumulates data into the connection's buffer
 */
function startReaderTask(connection: SerialConnection): void {
  if (!connection.port.readable) {
    console.error('[WebSerial] Port is not readable!');
    return;
  }

  const reader = connection.port.readable.getReader();
  const decoder = new TextDecoder();

  // Store reader reference so we can cancel it on disconnect
  connection._reader = reader;

  debugLog('[WebSerial] Starting background reader...');

  connection._readerTask = (async () => {
    let unexpectedTermination = false;
    try {
      while (connection.isConnected) {
        const { value, done } = await reader.read();
        if (done) {
          debugLog('[WebSerial] Reader done signal received');
          unexpectedTermination = connection.isConnected;
          break;
        }
        if (!connection.isConnected) {
          debugLog('[WebSerial] Connection closed during read');
          break;
        }
        if (value) {
          const text = decoder.decode(value);
          connection._rxBuffer += text;
          connection._dataListeners.forEach((listener) => listener(text));
          // Keep buffer from growing too large (keep last 10KB)
          if (connection._rxBuffer.length > 10000) {
            connection._rxBuffer = connection._rxBuffer.slice(-5000);
          }
        }
      }
    } catch (e) {
      // Only log errors if we're still supposed to be connected
      if (connection.isConnected) {
        console.error('[WebSerial] Reader error:', e);
        unexpectedTermination = true;
      }
    } finally {
      debugLog('[WebSerial] Reader task ending');
      try {
        reader.releaseLock();
      } catch {
        // Ignore
      }
      connection._reader = null;
      if (unexpectedTermination && connection.isConnected) {
        connection.isConnected = false;
        const onReaderTerminated = connection.onReaderTerminated;
        connection.onReaderTerminated = undefined;
        onReaderTerminated?.('Serial reader terminated unexpectedly');
      }
    }
  })();
}

/**
 * Connect to a serial port
 */
export async function connect(port: SerialPort, baudRate: number = 115200): Promise<SerialConnection> {
  await port.open({ baudRate });
  let connection: SerialConnection | null = null;
  try {
    if (!port.readable || !port.writable) {
      throw new Error('Port is not readable/writable');
    }

    // Set DTR and RTS signals
    try {
      await port.setSignals({ dataTerminalReady: true, requestToSend: true });
      debugLog('[WebSerial] DTR/RTS signals set');
    } catch (e) {
      console.warn('[WebSerial] Could not set DTR/RTS signals:', e);
    }

    const writer = port.writable.getWriter();
    connection = {
      port,
      writer,
      isConnected: true,
      _rxBuffer: '',
      _readerTask: null,
      _reader: null,
      _abortController: new AbortController(),
      _dataListeners: new Set(),
    };

    // Start background reader
    startReaderTask(connection);

    // Give the device a moment to initialize
    await new Promise((r) => setTimeout(r, 200));

    // Wake the shell with a refused line that clears what stood before its Enter: a bare newline would run it.
    const encoder = new TextEncoder();
    debugLog('[WebSerial] Sending wake-up spoil line...');
    await writer.write(encoder.encode(SPOIL_LINE));

    // Wait for any response
    await new Promise((r) => setTimeout(r, 500));

    if (!connection.isConnected) {
      throw new Error('Serial reader terminated during connection startup');
    }

    debugLog('[WebSerial] After wake-up, buffer has:', connection._rxBuffer.length, 'bytes');
    debugLog('[WebSerial] Buffer contents:', sanitizeUploadTraceText(connection._rxBuffer.slice(0, 200)));

    // Clear any startup messages
    connection._rxBuffer = '';
    debugLog('[WebSerial] Connected and ready');

    return connection;
  } catch (error) {
    try {
      if (connection) {
        await disconnect(connection);
      } else {
        await port.close();
      }
    } catch (cleanupError) {
      console.warn('[WebSerial] Error cleaning up failed connection:', cleanupError);
    }
    throw error;
  }
}

export function addDataListener(connection: SerialConnection, listener: (chunk: string) => void): void {
  connection._dataListeners.add(listener);
}

export function removeDataListener(connection: SerialConnection, listener: (chunk: string) => void): void {
  connection._dataListeners.delete(listener);
}

/**
 * Disconnect from a serial port
 */
export async function disconnect(connection: SerialConnection): Promise<void> {
  debugLog('[WebSerial] Disconnecting...');
  connection.isConnected = false;

  // Cancel the reader to unblock the read() call
  const reader = connection._reader;
  if (reader) {
    try {
      debugLog('[WebSerial] Cancelling reader...');
      await reader.cancel();
    } catch (e) {
      console.warn('[WebSerial] Error cancelling reader:', e);
    }
  }

  // Release writer lock
  try {
    connection.writer.releaseLock();
  } catch {
    // Ignore - may already be released
  }

  // Wait for reader task to finish (with timeout)
  if (connection._readerTask) {
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 1000));
    await Promise.race([connection._readerTask.catch(() => {}), timeout]);
  }

  // Close the port
  try {
    await connection.port.close();
    debugLog('[WebSerial] Port closed');
  } catch (e) {
    console.warn('[WebSerial] Error closing port:', e);
    throw e;
  }

  debugLog('[WebSerial] Disconnect complete');
}

/**
 * Wait for a response matching our expected pattern
 *
 * The Zephyr shell sends responses with various formats:
 * - Echo of the command (can be mixed with input)
 * - Response line starting with OK:, ERROR:, or WARN:
 * - Prompt (uart:~$ ) which may appear before/after response
 *
 * We need to be flexible and find the response anywhere in the buffer.
 */
async function waitForResponse(connection: SerialConnection, command: string, timeoutMs: number, signal?: AbortSignal): Promise<string> {
  const startTime = Date.now();

  // Regex to strip ANSI escape codes
  // eslint-disable-next-line no-control-regex
  const ansiRegex = /\x1B\[[0-9;]*[a-zA-Z]/g;

  // Regex to find response patterns anywhere in the buffer
  // Match OK:, ERROR:, or WARN: followed by anything until newline, which has to be there: a line still on its way has no whole numbers
  const responseRegex = /(OK:|ERROR:|WARN:)[^\r\n]*(?=[\r\n])/;

  while (Date.now() - startTime < timeoutMs) {
    if (signal?.aborted) throw new StopInterruptedError();
    // Clean the buffer of ANSI codes first
    const cleanBuffer = receivedFor(connection, command).replace(ansiRegex, '');

    // Search for response pattern anywhere in buffer
    const match = cleanBuffer.match(responseRegex);

    if (match) {
      const response = match[0].trim();
      debugLog('[WebSerial] Found response:', sanitizeUploadTraceText(response));

      // Find where this response ends in the buffer and clear up to there
      const responseEnd = cleanBuffer.indexOf(response) + response.length;
      // Find the next newline after the response
      const nextNewline = cleanBuffer.indexOf('\n', responseEnd);
      if (nextNewline >= 0) {
        connection._rxBuffer = cleanBuffer.slice(nextNewline + 1);
      } else {
        connection._rxBuffer = cleanBuffer.slice(responseEnd);
      }

      return response;
    }
    if (connection.isConnected === false) throw new Error('Connection closed');

    // Wait a bit before checking again
    await sleepFor(50, signal);
  }
  if (signal?.aborted) throw new StopInterruptedError();

  // Timeout - log what we received for debugging
  const cleanBuffer = connection._rxBuffer.replace(ansiRegex, '');
  console.error('[WebSerial] Timeout waiting for response.');
  console.error('[WebSerial] Buffer contents (cleaned):', sanitizeUploadTraceText(cleanBuffer));
  console.error('[WebSerial] Buffer length:', cleanBuffer.length);
  giveUpOn(connection);
  throw new Error('Command timeout');
}

/**
 * Send a command and wait for response
 */
async function sendCommand(
  connection: SerialConnection,
  command: string,
  timeoutMs = commandTimeoutMs(command),
  signal?: AbortSignal,
): Promise<string> {
  const encoder = new TextEncoder();

  // Clear buffer before sending
  connection._rxBuffer = '';

  // Send command with newline
  debugLog('[WebSerial] Sending:', sanitizeUploadTraceText(command));
  await abortable(connection.writer.write(encoder.encode(command + '\n')), signal);

  // Give the device a moment to start processing
  await sleepFor(50, signal);

  // Wait for response
  const response = await waitForResponse(connection, command, timeoutMs, signal);
  debugLog('[WebSerial] Response:', sanitizeUploadTraceText(response));

  return response;
}

/**
 * Convert a Uint8Array to hex string
 */
function toHex(data: Uint8Array): string {
  return Array.from(data)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface CertificateUploadBundle {
  caCertPem?: string;
  clientCertPem?: string;
  clientKeyPem?: string;
}

function textToBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

async function uploadSingleCertificate(connection: SerialConnection, kind: 'ca' | 'client' | 'key', content: string): Promise<void> {
  const bytes = textToBytes(content);
  const beginResp = await sendCommand(connection, `zplc cert begin ${kind} ${bytes.length}`);
  if (beginResp.startsWith('ERROR:')) {
    throw new Error(`Cert begin failed for ${kind}: ${beginResp}`);
  }

  let offset = 0;
  while (offset < bytes.length) {
    const chunkSize = Math.min(MAX_CHUNK_SIZE, bytes.length - offset);
    const chunk = bytes.slice(offset, offset + chunkSize);
    const chunkHex = toHex(chunk);
    const chunkResp = await sendCommand(connection, `zplc cert chunk ${chunkHex}`);
    if (chunkResp.startsWith('ERROR:')) {
      throw new Error(`Cert chunk failed for ${kind} at ${offset}: ${chunkResp}`);
    }
    offset += chunkSize;
  }

  const commitResp = await sendCommand(connection, 'zplc cert commit');
  if (commitResp.startsWith('ERROR:')) {
    throw new Error(`Cert commit failed for ${kind}: ${commitResp}`);
  }
}

export async function uploadCertificates(connection: SerialConnection, certs: CertificateUploadBundle): Promise<void> {
  connection._rxBuffer = '';
  if (certs.caCertPem) {
    await uploadSingleCertificate(connection, 'ca', certs.caCertPem);
  }
  if (certs.clientCertPem) {
    await uploadSingleCertificate(connection, 'client', certs.clientCertPem);
  }
  if (certs.clientKeyPem) {
    await uploadSingleCertificate(connection, 'key', certs.clientKeyPem);
  }
}

/**
 * Upload bytecode to the connected device
 */
export async function uploadBytecode(
  connection: SerialConnection,
  bytecode: Uint8Array,
  onProgress?: ProgressCallback,
  options: UploadBytecodeOptions = {},
): Promise<void> {
  const commandSet = getUploadCommandSet(options.hasSchedulerSupport ?? false);
  const trace = options.trace;

  const notify = (stage: Parameters<ProgressCallback>[0], progress: number, message: string) => {
    onProgress?.(stage, progress, message);
  };

  const signal = options.signal;
  let lastPartSent = false;
  const interrupted = () => new DeployInterruptedError(!lastPartSent);
  try {
    // Clear any stale data in the buffer before starting
    connection._rxBuffer = '';

    // Spoil whatever stood on the line before its Enter: a bare newline would run it.
    const encoder = new TextEncoder();
    await abortable(connection.writer.write(encoder.encode(SPOIL_LINE)), signal);
    await sleepFor(200, signal, interrupted);
    connection._rxBuffer = ''; // Clear the prompt that comes back

    // Step 1: Stop any running program
    notify('stopping', 0, 'Stopping current program...');
    trace?.({ kind: 'command', message: sanitizeUploadTraceCommand('zplc stop') });
    const stopResponse = await runStop(connection, { signal });
    trace?.({ kind: 'response', message: stopResponse });

    // Delay to let device settle
    await sleepFor(200, signal, interrupted);

    // Step 2: Prepare to load
    debugLog(`[WebSerial] Starting upload. Bytecode size: ${bytecode.length} bytes`);
    notify('loading', 10, `Preparing to receive ${bytecode.length} bytes...`);
    const loadCommand = `${commandSet.load} ${bytecode.length}`;
    trace?.({ kind: 'stage', message: `Preparing device for ${bytecode.length} upload bytes` });
    trace?.({ kind: 'command', message: sanitizeUploadTraceCommand(loadCommand) });
    const loadResponse = await sendCommand(connection, loadCommand, undefined, signal);
    trace?.({ kind: 'response', message: loadResponse });
    if (!isReadyFor(loadResponse, bytecode.length)) {
      throw new Error(`Load failed: ${loadResponse}`);
    }

    // Step 3: Send data in chunks
    const totalChunks = Math.ceil(bytecode.length / MAX_CHUNK_SIZE);
    let offset = 0;
    let chunkNum = 0;

    while (offset < bytecode.length) {
      // Delay before sending chunk to ensure device is ready
      // The Zephyr shell needs time to process each chunk
      await sleepFor(100, signal, interrupted);

      const chunkSize = Math.min(MAX_CHUNK_SIZE, bytecode.length - offset);
      const chunk = bytecode.slice(offset, offset + chunkSize);
      const hexChunk = toHex(chunk);

      const progress = 10 + Math.floor((chunkNum / totalChunks) * 80);
      notify('sending', progress, `Sending chunk ${chunkNum + 1}/${totalChunks}...`);

      debugLog(`[WebSerial] Sending chunk ${chunkNum + 1}/${totalChunks}: ${hexChunk}`);
      trace?.({
        kind: 'command',
        message: formatChunkTrace(commandSet.data, chunkNum + 1, totalChunks, chunkSize),
      });
      // the last part makes the board store the program before it answers
      const last = offset + chunkSize >= bytecode.length;
      if (last) {
        trace?.({ kind: 'stage', message: t('link.storing', { seconds: STORING_TIMEOUT_MS / 1000 }) });
        options.onStoring?.();
        if (signal?.aborted) throw interrupted();
        lastPartSent = true;
      }
      const dataResponse = await sendCommand(connection, `${commandSet.data} ${hexChunk}`, last ? STORING_TIMEOUT_MS : undefined, signal);
      trace?.({ kind: 'response', message: dataResponse });
      if (!isPartTaken(dataResponse, chunkSize, offset + chunkSize, bytecode.length)) {
        throw new Error(`Data transfer failed at offset ${offset}: ${dataResponse}`);
      }

      offset += chunkSize;
      chunkNum++;
    }

    notify('complete', 100, 'Program deployed; execution remains stopped.');
  } catch (e) {
    const stopped =
      e instanceof DeployInterruptedError
        ? e
        : signal?.aborted || e instanceof StopInterruptedError || e instanceof StopCancelledError
          ? interrupted()
          : null;
    const error = stopped ?? e;
    notify('error', 0, error instanceof Error ? error.message : String(error));
    throw error;
  }
}

/**
 * Get device status
 */
export async function getStatus(connection: SerialConnection): Promise<string> {
  return await sendCommand(connection, 'zplc status');
}

/**
 * Reset the device
 */
export async function resetDevice(connection: SerialConnection): Promise<void> {
  await sendCommand(connection, 'zplc reset');
}

/**
 * Get device version
 */
export async function getVersion(connection: SerialConnection): Promise<string> {
  return await sendCommand(connection, 'zplc version');
}
import { debugLog } from '../utils/debugLog';
