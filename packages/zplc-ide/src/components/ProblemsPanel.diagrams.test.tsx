/** What Problems says of a diagram in a Spanish window: each finding is the one that the build gives, through the panel (WE-12, UX-029). */
import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { stubProjectLoader } from '../test/dom';
import { transpileToST } from '../compiler';
import { diagramWarnings } from '../transpiler/diagramWarnings';
import { box, coil, contact, rungsFile, variable } from '../transpiler/ldFunctionFixture';

await stubProjectLoader();
const { useAppSettings } = await import('../store/useAppSettings');
const { useIDEStore } = await import('../store/useIDEStore');
const { ProblemsPanel } = await import('./ProblemsPanel');

type Json = Record<string, unknown>;
type Language = 'LD' | 'FBD' | 'SFC';
const DECLARED = {
  local: [variable('Go', 'BOOL'), variable('Count', 'INT'), variable('Delay', 'TON')],
  inputs: [variable('In', 'BOOL')],
  outputs: [variable('Lamp', 'BOOL')],
};
const ladder = (...series: Json[][]) =>
  rungsFile(
    DECLARED,
    series.map((row) => ({ cols: row.length, grid: [row] })),
  ) as Json;
const timer = { id: 'e_tim', type: 'function_block', fbType: 'TON', instance: 'Delay', parameters: { IN: 'CONNECTED' } };
const place = { x: 0, y: 0 };
const blocks = (...list: Json[]): Json => ({
  name: 'D',
  variables: DECLARED,
  blocks: list.map((each) => ({ position: place, ...each })),
  connections: [],
});
/** Blocks that take the value of a variable on some of their pins. */
const wiredTo = (block: Json, pins: string | string[], ...more: Json[]): Json => ({
  ...blocks({ id: 'e_in', type: 'variable', variableName: 'Count' }, block, ...more),
  connections: [block, ...more].flatMap(({ id }, index) =>
    [pins].flat().map((pin) => ({ id: `w${index}${pin}`, from: { block: 'e_in', port: 'OUT' }, to: { block: id, port: pin } })),
  ),
});
const chart = (change: { step?: Json; second?: Json; transition?: Json; more?: Json[]; action?: Json }): Json => ({
  name: 'C',
  variables: DECLARED,
  steps: [
    { id: 'e_s1', name: 'Wait', isInitial: true, position: place, actions: [], ...change.step },
    { id: 'e_s2', name: 'Work', isInitial: false, position: place, actions: [], ...change.second },
  ],
  transitions: [{ id: 'e_t1', fromStep: 'e_s1', toStep: 'e_s2', condition: 'Go', ...change.transition }, ...(change.more ?? [])],
  actions: [{ id: 'e_a1', name: 'Turn', type: 'ST', body: 'Lamp := TRUE;', ...change.action }],
});

