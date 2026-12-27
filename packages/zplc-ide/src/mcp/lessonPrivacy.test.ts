// AIX-002, D-32: in a lesson an agent reads the goal, the objectives and the hints, never the reference solution. Whether
// solutions are hidden is read from `<userData>/zplc-learn-policy.v1.json` (shared/learnPolicyModel.ts) and fails closed: no
// file, a broken file, or no --user-data at all means hidden. No tool, argument or resource can turn it off.
import { afterEach, describe, expect, test } from 'bun:test';
import { cp, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/server';
import { LEARN_POLICY_FILENAME } from '../../shared/learnPolicyModel';
import { LESSON_STAGE_FILENAME } from '../../shared/lessonStageModel';
import { buildProjectContext, capContext } from '../ai/projectContext';
import { LESSON_INDEX } from '../generated/lessonIndex';
import { bounded, lessonCurrentResource } from './resources';
import { buildMcpServer, openMcpUserData, openMcpWorkspace, type McpWorkspace } from './server';

const LESSON = 'ld-no-nc-contacts';
const entry = LESSON_INDEX.lessons.find((lesson) => lesson.id === LESSON)!;

const temporary: string[] = [];
afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

/** A user-data folder holding the lesson's workspace, as Studio lays it out, and the policy file when given. */
async function lessonWorkspace(policy?: string, withUserData = true): Promise<McpWorkspace> {
  const userData = await mkdtemp(join(tmpdir(), 'zplc-mcp-lesson-'));
  temporary.push(userData);
  const root = join(userData, 'learn-workspaces', LESSON);
  await mkdir(join(userData, 'learn-workspaces'));
  await cp(fileURLToPath(new URL(`../../projects/${entry.starter.project}`, import.meta.url)), root, { recursive: true });
  if (policy !== undefined) await writeFile(join(userData, LEARN_POLICY_FILENAME), policy);
  const workspace = await openMcpWorkspace(root);
  expect(workspace).toBeDefined();
  const data = withUserData ? await openMcpUserData(userData) : undefined;
  return { ...workspace!, ...(data ? { userData: data } : {}) };
}

async function withStage(workspace: McpWorkspace, content: string): Promise<McpWorkspace> {
  await writeFile(join(workspace.userData!.root, LESSON_STAGE_FILENAME), content);
  return workspace;
}

/** The solution program, as the solution project holds it: none of it may reach an agent. */
async function solutionText(): Promise<string> {
  return readFile(fileURLToPath(new URL(`../../projects/${entry.solution.project}/${entry.solution.program}`, import.meta.url)), 'utf8');
}

function expectNoSolution(body: unknown, solution: string) {
  const text = JSON.stringify(body);
  expect(text).not.toMatch(/"solution"\s*:/i);
  expect(text).not.toContain(`"${entry.solution.project}"`);
  expect(text).not.toContain(solution.slice(0, 200));
}

describe('AIX-002 zplc://lesson/current reads the lesson goal and never its solution', () => {
  test('with hideSolutions true in <userData>, the lesson answers its goal and hints, solutionsHidden true, and no solution', async () => {
    const body = await lessonCurrentResource(await lessonWorkspace(JSON.stringify({ hideSolutions: true })));
    expect(body).toMatchObject({ ok: true, lesson: { lessonId: LESSON, solutionsHidden: true } });
    const lesson = JSON.parse(JSON.stringify(body)).lesson;
    expect(lesson.goal).toBe(entry.text.en.summary);
    expect(lesson.objectives.length).toBeGreaterThan(0);
    expect(lesson.hints.length).toBeGreaterThan(0);
    // CRS-017: the Guide and the assistant show the same hints, the last one left out.
    expect(lesson.hints.map((hint: { text: string }) => hint.text)).toEqual(entry.text.en.hints.slice(0, -1).map((hint) => hint.text));
    expectNoSolution(body, await solutionText());
  });

  test('the text of every lesson is whole, for the MCP and for the Assistant (AJ-16)', () => {
    for (const { id, text, languages } of LESSON_INDEX.lessons)
      for (const locale of ['en', 'es'] as const) {
        const { lesson } = buildProjectContext({ lesson: { manifest: { id, languages }, text: text[locale] } }, { solutionsHidden: false });
        expect(lesson!.hints.map((hint) => hint.text)).toEqual(text[locale].hints.map((hint) => hint.text));
        expect(capContext({ lesson }), `${id} ${locale}`).toEqual({ lesson });
        expect(bounded({ lesson }), `${id} ${locale}`).toEqual({ value: { lesson }, truncated: false });
      }
  });

  test('the stages are named in order, without their text, and the open one is asked of the person (AJ-17)', async () => {
    const body = await lessonCurrentResource(await lessonWorkspace());
    const { stages, stageNote } = (body as { lesson: { stages: Array<{ key: string }>; stageNote: string } }).lesson;
    expect(stages).toEqual(entry.text.en.stages.map(({ key, title }) => ({ key, title })));
    expect(stageNote).toContain('ask them');
  });

  test('answers stage { key, title } when the saved stage is the lesson of the workspace', async () => {
    const workspace = await withStage(
      await lessonWorkspace(JSON.stringify({ hideSolutions: true })),
      JSON.stringify({ lessonId: LESSON, stage: 'edit' }),
    );
    const body = await lessonCurrentResource(workspace);
    const lesson = (body as { lesson: { stage?: { key: string; title: string }; stageNote?: string } }).lesson;
    const expected = entry.text.en.stages.find((stage) => stage.key === 'edit')!;
    expect(lesson.stage).toEqual({ key: expected.key, title: expected.title });
    expect(lesson.stageNote).toBeUndefined();
    expectNoSolution(body, await solutionText());
  });

  test(
    'asks the person when the stage is missing, damaged, linked, too big, of another lesson, unknown, or there is no user ' + 'data',
    async () => {
      const noFile = await lessonCurrentResource(await lessonWorkspace(JSON.stringify({ hideSolutions: true })));
      const damaged = await lessonCurrentResource(await withStage(await lessonWorkspace(JSON.stringify({ hideSolutions: true })), '{'));
      const foreignShape = await lessonCurrentResource(
        await withStage(
          await lessonWorkspace(JSON.stringify({ hideSolutions: true })),
          JSON.stringify({ lessonId: LESSON, stage: 'edit', extra: 'x' }),
        ),
      );
      const otherLesson = await lessonCurrentResource(
        await withStage(
          await lessonWorkspace(JSON.stringify({ hideSolutions: true })),
          JSON.stringify({ lessonId: 'first-blink-simulation', stage: 'edit' }),
        ),
      );
      const unknownStage = await lessonCurrentResource(
        await withStage(
          await lessonWorkspace(JSON.stringify({ hideSolutions: true })),
          JSON.stringify({ lessonId: LESSON, stage: 'not-a-stage' }),
        ),
      );
      const oversized = await lessonCurrentResource(
        await withStage(
          await lessonWorkspace(JSON.stringify({ hideSolutions: true })),
          JSON.stringify({ lessonId: LESSON, stage: 'edit' }) + ' '.repeat(2048),
        ),
      );
      const linkedWorkspace = await lessonWorkspace(JSON.stringify({ hideSolutions: true }));
      const outside = await mkdtemp(join(tmpdir(), 'zplc-mcp-stage-target-'));
      temporary.push(outside);
      await writeFile(join(outside, 'stage.json'), JSON.stringify({ lessonId: LESSON, stage: 'edit' }));
      await symlink(join(outside, 'stage.json'), join(linkedWorkspace.userData!.root, LESSON_STAGE_FILENAME));
      const linked = await lessonCurrentResource(linkedWorkspace);
      const noUserData = await lessonCurrentResource(await lessonWorkspace(JSON.stringify({ hideSolutions: true }), false));
      for (const [name, body] of [
        ['missing', noFile],
        ['damaged', damaged],
        ['foreign shape', foreignShape],
        ['other lesson', otherLesson],
        ['unknown stage', unknownStage],
        ['oversized', oversized],
        ['linked', linked],
        ['no user data', noUserData],
      ] as const) {
        const lesson = (body as { lesson: { stage?: unknown; stageNote?: string } }).lesson;
        expect(lesson.stage, name).toBeUndefined();
        expect(lesson.stageNote, name).toContain('ask them');
        expect(lesson.stageNote, name).not.toContain(linkedWorkspace.userData!.root);
      }
    },
  );

  test('gives a note of its own when there is no user-data folder or the lesson folder is not one ZPLC made', async () => {
    const missing = await lessonCurrentResource(await lessonWorkspace(JSON.stringify({ hideSolutions: true })));
    const noUserData = await lessonCurrentResource(await lessonWorkspace(JSON.stringify({ hideSolutions: true }), false));
    const foreignRoot = await mkdtemp(join(tmpdir(), 'zplc-mcp-foreign-lesson-'));
    temporary.push(foreignRoot);
    const root = join(foreignRoot, 'learn-workspaces', LESSON);
    await mkdir(join(foreignRoot, 'learn-workspaces'));
    await cp(fileURLToPath(new URL(`../../projects/${entry.starter.project}`, import.meta.url)), root, { recursive: true });
    const otherData = await mkdtemp(join(tmpdir(), 'zplc-mcp-other-data-'));
    temporary.push(otherData);
    const workspace = await openMcpWorkspace(root);
    const foreign = await lessonCurrentResource({ ...workspace!, userData: (await openMcpUserData(otherData))! });
    const note = (body: unknown) => (body as { lesson: { stageNote?: string } }).lesson.stageNote;
    expect(note(noUserData)).toContain('user-data folder');
    expect(note(foreign)).toContain('user-data folder');
    expect(note(noUserData)).not.toBe(note(missing));
    expect(note(foreign)).not.toContain(otherData);
  });

  test('a missing or broken policy file is read as hidden', async () => {
    for (const policy of [undefined, '{', JSON.stringify({ hideSolutions: 'no' }), JSON.stringify({ hideSolutions: false, extra: 1 })]) {
      const body = await lessonCurrentResource(await lessonWorkspace(policy));
      expect((body as { lesson: { solutionsHidden: boolean } }).lesson.solutionsHidden, String(policy)).toBe(true);
    }
  });

  test('opening a hint saves the progress file in <userData>, and the lesson stays readable (R4-24)', async () => {
    const workspace = await lessonWorkspace(JSON.stringify({ hideSolutions: false }));
    await writeFile(join(workspace.userData!.root, '.progress.tmp'), '{}');
    await rename(join(workspace.userData!.root, '.progress.tmp'), join(workspace.userData!.root, 'zplc-learn-progress.v2.json'));
    expect(await lessonCurrentResource(workspace)).toMatchObject({ ok: true, lesson: { solutionsHidden: false } });
  });

  test('without --user-data the lesson is still found by its folder and its solutions are hidden', async () => {
    const body = await lessonCurrentResource(await lessonWorkspace(JSON.stringify({ hideSolutions: false }), false));
    expect(body).toMatchObject({ ok: true, lesson: { lessonId: LESSON, solutionsHidden: true } });
  });

  test('with hideSolutions false the flag says so, and the resource still carries no solution', async () => {
    const body = await lessonCurrentResource(await lessonWorkspace(JSON.stringify({ hideSolutions: false })));
    expect((body as { lesson: { solutionsHidden: boolean } }).lesson.solutionsHidden).toBe(false);
    expectNoSolution(body, await solutionText());
  });

  test('a project that is not a lesson workspace answers MCP_NOT_FOUND', async () => {
    const root = await mkdtemp(join(tmpdir(), 'zplc-mcp-lesson-'));
    temporary.push(root);
    await cp(fileURLToPath(new URL(`../../projects/${entry.starter.project}`, import.meta.url)), root, { recursive: true });
    const workspace = await openMcpWorkspace(root);
    const body = await lessonCurrentResource(workspace!);
    expect(body).toMatchObject({ ok: false, error: 'MCP_NOT_FOUND', message: 'This project is not a lesson.' });
    expect(String(body.nextStep)).toContain('open the lesson in ZPLC');
    expect(String(body.nextStep)).not.toContain('scenarios_list');
  });

  test('no tool takes an argument that turns hideSolutions off, and lesson/current takes none', async () => {
    const workspace = await lessonWorkspace(JSON.stringify({ hideSolutions: true }));
    const proto = McpServer.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
    const registerTool = proto.registerTool;
    const schemas: Array<[string, { safeParse: (value: unknown) => { success: boolean } }]> = [];
    proto.registerTool = function (this: unknown, name: string, config: { inputSchema: never }, callback: unknown) {
      schemas.push([name, config.inputSchema]);
      return registerTool.call(this, name, config, callback);
    } as never;
    try {
      buildMcpServer(workspace);
    } finally {
      proto.registerTool = registerTool;
    }
    for (const [name, schema] of schemas)
      for (const key of ['hideSolutions', 'solutionsHidden', 'showSolution', 'solution'])
        expect(schema.safeParse({ [key]: false }).success, `${name} accepted '${key}'`).toBe(false);
  });

  test('with hideSolutions on, the answer with a stage holds no more of the solution than the answer without it', async () => {
    const solution = await solutionText();
    const without = await lessonCurrentResource(await lessonWorkspace(JSON.stringify({ hideSolutions: true })));
    const withStageBody = await lessonCurrentResource(
      await withStage(await lessonWorkspace(JSON.stringify({ hideSolutions: true })), JSON.stringify({ lessonId: LESSON, stage: 'edit' })),
    );
    expectNoSolution(without, solution);
    expectNoSolution(withStageBody, solution);
    const plain = JSON.parse(JSON.stringify(without)) as { lesson: { stages: unknown[]; stageNote?: string; stage?: unknown } };
    const shown = JSON.parse(JSON.stringify(withStageBody)) as { lesson: { stages: unknown[]; stageNote?: string; stage?: unknown } };
    expect(shown.lesson.stages).toContainEqual(shown.lesson.stage);
    delete shown.lesson.stage;
    delete plain.lesson.stageNote;
    expect(shown).toEqual(plain);
    // the stage key and title of every lesson are already in the list of stages, and change no hint or objective
    for (const { id, text, languages } of LESSON_INDEX.lessons)
      for (const locale of ['en', 'es'] as const) {
        const base = buildProjectContext({ lesson: { manifest: { id, languages }, text: text[locale] } }, { solutionsHidden: true });
        const stages = text[locale].stages.map(({ key, title }) => ({ key, title }));
        for (const stage of text[locale].stages) {
          const context = buildProjectContext(
            { lesson: { manifest: { id, languages }, text: text[locale], stage: stage.key } },
            { solutionsHidden: true },
          );
          expect(context.lesson?.stage, `${id} ${locale} ${stage.key}`).toEqual({ key: stage.key, title: stage.title });
          expect(stages).toContainEqual({ key: stage.key, title: stage.title });
          const withStageFields = { ...context.lesson! };
          delete withStageFields.stage;
          expect(withStageFields, `${id} ${locale} ${stage.key}`).toEqual(base.lesson!);
        }
      }
  });

  test('the assistant context builder carries no solution either, hidden or not', async () => {
    const solution = await solutionText();
    for (const solutionsHidden of [true, false]) {
      const context = buildProjectContext({ lesson: { manifest: entry, text: entry.text.en } }, { solutionsHidden });
      expect(context.lesson?.solutionsHidden).toBe(solutionsHidden);
      expectNoSolution(context, solution);
    }
  });
});
