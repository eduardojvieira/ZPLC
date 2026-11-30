// Prints the default timeout of a unit test in ms for this system: `bun test --timeout $(bun scripts/testTimeout.ts)` (package.json).
// A bunfig preload would not do: bun applies its setDefaultTimeout to the first test file of a process only, --timeout to all.
// ZPLC_TEST_PLATFORM names another platform (the proof that the scaling reaches every file).
import { scaleTime } from '../src/test/platformTime';

// 15 s on Linux: a hang guard, not a measurement. At bun's own 5 s three unrelated plant and lesson tests were cut on loaded runners
// (CI 46445005471, nightly 46445013606), each a few per cent over it.
console.log(scaleTime(15_000, process.env.ZPLC_TEST_PLATFORM || process.platform));
