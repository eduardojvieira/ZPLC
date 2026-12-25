/**
 * The properties of the selected element of a ladder: its variable, instance or comment, the pins of a function block, and the
 * function, operands and output of a function box. What is typed is in the document at once (R4-05), so saving, building and running
 * use it; the letters typed into one element are one step of the undo history.
 */

import { useId, useMemo, useState, type ChangeEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { LDElement, LDVariables } from '../../models/ld';
import { getDefaultPorts } from '../../models/fbd';
import { ldElementKind } from '../../models/ldSupport';
import type { ProjectBlock } from '../../models/projectBlocks';
import { defaultPowerInput } from '../../transpiler/ldToST';
import { validateLDBlockPins } from '../../transpiler/ldToSTValidation';
import { useT } from '../../i18n';
import { compilerMessageText } from '../../langsvc/compilerMessageText';
import { useProjectGlobals } from '../useProjectBlocks';
import { Button, IconButton, Select, TextField, Textarea } from '../../ui';
import {
  functionItems,
  functionPins,
  maxOperandInputs,
  takesMoreOperands,
  withFunction,
  withOperandAdded,
  withOperandRemoved,
  withSlot,
} from './ldFunctions';

interface ElementPropertiesProps {
  element: LDElement;
  /** The names the variable can be bound to: the declared symbols of the document (LNG-012). */
  symbols?: string[];
  /** Declared variables of the LD document for validating function block pin types and bindings. */
  variables?: LDVariables;
  /** User-defined function blocks declared in the project. */
  projectBlocks?: readonly ProjectBlock[];
  onChange: (updated: LDElement) => void;
  onClose: () => void;
}

const FIELD =
  'w-full bg-[var(--color-surface-700)] border border-[var(--border-color)] rounded px-2 py-1 text-sm text-[var(--text-secondary)]';

/** How the file writes that an input takes the power of the rung; a person reads and types `ld.rungPower`. */
const POWER = 'CONNECTED';

interface PropertyFieldProps {
  label: string;
  /** The accessible name, when the label alone does not say what the field is. */
  name?: string;
  value: string | undefined;
  /** The words for the power of the rung, in a field that can hold it. */
  power?: string;
  placeholder?: string;
  list?: string;
  multiline?: boolean;
  onEdit: (text: string) => void;
}

function PropertyField({ label, name = label, value = '', power, placeholder, list, multiline, onEdit }: PropertyFieldProps) {
  const id = useId();
  const shown = power && value === POWER ? power : value;
  /** What the document gets for a text: without the spaces around it, and with its own word for the power of the rung. */
  const stored = (text: string) => (power && text.trim().toLowerCase() === power.toLowerCase() ? POWER : text.trim());
  const [draft, setDraft] = useState(shown);
  const [seen, setSeen] = useState(shown);
  // an undo, another view or another language changes what is shown
  if (seen !== shown) {
    setSeen(shown);
    if (stored(draft) !== value) setDraft(shown);
  }
  const edit = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    // what is typed is in the document: its history undoes it, and not that of the browser, which reaches this field from anywhere
    if (((event.nativeEvent as InputEvent).inputType ?? '').startsWith('history')) return;
    const text = event.target.value;
    setDraft(text);
    if (stored(text) !== value) onEdit(stored(text));
  };
  // the word of the file, typed by hand, is said in words when the field is left: a name can begin with it
  const onBlur = () => stored(draft) === value && setDraft(shown);
  const shared = { bare: true, id, 'aria-label': name, value: draft, placeholder, onBlur, 'data-applied': '' } as const;
  return (
    <div>
      <label htmlFor={id} className="block text-xs text-[var(--text-tertiary)] mb-1">
        {label}
      </label>
      {multiline ? (
        <Textarea {...shared} rows={2} onChange={edit} className={`${FIELD} resize-none`} />
      ) : (
        <TextField {...shared} type="text" list={list} onChange={edit} className={`${FIELD} font-mono`} />
      )}
    </div>
  );
}