/** The language, the diagram, and what a person reads. */
const DIAGRAMS: Array<[Language, Json, string]> = [
  ['LD', ladder([contact('e_c1', ''), coil('e_k', 'Lamp')]), 'El contacto del peldaño 1, columna 1 no tiene variable'],
  ['LD', ladder([contact('e_c1', 'Nobody'), coil('e_k', 'Lamp')]), 'El contacto del peldaño 1, columna 1 necesita una variable BOOL'],
  ['LD', ladder([contact('e_c1', 'Go'), coil('e_k', '')]), 'La bobina del peldaño 1, columna 2 no tiene variable'],
  ['LD', ladder([contact('e_c1', 'Go'), coil('e_k', 'Nobody')]), 'La bobina del peldaño 1, columna 2 necesita una variable declarada'],
  ['LD', ladder([contact('e_c1', 'Go'), coil('e_k', 'Count')]), 'La bobina del peldaño 1, columna 2 necesita una variable BOOL'],
  ['LD', ladder([contact('e_c1', 'Go'), coil('e_k', 'In')]), 'La bobina del peldaño 1, columna 2 no puede escribir'],
  [
    'LD',
    ladder([{ ...timer, parameters: { IN: 'CONNECTED', PT: 'soon' } }, coil('e_k', 'Lamp')]),
    "La entrada 'PT' del bloque de función 'Delay' debe ser una duración",
  ],
  ['LD', ladder([contact('e_c1', 'Go'), box('e_f', 'ADD', ['', '1'], 'Count')]), "de la caja de función 'ADD' (ADD) está vacía"],
  [
    'LD',
    ladder([contact('e_c1', 'Go'), coil('e_k', 'Lamp')], [contact('e_c2', 'Go'), coil('e_k2', 'Lamp')]),
    "Más de un elemento escribe 'Lamp': use una sola bobina",
  ],
  [
    'LD',
    ladder([coil('e_k', 'Lamp')], [box('e_f', 'SEL', ['Go', 'Go', 'Go'], 'Lamp')]),
    'una bobina (peldaño 1, columna 1) y una caja de función (peldaño 2, columna 1)',
  ],
  [
    'LD',
    { ...ladder([contact('e_c1', 'Go'), coil('e_k', 'Lamp')]), variables: { ...DECLARED, local: [...DECLARED.local, DECLARED.local[0]] } },
    "La variable 'Go' está declarada dos veces",
  ],
  ['LD', ladder([contact('e_c1', 'Go')]), "El peldaño '1' no escribe nada"],
  ['LD', rungsFile(DECLARED, [{ cols: 2, grid: [[null, null]] }]) as Json, "El peldaño '1' está vacío"],
  ['LD', ladder([contact('e_c1', 'Go'), coil('e_k', 'Lamp'), contact('e_c2', 'Go')]), 'columna 3 está después de la bobina'],
  [
    'LD',
    rungsFile(DECLARED, [
      {
        cols: 2,
        grid: [
          [null, coil('e_k', 'Lamp')],
          [contact('e_c1', 'Go'), null],
        ],
        branches: [{ id: 'b1', startCol: 0, endCol: 0, rows: [0, 1] }],
      },
    ]) as Json,
    'El contacto del peldaño 1, fila 2, columna 1 no tiene efecto',
  ],
  ['LD', ladder([timer]), "El bloque de función 'Delay' no tiene valor en PT: el tiempo es cero"],
  ['FBD', blocks({ id: 'e_n', type: 'NOT' }), "La entrada 'IN' del bloque 'NOT' (NOT) no está cableada"],
  ['FBD', blocks({ id: 'e_x', type: 'MIXER' }), "El bloque 'MIXER' (MIXER) no existe"],
  ['FBD', blocks({ id: 'e_v', type: 'variable' }), "El bloque 'variable' (variable) no tiene variable"],
  ['FBD', blocks({ id: 'e_tim', type: 'TON', instanceName: 'Hold' }), "El bloque 'Hold' (TON) no tiene cable en IN"],
  [
    'FBD',
    wiredTo({ id: 'e_lim', type: 'LIMIT', inputs: ['MN', 'IN', 'MX', 'EXTRA'].map((name) => ({ name, type: 'INT' })) }, ['IN', 'EXTRA']),
    "Bloque FBD 'LIMIT' (LIMIT): no lee la entrada 'EXTRA', así que el cable que llega a ella no hace nada. " +
      'Quite el cable o llévelo a MN, MX',
  ],
  [
    'FBD',
    wiredTo({ id: 'e_max', type: 'MAX', inputs: ['IN1', 'IN2', 'IN3'].map((name) => ({ name, type: 'INT' })) }, ['IN1', 'IN2', 'IN3']),
    "no lee la entrada 'IN3', así que el cable que llega a ella no hace nada. Quite el cable o encadene otro bloque MAX: cada uno lee dos",
  ],
  [
    'FBD',
    wiredTo({ id: 'e_const', type: 'constant', value: 1, inputs: [{ name: 'EXTRA', type: 'INT' }] }, 'EXTRA'),
    'no hace nada. Quite el cable ',
  ],
  [
    'FBD',
    wiredTo({ id: 'e_o1', type: 'output', variableName: 'Count' }, 'IN', { id: 'e_o2', type: 'output', variableName: 'Count' }),
    "El bloque FBD 'Count' (output) escribe 'Count', que también escribe otro bloque: solo cuenta el último que se ejecuta",
  ],
  [
    'SFC',
    chart({ more: [{ id: 'e_t2', fromStep: 'e_s1', toStep: 'e_s2', condition: 'In' }] }),
    "La transición 'Wait → Work' sale del mismo paso que la transición 'Wait → Work' y ninguna prioridad dice cuál se prueba primero",
  ],
  [
    'SFC',
    chart({ step: { actions: [{ qualifier: 'L', actionName: 'e_a1', time: 'T#2' }] } }),
    "El tiempo de una acción L del paso 'Wait' no es válido: T#2 no tiene unidad: escriba 2ms o 2s",
  ],
  [
    'SFC',
    chart({ step: { actions: [{ qualifier: 'L', actionName: 'e_a1', time: '2s' }] } }),
    "El tiempo de una acción L del paso 'Wait' se escribe T#2s, y dice 2s",
  ],
  ['SFC', chart({ second: { id: 'WAIT', name: 'Work' }, transition: { toStep: 'WAIT' } }), "Dos pasos comparten el nombre 'WAIT'"],
  [
    'LD',
    rungsFile(DECLARED, [
      {
        cols: 2,
        grid: [[contact('e_c1', 'Go'), coil('e_k', 'Lamp')]],
        branches: [{ id: 'main', startCol: 0, endCol: 9, rows: [0, 1] }],
      },
    ]) as Json,
    "Una rama del peldaño '1' no es válida",
  ],
  [
    'LD',
    { ...ladder([contact('e_c1', 'Go'), coil('e_k', 'Lamp')]), variables: { ...DECLARED, outputs: [variable('Lamp', 'BOOL', '%IX0.0')] } },
    "Variable 'Lamp' (Salida): su dirección debe comenzar con %Q",
  ],
  ['SFC', chart({ transition: { condition: '' } }), "La transición 'Wait → Work' no tiene condición"],
  ['SFC', chart({ transition: { condition: '@' } }), "La condición de la transición 'Wait → Work' no es válida"],
  ['SFC', chart({ step: { actions: [{ qualifier: 'N', actionName: 'Fill' }] } }), "La acción 'Fill' del paso 'Wait' no existe"],
  ['SFC', chart({ step: { actions: [{ qualifier: 'L', actionName: 'e_a1' }] } }), "de una acción del paso 'Wait' necesita un tiempo"],
  ['SFC', chart({ action: { body: '' } }), "La acción 'Turn' no tiene instrucciones"],
  ['SFC', chart({ second: { name: 'Wait' } }), "Hay dos pasos con el nombre 'Wait'"],
  ['SFC', chart({ step: { isInitial: false } }), 'El diagrama no tiene paso inicial'],
  ['SFC', chart({ second: { isInitial: true } }), "El paso 'Work' es un segundo paso inicial"],
  ['SFC', chart({ transition: { toStep: 'e_s1' } }), "El paso 'Work' nunca está activo"],
];

