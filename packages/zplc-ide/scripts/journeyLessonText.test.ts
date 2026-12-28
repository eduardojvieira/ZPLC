import { describe, expect, it } from 'bun:test';
import { join } from 'node:path';

const packageRoot = join(import.meta.dir, '..');

describe('lesson text in journey scripts', () => {
  it('reads the stages of journey 47 from the full index outside bun test', () => {
    const script =
      "import { journeyLessonStageTitles } from './scripts/journeys.ts'; " +
      "console.log(JSON.stringify(journeyLessonStageTitles('motor-start-stop-safe')));";
    const env = { ...process.env };
    delete env.NODE_ENV;
    const result = Bun.spawnSync(['bun', '-e', script], { cwd: packageRoot, env });
    expect(result.stderr.toString()).toBe('');
    expect(result.exitCode).toBe(0);
    const titles = JSON.parse(result.stdout.toString().trim()) as string[];
    expect(titles.length).toBeGreaterThan(1);
    expect(new Set(titles).size).toBe(titles.length);
  });
});
