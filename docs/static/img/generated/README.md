# Generated images of the site

**No generated image is on the site.** The thirteen files of the table left on 2026-12-22 with the landing page that showed them: the
redesign shows real captures of ZPLC in every place where they stood, and a real capture that says the same wins (SR-10 of
`specs/014-zplc-2-1-release-quality/site-redesign.md`). What follows, `provenance.json` and the prompts in `docs/design/prompts/` are
kept as the record of them. The files are in the history of the repository: `git show f922b2a55:docs/static/img/generated/<file>` gives
any of them back.

These are illustrations, not pictures of the product: no file here shows the ZPLC application, a real board (the boards drawn
are generic), a person or any text.
Screenshots of the application are elsewhere (`editors/`, `tutorials/`, `learn/`) and are registered in `../manifest.json`.

Every file was generated with the Antigravity CLI (`agy` 1.4.5, its image generation tool) on 2026-10-22 (the boards on
2026-10-24), from the prompt file named below (in `docs/design/prompts/`), in a scratch folder outside the repository, then
reviewed by eye against the rules of `docs/design/image-plan.md` and converted once to AVIF with ImageMagick:

```
magick <generated>.png -quality 72 hero-rung-to-terminal.avif                 # the hero, at its size
magick <generated>.png -resize 720x -quality 72 hero-rung-to-terminal-720.avif   # the hero for narrow screens
magick <generated>.png -resize 1080x -quality 72 hero-rung-to-terminal-1080.avif # the hero for narrow high-density screens
magick <generated>.png -resize 900x672 -quality 72 plant-<name>-<mode>.avif   # the plants
magick <generated>.png -quality 72 boards-on-rail-<mode>.avif                  # the boards, at their size
```

The tool returns 1376 x 768 for a 16:10 request and 1200 x 896 for 4:3; it does not take an exact size.

| File                                                    | What it shows                                                                                                                      | Prompt file                                                     | Attempt kept                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hero-rung-to-terminal.avif`, `-720.avif`, `-1080.avif` | A ladder rung drawn as a schematic whose wire lands on an output terminal of a generic controller module on a DIN rail             | `h1-hero-rung-to-terminal.try3.txt`                             | Attempt 3, generated on 2026-10-24: line work only on the flat background. Attempt 1 had grey filled panels; attempt 2 (prompt `h1-hero-rung-to-terminal.txt`), used until 2026-10-24, filled the back plate with a light tone.                                                                                                                |
| `plant-tank-light.avif`                                 | The tank plant of the course: a tank, a pump, two level switches                                                                   | `g1-plant-tank-light.txt`                                       | Attempt 1                                                                                                                                                                                                                                                                                                                                      |
| `plant-tank-dark.avif`                                  | The same drawing in the dark colours                                                                                               | `g1-plant-tank-dark.txt`, with the light image as reference     | Attempt 1                                                                                                                                                                                                                                                                                                                                      |
| `plant-conveyor-light.avif`                             | The conveyor plant: a belt, part sensors, a diverter                                                                               | `g2-plant-conveyor-light.txt`                                   | Attempt 1                                                                                                                                                                                                                                                                                                                                      |
| `plant-conveyor-dark.avif`                              | The same drawing in the dark colours                                                                                               | `g2-plant-conveyor-dark.txt`, with the light image as reference | Attempt 1                                                                                                                                                                                                                                                                                                                                      |
| `plant-motor-light.avif`                                | The motor plant: a motor, a coupling, a speed sensor                                                                               | `g3-plant-motor-light.txt`                                      | Attempt 1                                                                                                                                                                                                                                                                                                                                      |
| `plant-motor-dark.avif`                                 | The same drawing in the dark colours                                                                                               | `g3-plant-motor-dark.txt`, with the light image as reference    | Attempt 1                                                                                                                                                                                                                                                                                                                                      |
| `plant-crossing-light.avif`                             | The pedestrian crossing plant: a crossing, signal lamps, a push button                                                             | `g4-plant-crossing-light.txt`                                   | Attempt 1                                                                                                                                                                                                                                                                                                                                      |
| `plant-crossing-dark.avif`                              | The same drawing in the dark colours                                                                                               | none: derived from the light image                              | The generated dark attempt filled the road with a light colour, and the quota refused a second one. This file is the light image with its lightness inverted in Lab (`magick g4-light.png -colorspace Lab -channel R -negate +channel -colorspace sRGB +level-colors '#070F13','#E9F0EE'`), which keeps the drawing and the hue of the accent. |
| `boards-on-rail-light.avif`                             | Generic microcontroller boards of different sizes on one DIN rail, wired to one terminal block (the boards section of the landing) | `g5-boards-light.txt`                                           | Attempt 1. The background is a little darker than the page canvas, so the page shows it framed as a plate.                                                                                                                                                                                                                                     |
| `boards-on-rail-dark.avif`                              | The same drawing in the dark colours                                                                                               | `g5-boards-dark.txt`, with the light image as reference         | Attempt 1                                                                                                                                                                                                                                                                                                                                      |

## The tool for the next images

Checked on 2026-12-22 with one test image, which is not in the repository (SR-12 of
`specs/014-zplc-2-1-release-quality/site-redesign.md`):

- `agy` 1.6.1, run as `agy -p --sandbox` in a scratch folder outside the repository, with no setting changed.
- The answer it prints says that the model is not reported. The record of its image subagent names it: `gemini-nano-banana-3`
  (`~/.gemini/antigravity-cli/conversations/<id>.db`, table `steps`, column `step_payload`).
- The file is a JPEG of 1152 x 864 with no transparency, and it carries C2PA and SynthID marks. An image is shown at half its
  native width or less.
- The image subagent rewrites the prompt before it draws: the record of an image keeps both texts, the one we wrote and the one it
  used (SR-14).

To replace a file, generate it again from its prompt, review it against the rules of the image plan, convert it with the command
above, and update this table.