/** A record with one key set, or without it when the text is empty; none at all when it holds nothing. */
function withKey(record: Record<string, string> | undefined, key: string, text: string): Record<string, string> | undefined {
  const next = { ...record };
  if (text) next[key] = text;
  else delete next[key];
  return Object.keys(next).length > 0 ? next : undefined;
}

export function ElementProperties({
  element,
  symbols = [],
  variables,
  projectBlocks = [],
  onChange: apply,
  onClose,
}: ElementPropertiesProps) {
  const { t, locale } = useT();
  const projectGlobals = useProjectGlobals();
  // a pin is judged when its field is left, not at each letter: half a time literal is not a mistake yet
  const [typing, setTyping] = useState(false);
  const onChange = (updated: LDElement) => {
    setTyping(true);
    apply(updated);
  };
  const isFunction = element.type === 'function';
  const isFB = element.type === 'function_block';
  const pins = functionPins(element);
  const removable = withOperandRemoved(element);
  const addable = withOperandAdded(element);
  const ports = useMemo(
    () => (isFB && element.fbType ? getDefaultPorts(element.fbType, projectBlocks) : { inputs: [], outputs: [] }),
    [isFB, element.fbType, projectBlocks],
  );
  const defaultPower = isFB && element.fbType ? defaultPowerInput(element.fbType)?.toUpperCase() : undefined;
  const errors = isFB && !typing ? validateLDBlockPins(element, variables, projectBlocks, projectGlobals) : [];

  /** The element with one of its keys set, or without the key when there is nothing in it. */
  const set = <K extends 'variable' | 'instance' | 'comment' | 'parameters' | 'outputs'>(key: K, value: LDElement[K]) => {
    const updated = { ...element };
    if (value) updated[key] = value;
    else delete updated[key];
    onChange(updated);
  };

  const fields: ReactNode[] = [];
  if (isFunction) {
    fields.push(
      <Select
        key="function"
        label={t('ld.functionName')}
        value={element.functionName ?? ''}
        onChange={(e) => onChange(withFunction(element, e.target.value))}
      >
        {functionItems().map((item) => (
          <option key={item.functionName} value={item.functionName}>
            {item.functionName}
          </option>
        ))}
      </Select>,
      ...pins.map((pin, slot) => (
        <PropertyField
          key={`${element.functionName}-${slot}`}
          label={t('ld.functionOperand', { pin })}
          value={element.operands?.[slot]}
          list="ld-declared-symbols"
          onEdit={(text) => onChange(withSlot(element, slot, text))}
        />
      )),
    );
    if (element.output !== undefined)
      fields.push(
        <PropertyField
          key={`${element.functionName}-output`}
          label={t('ld.functionOutput')}
          value={element.output}
          list="ld-declared-symbols"
          onEdit={(text) => onChange(withSlot(element, pins.length, text))}
        />,
      );
    if (takesMoreOperands(element))
      fields.push(
        // a function that takes more inputs (MUX, LNG-030): one more after the last, or the last removed
        <div key="operands" className="flex gap-2">
          <Button
            size="sm"
            disabled={!addable}
            tooltip={
              addable ? undefined : t('fbd.input.atMost', { name: element.functionName ?? '', count: maxOperandInputs(element) ?? 0 })
            }
            onClick={() => addable && onChange(addable)}
          >
            {t('fbd.input.add')}
          </Button>
          <Button
            size="sm"
            disabled={!removable}
            tooltip={removable ? undefined : t('fbd.input.atLeastTwo', { name: element.functionName ?? '' })}
            onClick={() => removable && onChange(removable)}
          >
            {t('fbd.input.remove')}
          </Button>
        </div>,
      );
  } else if (isFB) {
    fields.push(
      <PropertyField
        key="instance"
        label={t('ld.instanceName')}
        name={t('a11y.ld.fbInstance')}
        value={element.instance}
        placeholder={t('ld.instanceName')}
        onEdit={(text) => set('instance', text)}
      />,
      ...ports.inputs.map((pin) => {
        const isBool = pin.type.toUpperCase() === 'BOOL';
        return (
          <PropertyField
            key={`in-${pin.name}`}
            label={t('ld.fbInputPin', { pin: pin.name, type: pin.type })}
            value={element.parameters?.[pin.name]}
            power={t('ld.rungPower')}
            // no example preset: an empty PT is not written and the block runs with PT = T#0s, a T#1s hint would read as a default
            placeholder={pin.name.toUpperCase() === defaultPower ? t('ld.rungPowerDefault') : isBool ? t('ld.fbPinPlaceholder') : undefined}
            list={isBool ? 'ld-declared-symbols-bool' : 'ld-declared-symbols'}
            onEdit={(text) => set('parameters', withKey(element.parameters, pin.name, text))}
          />
        );
      }),
      ...ports.outputs.map((pin) => (
        <PropertyField
          key={`out-${pin.name}`}
          label={t('ld.fbOutputPin', { pin: pin.name, type: pin.type })}
          value={element.outputs?.[pin.name]}
          placeholder={t('ld.fbOutputVariable')}
          list="ld-declared-symbols"
          onEdit={(text) => set('outputs', withKey(element.outputs, pin.name, text))}
        />
      )),
    );
  } else {
    fields.push(
      <PropertyField
        key="variable"
        label={t('a11y.ld.variable')}
        value={element.variable}
        placeholder={t('ld.variableName')}
        list="ld-declared-symbols"
        onEdit={(text) => set('variable', text)}
      />,
    );
  }

  return (
    // at the side of the diagram, or under it when the editor is narrow: it never covers what it edits (R4-04)
    <section
      data-ld-properties
      aria-label={t('ld.elementProperties')}
      className={
        'shrink-0 max-h-[50%] overflow-y-auto border-t border-[var(--border-color)] bg-[var(--visual-panel)] p-3 ' +
        '@[52rem]:max-h-none @[52rem]:w-64 @[52rem]:border-l @[52rem]:border-t-0'
      }
      onBlur={() => setTyping(false)}
      onKeyDown={(e) => {
        const field = (e.target as HTMLElement).tagName;
        if (e.key === 'Escape' || (e.key === 'Enter' && field === 'INPUT')) {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="flex items-start gap-2 mb-1">
        {/* the kind goes under the title when both do not fit: cut, "T…" says nothing */}
        <div className="min-w-0 flex flex-wrap items-baseline gap-x-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">{t('ld.elementProperties')}</h3>
          <span className="min-w-0 break-words font-mono text-xs text-[var(--text-secondary)]">
            {isFB ? element.fbType : isFunction ? element.functionName : ldElementKind(element.type)}
          </span>
        </div>
        <IconButton className="ml-auto shrink-0" size="sm" label={t('ld.closeProperties')} icon={<X size={14} />} onClick={onClose} />
      </div>
      {/* a short editor keeps its height for the first field */}
      <p className="mb-2 text-xs text-[var(--text-tertiary)] [@container_studio-editor_(max-height:30rem)]:hidden">
        {t('ld.propertiesApply')}
      </p>
      {errors.length > 0 && (
        <div
          role="alert"
          className={
            'mb-2 text-xs text-[var(--color-accent-red)] bg-[color-mix(in_srgb,var(--color-accent-red)_12%,transparent)] ' +
            'border border-[var(--color-accent-red)] rounded px-2 py-1.5 space-y-1'
          }
        >
          {/* the build names the element by its id, which is only in the file: here it is the block that is open */}
          {errors.map((error) => (
            <div key={error}>
              {compilerMessageText(
                error.replace(`'${element.id}'`, () => `'${element.instance || element.fbType}'`),
                locale,
              )}
            </div>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 @[52rem]:grid-cols-1">
        {fields}
        <PropertyField
          label={t('ld.comment')}
          value={element.comment}
          placeholder={t('ld.optionalDescription')}
          multiline
          onEdit={(text) => set('comment', text)}
        />
      </div>
      <datalist id="ld-declared-symbols">
        {symbols.map((symbol) => (
          <option key={symbol} value={symbol} />
        ))}
      </datalist>
      <datalist id="ld-declared-symbols-bool">
        <option value={t('ld.rungPower')} />
        {symbols.map((symbol) => (
          <option key={symbol} value={symbol} />
        ))}
      </datalist>
    </section>
  );
}
