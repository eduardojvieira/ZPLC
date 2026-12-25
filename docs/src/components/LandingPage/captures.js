import Head from '@docusaurus/Head';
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
 * The look as the theme is about to write it on the page: from the address, from what the visitor chose before, or from their system.
 * The script of the theme says it only in the body.
 */
const ASK_FIRST =
  "(function(s){var t;try{t=new URLSearchParams(location.search).get('docusaurus-theme')||localStorage.getItem('theme')}catch(e){}" +
  "var l=document.createElement('link');l.rel='preload';l.as='image';" +
  "l.href=s[t]||s[matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'];document.head.appendChild(l)})";

/**
 * Asks for the largest picture of the first screen, in the look of the page, with the style sheet and not after it. The script has to be
 * in the head: one that comes after a style sheet waits for it, and on a slow line that is half a second. Only one picture is asked for
 * so early, because each of them delays the style sheet, and with it the text.
 */
export function AskFirst({ sources }) {
  if (useIsBrowser()) return null;
  return (
    <Head>
      <script>{`${ASK_FIRST}(${JSON.stringify(sources)})`}</script>
    </Head>
  );
}

/**
 * A capture in the look of the page. Until the scripts arrive the page holds both looks, and the theme hides one with `display: none`:
 * the class must not set `display`, and `loading="lazy"` keeps the hidden one from being fetched. A picture of the first screen is `first`.
 */
export function Capture({ sources, alt, width, height, className, first = false }) {
  const alive = useIsBrowser();
  return (
    <ThemedImage
      sources={sources}
      alt={alt}
      width={width}
      height={height}
      className={className}
      loading={first && alive ? 'eager' : 'lazy'}
      decoding="async"
    />
  );
}
