# Site design brief

The visual direction of the ZPLC site since 2026-12-22 (S-26, `specs/014-zplc-2-1-release-quality/site-redesign.md`). The landing page
(`docs/src/pages/index.js`), the download page (`docs/src/pages/download.js`) and the theme (`docs/src/css/custom.css`) carry it. What the
pages say is in `content-outline.md`, and the contract of the first screen in `docs/.impeccable/surfaces/src-pages-index-js.md`.

## Direction: one run

**Thesis.** The page is a run of the product. The visitor sees a program of four rungs, the machine it moves and the chart of its signals
work together, and is asked to write the next program. Everything that moves was recorded in ZPLC; nothing is drawn to look like it.

**Inherited world.** The application has a visual system, `packages/zplc-ide/DESIGN.md` ("Wiring Ledger"), and the site takes its tokens, so
that a capture and the page around it read as one product (SR-09): tinted paper and graphite, 1 px rules, square frames, cobalt for
actions, green only for what is TRUE. The first screen is no longer a dark band: light is light and dark is dark, from top to bottom.

**Notation.** Forms that a controls engineer already reads, each with its own job: rungs and a timing chart in the first screen, a
sequential function chart for the way to a first program, a list of inputs and outputs for each machine, a data sheet for the rest.

**What it refuses.** A slogan over a row of cards, a gradient, an icon on every sentence, a window of the application too small to read, a
drawing where a real capture says the same.

## Tokens

All of them are in `:root` of `docs/src/css/custom.css`, in one place, for the landing, the download and the documentation (SR-22).

### Colour

The same steps as the application's ramps (`packages/zplc-ide/src/theme/tokens.ts`); every text pair keeps 5:1 or more.

| Token                  | Light (Drawing Sheet) | Dark (Commissioning Spine) | Role                                                   |
| ---------------------- | --------------------- | -------------------------- | ------------------------------------------------------ |
| `--zplc-canvas`        | `#F8FAF7`             | `#0F171B`                  | Page background                                        |
| `--zplc-panel`         | `#FFFFFF`             | `#141E23`                  | Figures, boxes of the chart, controls                  |
| `--zplc-band`          | `#EEF2EF`             | `#19262C`                  | The last word, the footer, inline code, table heads    |
| `--zplc-ground`        | `#E7ECE8`             | `#0F171B`                  | The ground of an editor, around a capture of one       |
| `--zplc-rule`          | `#D7DFDA`             | `#34464D`                  | 1 px separators (decorative, never a control boundary) |
| `--zplc-rule-strong`   | `#7D8A86`             | `#6B7D82`                  | The border of a control or a figure                    |
| `--zplc-ink`           | `#172127`             | `#E5EDEB`                  | Headings, body, the lines of the chart                 |
| `--zplc-ink-2`         | `#4C5A59`             | `#B7C4C0`                  | Secondary text, transitions                            |
| `--zplc-ink-3`         | `#566462`             | `#8E9E9A`                  | A signal that is FALSE, file names                     |
| `--zplc-cobalt`        | `#245D8F`             | `#5BA7DF`                  | Links, primary action, selection, focus, step 0        |
| `--zplc-cobalt-strong` | `#1C4A73`             | `#7DB9E6`                  | Hover and pressed accent                               |
| `--zplc-on-cobalt`     | `#FFFFFF`             | `#0F171B`                  | Text on a cobalt fill                                  |
| `--zplc-green`         | `#146C40`             | `#65C98E`                  | A signal that is TRUE, a pass                          |
| `--zplc-amber`         | `#835300`             | `#E0AE4F`                  | A warning                                              |
| `--zplc-red`           | `#A33838`             | `#F07878`                  | A fault or a danger                                    |
| `--zplc-code-value`    | `#1C6B66`             | `#4FC1B3`                  | A type, a number or an address in a sample of code     |
| `--zplc-code-string`   | `#5D558F`             | `#B9A8EF`                  | A text in a sample of code                             |

| Foreground        | Canvas, light | Panel, light | Band, light | Canvas, dark | Panel, dark | Band, dark |
| ----------------- | ------------- | ------------ | ----------- | ------------ | ----------- | ---------- |
| ink               | 15.59         | 16.36        | 14.48       | 15.23        | 14.23       | 13.02      |
| ink-2             | 6.87          | 7.21         | 6.38        | 10.07        | 9.41        | 8.61       |
| ink-3             | 5.89          | 6.19         | 5.47        | 6.48         | 6.06        | 5.54       |
| cobalt            | 6.59          | 6.91         | 6.12        | 6.94         | 6.48        | 5.93       |
| green             | 6.16          | 6.46         | 5.72        | 8.89         | 8.31        | 7.60       |
| amber             | 6.25          | 6.56         | 5.80        | 8.92         | 8.34        | 7.63       |
| red               | 6.29          | 6.60         | 5.84        | 6.61         | 6.18        | 5.66       |
| rule-strong (3:1) | 3.42          | 3.59         | 3.18        | 4.21         | 3.94        | 3.60       |

### Type

Inter (variable, weights 400 to 700) and JetBrains Mono, served from `docs/static/fonts/` (OFL); a local fallback with Inter's metrics
prevents a layout shift, with a face of its own for the bold and one for the titles, whose letters Inter draws closer. Mono is for
designations only: signals, step numbers, transitions, file names. `cv05` everywhere, so that l, I and 1 differ. No upper case, no label
above a heading.

