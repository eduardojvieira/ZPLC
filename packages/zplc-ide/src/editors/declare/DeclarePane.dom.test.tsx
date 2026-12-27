/** The pane above the three diagram editors, as a person uses it: every control is found by its name (LNG-031, LNG-033). */
import { afterEach, describe, expect, it } from 'bun:test';
import { useEffect, useState } from 'react';
import { setupDom, stubProjectLoader } from '../../test/dom';
import type { VisualDocument, VisualLanguage } from '../../models/declarations';
import type { ProjectFileWithHandle } from '../../types';

const dom = await setupDom();
await stubProjectLoader();
const { DeclarePane } = await import('./DeclarePane');
const { usePaneState } = await import('./paneState');
const { createEmptyFileContent } = await import('../../types');
const { useSelection } = await import('../../shell/useSelection');

type Model = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let current: Model = {};
let commits = 0;

function Harness({ language, initial }: { language: VisualLanguage; initial: Model }) {
  const [model, setModel] = useState(initial);
  useEffect(() => {
    current = model;
  }, [model]);
  const file = { id: 'f', name: 'main', path: 'src/main', language, content: '' } as unknown as ProjectFileWithHandle;
  return (
    <DeclarePane
      file={file}
      document={{ language, model } as unknown as VisualDocument}
      onChange={(next) => {
        commits += 1;
        setModel(next as Model);
      }}
    >
      <div>the diagram</div>
    </DeclarePane>
  );
}
const show = (language: VisualLanguage, change: Model = {}, locale: 'en' | 'es' = 'en') => {
  commits = 0;
  return dom.render(<Harness language={language} initial={{ ...JSON.parse(createEmptyFileContent(language)), ...change }} />, { locale });
};
afterEach(() => {
  usePaneState.setState({ views: new Map() });
  useSelection.getState().clear();
});
const field = (name: string) => dom.screen.getByLabelText(name) as HTMLInputElement;