/** What the panel shows of what the build finds in the diagram. */
function shown(language: Language, model: Json): string {
  const content = JSON.stringify(model);
  const path = `src/main.${language.toLowerCase()}.json`;
  const result = transpileToST(content, language);
  const errors = result.diagnostics?.length ? result.diagnostics : result.errors.map((message) => ({ message, element: undefined }));
  const found = result.success ? diagramWarnings(content, language) : errors;
  expect(found.length).toBeGreaterThan(0);
  const { language: before } = useAppSettings.getState().settings;
  const files = useIDEStore.getState().loadedFiles;
  try {
    useAppSettings.getState().update({ language: 'es' });
    useIDEStore.setState({ loadedFiles: new Map([['f', { path, content }]]) as never });
    const html = renderToStaticMarkup(
      <ProblemsPanel
        summary=""
        live={[]}
        checked
        fileTree={{ name: 'p', path: '', type: 'directory', children: [{ name: path.slice(4), path, type: 'file', language }] } as never}
        onActivate={() => undefined}
        buildMessages={found.map(({ message, element }) => ({ type: 'error', message, element, file: path }))}
      />,
    );
    return html
      .replace(/<[^>]*>/g, ' ')
      .replaceAll('&#x27;', "'")
      .replaceAll('&quot;', '"');
  } finally {
    useAppSettings.getState().update({ language: before });
    useIDEStore.setState({ loadedFiles: files });
  }
}

describe('Problems speaks of a diagram in Spanish, with the names a person sees', () => {
  it.each(DIAGRAMS)('%s %#', (language, model, expected) => {
    const text = shown(language, model);
    expect(text).toContain(expected);
    // no English is left, and no id of the file
    expect(text).not.toMatch(/\b(the|must|has|is|not|does|it|and|with|to|of)\b/);
    expect(text).not.toMatch(/\be_\w+|rung:|cell:/);
  });
});
