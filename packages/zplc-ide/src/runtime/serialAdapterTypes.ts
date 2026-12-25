/**
 * The shapes of the replies of the serial runtime and the timing constants of the serial link (IDE-014: split out of
 * serialAdapter.ts).
 */

import type { DeviceSystemInfo } from './deviceHandshake';
import { STORING_TIMEOUT_MS } from './link/deviceLink';

/** Command timeout in milliseconds.
 * 10 s to accommodate firmware flash writes (NVS page erase can take ~1 s
 * on ESP32-S3; the firmware fix removes per-setter flushes, but we keep this
 * generous so older firmware images do not regress). */
export const COMMAND_TIMEOUT_MS = 10000;

/** How long to wait for the answer to a text command: a stop and a reset save the retained values, the others store what they name. */
export function commandTimeoutMs(command: string): number {
  return /^zplc (stop|reset|config (save|reset)|cert commit)\b/.test(command) ? STORING_TIMEOUT_MS : COMMAND_TIMEOUT_MS;
}

/** Line ending for commands */
export const LINE_ENDING = '\r\n';

/**
 * System information from device
 */
export type SystemInfo = DeviceSystemInfo;

/**
 * Status information from device
 */
export interface StatusInfo {
  state: string;
  uptime_ms: number;
  stats: {
    cycles: number;
    overruns?: number;
    active_tasks?: number;
    program_size?: number;
  };
  tasks?: Array<{
    id: number;
    interval_us: number;
    cycles: number;
    /** The firmware of the boards sends neither of these. */
    prio?: number;
    overruns?: number;
  }>;
  memory?: {
    work_total: number;
    retain_total: number;
  };
  vm?: {
    pc: number;
    sp: number;
    halted: boolean;
    error: number;
  };
  /** The latched fault; the reason is `none` while there is none. */
  fault?: { reason: string; task_id: number | null };
  /** The output image, which only a firmware without the scheduler sends. */
  opi?: number[];
}

export interface CommunicationMapEntry {
  index: number;
  kind: string;
  type: string;
  var_addr: number;
  width: number;
  value: number;
  effective_value: number;
  override: boolean;
}

export interface MqttRuntimeStatus {
  connected: boolean;
  subscribed: boolean;
  session_present: boolean;
  profile: number;
  protocol: number;
  transport: number;
  publish_qos: number;
  subscribe_qos: number;
  retain_enabled: boolean;
  lwt_enabled: boolean;
  last_error: number;
  last_publish_ms: number;
  reconnect_backoff_s: number;
  broker: string;
  client_id: string;
}

export interface CommunicationMapResponse {
  count: number;
  entries: CommunicationMapEntry[];
}