| Token             | Size                | Use                                                           |
| ----------------- | ------------------- | ------------------------------------------------------------- |
| `--zplc-text-3xl` | 30 to 46 px (fluid) | The title of the landing and of the download page, weight 650 |
| `--zplc-text-2xl` | 26 to 36 px (fluid) | Section headings, weight 650                                  |
| `--zplc-text-xl`  | 22 px               | Headings inside a figure, a box or a data sheet, weight 600   |
| `--zplc-text-lg`  | 17 to 20 px (fluid) | The line under a heading                                      |
| `--zplc-text-md`  | 16 px               | Body, buttons                                                 |
| `--zplc-text-sm`  | 14 px               | Captions, labels of a chart                                   |
| `--zplc-text-xs`  | 13 px               | Transitions, values, file names: mono                         |

### Space, shape and width

- `--zplc-space-1` to `-8`: steps of 4 px, from 4 to 64. `--zplc-section`: 56 to 88 px between sections. `--zplc-gutter`: 16 to 32 px.
- `--zplc-container`: 1408 px, the width of the two pages and of the footer (`.zplc-page`). They start where the navigation bar starts.
- `--zplc-measure`: 608 px (38rem), the reading width of the documentation: 90 characters at most. It is not given in `ch`, whose size
  changes when the font arrives.
- 2 px radius on controls, 4 px on figures, none on the boxes of the chart. 1 px rules, 2 px lines in the chart, 3 px bars for its
  transitions. No shadow at rest.

## Components

- **The run** (`Run.js`): program, plant, sentence and chart in one frame, as high as the window leaves. Its data is `run.json`.
- **The chart of steps** (`Steps.js`): the notation of IEC 61131-3. Step 0 has a double border and is the download. Every step ends in a
  transition. One horizontal line where the branches divide, one where they join, and an arrow for the jump to step 0. The download page
  shows steps 1 to 3 of it. On a phone the two branches stay side by side.
- **The machines** (`Machines.js`): a choice of five, the scene, its task, what it tells and what it takes.
- **Data sheets and the last word** (`Inside.js`): one row for each thing, its name a link to its page.
- **Buttons**: the ones of the theme, `button--primary` and `button--secondary`. The push button of the run is graphite, the colour of
  nothing else that can be pressed, because it acts on the run and not on the page.

## The documentation

The same type, colours and rhythm (SR-22), in `docs/src/css/custom.css` and with no component of its own.

- **A text is as wide as it can be read; what is looked up takes the column.** Paragraphs, lists and notes stop at `--zplc-measure`. A
  table, a sample of code, a picture and a diagram use the whole width, and scroll inside their own box when the window is narrower.
- **Space separates the parts, not lines.** 48 px over a section, none of the rules that the theme draws under a heading. The title has
  the size of the one of the download page, and the first paragraph is the line under it, in `--zplc-ink-2`.
- **The text does not move.** The documentation asks for Inter with the page (`docs/src/theme/DocsRoot`), and not once the style sheet
  names it: a title or a first paragraph with one line less in Inter than in its fallback would move everything under it.
- **A table is a data sheet**: 2 px of ink under its head, 1 px between its rows, no box and no stripes.
- **Code** has the colours of the editor of the application. Structured Text has a grammar here
  (`docs/src/theme/prism-include-languages.js`), because the highlighter of the theme has none. `>=` and `<>` are drawn as the two
  signs that a person types.
- **A diagram** keeps its words at 13 px, whatever the window, and takes its colours from the tokens in both looks. Its place is kept
  until it is drawn (`docs/src/theme/Mermaid`).
- **A note** has a 1 px frame and a title in the colour of its state, in sentence case.
- **A link in a text is underlined**; in a list of links, such as the sidebar, it is not.
- Under 1280 px the contents of the page go above its text: a third column would leave the text too narrow.
- The pages that the theme writes (the tags, the results of a search, the one that does not exist) start at the edge of the navigation
  bar, with the same title and reading width.

## Motion

One thing moves: the run, once, when it is in view. It is a video of the simulated time at its real speed, 50 frames a second, and the
program, the text and the chart follow its time (owner, 2026-12-23). To be read, a text waits; the plant never does. It has no sound and
does not repeat. `prefers-reduced-motion`, and a browser that saves data, keep its first picture until the visitor presses Start; a video
that does not load leaves that picture. Hover and focus change a colour in 150 ms.

## Images

- Every picture is a real capture of ZPLC, in the light and the dark look, taken by `tools/docs/capture-screenshots.ts`. The site finds a
  capture by its file when it is built (`docs/site-captures.js`); a section is whole without it (SR-05).
- **No generated image.** The list of section 6 of the brief is empty: the first screen, the steps and the gallery each show the product
  itself, and SR-10 lets a real capture win over an illustration. The thirteen illustrations of the former page left with it; their record
  is in `docs/static/img/generated/README.md`.
- Every image has its width and height and an `alt` in each language, and loads lazily below the first screen. No text inside an image
  except what the application itself writes, which is captured in each language.

## Checks

`bun test ./docs/src` (texts, run, notation, captures; in a browser a language 40 % longer and the behaviour of the run; and, on the built
site, one page of each kind of the documentation: length of a line, what does not fit from 360 px, contrast in both looks, layout shift,
focus), `bun tools/docs/check-site-pages.ts` on the built site, Lighthouse as in `specs/014-zplc-2-1-release-quality/site-measures.md`.
