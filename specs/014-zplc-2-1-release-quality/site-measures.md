# The site, measured (SR-08 of site-redesign.md)

The figures that the redesign of the site (S-26) is held to: accessibility 100, performance not under today's figure, layout shift
under 0.1. A unit that measures again adds its rows here, with the same tool and profile.

**How.** Lighthouse 13.9.1, its phone profile (412 by 823, simulated throttling), headless Chromium 159, 2026-12-22, on the built site
served from the same machine with gzip. The median of five runs, the two builds in turn, one page at a time. **The machine was
loaded** (a load of 17 to 34 on 12 cores, from other work): a difference of a few points of performance is noise, and one run of
several pages fell 10 points or more under its median. Measure again on a quiet machine before a figure decides anything.

- **Base**: `1119563c4`, the site before the redesign.
- **W0**: `0905576c7`, the same pages after unit W0. The corrections of texts that followed it were not measured.

| Page                      | Build | Performance | The five runs  | Accessibility, light / dark | SEO | Largest paint | Blocking time | Layout shift | Weight  |
| ------------------------- | ----- | ----------- | -------------- | --------------------------- | --- | ------------- | ------------- | ------------ | ------- |
| Landing, English          | Base  | 99          | 98 99 98 99 99 | 100 / 100                   | 100 | 901 ms        | 142 ms        | 0.0005       | 515 KiB |
| Landing, English          | W0    | 98          | 98 99 82 94 98 | 100 / 100                   | 100 | 904 ms        | 171 ms        | 0.0005       | 515 KiB |
| Landing, Spanish          | Base  | 99          | 99 99 93 96 99 | 100 / 100                   | 100 | 902 ms        | 136 ms        | 0.0042       | 520 KiB |
| Landing, Spanish          | W0    | 98          | 98 88 99 95 98 | 100 / 100                   | 100 | 902 ms        | 167 ms        | 0.0050       | 519 KiB |
| Download                  | Base  | 95          | 97 95 96 93 95 | 100 / 100                   | 100 | 902 ms        | 252 ms        | 0            | 402 KiB |
| Download                  | W0    | 94          | 94 94 93 97 95 | 100 / 100                   | 100 | 901 ms        | 274 ms        | 0            | 401 KiB |
| A long page, ide/features | Base  | 86          | 83 82 88 92 86 | **97 / 97**                 | 100 | 1111 ms       | 395 ms        | 0.0012       | 521 KiB |
| A long page, ide/features | W0    | 89          | 89 78 79 94 92 | **97 / 97**                 | 100 | 977 ms        | 452 ms        | 0.0012       | 521 KiB |
| A lesson, the first blink | Base  | 93          | 96 91 93 93 93 | 100 / 100                   | 66  | 2443 ms       | 191 ms        | 0.0223       | 427 KiB |
| A lesson, the first blink | W0    | 93          | 91 93 95 98 92 | 100 / 100                   | 100 | 902 ms        | 254 ms        | 0.0279       | 469 KiB |
| A scene, belt to sensor   | Base  | 95          | 92 97 95 93 96 | 100 / 100                   | 66  | 901 ms        | 202 ms        | 0            | 426 KiB |
| A scene, belt to sensor   | W0    | 95          | 91 93 95 98 98 | 100 / 100                   | 100 | 902 ms        | 178 ms        | 0            | 453 KiB |

**What is under the bar.** The long page: the colours of a code sample, 3.07 and 3.51 to 1 in light and 4.38 to 1 in dark, where 4.5
is asked. It was so before W0 and is the work of W3. Settled: see the documentation in the new design, below.

**The search index**, which a browser loads on the first search: English 6.72 MB before W0 and 9.03 MB after it (1.68 and 2.04 MB with
gzip), Spanish 7.04 and 9.51 MB (1.76 and 2.13 MB). It grew because the 239 pages that were hidden are in it (SR-07).

**Not measured**: the site by keyboard, and widths of 360 and 390 px.

## The documentation in the new design (SR-22)

2026-12-29, headless Chromium 159, the two builds served from the same machine. **Before** is the documentation of `48b81ba3d`; the texts
of the two are the same, but for some lines about boards and firmware. `docs/src/css/documentation.browser.test.js` holds the site to
these figures, on one page of each kind; 29 of its 31 tests fail on the build of before. Lighthouse and the KiB were measured before the
last corrections (the search box, the place of a diagram, the signs in code).

| What                                                         | Before                          | After                             |
| ------------------------------------------------------------ | ------------------------------- | --------------------------------- |
| Longest line of a text, at 1440 px                           | 85 to 112 characters            | 78 to 86                         |
| Longest line of a text, at 1024 px                           | 59 to 86                        | 59 to 86                          |
| Longest line of a text, at 768 px                            | 91 to 101                       | 78 to 86                          |
| Longest line of a text, at 360 and 390 px                    | 41 to 52                        | 41 to 52                          |
| Lowest contrast of a text                                    | 2.46 to 1 (the search)          | 5.77 to 1                         |
| Lowest contrast in a sample of code                          | 3.07 to 1 light, 4.38 dark      | 5.77 to 1 or more                 |
| Lighthouse accessibility, `reference/plant-map-file`         | 96 / 96                         | 100 / 100                         |
| Lighthouse accessibility, `runtime/persistence`              | 97 / 97                         | 100 / 100                         |
| Highest layout shift, 20 kinds, at 768 px                    | 0.363 (`safety-and-limitations`) | 0.065 (`reference/boards`)       |
| Highest layout shift, 20 kinds, at 1024 and 1440 px          | 0.150 (`architecture`)          | 0.041 (`reference/boards`)        |
| Highest layout shift, 20 kinds, at 360 and 390 px            | 0                               | 0                                 |
| Layout shift of the results of a search, 1440 px             | 0.878                           | 0                                 |
| Horizontal scroll of the page, from 360 to 1440 px           | none                            | none                              |
| Words of a diagram, at 390 px                                | 4 px                            | 13 px, in a box that scrolls      |
| A lesson, everything a new browser fetches, with gzip        | 462 KiB                         | 455 KiB                           |

**Every page.** After the change the 949 pages of the documentation, in both languages, were opened at 360, 768, 1024 and 1440 px (the
first and the third in dark), and all their text was read: none is under WCAG 2.2 AA, nothing leaves the window, no layout shift reaches
0.1 on a local network. On a slow one (1.6 Mbit/s) the font arrives after the first text, and 2 of 276 loads over 46 pages shift
0.1 or more, 34 before; the worst is `runtime/persistence`, 0.358 at 768 px. One line has 91 characters, in `plant/parts/process`.

**The pages with a diagram**, 13 in each language: a script draws it after the page, so its place is kept until then. The highest shift
of the 26 is 0.065, at 768 px. One is still wider than its column at 1440 px and scrolls in its box: the Spanish `architecture`, 802 px
in 779.

**By keyboard**: from the top of a page to its first links in the text, every stop shows its focus.

**The search box**, on every page, the landing and the download page included: its word and its keys had 3.18 and 3.00 to 1 in light, and
4.32 and 3.54 in dark. They have 6.03 to 1 or more in both. Lighthouse does not see them. Under 997 px its keys are hidden, because they
covered the end of its word by 18 px in Spanish and 19 in English.

**Not measured**: performance. The machine was loaded and one page got 94 and then 55.
