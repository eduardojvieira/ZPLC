// The parts reference of the plant simulation, generated from the part definitions (PRT-002).
//
//   bun tools/docs/plant-parts-reference.ts [--write]   write docs/docs/plant/parts.md, a page for each family in
//                                                       docs/docs/plant/parts/, and their Spanish twins
//   bun tools/docs/plant-parts-reference.ts --check     exit 1 when a page is stale
//
// The source is the part arrays that plantCore registers. Names, configuration, signals, fault actions and the part text
// all come from the definition; nothing on the page is written by hand but the introduction and the headings.
import type { ConfigField, PartDefinition, PlantSignalDef, ScenePart } from '../../packages/zplc-ide/src/plant/contracts.ts';
import { completionParts } from '../../packages/zplc-ide/src/plant/core/parts/completion.ts';
import { chainParts } from '../../packages/zplc-ide/src/plant/core/parts/chainTransfer.ts';
import { conveyorParts } from '../../packages/zplc-ide/src/plant/core/parts/conveyors.ts';
import { diverterParts } from '../../packages/zplc-ide/src/plant/core/parts/diverters.ts';
import { flowParts } from '../../packages/zplc-ide/src/plant/core/parts/flow.ts';
import { indicatorParts } from '../../packages/zplc-ide/src/plant/core/parts/indicators.ts';
import { itemParts } from '../../packages/zplc-ide/src/plant/core/parts/items.ts';
import { stationParts } from '../../packages/zplc-ide/src/plant/core/parts/layerPalletizer.ts';
import { liftParts } from '../../packages/zplc-ide/src/plant/core/parts/lift.ts';
import { machiningParts } from '../../packages/zplc-ide/src/plant/core/parts/machining.ts';
import { manipulatorParts } from '../../packages/zplc-ide/src/plant/core/parts/manipulators.ts';
import { operableParts } from '../../packages/zplc-ide/src/plant/core/parts/operable.ts';
import { panelParts } from '../../packages/zplc-ide/src/plant/core/parts/panel.ts';
import { processParts } from '../../packages/zplc-ide/src/plant/core/parts/process.ts';
import { sensorParts } from '../../packages/zplc-ide/src/plant/core/parts/sensors.ts';
import { numericSensorParts } from '../../packages/zplc-ide/src/plant/core/parts/sensorsNumeric.ts';
import { sourceParts } from '../../packages/zplc-ide/src/plant/core/parts/sources.ts';
import { stackerParts } from '../../packages/zplc-ide/src/plant/core/parts/stackerCrane.ts';
import { turntableParts } from '../../packages/zplc-ide/src/plant/core/parts/turntable.ts';
import { code, outputsOf, prose, runGenerator, table, type L10n, type Lang, type ReferencePage } from './reference-lib';

export const GENERATOR = 'tools/docs/plant-parts-reference.ts';

export const PARTS: readonly PartDefinition[] = [
  ...itemParts,
  ...conveyorParts,
  ...sourceParts,
  ...sensorParts,
  ...numericSensorParts,
  ...diverterParts,
  ...chainParts,
  ...turntableParts,
  ...flowParts,
  ...panelParts,
  ...operableParts,
  ...indicatorParts,
  ...processParts,
  ...manipulatorParts,
  ...stationParts,
  ...liftParts,
  ...stackerParts,
  ...machiningParts,
  ...completionParts,
];

const FAMILY: Record<PartDefinition['family'], L10n> = {
  items: { en: 'Items', es: 'Elementos' },
  sources: { en: 'Sources', es: 'Fuentes' },
  conveyors: { en: 'Conveyors', es: 'Transportadores' },
  flow: { en: 'Flow', es: 'Flujo' },
  sensors: { en: 'Sensors', es: 'Sensores' },
  panel: { en: 'Panel', es: 'Panel' },
  process: { en: 'Process', es: 'Proceso' },
  manipulators: { en: 'Manipulators', es: 'Manipuladores' },
  stations: { en: 'Stations', es: 'Estaciones' },
};
const FAMILIES = Object.keys(FAMILY) as PartDefinition['family'][];

