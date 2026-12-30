/**
 * Colours and surfaces of the parts (VIS-015, VIS-018). Pure: the renderer turns a role into a three material. A part keeps its own
 * colour in every display mode (high contrast lightens it so it stands out on black); a surface names one of the bundled texture sets.
 */
import { TOKENS } from '../../theme/tokens';
import type { Palette } from './displayModes';

/** The colour of each part kind, kept in every display mode. */
export const PART_COLORS: Readonly<Record<string, number>> = {
  belt: 0x4b5563,
  roller: 0x6b7280,
  curved: 0x4b5563,
  'stop-blade': 0xb45309,
  sensor: 0x8a8f94, // a neutral grey housing, as photoelectric sensors are
  'push-button': 0x9ca3af,
  tank: 0x94a3b8,
  'selector-switch': 0x475569,
  'emergency-stop': 0xb91c1c,
  'stack-light': 0x1f2937,
  potentiometer: 0x475569,
  'numeric-display': 0x111827,
  'pick-place': 0x2563eb,
  gantry: 0x2563eb,
  'layer-palletizer': 0x2563eb,
  'manipulator-frame': 0x64748b,
  'manipulator-beam': 0x94a3b8,
  'light-array': 0x0f766e,
  scale: 0x64748b,
  'vision-sensor': 0x7c3aed,
  pusher: 0xb45309,
  'diverter-arm': 0xb45309,
  'chain-transfer': 0x4b5563,
  turntable: 0x4b5563,
  workpiece: 0xb91c1c,
  lift: 0x4b5563,
  'stacker-crane': 0x2563eb,
  'stacker-mast': 0x64748b,
  'stacker-rack': 0x94a3b8,
  'machining-centre': 0x94a3b8,
  'machining-door': 0xb45309,
  'limit-switch': 0x15803d,
  aligner: 0xb45309,
  chute: 0x6b7280,
};

