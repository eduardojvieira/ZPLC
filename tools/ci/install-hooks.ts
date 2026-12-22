// Installs the repository's pre-push hook (SR-01): `bun run hooks:install`. All worktrees of a clone share the hook.
// A different hook already in place is never replaced.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const source = readFileSync(new URL('hooks/pre-push', import.meta.url), 'utf8');
// only the newline goes: a hooks path may start with a space
const target = resolve(execFileSync('git', ['rev-parse', '--git-path', 'hooks/pre-push']).toString().replace(/\n$/, ''));
const found = existsSync(target) ? readFileSync(target, 'utf8') : undefined;

if (found !== undefined && found !== source) {
  console.error(`install-hooks: ${target} exists and differs from tools/ci/hooks/pre-push. Move it away, then run this again.`);
  process.exit(1);
}
if (found === undefined) {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, source);
}
chmodSync(target, 0o755);
console.log(`install-hooks: ${target} ${found === undefined ? 'installed' : 'already installed'}`);