const HEAD = {
  config: {
    en: ['Setting', 'Kind', 'Range or values', 'Default', 'Unit'],
    es: ['Ajuste', 'Tipo', 'Rango o valores', 'Valor por defecto', 'Unidad'],
  },
  signals: {
    en: ['Signal', 'Direction', 'Type', 'Unit', 'Range'],
    es: ['Señal', 'Dirección', 'Tipo', 'Unidad', 'Rango'],
  },
  variants: { en: ['Setting', 'Value', 'Signals'], es: ['Ajuste', 'Valor', 'Señales'] },
} as const;
const LABEL = {
  config: { en: 'Settings', es: 'Ajustes' },
  signals: { en: 'Signals', es: 'Señales' },
  actions: { en: 'Fault actions', es: 'Acciones de falla' },
  variants: { en: 'Variants', es: 'Variantes' },
  equations: { en: 'Equations', es: 'Ecuaciones' },
  none: { en: 'None.', es: 'Ninguna.' },
} satisfies Record<string, L10n>;
const INTRO: L10n = {
  en:
    'Every part of the plant catalogue, by family. Choose a part to read its settings, signals and fault actions on the page of its ' +
    'family.',
  es:
    'Cada pieza del catálogo de la planta, por familia. Elija una pieza para leer sus ajustes, señales y acciones de falla en la página ' +
    'de su familia.',
};
const NAMING: L10n = {
  en: 'A signal name on a plant is the name given to the part, a dot and the signal listed here.',
  es: 'El nombre de una señal en una planta es el nombre dado a la pieza, un punto y la señal que figura aquí.',
};
const INDEX_HEAD = {
  en: ['Part', 'Identifier', 'In short'],
  es: ['Pieza', 'Identificador', 'En pocas palabras'],
} as const;

/** The words of the application for the direction of a signal (`plantEditor.dirCommand`), and of the kinds of a setting. */
export const DIRECTION: Record<PlantSignalDef['direction'], L10n> = {
  command: { en: 'command', es: 'orden' },
  sensor: { en: 'sensor', es: 'sensor' },
};
const KIND: Record<ConfigField['kind'], L10n> = {
  number: { en: 'number', es: 'número' },
  enum: { en: 'enum', es: 'lista' },
  boolean: { en: 'boolean', es: 'sí o no' },
};
/**
 * What the index says of a part whose definition opens with its name or its place ("A belt conveyor.") instead of what it does. A part
 * leaves this list when its definition says it in the first sentence, which the editor of scenes shows too.
 */
const IN_SHORT: Record<string, L10n> = {
  belt: { en: 'Carries items along a straight line.', es: 'Lleva los elementos en línea recta.' },
  roller: {
    en: 'Carries items along a straight line, as a belt does; the rollers are only drawn.',
    es: 'Lleva los elementos en línea recta, como una cinta; los rodillos solo se dibujan.',
  },
  'light-array': {
    en: 'Measures the height of the items that cross its row of beams.',
    es: 'Mide la altura de los elementos que cruzan su fila de haces.',
  },
  'diverter-arm': {
    en: 'A hinged plate that turns the boxes of a belt to the right.',
    es: 'Una placa articulada que desvía hacia la derecha las cajas de una cinta.',
  },
  'chain-transfer': {
    en: 'Carries items along a belt line and, raised, moves them to either side.',
    es: 'Lleva los elementos por una línea de cintas y, subida, los mueve hacia cualquiera de los lados.',
  },
  turntable: {
    en: 'Turns an item to the left, the centre or the right and sends it on.',
    es: 'Gira un elemento a la izquierda, al centro o a la derecha y lo envía.',
  },
  'stop-blade': {
    en: 'Rises across a belt to hold the items that arrive.',
    es: 'Sube a través de una cinta para retener los elementos que llegan.',
  },
  'limit-switch': {
    en: 'Tells that an item is at its lever, without stopping it.',
    es: 'Indica que hay un elemento en su palanca, sin detenerlo.',
  },
  emitter: {
    en: 'Emits one item on each rising edge of its signal, and also by itself when you set an interval.',
    es: 'Emite un elemento en cada flanco ascendente de su señal, y también por sí solo cuando usted fija un intervalo.',
  },
  remover: {
    en: 'Removes every item whose centre enters its volume and counts it as delivered.',
    es: 'Retira cada elemento cuyo centro entra en su volumen y lo cuenta como entregado.',
  },
  pusher: {
    en: 'A plate that pushes items sideways.',
    es: 'Una placa que empuja los elementos hacia un lado.',
  },
  aligner: {
    en: 'Two guides at the sides of a belt that close to square a box to the belt.',
    es: 'Dos guías a los lados de una cinta que se cierran para alinear una caja con la cinta.',
  },
  chute: {
    en: 'A fixed, tilted plate that items slide down.',
    es: 'Una placa fija e inclinada por la que bajan los elementos.',
  },
  'sensor-diffuse': {
    en: 'Detects any item that enters its beam.',
    es: 'Detecta cualquier elemento que entre en su haz.',
  },
  'sensor-retro': {
    en: 'A beam to a reflector; it detects an item that cuts the beam.',
    es: 'Un haz hasta un reflector; detecta un elemento que corte el haz.',
  },
  'sensor-inductive': {
    en: 'Detects only metal items; plastic items, boxes and pallets pass unseen.',
    es: 'Detecta solo elementos metálicos; los de plástico, las cajas y las tarimas pasan sin ser vistos.',
  },
  'sensor-capacitive': {
    en: 'Detects any item or pallet, metal or not.',
    es: 'Detecta cualquier elemento o tarima, sea de metal o no.',
  },
  'sensor-colour': {
    en: 'Detects any item in its beam, and tells whether it has the colour you chose, red or blue.',
    es: 'Detecta cualquier elemento en su haz, e indica si tiene el color que usted eligió, rojo o azul.',
  },
  scale: {
    en: 'Adds the masses of the items and pallets whose centre is inside its weighing volume.',
    es: 'Suma las masas de los elementos y las tarimas cuyo centro está dentro de su volumen de pesaje.',
  },
  'vision-sensor': {
    en: 'Reads the code of the item in view, not an image.',
    es: 'Lee el código del elemento a la vista, no una imagen.',
  },
};