/** `hex` moved toward white by `t` (0..1). */
export const lighten = (hex: number, t: number): number => {
  const ch = (s: number): number => Math.round(((hex >> s) & 255) * (1 - t) + 255 * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

/** A part's own colour; high contrast lightens it, so a dark part is not lost on the black floor. */
export function partColour(part: string, palette: Palette): number {
  const own = PART_COLORS[part] ?? 0x9ca3af;
  return palette.outline === null ? own : lighten(own, 0.4);
}

/**
 * The hall a scene stands in (PL-03, PL-04): the sealed grey concrete of its floor, the haze its far side is lost in, how bright the
 * hall behind is drawn (by night in dark mode), and the painted line. `roughness` is scaled by the finish of the floor (floor.ts). High
 * contrast has no hall and keeps the palette's plain floor: null.
 */
export function hallLook(palette: Palette): { floor: number; haze: number; brightness: number; line: number; roughness: number } | null {
  switch (palette.mode) {
    case 'light':
      return { floor: 0x82878b, haze: 0xb4babe, brightness: 0.6, line: 0xb9963a, roughness: 0.4 };
    case 'dark':
      return { floor: 0x757c84, haze: 0x222a35, brightness: 0.14, line: 0x9a7a2c, roughness: 0.4 };
    case 'high-contrast':
      return null;
  }
}

/** The bundled texture sets (src/plant/assets/textures). */
export type Skin = 'painted-steel' | 'brushed-metal' | 'rubber-belt' | 'plastic' | 'cardboard';

/**
 * What a piece of a composed part is made of; the model builders name roles, never colours. `frame` is the silver anodised aluminium
 * of slotted profiles, the same on every part; `painted` is painted steel in the part's own colour (a machine body); `steel` is the
 * brushed steel of drums, plates and bolts; `rubber` a pad or a tyre; `safety` the yellow enclosure of an emergency stop;
 * `signal*` the lit and unlit segments of a stack light; `motor` the painted castings of a drive, the same on every part; `cable` its
 * sheath; `hose` the blue tube of the air; `chrome` the polished rod of a cylinder; `plate` and `ink` an engraved name plate and its
 * letters; `joint` the vulcanised joint of a belt; `bandRun` the band while it runs, whose weave runs together into a
 * smoother and paler surface, as the eye and a camera see it; `emit` the light source of a photoelectric sensor and `spot`
 * its light on what it meets (`spotWhite`, `spotRed` and `spotBlue` for a colour sensor).
 */
export type Role =
  | 'frame'
  | 'painted'
  | 'steel'
  | 'rubber'
  | 'band'
  | 'bandRun'
  | 'mark'
  | 'housing'
  | 'safety'
  | 'signalRed'
  | 'signalAmber'
  | 'signalGreen'
  | 'signalRedOff'
  | 'signalAmberOff'
  | 'signalGreenOff'
  | 'lens'
  | 'lamp'
  | 'lampOff'
  | 'beam'
  | 'head'
  | 'collar'
  | 'zone'
  | 'glass'
  | 'liquid'
  | 'fork'
  | 'motor'
  | 'cable'
  | 'hose'
  | 'chrome'
  | 'plate'
  | 'ink'
  | 'joint'
  | 'emit'
  | 'spot'
  | 'spotWhite'
  | 'spotRed'
  | 'spotBlue';

/** A ramp step of the design tokens (src/theme/tokens.ts) as a colour number; ramps are the same in every theme. */
const rampColour = (name: string): number => parseInt(TOKENS.find((t) => t.name === name)!.light.slice(1), 16);
/** The fork of a stacker crane (C10): its own colour, the teal ramp of the design tokens, apart from the blue carriage and the steel. */
export const FORK_COLOUR = rampColour('--ramp-teal-300');

export interface RoleLook {
  skin: Skin | null;
  colour: number;
  roughness: number;
  metalness: number;
  /** How deep the relief of its texture is drawn: 1 as the maps give it. Cloth and board seen from a step away are smooth (PL-06). */
  relief: number;
  /** Lit from inside: a lamp or a beam keeps its colour in the dark. */
  glow: boolean;
  opacity: number;
  castShadow: boolean;
}

const surface = (skin: Skin | null, colour: number, roughness: number, metalness = 0, relief = 0.6): RoleLook => ({
  skin,
  colour,
  roughness,
  metalness,
  relief,
  glow: false,
  opacity: 1,
  castShadow: true,
});
const light = (colour: number, opacity = 1): RoleLook => ({ ...surface(null, colour, 1), glow: true, opacity, castShadow: false });

export function roleLook(role: Role, part: string, palette: Palette): RoleLook {
  const flat = palette.outline !== null;
  const tone = (hex: number) => (flat ? lighten(hex, 0.4) : hex);
  switch (role) {
    case 'frame':
      // Anodised: the brushed maps with a lighter, satin finish, so a frame reads apart from the steel of the drums it holds.
      return surface('brushed-metal', tone(0xd2d6db), 0.55, 1);
    case 'painted':
      return surface('painted-steel', partColour(part, palette), 0.55, 0.2);
    case 'steel':
      return surface('brushed-metal', tone(0xb8bec6), 0.4, 1);
    case 'rubber':
      return surface('plastic', tone(0x1c1c1f), 0.85);
    case 'band':
      return surface('rubber-belt', tone(0x242528), 0.72, 0, 0.3);
    case 'bandRun':
      // Paler than at rest, by as much as the light of the mode asks for; on the black of high contrast darker, so its marks stand out.
      return surface('rubber-belt', flat ? 0x525357 : palette.mode === 'dark' ? 0x45474d : 0x303135, 0.55, 0, 0.12);
    case 'mark':
      return surface(null, 0xf4f4f5, 0.6);
    case 'housing':
      return surface('plastic', partColour(part, palette), 0.45);
    case 'safety':
      return surface('plastic', tone(0xeab308), 0.45);
    case 'signalRed':
      return light(flat ? 0xff0000 : 0xef4444);
    case 'signalAmber':
      return light(flat ? 0xffaa00 : 0xf59e0b);
    case 'signalGreen':
      return light(flat ? 0x00ff00 : 0x22c55e);
    // An unlit segment still shows its coloured cover, dimmed, as a real stack light does. It is not lightened in high contrast:
    // a lit segment must keep at least 3 to 1 against it (SR-02).
    case 'signalRedOff':
      return surface(null, 0x5a0e0e, 0.35);
    case 'signalAmberOff':
      return surface(null, 0x78350f, 0.35);
    case 'signalGreenOff':
      return surface(null, 0x14532d, 0.35);
    // Dark in high contrast too: digits and marks are read against it, and nearly every one lies on a lighter housing (VIS-009).
    case 'lens':
      return surface(null, 0x0b0f14, 0.12);
    case 'lamp':
      return light(flat ? 0xffff00 : 0xfacc15);
    case 'lampOff':
      return surface(null, tone(0x3f3f46), 0.5);
    case 'beam':
      return light(palette.beam, flat ? 1 : 0.85);
    case 'head':
      return surface('plastic', tone(0x16a34a), 0.35);
    case 'collar':
      return surface('plastic', tone(0x27272a), 0.5);
    // Clear and neutral, as the old translucent tank box was; the liquid inside shows through.
    case 'glass':
      return { ...surface(null, tone(0xa5b4c8), 0.2), opacity: 0.45, castShadow: false };
    case 'liquid':
      return { ...surface(null, tone(0x2563eb), 0.3), opacity: 0.85, castShadow: false };
    case 'motor':
      return surface('painted-steel', tone(0x3d6485), 0.45, 0.1);
    case 'cable':
      return surface(null, tone(0x17181a), 0.6);
    case 'hose':
      return surface(null, tone(0x1f66ad), 0.4);
    case 'chrome':
      return surface(null, tone(0xd9dde2), 0.16, 1);
    case 'plate':
      return surface(null, flat ? 0xffffff : 0xe4e6e4, 0.4);
    case 'ink':
      return { ...surface(null, 0x101214, 0.7), castShadow: false };
    case 'joint':
      return { ...surface(null, tone(0x6e7177), 0.5), castShadow: false };
    case 'emit':
      return light(flat ? palette.beam : 0xff3b30);
    case 'spot':
      return light(flat ? palette.beam : 0xff5a4a, flat ? 1 : 0.85);
    // The white light of a colour sensor, and what a red or a blue item gives back of it: paler than the item, so it is seen on it.
    case 'spotWhite':
      return light(0xffffff, flat ? 1 : 0.85);
    case 'spotRed':
      return light(0xff8a8a, flat ? 1 : 0.9);
    case 'spotBlue':
      return light(0x8ec5ff, flat ? 1 : 0.9);
    case 'fork':
      return surface('painted-steel', tone(FORK_COLOUR), 0.5, 0.2);
    case 'zone':
      return light(flat ? 0x00ffff : 0x22d3ee, flat ? 1 : 0.9);
  }
}
