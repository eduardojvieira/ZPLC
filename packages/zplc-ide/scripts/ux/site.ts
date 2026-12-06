/**
 * The documentation site in the capture (UXV-003, D-36): site.home, site.docs and site.download, from the repository's own docs
 * build (`bun run docs:build`, `docs/build`) served by a static server on 127.0.0.1, in headless Chromium. Nothing is published
 * or deployed. Each D-36 condition of a page is one capture, named by the state of screens.md it shows: the narrow window, the
 * dark theme, the language; the light theme and the search of the docs are captured once more in the English light condition.
 */
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, normalize, resolve, sep } from 'node:path';

import { clippersOf, findTextOutOfBox } from '../textFit';
import { HOST, openPage, stop } from '../cdpHarness';
import { captureRecord, captureName, conditionName, conditionsFor, type CaptureRecord, type Condition, type Surface } from './manifest';
import { collectMeasurement, type Measurement } from './measurement';

/** The base address of the site (docusaurus.config.js `baseUrl`). */
export const SITE_BASE = '/ZPLC/';
const PAGES: Record<string, string> = { 'site.home': '', 'site.docs': 'docs/getting-started/', 'site.download': 'download/' };
/** The query of the search state: a word every page of the reference has in both languages. */
const QUERY = 'TON';

export interface SitePlan {
  surface: string;
  state: string;
  path: string;
  condition: Condition;
}

/** The state a condition shows: a narrow window, else the dark theme, else the language (where the surface lists that state). */
function stateIn(surface: Surface, condition: Condition): string {
  const has = (state: string) => surface.states.includes(state);
  if (condition.width < 1440 && has('narrow')) return 'narrow';
  if (condition.theme === 'dark' && has('dark')) return 'dark';
  return condition.locale === 'es' ? 'Spanish' : 'English';
}

export function sitePlan(surfaces: Surface[]): SitePlan[] {
  const plans: SitePlan[] = [];
  for (const surface of surfaces) {
    const page = PAGES[surface.id];
    if (page === undefined) continue;
    for (const condition of conditionsFor(surface)) {
      const path = `${SITE_BASE}${condition.locale === 'es' ? 'es/' : ''}${page}`;
      plans.push({ surface: surface.id, state: stateIn(surface, condition), path, condition });
      const englishLight = condition.locale === 'en' && condition.theme === 'light' && condition.width === 1440 && !condition.scale;
      if (englishLight && surface.states.includes('light')) plans.push({ surface: surface.id, state: 'light', path, condition });
      if (englishLight && surface.states.includes('search'))
        plans.push({ surface: surface.id, state: 'search', path: `${SITE_BASE}search/?q=${QUERY}`, condition });
    }
  }
  return plans;
}

/** Serves the built site under its base address on 127.0.0.1 (index.html for a folder, the site's 404 page otherwise). */
export function serveSite(build: string, port: number): { url: string; stop(): void } {
  const root = resolve(build);
  if (!existsSync(join(root, 'index.html'))) throw new Error(`${build} has no built site: run bun run docs:build first`);
  const server = Bun.serve({
    hostname: HOST,
    port,
    fetch(request) {
      const pathname = decodeURIComponent(new URL(request.url).pathname);
      if (!pathname.startsWith(SITE_BASE)) return new Response('not found', { status: 404 });
      let file = normalize(join(root, pathname.slice(SITE_BASE.length)));
      if (file !== root && !file.startsWith(root + sep)) return new Response('not found', { status: 404 });
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
      if (!existsSync(file) && existsSync(`${file}.html`)) file = `${file}.html`;
      return existsSync(file) ? new Response(Bun.file(file)) : new Response(Bun.file(join(root, '404.html')), { status: 404 });
    },
  });
  return { url: `http://${HOST}:${server.port}`, stop: () => void server.stop(true) };
}

const STILL = '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }';

/** Every planned page of one condition, each in a fresh Chromium profile with the theme and the size of the condition. */
export async function captureSite(
  plans: SitePlan[],
  surfaces: Surface[],
  condition: Condition,
  site: string,
  out: string,
  scratch: string,
): Promise<{ captures: CaptureRecord[]; failed: Array<{ surface: string; reason: string }> }> {
  const captures: CaptureRecord[] = [];
  const failed: Array<{ surface: string; reason: string }> = [];
  for (const plan of plans.filter((entry) => conditionName(entry.condition) === conditionName(condition))) {
    const profile = mkdtempSync(join(scratch, 'uxv-site-'));
    const { browser, cdp } = await openPage('about:blank', profile);
    const evaluate = async <T>(expression: string): Promise<T> =>
      ((await cdp.command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })) as { result: { value: T } }).result
        .value;
    try {
      const scale = condition.scale ?? 1;
      await cdp.command('Emulation.setDeviceMetricsOverride', {
        width: condition.width,
        height: condition.height,
        deviceScaleFactor: scale,
        mobile: false,
      });
      const dark = condition.theme === 'dark';
      await cdp.command('Emulation.setEmulatedMedia', {
        features: [
          { name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' },
          { name: 'prefers-reduced-motion', value: 'reduce' },
          { name: 'prefers-contrast', value: condition.theme === 'high-contrast' ? 'more' : 'no-preference' },
        ],
      });
      // the theme the site reads first (Docusaurus keeps the choice under `theme`)
      await cdp.command('Page.addScriptToEvaluateOnNewDocument', {
        source: `localStorage.setItem('theme', ${JSON.stringify(dark ? 'dark' : 'light')});`,
      });
      await cdp.command('Page.navigate', { url: `${site}${plan.path}` });
      const ready = `document.readyState === 'complete' && document.querySelector('main, #__docusaurus') !== null`;
      for (let i = 0; i < 100 && !(await evaluate<boolean>(ready)); i++) await Bun.sleep(100);
      if (plan.state === 'search')
        for (let i = 0; i < 100 && !(await evaluate<boolean>(`document.querySelectorAll('main a[href*="/docs/"]').length > 0`)); i++)
          await Bun.sleep(100);
      await evaluate(
        `(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(STILL)}; document.head.append(s); ` +
          `return document.fonts.ready.then(() => true); })()`,
      );
      await Bun.sleep(300);
      let previous = '';
      let data = '';
      for (let attempt = 0; attempt < 20; attempt++) {
        data = ((await cdp.command('Page.captureScreenshot', { format: 'png' })) as { data: string }).data;
        if (data === previous) break;
        previous = data;
        await Bun.sleep(250);
      }
      const name = captureName(surfaces, plan.surface, plan.state, condition);
      writeFileSync(join(out, `${name}.png`), Buffer.from(data, 'base64'));
      const page = await evaluate<Omit<Measurement, 'textOutOfBox'>>(
        `(${collectMeasurement.toString()})(${JSON.stringify({ locale: condition.locale, focus: false })}, ${clippersOf.toString()})`,
      );
      const textOutOfBox = await evaluate<string[]>(`(${findTextOutOfBox.toString()})([])`);
      captures.push(captureRecord(name, plan.surface, plan.state, condition, { ...page, textOutOfBox }, []));
    } catch (error) {
      failed.push({
        surface: plan.surface,
        reason: `${plan.path}: ${(error instanceof Error ? error.message : String(error)).split('\n')[0]}`,
      });
    } finally {
      cdp.close();
      await stop(browser);
      rmSync(profile, { recursive: true, force: true });
    }
  }
  return { captures, failed };
}
