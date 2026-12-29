// @ts-nocheck
// `@type` JSDoc annotations allow editor autocompletion and type checking
// (when paired with `@ts-check`).
// There are various equivalent ways to declare your Docusaurus config.
// See: https://docusaurus.io/docs/api/docusaurus-config

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { previewCaptures, siteCaptures } from './site-captures.js';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

// REL-033: the footer names the latest published release. The deploy workflow passes its tag in ZPLC_RELEASE_TAG; a build
// without it names the version of this tree.
const releaseTag =
  process.env.ZPLC_RELEASE_TAG || `v${JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version}`;

// PUB-005: the version label of the pages is the major.minor of the same tag, so nothing about the version is written by hand.
const versionLabel = releaseTag.replace(/^v/, '').split('.').slice(0, 2).join('.');

// SR-16 of spec 014: the preview of a design shows provisional captures from a folder outside the repository, laid out as `static`. A
// published build never sets it.
const preview = process.env.ZPLC_SITE_PREVIEW;

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: 'ZPLC',
  tagline: 'Open-source IEC 61131-3 PLC runtime and development environment on Zephyr RTOS.',
  favicon: 'img/favicon.png',
  // the release is read by src/theme/Footer/Copyright too, which names it in the translated footer
  customFields: { releaseTag, captures: siteCaptures(fileURLToPath(new URL('.', import.meta.url)), preview) },
  // the preview is here for `docusaurus start`; a build puts it over the published captures (previewCaptures)
  staticDirectories: ['static', ...(preview ? [preview] : [])],

  // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
  future: {
    v4: true,
  },

  url: 'https://eduardojvieira.github.io',
  baseUrl: '/ZPLC/',
  trailingSlash: true,
  organizationName: 'eduardojvieira',
  projectName: 'ZPLC',

  onBrokenLinks: 'throw',
  // A link to a heading that no longer exists is as broken as a link to a page that does not (DOC-002).
  onBrokenAnchors: 'throw',

  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'es'],
    localeConfigs: {
      en: {
        label: 'English',
      },
      es: {
        label: 'Español',
      },
    },
  },

  markdown: {
    mermaid: true,
    hooks: {
      onBrokenMarkdownLinks: 'throw',
    },
  },
  plugins: [
    ...(preview ? [previewCaptures(preview)] : []),
    // The pages merged or retired in the 2.0 documentation rewrite keep their published address: each one redirects to the page that
    // took over its content, in English and in Spanish (the plugin runs once per locale and adds the locale to both paths).
    [
      '@docusaurus/plugin-client-redirects',
      {
        redirects: [
          { from: '/docs/languages/structured-text', to: '/docs/languages/st' },
          { from: '/docs/languages/stdlib', to: '/docs/runtime/stdlib' },
          { from: '/docs/runtime/hal', to: '/docs/runtime/hal-contract' },
          { from: '/docs/runtime/intro', to: '/docs/runtime' },
          { from: '/docs/ide/overview', to: '/docs/ide' },
          { from: '/docs/reference/v1-5-canonical-docs-manifest', to: '/docs/reference/source-of-truth' },
          { from: '/docs/languages/examples/v1-5-language-suite', to: '/docs/languages' },
        ],
      },
    ],
  ],

  themes: [
    '@docusaurus/theme-mermaid',
    // DOC-018: full-text search that runs in the browser from an index built with the site, in both languages, with no
    // service and no account. `hashed` puts a content hash in the index URL so a cache never serves an old one.
    [
      '@easyops-cn/docusaurus-search-local',
      /** @type {import('@easyops-cn/docusaurus-search-local').PluginOptions} */
      ({
        hashed: true,
        language: ['en', 'es'],
        docsRouteBasePath: '/docs',
        indexBlog: false,
        explicitSearchResultPath: true,
      }),
    ],
  ],

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          sidebarPath: './sidebars.js',
          editUrl: 'https://github.com/eduardojvieira/ZPLC/tree/master/docs/',
          lastVersion: 'current',
          versions: {
            current: {
              label: versionLabel,
            },
          },
        },
        blog: false,
        theme: {
          // The theme of the site inherits the visual system of the ZPLC application (docs/design/design-brief.md).
          customCss: './src/css/custom.css',
        },
      }),
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      // Replace with your project's social card
      image: 'img/social-card.png',
      metadata: [
        {
          name: 'keywords',
          content:
            'plc, iec 61131-3, structured text, ladder diagram, zephyr rtos, industrial automation, open source, stm32, esp32, raspberry ' +
            'pi pico, modbus, mqtt',
        },
        {
          name: 'description',
          content:
            'ZPLC is an open-source IEC 61131-3 PLC runtime in portable C99 and a desktop IDE. Write, test and simulate PLC programs on ' +
            'your computer, and build the runtime for Zephyr boards.',
        },
      ],
      colorMode: {
        defaultMode: 'light',
        respectPrefersColorScheme: true,
      },
      navbar: {
        title: 'ZPLC',
        logo: {
          alt: 'ZPLC',
          src: 'img/logo.svg',
        },
        items: [
          // Plain links with their own patterns: a `doc` item counts as active on every page of its sidebar, and every page
          // shares one sidebar, so all three would be marked.
          {
            to: '/docs/',
            label: 'Docs',
            position: 'left',
            activeBaseRegex: '/docs/(?!learn|release-notes)',
          },
          {
            to: '/docs/learn',
            label: 'Learn',
            position: 'left',
            activeBaseRegex: '/docs/learn',
          },
          {
            to: '/docs/release-notes',
            label: 'Release notes',
            position: 'left',
            activeBaseRegex: '/docs/release-notes',
          },
          {
            type: 'localeDropdown',
            position: 'right',
          },
          {
            href: 'https://github.com/eduardojvieira/ZPLC',
            label: 'GitHub',
            position: 'right',
          },
        ],
      },
      footer: {
        style: 'light',
        links: [
          {
            title: 'Documentation',
            items: [
              { label: 'Getting started', to: '/docs/getting-started' },
              { label: 'Languages', to: '/docs/languages' },
              { label: 'ZPLC application', to: '/docs/ide' },
              { label: 'Runtime', to: '/docs/runtime' },
              { label: 'Boards', to: '/docs/reference/boards' },
              { label: 'Reference', to: '/docs/reference' },
            ],
          },
          {
            title: 'Project',
            items: [
              { label: 'Release notes', to: '/docs/release-notes' },
              { label: 'Safety and limitations', to: '/docs/safety-and-limitations' },
              { label: 'Contributing', to: '/docs/contributing' },
              { label: 'Roadmap', to: '/docs/contributing/roadmap' },
            ],
          },
          {
            title: 'Source',
            items: [
              { label: 'GitHub', href: 'https://github.com/eduardojvieira/ZPLC' },
              { label: 'Discussions', href: 'https://github.com/eduardojvieira/ZPLC/discussions' },
              { label: 'MIT licence', href: 'https://github.com/eduardojvieira/ZPLC/blob/master/LICENSE' },
            ],
          },
        ],
        copyright: `Copyright © 2026 ZPLC contributors. Released under the MIT licence. ZPLC ${releaseTag}.`,
      },
      // the colours of code and of diagrams are tokens of src/css/custom.css, so one theme serves the light and the dark look
      prism: {
        theme: {
          plain: { color: 'var(--zplc-ink)', backgroundColor: 'var(--zplc-panel)' },
          styles: [
            { types: ['comment', 'prolog', 'cdata'], style: { color: 'var(--zplc-ink-3)', fontStyle: 'italic' } },
            { types: ['keyword', 'tag', 'property', 'atrule', 'directive'], style: { color: 'var(--zplc-cobalt)' } },
            { types: ['number', 'boolean', 'constant', 'class-name', 'builtin'], style: { color: 'var(--zplc-code-value)' } },
            { types: ['string', 'char', 'attr-value', 'regex', 'url'], style: { color: 'var(--zplc-code-string)' } },
            { types: ['operator', 'punctuation'], style: { color: 'var(--zplc-ink-2)' } },
          ],
        },
      },
      mermaid: {
        theme: { light: 'base', dark: 'base' },
        options: {
          fontFamily: 'Inter, "Inter Fallback", sans-serif',
          themeVariables: { fontSize: '13px' },
          flowchart: { nodeSpacing: 20, rankSpacing: 22, padding: 6, wrappingWidth: 100 },
        },
      },
    }),
};

export default config;
