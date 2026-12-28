import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'bun:test';

const FIXTURE = fileURLToPath(new URL('./terminalIoFixture.ts', import.meta.url));

const DRIVER = `
import os, pty, select, sys, time
mode = sys.argv[1]
pid, fd = pty.fork()
if pid == 0:
    os.execvp('bun', ['bun', sys.argv[2], mode])
text = ''
ready = {'run': 'READY', 'suspend': 'READY', 'ask': 'Question?', 'close': 'CLOSED'}[mode]
end = time.time() + 5
while ready not in text and time.time() < end:
    if select.select([fd], [], [], 0.05)[0]:
        try: text += os.read(fd, 4096).decode(errors='replace')
        except OSError: break
if mode == 'suspend':
    os.write(fd, b'\\x1a')
    end = time.time() + 5
    while 'Ctrl+Z does nothing' not in text and time.time() < end:
        if select.select([fd], [], [], 0.05)[0]: text += os.read(fd, 4096).decode(errors='replace')
os.write(fd, b'\\x03')
end = time.time() + 3
code = None
while time.time() < end:
    if select.select([fd], [], [], 0.05)[0]:
        try: text += os.read(fd, 4096).decode(errors='replace')
        except OSError: pass
    done, status = os.waitpid(pid, os.WNOHANG)
    if done:
        code = os.waitstatus_to_exitcode(status)
        break
if code is None:
    os.kill(pid, 9); os.waitpid(pid, 0)
print(repr(text), code)
`;

describe('the terminal gives Ctrl+C to the process at a prompt, at a question, after Ctrl+Z and after close', () => {
  for (const mode of ['run', 'ask', 'suspend', 'close']) {
    test(mode, () => {
      const result = Bun.spawnSync(['python3', '-c', DRIVER, mode, FIXTURE], { timeout: 15_000 });
      const out = result.stdout.toString();
      expect(out).toContain('GOT_SIGINT');
      if (mode === 'suspend') expect(out).toContain('Ctrl+Z does nothing here');
      expect(out.trimEnd().endsWith(' 0')).toBe(true);
    });
  }
});
