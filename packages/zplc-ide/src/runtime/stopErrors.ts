/** Errors of the serial command queue when a person presses Stop. */

/** The command was in flight: it may have reached the board before Stop interrupted it. */
export class StopInterruptedError extends Error {
  constructor() {
    super('The command was interrupted when Stop was pressed. Whether the board applied it is not known.');
    this.name = 'StopInterruptedError';
  }
}

/** The command was still waiting in the queue: it was never sent. */
export class StopCancelledError extends Error {
  constructor() {
    super('The command was cancelled because Stop was pressed first.');
    this.name = 'StopCancelledError';
  }
}
