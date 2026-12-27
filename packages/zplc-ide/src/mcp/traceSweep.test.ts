/**
 * The 43-lesson sweep of AIX-015 (AI-03, AI-08): every scene lesson solution answers trace_get in every mode, with no
 * MCP_INTERNAL_ERROR, every answer under 512 KiB, and the same traceSha256 in every mode, which the sidecar of the new
 * modes does not change. It runs each lesson five times, so it is opt-in:
 *
 *   ZPLC_TRACE_SWEEP=1 bun test ./src/mcp/traceSweep.test.ts
 */
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'bun:test';

import { LESSON_INDEX } from '../generated/lessonIndex';
import { createMcpDispatcher, MAX_OUTPUT_BYTES, openMcpWorkspace } from './server';

const PROJECTS = fileURLToPath(new URL('../../projects/', import.meta.url));
const sweep = !['', '0', 'false', undefined].includes(process.env.ZPLC_TRACE_SWEEP);
const SCENE_LESSONS = LESSON_INDEX.lessons.filter((lesson) => lesson.scene !== undefined);

describe('the 43-lesson trace sweep (AIX-015, AI-03, AI-08)', () => {
  test('AIX-015 the sweep covers every scene lesson', () => {
    expect(SCENE_LESSONS.map((lesson) => lesson.id)).toHaveLength(43);
  });

  test.skipIf(!sweep)(
    'AIX-015 every lesson answers every mode under 512 KiB with one traceSha256',
    async () => {
      const problems: string[] = [];
      for (const lesson of SCENE_LESSONS) {
        const root = mkdtempSync(join(tmpdir(), 'zplc-trace-sweep-'));
        try {
          cpSync(join(PROJECTS, lesson.solution.project), root, { recursive: true });
          const dispatch = createMcpDispatcher((await openMcpWorkspace(root))!);
          const sizes: string[] = [];
          let traceSha256: string | undefined;
          for (const args of [{}, { mode: 'full' }, { mode: 'changes' }, { mode: 'window', fromMs: 0, limit: 200 }, { mode: 'summary' }]) {
            const result = await dispatch('trace_get', { scenarioId: lesson.scenario.id, ...args }, new AbortController().signal);
            const body = result.structuredContent as { error?: string; traceSha256?: string };
            const bytes = Buffer.byteLength(result.content[0]!.text);
            const mode = 'mode' in args ? args.mode : 'default';
            sizes.push(`${mode} ${body.error ?? `${Math.round(bytes / 1024)} KiB`}`);
            if (bytes > MAX_OUTPUT_BYTES) problems.push(`${lesson.id} ${mode}: ${bytes} bytes`);
            // the whole trace of a large run is refused with its next step; any other refusal is a defect
            if (body.error !== undefined && !(mode === 'full' && body.error === 'MCP_OUTPUT_LIMIT'))
              problems.push(`${lesson.id} ${mode}: ${body.error}`);
            if (body.error === undefined) {
              if (body.traceSha256 === undefined) problems.push(`${lesson.id} ${mode}: no traceSha256`);
              else if (traceSha256 === undefined) traceSha256 = body.traceSha256;
              else if (body.traceSha256 !== traceSha256)
                problems.push(`${lesson.id} ${mode}: traceSha256 ${body.traceSha256} != ${traceSha256}`);
            }
          }
          console.log(`${lesson.id}: ${sizes.join(', ')}`);
        } finally {
          rmSync(root, { recursive: true, force: true });
        }
      }
      expect(problems).toEqual([]);
    },
    3_600_000,
  );
});
