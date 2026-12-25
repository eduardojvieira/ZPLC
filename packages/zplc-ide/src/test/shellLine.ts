/**
 * The line of the firmware's shell, for the tests whose board is a script: it echoes what is typed before Enter, Ctrl+U clears it, and a
 * line with an open quote is refused. `run` gets each whole line; what it sends is its answer, with or without the echo of the line.
 */
export function shellLine(send: (text: string) => void, run: (line: string) => void): (typed: string) => void {
  let line = '';
  return (typed) => {
    let news = '';
    for (const character of typed) {
      if (character === '\x15') {
        line = '';
        news = '';
      } else if (character !== '\r' && character !== '\n') {
        line += character;
        news += character;
      } else {
        const whole = line.trim();
        line = '';
        news = '';
        if ((whole.replaceAll('\\"', '').split('"').length - 1) % 2 === 1) send(`${whole}\r\nnot terminated: "\r\n`);
        else if (whole === 'shell echo on') send(`${whole}\r\n`);
        else if (whole !== '') run(whole);
      }
    }
    if (news !== '') send(news);
  };
}