const range = (f: ConfigField): string =>
  f.kind === 'enum' ? (f.values ?? []).map((v) => code(v)).join(', ') : f.kind === 'number' ? `${f.min ?? ''} to ${f.max ?? ''}` : '';

const sampleOf = (part: PartDefinition, config: ScenePart['config'] = {}): ScenePart => ({
  id: 'sample',
  part: part.id,
  name: 'Name',
  position: [0, 0, 0],
  rotationYDeg: 0,
  config,
});
const short = (name: string) => name.replace(/^Name\./, '');
const span = (s: PlantSignalDef, lang: Lang) => (s.range ? `${s.range.min} ${lang === 'es' ? 'a' : 'to'} ${s.range.max}` : '');

/** The settings that change which signals a part has or their type: one row per value whose signals differ from the default. */
function variantRows(part: PartDefinition): string[][] {
  const shape = (config: ScenePart['config']) =>
    part
      .signals(sampleOf(part, config))
      .map((s) => `${short(s.name)} ${s.type}`)
      .join(', ');
  const base = shape({});
  return Object.entries(part.config).flatMap(([key, f]) =>
    f.kind !== 'enum'
      ? []
      : (f.values ?? []).filter((v) => shape({ [key]: v }) !== base).map((v) => [code(key), code(v), shape({ [key]: v })]),
  );
}

function partSection(part: PartDefinition, lang: Lang): string {
  const fields = Object.entries(part.config);
  const signals = part.signals(sampleOf(part));
  const variants = variantRows(part);
  return [
    `## ${part.names[lang]}`,
    '',
    `${code(part.id)}`,
    '',
    prose(part.doc[lang]),
    '',
    `### ${LABEL.config[lang]}`,
    '',
    fields.length === 0
      ? LABEL.none[lang]
      : table(
          [...HEAD.config[lang]],
          fields.map(([key, f]) => [
            code(key),
            KIND[f.kind][lang],
            lang === 'es' ? range(f).replace(' to ', ' a ') : range(f),
            code(String(f.default)),
            f.unit ?? '',
          ]),
        ),
    '',
    `### ${LABEL.signals[lang]}`,
    '',
    signals.length === 0
      ? LABEL.none[lang]
      : table(
          [...HEAD.signals[lang]],
          signals.map((s) => [code(short(s.name)), DIRECTION[s.direction][lang], s.type, s.unit ?? '', span(s, lang)]),
        ),
    '',
    `### ${LABEL.actions[lang]}`,
    '',
    part.actions.length === 0 ? LABEL.none[lang] : part.actions.map((a) => code(a)).join(', '),
    ...(variants.length === 0 ? [] : ['', `### ${LABEL.variants[lang]}`, '', table([...HEAD.variants[lang]], variants)]),
    ...(part.equations ? ['', `### ${LABEL.equations[lang]}`, '', prose(part.equations[lang])] : []),
  ].join('\n');
}

