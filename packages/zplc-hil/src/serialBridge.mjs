// node serialBridge.mjs <port> <baud rate>
//
// Holds a serial port for a program that cannot open one: Bun crashes inside `serialport` on Linux and macOS (nodePort.ts starts this).
// stdin goes to the port and the port goes to stdout, byte for byte. stderr says OPEN once the port is open, or ERROR and why.
// The port closes when stdin ends, so it never outlives the program that uses it.
const say = (text, then) => process.stderr.write(`${text}\n`, then);
const fail = (error) => say(`ERROR ${error.message}`, () => process.exit(1));

if (process.versions.bun) {
  fail(new Error('the "node" command here is Bun, and a serial port needs Node'));
} else {
  const { SerialPort } = await import('serialport');
  const [path, baudRate] = process.argv.slice(2);
  const port = new SerialPort({ path, baudRate: Number(baudRate), autoOpen: false, dsrdtr: false, rtscts: false });
  let ending = false;

  port.on('error', fail);
  port.on('close', () => (ending ? process.exit(0) : fail(new Error(`the serial port ${path} closed`))));
  port.open((error) => {
    if (error) {
      fail(error);
      return;
    }
    // DTR and RTS low, as in serialTransport.ts: on an ESP32 their toggling at open is the reset sequence
    port.set({ dtr: false, rts: false }, () => {
      port.pipe(process.stdout);
      // Node 26.4 and later leave what arrived waiting for the next timer (serialport/bindings-cpp pull request 239)
      setInterval(() => undefined, 5);
      process.stdin.on('data', (chunk) => port.write(chunk));
      process.stdin.on('end', () => {
        ending = true;
        setTimeout(() => process.exit(0), 2000); // a port that is gone may never say that it closed
        port.write('', () => port.close());
      });
      say('OPEN');
    });
  });
}
