import { useBaseUrlUtils } from '@docusaurus/useBaseUrl';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import useIsBrowser from '@docusaurus/useIsBrowser';
import ThemedImage from '@theme/ThemedImage';
import { readRun } from './recordedRun';

const STATES = [0, 1, 2];

/**
 * Finds the captures of the page (docs/site-captures.js). `find(name)` takes a function of the language and the look, `light` or `dark`,
 * that names a file below static/img, and gives the addresses of both looks, or undefined while there is no such picture. A language
 * without the capture shows the English one, and the dark page shows the light picture while it has no other.
 */
export function useCaptures() {
  const { i18n, siteConfig } = useDocusaurusContext();
  const { withBaseUrl } = useBaseUrlUtils();
  const { files, run } = siteConfig.customFields.captures;
  const find = (name) => {
    for (const language of [i18n.currentLocale, i18n.defaultLocale]) {
      const light = name(language, 'light');
      if (!files.includes(light)) continue;
      const dark = name(language, 'dark');
      const address = (file) => withBaseUrl(`/img/${file}`);
      return { light: address(light), dark: address(files.includes(dark) ? dark : light) };
    }
    return undefined;
  };
  return { find, run };
}

/**
 * The recorded run with the addresses of its captures, or undefined while one of them is missing: `still`, the first frame of the plant;
 * `videos`, the same video for each kind of browser, the first that plays; `program`, the pictures of the program.
 */
export function useRun() {
  const { find, run: record } = useCaptures();
  const run = readRun(record);
  if (!run) return undefined;
  const still = find((_language, look) => `landing/run/plant-${look}.webp`);
  const videos = ['webm', 'mp4'].map((kind) => find((_language, look) => `landing/run/plant-${look}.${kind}`));
  const program = STATES.map((state) => find((language, look) => `landing/run/program-${look}-${language}-${state}.webp`));
  return [still, ...videos, ...program].every(Boolean) ? { ...run, still, videos, program } : undefined;
}

/**
 * Asks for the picture of the look, which the theme has already written on the page, before the style sheet and the scripts arrive. Not
 * with a high priority: it would then delay the style sheet and the fonts, and the simulated phone of Lighthouse paints it 0.9 s later.
 */
const ASK_FIRST =
  "(function(s){var l=document.createElement('link');l.rel='preload';l.as='image';" +
  "l.href=s[document.documentElement.dataset.theme==='dark'?'dark':'light'];document.head.appendChild(l)})";

/**
 * A capture in the look of the page. Until the scripts arrive the page holds both looks, and the theme hides one with `display: none`:
 * the class must not set `display`, and `loading="lazy"` keeps the hidden one from being fetched. A picture of the first screen is `first`.
 */
export function Capture({ sources, alt, width, height, className, first = false }) {
  const alive = useIsBrowser();
  return (
    <>
      {first && !alive && (
        <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `${ASK_FIRST}(${JSON.stringify(sources)})` }} />
      )}
      <ThemedImage
        sources={sources}
        alt={alt}
        width={width}
        height={height}
        className={className}
        loading={first && alive ? 'eager' : 'lazy'}
        decoding="async"
      />
    </>
  );
}