const familiesOf = (parts: readonly PartDefinition[]) =>
  FAMILIES.map((family) => ({ family, own: parts.filter((part) => part.family === family) })).filter(({ own }) => own.length > 0);

/** The anchor that the site gives to a heading: `Two-axis pick and place` is `two-axis-pick-and-place`. */
const anchorOf = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s/g, '-');
const firstSentence = (text: string) => /^.*?[.!?](?=\s|$)/s.exec(text)?.[0] ?? text;

/**
 * The index: a table for each family. Every part was a section of this page before its family had a page of its own, so the link of a part
 * carries the anchor that the section had, and an old link to a part lands on its row (SR-20).
 */
function indexBody(parts: readonly PartDefinition[], lang: Lang): string {
  const row = ({ names, id, family, doc }: PartDefinition) => {
    const anchor = anchorOf(names[lang]);
    return [
      `<Section id="${anchor}" to="/docs/plant/parts/${family}#${anchor}">${names[lang]}</Section>`,
      code(id),
      prose(IN_SHORT[id]?.[lang] ?? firstSentence(doc[lang])),
    ];
  };
  const heading = (family: PartDefinition['family']) =>
    `## ${FAMILY[family][lang]}${family === 'items' && lang === 'es' ? ' {#piezas}' : ''}`; // the anchor it had under its old name
  return [
    INTRO[lang],
    ...familiesOf(parts).flatMap(({ family, own }) => [heading(family), table([...INDEX_HEAD[lang]], own.map(row))]),
  ].join('\n\n');
}

export const pagesFor = (parts: readonly PartDefinition[]): ReferencePage[] => [
  {
    path: 'plant/parts.md',
    title: { en: 'Plant parts reference', es: 'Referencia de piezas de la planta' },
    label: { en: 'Every part', es: 'Todas las piezas' },
    description: {
      en: 'Every part of the plant catalogue, by family, with a link to its settings, signals and fault actions.',
      es: 'Cada pieza del catálogo de la planta, por familia, con un enlace a sus ajustes, señales y acciones de falla.',
    },
    body: (lang) => indexBody(parts, lang),
  },
  ...familiesOf(parts).map(({ family, own }): ReferencePage => {
    const names = (lang: Lang) => new Intl.ListFormat(lang).format(own.map((part) => part.names[lang].toLowerCase()));
    return {
      path: `plant/parts/${family}.md`,
      title: { en: `Plant parts: ${FAMILY[family].en.toLowerCase()}`, es: `Piezas de la planta: ${FAMILY[family].es.toLowerCase()}` },
      label: FAMILY[family],
      description: {
        en: `The settings, signals and fault actions of each part of this family: ${names('en')}.`,
        es: `Los ajustes, las señales y las acciones de falla de cada pieza de esta familia: ${names('es')}.`,
      },
      body: (lang) => [NAMING[lang], ...own.map((part) => partSection(part, lang))].join('\n\n'),
    };
  }),
];

/** What the index needs to put an anchor on a link: the component of the site, with the margin that keeps the row clear of the top bar. */
const SECTION_LINK = [
  "import Link from '@docusaurus/Link';",
  "export const Section = (props) => <Link {...props} style={{ scrollMarginTop: '6rem' }} />;",
].join('\n\n');

export const outputsFor = (parts: readonly PartDefinition[]) =>
  outputsOf(GENERATOR, pagesFor(parts)).map(({ file, content }) => ({
    file,
    content: content.includes('<Section ')
      ? content.replace('\n---\n\n', () => `\n---\n\n${SECTION_LINK}\n\n`)
      : content.replace('\n---\n', '\ntoc_max_heading_level: 2\n---\n'),
  }));

if (import.meta.main) {
  process.exit(runGenerator(GENERATOR, outputsFor(PARTS), process.argv.slice(2)));
}