describe('LNG-031 the table of variables', () => {
  for (const language of ['LD', 'FBD', 'SFC'] as const)
    it(`${language}: a new program opens it, and a person declares a variable with the keyboard alone`, async () => {
      const { user } = show(language);
      expect(dom.screen.getByText(/declares no variables yet/)).toBeDefined();
      dom.screen.getByRole('button', { name: 'Add variable' }).focus();
      await user.keyboard('{Enter}');
      // the name of the new row has the focus with its text selected: typing replaces it
      await user.keyboard('Start{Enter}');
      expect(current.variables.local).toEqual([{ name: 'Start', type: 'BOOL' }]);
      await user.selectOptions(field('Type of Start'), 'INT');
      await user.type(field('Initial value of Start'), '5{Enter}');
      await user.type(field('Comment of Start'), 'pieces');
      await user.tab();
      expect(current.variables.local).toEqual([{ name: 'Start', type: 'INT', initialValue: 5, comment: 'pieces' }]);
      expect(dom.screen.getByRole('button', { name: /Variables \(1\)/ })).toBeDefined();
    });

  it('refuses what the build refuses, says the field and the reason, and changes nothing', async () => {
    const { user } = show('LD', { variables: { local: [{ name: 'Start', type: 'BOOL' }], outputs: [] } });
    await user.click(dom.screen.getByRole('button', { name: /Variables \(1\)/ }));
    const address = field('Address of Start');
    await user.type(address, '%QX0.0{Enter}');
    expect(dom.screen.getByRole('alert').textContent).toMatch(/%QX0\.0 is not an address.*%M/);
    expect(address.getAttribute('aria-invalid')).toBe('true');
    expect(commits).toBe(0);
    await user.keyboard('{Escape}');
    expect(address.value).toBe('');
    expect(dom.screen.queryByRole('alert')).toBeNull();
    // as an output it takes the address, and it takes no initial value
    await user.selectOptions(field('Section of Start'), 'outputs');
    await user.type(field('Address of Start'), '%QX0.0{Enter}');
    expect(current.variables.outputs).toEqual([{ name: 'Start', type: 'BOOL', address: '%QX0.0' }]);
    expect(dom.screen.queryByRole('textbox', { name: 'Initial value of Start' })).toBeNull();
  });

  const ADDRESS = { inputs: '%IX0.0', outputs: '%QX0.0', local: '%MX0.0' } as const;
  for (const language of ['LD', 'FBD', 'SFC'] as const)
    for (const section of ['inputs', 'outputs', 'local'] as const)
      it(`${language}, ${section}: the address, the initial value and the comment are taken away by leaving their cell empty`, async () => {
        const plain = { name: 'Lamp', type: 'BOOL' };
        const { user } = show(language, {
          variables: {
            inputs: [],
            outputs: [],
            local: [],
            [section]: [{ ...plain, address: ADDRESS[section], initialValue: true, comment: 'on' }],
          },
        });
        await user.click(dom.screen.getByRole('button', { name: /Variables \(1\)/ }));
        for (const [column, left] of [
          ['Address', { initialValue: true, comment: 'on' }],
          ['Initial value', { comment: 'on' }],
          ['Comment', {}],
        ] as const) {
          await user.clear(field(`${column} of Lamp`));
          await user.keyboard('{Enter}');
          expect(dom.screen.queryByRole('alert')?.textContent).toBeUndefined();
          expect(current.variables[section]).toEqual([{ ...plain, ...left }]);
        }
      });

  for (const language of ['LD', 'FBD', 'SFC'] as const)
    it(`${language}: an input at %I says what to do before it is an output, and is one after that`, async () => {
      const { user } = show(language, {
        variables: { inputs: [{ name: 'Lamp', type: 'BOOL', address: '%IX0.0' }], outputs: [], local: [] },
      });
      await user.click(dom.screen.getByRole('button', { name: /Variables \(1\)/ }));
      await user.selectOptions(field('Section of Lamp'), 'outputs');
      expect(dom.screen.getByRole('alert').textContent).toMatch(/^%IX0\.0 is not an address.*%Q.* Remove or change its address first\.$/);
      expect(commits).toBe(0);
      await user.clear(field('Address of Lamp'));
      await user.keyboard('{Enter}');
      await user.selectOptions(field('Section of Lamp'), 'outputs');
      expect(dom.screen.queryByRole('alert')).toBeNull();
      expect(current.variables).toMatchObject({ inputs: [], outputs: [{ name: 'Lamp', type: 'BOOL' }] });
    });

  it('a type that the initial value does not fit says to take the initial value away first; a wrong address typed does not', async () => {
    const { user } = show('LD', { variables: { local: [{ name: 'Lamp', type: 'BOOL', initialValue: true }], outputs: [] } });
    await user.click(dom.screen.getByRole('button', { name: /Variables \(1\)/ }));
    await user.selectOptions(field('Type of Lamp'), 'TIME');
    expect(dom.screen.getByRole('alert').textContent).toMatch(
      /^TRUE is not an initial value.* Remove or change its initial value first\.$/,
    );
    await user.type(field('Address of Lamp'), '%Z{Enter}');
    expect(dom.screen.getByRole('alert').textContent).toMatch(/^%Z is not an address/);
    expect(dom.screen.getByRole('alert').textContent).not.toContain('first.');
  });

  it('renames in the diagram, and refuses a name that the diagram uses for another thing', async () => {
    const { user } = show('SFC', {
      variables: { local: [{ name: 'Start', type: 'BOOL' }], outputs: [] },
      transitions: [{ id: 't', fromStep: 'step_init', toStep: 'step_init', condition: 'Start AND Ready' }],
    });
    await user.click(dom.screen.getByRole('button', { name: /Variables \(1\)/ }));
    await user.clear(field('Name of Start'));
    await user.type(field('Name of Start'), 'Ready{Enter}');
    expect(dom.screen.getByRole('alert').textContent).toContain('already uses Ready');
    await user.clear(field('Name of Start'));
    await user.type(field('Name of Start'), 'Go{Enter}');
    expect(current.transitions[0].condition).toBe('Go AND Ready');
    expect(commits).toBe(1);
  });

  it('says how many uses a deleted variable leaves, and deletes one with none at once', async () => {
    const { user } = show('SFC', {
      variables: {
        local: [
          { name: 'Start', type: 'BOOL' },
          { name: 'Spare', type: 'BOOL' },
        ],
        outputs: [],
      },
      transitions: [{ id: 't', fromStep: 'step_init', toStep: 'step_init', condition: 'Start OR NOT Start' }],
    });
    await user.click(dom.screen.getByRole('button', { name: /Variables \(2\)/ }));
    await user.click(dom.screen.getByRole('button', { name: 'Delete Spare' }));
    expect(current.variables.local).toHaveLength(1);
    await user.click(dom.screen.getByRole('button', { name: 'Delete Start' }));
    const dialog = dom.within(dom.screen.getByRole('alertdialog'));
    expect(dialog.getByText(/uses Start in 2 places/)).toBeDefined();
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(current.variables.local).toHaveLength(1);
    await user.click(dom.screen.getByRole('button', { name: 'Delete Start' }));
    await user.click(dom.within(dom.screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete Start' }));
    expect(current.variables.local).toEqual([]);
    expect(current.transitions[0].condition).toBe('Start OR NOT Start');
  });

  it('D shows the table and a second D hides it, and no key is typed into a name', async () => {
    const { user } = show('LD', { variables: { local: [{ name: 'Start', type: 'BOOL' }], outputs: [] } });
    await user.click(dom.screen.getByRole('button', { name: /Variables \(1\)/ }));
    expect(field('Name of Start')).toBeDefined();
    await user.keyboard('d');
    expect(dom.screen.queryByRole('textbox', { name: 'Name of Start' })).toBeNull();
    await user.keyboard('d');
    expect(field('Name of Start').value).toBe('Start');
    expect(document.activeElement).not.toBe(field('Name of Start'));
    // in a name the letter is a letter
    await user.type(field('Name of Start'), 'd{Enter}');
    expect(current.variables.local[0].name).toBe('Startd');
  });

  it('says what the build takes without a word: two outputs at one address', async () => {
    const at = (name: string) => ({ name, type: 'BOOL', address: '%QX0.0' });
    const { user } = show('FBD', { variables: { local: [], inputs: [], outputs: [at('Motor'), at('Lamp')] } });
    await user.click(dom.screen.getByRole('button', { name: /Variables \(2\)/ }));
    expect(dom.screen.getByText('Lamp and Motor write the same output, %QX0.0.')).toBeDefined();
    expect(field('Address of Lamp').getAttribute('aria-describedby')).toBeTruthy();
    expect(field('Address of Motor').getAttribute('aria-describedby')).toBeNull();
  });

  it('is in Spanish when the interface is', async () => {
    const { user } = show('FBD', {}, 'es');
    await user.click(dom.screen.getByRole('button', { name: 'Agregar variable' }));
    expect(field('Sección de Variable_1').value).toBe('local');
    expect(dom.screen.getByRole('option', { name: 'Entrada' })).toBeDefined();
  });

  it('says in Spanish what it refuses, the words of the build too, and what to do first', async () => {
    const { user } = show(
      'LD',
      { variables: { inputs: [{ name: 'Lamp', type: 'BOOL', address: '%IX0.0' }], outputs: [], local: [] } },
      'es',
    );
    await user.click(dom.screen.getByRole('button', { name: /Variables \(1\)/ }));
    await user.selectOptions(field('Sección de Lamp'), 'outputs');
    expect(dom.screen.getByRole('alert').textContent).toBe(
      '%IX0.0 no es una dirección que esta variable pueda tener. La compilación dice: ' +
        "Variable 'Lamp' (Salida): su dirección debe comenzar con %Q. Primero quite o cambie su dirección.",
    );
  });
});

describe('LNG-033 the selected element of a chart', () => {
  const select = (element: string) => dom.act(() => useSelection.getState().setElement({ file: 'src/main', element, names: [] }));

  it('adds an action to a step, names it, writes it, and gives it a qualifier with its time', async () => {
    const { user } = show('SFC', { variables: { local: [{ name: 'Valve', type: 'BOOL' }], outputs: [] } });
    select('step:step_init');
    await user.click(dom.screen.getByRole('button', { name: 'Step Init' }));
    await user.click(dom.screen.getByRole('button', { name: 'Add action' }));
    await user.keyboard('Fill{Enter}');
    await user.type(field('Body (structured text)'), 'Valve := TRUE;');
    await user.selectOptions(field('Qualifier: Fill'), 'L');
    expect(current.steps[0].actions).toEqual([{ qualifier: 'L', actionName: 'Fill', time: 'T#1s' }]);
    expect(current.actions).toEqual([{ id: 'action_1', name: 'Fill', type: 'ST', body: 'Valve := TRUE;' }]);
    await user.clear(field('Time: Fill'));
    await user.type(field('Time: Fill'), 'soon{Enter}');
    expect(dom.screen.getByRole('alert').textContent).toContain('invalid time');
    expect(current.steps[0].actions[0].time).toBe('T#1s');
    await user.clear(field('Time: Fill'));
    await user.type(field('Time: Fill'), 'T#250ms{Enter}');
    expect(current.steps[0].actions[0].time).toBe('T#250ms');
    // a qualifier that takes no time loses it
    await user.selectOptions(field('Qualifier: Fill'), 'N');
    expect(current.steps[0].actions).toEqual([{ qualifier: 'N', actionName: 'Fill' }]);
  });

  it('takes 2s for T#2s, as the build needs it, and says what to write for what is not a time', async () => {
    const { user } = show('SFC', {
      variables: { local: [{ name: 'X', type: 'INT' }], outputs: [] },
      steps: [
        { id: 's', name: 'Run', isInitial: true, position: { x: 0, y: 0 }, actions: [{ qualifier: 'D', actionName: 'A', time: 'T#1s' }] },
      ],
      actions: [{ id: 'a', name: 'A', type: 'ST', body: 'X := 1;' }],
    });
    select('step:s');
    await user.click(dom.screen.getByRole('button', { name: 'Step Run' }));
    const write = async (text: string) => {
      await user.clear(field('Time: A'));
      await user.type(field('Time: A'), `${text}{Enter}`);
    };
    await write('2s');
    expect(current.steps[0].actions[0].time).toBe('T#2s');
    expect(field('Time: A').value).toBe('T#2s');
    expect(commits).toBe(1);
    // the same time in the short form changes nothing
    await write('2s');
    expect(field('Time: A').value).toBe('T#2s');
    expect(commits).toBe(1);
    for (const text of ['2', 'soon', '-2s']) {
      await write(text);
      expect(dom.screen.getByRole('alert').textContent).toContain(`${text} is not a time. Write a number and its unit: T#2s`);
      expect(current.steps[0].actions[0].time).toBe('T#2s');
    }
  });

  it('says under the body what the build would refuse in it, and how to turn off what it turns on', async () => {
    const { user } = show('SFC', {
      variables: { local: [{ name: 'Motor', type: 'BOOL' }], outputs: [] },
      steps: [{ id: 's', name: 'Run', isInitial: true, position: { x: 0, y: 0 }, actions: [{ qualifier: 'N', actionName: 'A' }] }],
      actions: [{ id: 'a', name: 'A', type: 'ST', body: 'Motor := TRUE;' }],
    });
    select('step:s');
    await user.click(dom.screen.getByRole('button', { name: 'Step Run' }));
    expect(dom.screen.getByText(/stays when the action stops.*P0/)).toBeDefined();
    expect(dom.screen.queryByRole('alert')).toBeNull();
    const body = field('Body (structured text)');
    await user.clear(body);
    await user.type(body, 'Pump := TRUE;');
    await user.tab();
    expect(dom.screen.getByRole('alert').textContent).toContain('Pump');
    expect(current.actions[0].body).toBe('Pump := TRUE;');
  });

  it('says in Spanish, with the name of the step, why a time is not taken', async () => {
    const step = {
      id: 'step_seen',
      name: 'SEEN',
      isInitial: true,
      position: { x: 0, y: 0 },
      actions: [{ qualifier: 'L', actionName: 'A', time: 'T#2s' }],
    };
    const { user } = show('SFC', { steps: [step], actions: [{ id: 'a', name: 'A', type: 'ST', body: ';' }] }, 'es');
    select('step:step_seen');
    await user.click(dom.screen.getByRole('button', { name: 'Paso SEEN' }));
    await user.clear(field('Tiempo: A'));
    await user.type(field('Tiempo: A'), '2{Enter}');
    expect(dom.screen.getByRole('alert').textContent).toMatch(
      / La compilación dice: El tiempo de una acción L del paso 'SEEN' no es válido: T#2 no tiene unidad: escriba 2ms o 2s$/,
    );
  });

  it('says in Spanish what the build would refuse in a body', async () => {
    const { user } = show(
      'SFC',
      {
        steps: [{ id: 's', name: 'Run', isInitial: true, position: { x: 0, y: 0 }, actions: [{ qualifier: 'N', actionName: 'A' }] }],
        actions: [{ id: 'a', name: 'A', type: 'ST', body: 'Pump := TRUE;' }],
      },
      'es',
    );
    select('step:s');
    await user.click(dom.screen.getByRole('button', { name: 'Paso Run' }));
    expect(dom.screen.getByRole('alert').textContent).toMatch(/^La compilación dice: .*'Pump'/);
    expect(dom.screen.getByRole('alert').textContent).not.toMatch(/Unknown|Undefined|identifier/);
  });

  it('orders and removes the actions of a step', async () => {
    const { user } = show('SFC', {
      steps: [
        {
          id: 's',
          name: 'Run',
          isInitial: true,
          position: { x: 0, y: 0 },
          actions: [
            { qualifier: 'N', actionName: 'A' },
            { qualifier: 'N', actionName: 'B' },
          ],
        },
      ],
      actions: [
        { id: 'a', name: 'A', type: 'ST', body: 'X := 1;' },
        { id: 'b', name: 'B', type: 'ST', body: '' },
      ],
    });
    select('step:s');
    await user.click(dom.screen.getByRole('button', { name: 'Step Run' }));
    const order = () => current.steps[0].actions.map((ref: { actionName: string }) => ref.actionName);
    await user.click(dom.screen.getByRole('button', { name: 'Move down: A' }));
    expect(order()).toEqual(['B', 'A']);
    await user.click(dom.screen.getByRole('button', { name: 'Remove from the step: B' }));
    // B said nothing and no step runs it: it goes; A stays in the chart when it leaves the step
    expect(current.actions.map((action: { name: string }) => action.name)).toEqual(['A']);
    await user.click(dom.screen.getByRole('button', { name: 'Remove from the step: A' }));
    expect(current.actions).toHaveLength(1);
    expect(order()).toEqual([]);
  });

  it('sets and clears the priority of a transition', async () => {
    const { user } = show('SFC', { transitions: [{ id: 't', fromStep: 'step_init', toStep: 'step_init', condition: 'TRUE' }] });
    select('transition:t');
    await user.click(dom.screen.getByRole('button', { name: 'Transition' }));
    await user.type(field('Priority'), '2{Enter}');
    expect(current.transitions[0].priority).toBe(2);
    await user.clear(field('Priority'));
    await user.type(field('Priority'), 'x{Enter}');
    expect(dom.screen.getByRole('alert').textContent).toContain('is a number');
    await user.clear(field('Priority'));
    await user.keyboard('{Enter}');
    expect('priority' in current.transitions[0]).toBe(false);
  });
});
