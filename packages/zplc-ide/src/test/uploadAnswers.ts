/**
 * What the shell of the firmware (2.0.0 and later, cmd_sched_load and cmd_sched_data of shell_cmds.c) says to an upload, for the tests
 * whose board is a script. It counts what arrives, and any other command is accepted. With the scheduler the last answer is longer.
 */
export function uploadAnswers(): (command: string) => string {
  let size = 0;
  let received = 0;
  return (command) => {
    if (/\bzplc stop\b/.test(command)) return 'OK: Scheduler stopped\r\n';
    const [, scheduler, verb, value] = /^zplc (sched )?(load|data) (\w+)$/.exec(command) ?? [];
    if (verb === 'load') {
      size = Number(value);
      received = 0;
      return `OK: Ready to receive ${size} bytes\r\n`;
    }
    if (verb !== 'data') return 'OK: accepted\r\n';
    const bytes = value!.length / 2;
    received += bytes;
    if (received < size) return `OK: Received ${bytes} bytes (${received}/${size})\r\n`;
    return `OK: Program loaded (${size} bytes)${scheduler ? "; use 'zplc start' to execute" : ''}\r\n`;
  };
}
