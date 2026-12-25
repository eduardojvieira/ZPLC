export interface UploadCommandSet {
  load: string;
  data: string;
}

/**
 * Whether `response` is what the shell of 2.0.0 and later says to the command that opens an upload of `size` bytes. A line that loses
 * characters still gets an `OK:`, for what arrived, so the number is what counts.
 */
export const isReadyFor = (response: string, size: number): boolean => response === `OK: Ready to receive ${size} bytes`;

/**
 * The same for a part of `bytes` bytes that makes `received` of `size`. To the last part only "Program loaded" is success: until then the
 * board holds the program of before. The firmware with the scheduler adds how to start it.
 */
export const isPartTaken = (response: string, bytes: number, received: number, size: number): boolean =>
  received < size
    ? response === `OK: Received ${bytes} bytes (${received}/${size})`
    : response.split(';')[0] === `OK: Program loaded (${size} bytes)`;

const LEGACY_UPLOAD_COMMAND_SET: UploadCommandSet = {
  load: 'zplc load',
  data: 'zplc data',
};

const SCHEDULER_UPLOAD_COMMAND_SET: UploadCommandSet = {
  load: 'zplc sched load',
  data: 'zplc sched data',
};

export function getUploadCommandSet(hasSchedulerSupport: boolean): UploadCommandSet {
  return hasSchedulerSupport ? SCHEDULER_UPLOAD_COMMAND_SET : LEGACY_UPLOAD_COMMAND_SET;
}
