import { describe, expect, it } from 'bun:test';
import { sanitizeCandidateChangeSetReview } from '../../electron/security';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

// R4-33: a proposed change that is rejected says why. The results are the ones the Tool API gives for a program that does not compile and
// for one that fails its scenario; they go through the host filter, the presentation and the review document, as in the application.
const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { CandidateReviewResult } = await import('./ConsoleReviewPanels');
const { presentChangeSetReview } = await import('./agent/changeSetPresentation');
const { presentCandidateChangeSetReview } = await import('./workspaceTestPresentation');

const sha = (character: string) => character.repeat(64);
const path = 'src/BeltToSensor.st';
const result = (evidence: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  schemaVersion: 1,
  accepted: false,
  evidenceScope: 'native-posix-host',
  changeSet: {
    sha256: sha('f'),
    changes: [{ path, kind: 'modify', before: { sha256: sha('a'), byteLength: 5 }, after: { sha256: sha('b'), byteLength: 6 } }],
  },
  evidence: { schemaVersion: 1, operation: 'test', outcome: 'failed', ...evidence },
  ...extra,
});
const syntaxError = {
  code: 'UNEXPECTED_TOKEN',
  message: "Compilation of 'BeltToSensor.st' failed: Expected ; after assignment, got END_PROGRAM 'END_PROGRAM'",
  phase: 'parser',
  line: 16,
  column: 1,
  path,
};
const notCompiled = result({ diagnostics: [syntaxError], artifacts: [] });
const failedScenario = result(
  {
    diagnostics: [{ code: 'SCENARIO_ASSERTION_FAILED', message: 'Test execution failed', path: 'tests/belt-to-sensor.scenario.json' }],
    artifacts: [
      { kind: 'zplc', sha256: sha('1'), byteLength: 91 },
      { kind: 'trace', sha256: sha('2'), byteLength: 900 },
    ],
  },
  {
    preview: {
      scenarios: [
        {
          id: 'belt-to-sensor',
          path: 'tests/belt-to-sensor.scenario.json',
          passed: false,
          assertions: [
            { kind: 'AT', passed: true, atMs: 100 },
            {
              kind: 'EVENTUALLY',
              passed: false,
              atMs: 8000,
              index: 1,
              checks: [{ signal: 'fact:count:EyeFar', expected: true, observed: false }],
            },
          ],
          samples: [{ atMs: 0, outputs: { 'BeltToSensor.Run': false } }],
        },
      ],
    },
  },
);

const files = [{ path, kind: 'modify' as const, beforeSha256: sha('a'), afterSha256: sha('b') }];
function show(raw: unknown, locale: 'en' | 'es') {
  const presentation = presentChangeSetReview(sanitizeCandidateChangeSetReview(raw, [path]), files);
  const snapshot = { files: files.map((file) => ({ ...file, baseline: 'a', candidate: 'b' })) };
  const state = { kind: 'result', snapshot, presentation } as never;
  return dom.render(<CandidateReviewResult state={state} effectiveTheme="dark" onSave={() => undefined} busy={false} />, { locale });
}

describe('a rejected change says why (R4-33)', () => {
  it('names the file, the line and the message of the compiler, in both languages', () => {
    for (const locale of ['en', 'es'] as const) {
      const view = show(notCompiled, locale);
      expect(view.getByText(dom.tFor(locale)('console.rejectedNotCompiled'))).toBeTruthy();
      expect(document.body.textContent).toContain(`${path}:16:1`);
      expect(document.body.textContent).toContain('Expected ; after assignment, got END_PROGRAM');
      view.unmount();
    }
  });

  it('names the scenario, the expectation and what was expected and observed, in both languages', () => {
    for (const locale of ['en', 'es'] as const) {
      const view = show(failedScenario, locale);
      const t = dom.tFor(locale);
      expect(view.getByText(t('console.rejectedScenario'))).toBeTruthy();
      expect(document.body.textContent).toContain('belt-to-sensor');
      const observed = { signal: 'fact:count:EyeFar', expected: t('u2Tests.value.true'), observed: t('u2Tests.value.false') };
      expect(view.getByText(t('u2Tests.check', observed))).toBeTruthy();
      view.unmount();
    }
  });

  it('gives the same reason for a change the person made in the editor', () => {
    const expected = { path, beforeSha256: sha('a'), afterSha256: sha('b') };
    expect(presentCandidateChangeSetReview(sanitizeCandidateChangeSetReview(notCompiled, path), expected)).toMatchObject({
      kind: 'rejected',
      diagnostics: [{ code: 'UNEXPECTED_TOKEN', message: syntaxError.message, path, line: 16, column: 1 }],
    });
    expect(presentCandidateChangeSetReview(sanitizeCandidateChangeSetReview(failedScenario, path), expected)).toMatchObject({
      kind: 'rejected',
      failures: [{ id: 'belt-to-sensor', kind: 'EVENTUALLY', atMs: 8000, checks: [{ signal: 'fact:count:EyeFar', expected: true }] }],
    });
  });

  it('the host still passes no folder, no control character, no text of another part and no trace', () => {
    const hostile = {
      ...failedScenario,
      evidence: {
        ...failedScenario.evidence,
        diagnostics: [
          { ...syntaxError, message: 'Failed at /home/person/plant/src/Main.st\u0007\u001b[31m' },
          { code: 'RUNTIME_FAILED', message: 'text of the runtime' },
        ],
      },
    };
    const text = JSON.stringify(sanitizeCandidateChangeSetReview(hostile, [path]));
    expect(text).toContain('Failed at <path>');
    for (const forbidden of ['/home/person', '\\u0007', '\\u001b', 'text of the runtime', 'samples', 'outputs', 'BeltToSensor.Run'])
      expect(text, forbidden).not.toContain(forbidden);
    const malformed = structuredClone(failedScenario);
    (malformed as unknown as { preview: { scenarios: Array<{ id: unknown }> } }).preview.scenarios[0]!.id = '../x';
    expect(JSON.stringify(sanitizeCandidateChangeSetReview(malformed, [path]))).not.toContain('../x');
    // a run that passed still needs its program and its trace
    const passed = { ...notCompiled, accepted: true, evidence: { ...notCompiled.evidence, outcome: 'passed', diagnostics: [] } };
    expect(sanitizeCandidateChangeSetReview(passed, [path])).toBeNull();
  });
});

describe('the review names the fields of zplc.json that the assistant was not shown and its change does not keep (R4-26)', () => {
  const review = (candidate: object, locale: 'en' | 'es') => {
    const baseline = { name: 'P', author: 'password: swordfish', custom: { note: 'mine' } };
    const files = [{ path: 'zplc.json', kind: 'modify', baseline: JSON.stringify(baseline), candidate: JSON.stringify(candidate) }];
    const presentation = { kind: 'accepted', diagnostics: [], artifacts: [], failures: undefined };
    const state = { kind: 'result', snapshot: { files }, presentation } as never;
    const element = <CandidateReviewResult state={state} effectiveTheme="dark" onSave={() => undefined} busy={false} />;
    return dom.render(element, { locale }).container.querySelector('[data-review-lost-fields]')?.textContent;
  };

  it('names the place and never the value, in both languages, and says nothing when all are kept', () => {
    for (const locale of ['en', 'es'] as const) {
      const said = review({ name: 'P', custom: { note: 'mine' } }, locale);
      expect(said).toContain('author');
      expect(said).not.toContain('swordfish');
      expect(said).not.toContain('custom');
    }
    expect(review({ name: 'Q', author: 'password: swordfish', custom: { note: 'mine' } }, 'en')).toBeUndefined();
  });
});
