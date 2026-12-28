import { terminalIo } from '../src/guard';

const io = await terminalIo();
process.once('SIGINT', () => {
  process.stdout.write('GOT_SIGINT\n');
  io.close();
  process.exit(0);
});
const mode = process.argv[2] ?? 'run';
if (mode === 'ask') {
  void io.ask('Question? ').then((answer) => {
    process.stdout.write(`ANSWER:${answer}\n`);
    io.close();
    process.exit(0);
  });
} else if (mode === 'close') {
  io.close();
  process.stdout.write('CLOSED\n');
  setTimeout(() => process.exit(1), 2000);
} else {
  process.stdout.write('READY\n');
  setTimeout(() => process.exit(1), 2000);
}
