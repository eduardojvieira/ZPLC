/**
 * NT-01: the first start of ZPLC, on a profile that never ran it, asks nothing of any other machine. Chromium's own network log holds
 * every request of the window and of the browser around it, the ones no page makes included (its spelling checker fetched a dictionary
 * from Google). The update check is a request of the main process, which that log does not hold: it is off until the person turns it
 * on, and `src/ipc/updateCheckBridge.test.ts` and `src/ipc/updateNotice.test.ts` hold that.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { button } from '../journeyApp';
import type { Journey } from '../journeys';
import { pause } from '../journeyTiming';
import { assert } from '../run-desktop-smoke';

/** The dictionary was asked for within the first seconds; this leaves room for a slow machine. */
const WATCHED_MS = 10_000;
const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** Every host that a network log names in the address of a request. The log of a running application has no end yet, so it is no JSON. */
export const hostsAsked = (log: string): string[] => [
  ...new Set([...log.matchAll(/"url":"(?:https?|wss?):\/\/([^/:"]+|\[[^\]]+\])/g)].map((match) => match[1]!)),
];

export const journeysCleanStart: Journey[] = [
  {
    name: 'NT-01 The first start of ZPLC makes no request outside the machine',
    example: 'none',
    proves: [],
    partly: [],
    netLog: true,
    run: async (app, { root }) => {
      await app.until('the Welcome screen', async () => (await app.visible(button('Learn', 'prefix'))) || undefined, 45_000);
      await pause(WATCHED_MS);
      const log = readFileSync(join(root, 'network.json'), 'utf8');
      assert(log.includes('"constants"') && log.length > 1_000, 'The network log is empty: nothing was measured.');
      const outside = hostsAsked(log).filter((host) => !LOCAL.has(host));
      assert(outside.length === 0, `The first start asked other machines: ${outside.join(', ')}`);
    },
  },
];
