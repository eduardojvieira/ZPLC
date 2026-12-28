// Browser-modifier guard: an editing or shortcut chord in a browser test goes through the browser harness's `pressMod`, which sends
// the primary modifier of the system (Control, or Cmd on macOS). A bare `press('Ctrl+Z')` sends Control on macOS and tests the wrong
// key there. The product's own Control chords (Ctrl+Alt+…, Ctrl+Enter, Ctrl+Space, Ctrl+Home/End) are not editing chords and stay
// with `press`. The journeys of scripts/journeys014 follow it too, with the `pressMod` of scripts/journeyKeys.ts.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const SOURCE = join(ROOT, 'packages/zplc-ide/src');
const JOURNEYS = join(ROOT, 'packages/zplc-ide/scripts/journeys014');
const BARE = /\.press\(.*?Ctrl\+(?:Shift\+)?[ACVXYSZFKacvxyszk]\b/;

export interface BareCtrlPress {
  line: number;
  text: string;
}

/** Bare `press('Ctrl+…')` editing chords in the text of a browser test, one entry per line. */
export function bareCtrlPresses(text: string): BareCtrlPress[] {
  const found: BareCtrlPress[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
    if (BARE.test(line)) found.push({ line: index + 1, text: trimmed });
  });
  return found;
}

export function browserTestFiles(): string[] {
  const tests = readdirSync(SOURCE, { recursive: true }).map(String);
  const journeys = readdirSync(JOURNEYS).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'));
  return [
    ...tests.filter((name) => name.endsWith('.browser.test.ts')).map((name) => join(SOURCE, name)),
    ...journeys.map((name) => join(JOURNEYS, name)),
  ];
}

export function offenders(): Array<BareCtrlPress & { file: string }> {
  return browserTestFiles().flatMap((file) =>
    bareCtrlPresses(readFileSync(file, 'utf8')).map((entry) => ({
      file: file.slice(ROOT.length).replaceAll('\\', '/'),
      ...entry,
    })),
  );
}

if (import.meta.main) {
  const found = offenders();
  for (const { file, line, text } of found) console.error(`${file}:${line}: ${text} (use pressMod)`);
  if (found.length > 0) process.exit(1);
  console.log('browser-modifier-guard: every bare Ctrl editing chord uses pressMod');
}
