import { beforeAll, describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { LabPanel } = await import('./LabPanel');

beforeAll(() => {
  // happy-dom has no motion preference; the panel reads one
  (window as unknown as { matchMedia: unknown }).matchMedia = () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
});

const motorRun = {
  kind: 'passed',
  message: 'ok',
  diagnostics: [],
  artifacts: [],
  hasEvidence: true,
  preview: {
    scenarios: [
      {
        id: 'motor-run',
        passed: true,
        truncated: false,
        assertions: [],
        samples: [
          {
            atMs: 100,
            outputs: { 'MotorPlant.Command': true, 'MotorPlant.Running': true },
            plant: { kind: 'motor-v1', atSpeedInput: true, speedPermilleAfterTick: 1000 },
          },
        ],
      },
    ],
  },
} as never;

describe('the replay of a recorded plant trace (LRN-018, LRN-020) in a DOM', () => {
  it('without a recorded run shows nothing: the plant document owns the empty state', () => {
    const { container } = dom.render(<LabPanel presentation={null} />);
    expect(container.textContent).toBe('');
  });

  it('with a recorded run is a named region that says it is a replay and not live', () => {
    dom.render(<LabPanel presentation={motorRun} />);
    expect(dom.screen.getByRole('region', { name: dom.t('lab.labRecordedScenario') })).toBeTruthy();
    expect(dom.screen.getByText(dom.t('lab.recordedNativePosixHost'))).toBeTruthy();
    expect(dom.screen.queryByRole('button', { name: dom.t('console.runHostScenarios') })).toBeNull();
  });

  it('a long run says how many samples it shows, and each step names its place among all of them', () => {
    const sample = (atMs: number) => ({
      atMs,
      outputs: { 'MotorPlant.Command': true, 'MotorPlant.Running': true },
      plant: { kind: 'motor-v1', atSpeedInput: true, speedPermilleAfterTick: 1000 },
    });
    const longRun = {
      ...(motorRun as object),
      preview: {
        scenarios: [
          {
            id: 'motor-run',
            passed: true,
            truncated: true,
            totalSamples: 31,
            totalSignals: 2,
            totalAssertions: 0,
            assertions: [],
            samples: [sample(0), sample(100), sample(300)],
          },
        ],
      },
    } as never;
    const { container } = dom.render(<LabPanel presentation={longRun} />);
    expect(container.querySelector('[data-lab-samples-left-out]')?.textContent).toBe(dom.t('lab.samplesLeftOut', { shown: 3, total: 31 }));
    dom.fireEvent.click(dom.screen.getByRole('button', { name: dom.t('lab.step') }));
    expect(container.querySelector('output')?.textContent).toBe(dom.t('lab.ms', { atMs: 100, value: 11, length: 31 }));
  });

  // UXV F-044: a window breakpoint split the lab into two columns inside a narrow Plant tab, so the Scenario select read "Arrar".
  it('splits into columns by its own width and not the window width, so the Scenario select keeps its text in a narrow tab', () => {
    dom.render(<LabPanel presentation={motorRun} />);
    const region = dom.screen.getByRole('region', { name: dom.t('lab.labRecordedScenario') });
    expect(region.className.match(/(?:^|\s)(?:sm|md|lg|xl|2xl):\S+/g) ?? []).toEqual([]);
    expect(region.closest('.\\@container')).not.toBeNull();
    expect(region.className).toMatch(/(?:^|\s)@\S+:grid-cols-/);
  });
});
