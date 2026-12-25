/**
 * The variables of a diagram (LNG-031): the one table of the Ladder, FBD and SFC editors. Every cell is a field, so the mouse
 * and the Tab key reach the same things; each change is one step of the history, and one the build refuses is not made.
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useT, type MessageKey } from '../../i18n';
import {
  DECLARATION_SECTIONS,
  addDeclaration,
  countUses,
  declarationsOf,
  declare,
  removeDeclaration,
  type Declaration,
  type DeclarationPlace,
  type DeclarationSection,
  type VisualDocument,
  type VisualModel,
} from '../../models/declarations';
import { AlertDialog, Button, DataGrid, IconButton, Select, type DataGridColumn } from '../../ui';
import { compilerMessageText } from '../../langsvc/compilerMessageText';
import { announce } from '../../utils/announce';
import { openProjectFiles, useProjectTypes } from '../useProjectBlocks';
import { addressWarnings } from './addresses';
import { CommitField } from './CommitField';
import { Refusal } from './Refusal';
import { declarationRefusal, initialValueText, parseInitialValue, sampleOf, typesOf, type DeclarationField } from './rules';

type Row = DeclarationPlace & { variable: Declaration };
/**
 * The cells hold fields: they are drawn as text until the pointer or the focus is on them, so a row is as low as a row of text and
 * the pane shows more of them. The header stays while the rows scroll, and the comment takes the width that is left.
 */
const GRID_CLASS =
  '[&_td]:!px-0.5 [&_td]:!py-0 [&_th]:!px-1.5 [&_th]:whitespace-nowrap [&_th]:sticky [&_th]:top-0 [&_th]:z-10 ' +
  '[&_th]:bg-[var(--color-surface-800)] [&_th]:text-xs [&_td:last-child]:w-8 [&_td:first-child]:w-44 [&_td:nth-child(2)]:w-28 ' +
  '[&_td:nth-child(3)]:w-36 [&_td:nth-child(4)]:w-28 [&_td:nth-child(5)]:w-28 [&_.ui-input]:w-full [&_.ui-input]:min-w-0 ' +
  '[&_.ui-input]:!min-h-7 [&_.ui-input]:!h-7 [&_.ui-input]:!px-1 [&_.ui-input]:!bg-transparent [&_.ui-input]:!border-transparent ' +
  '[&_.ui-input:hover]:!border-[var(--border-color)] [&_.ui-input:focus]:!border-[var(--color-accent-blue)] ' +
  '[&_.ui-input[data-warned]]:!border-[var(--color-accent-yellow)] ' +
  '[&_.ui-input[aria-invalid=true]]:!border-[var(--color-accent-red)]';
const keyOf = ({ section, index }: DeclarationPlace) => `${section}:${index}`;

interface VariableTableProps {
  document: VisualDocument;
  readOnly: boolean;
  onChange: (model: VisualModel) => void;
}

export function VariableTable({ document, readOnly, onChange }: VariableTableProps) {
  const { t, tn, locale } = useT();
  const { language, model } = document;
  const rows = declarationsOf(model);
  // the list is new after every edit of any file; the types are asked of the build again only when the project declares others
  const names = useProjectTypes().join(' ');
  const [refusal, setRefusal] = useState<{ at: string; text: string } | null>(null);
  const [asked, setAsked] = useState<{ row: Row; uses: number } | null>(null);
  const warnings = addressWarnings(model.variables ?? {});
  const warned = new Set(warnings.map(({ place }) => keyOf(place)));
  const warningId = useId();
  const root = useRef<HTMLDivElement>(null);
  // a row that is new, or that moved to another section, takes the focus when it is drawn
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    if (wanted.current === null) return;
    const target = root.current?.querySelector<HTMLElement>(`[data-declare-field="${wanted.current}"]`);
    if (!target) return;
    wanted.current = null;
    target.focus();
    if (target instanceof HTMLInputElement) target.select();
  });
  const types = useMemo(
    () =>
      Object.fromEntries(
        DECLARATION_SECTIONS.map((section) => [
          section,
          typesOf(language, section, names === '' ? [] : names.split(' '), openProjectFiles()),
        ]),
      ),
    [language, names],
  ) as Record<DeclarationSection, string[]>;

  /** Makes the change when the build accepts it; otherwise says which field it refuses, and why. */
  const change = (row: Row, section: DeclarationSection, variable: Declaration): boolean => {
    const { name } = row.variable;
    const renamed = variable.name.toUpperCase() !== name.toUpperCase();
    const refused = declarationRefusal(document, row, section, variable, openProjectFiles());
    let text: string | undefined;
    if (refused) {
      const value =
        refused.field === 'initialValue' ? initialValueText(variable.initialValue, variable.type) : (variable[refused.field] ?? '');
      text =
        refused.field === 'name' && variable.name === ''
          ? t('declare.refused.noName')
          : `${t(`declare.refused.${refused.field}`, { value })} ${t('declare.refused.said', {
              reason: refused.reason === undefined ? t('declare.noPlace') : compilerMessageText(refused.reason, locale),
            })}`;
      // the person changed another field, the section or the type, and this one no longer fits: what to do is said too
      if ((refused.field === 'address' || refused.field === 'initialValue') && variable[refused.field] === row.variable[refused.field])
        text = `${text.replace(/\.?$/, '.')} ${t(`declare.refused.first.${refused.field}`)}`;
    } else if (renamed && countUses(document, variable.name) > 0) text = t('declare.refused.renameUsed', { name: variable.name });
    if (text !== undefined) {
      setRefusal({ at: keyOf(row), text });
      return false;
    }
    setRefusal(null);
    const uses = variable.name === name ? 0 : countUses(document, name);
    onChange(declare(document, row, section, variable));
    announce(
      variable.name === name ? t('declare.done.changed', { name }) : tn('declare.done.renamed', uses, { from: name, name: variable.name }),
    );
    return true;
  };

  const add = () => {
    const files = openProjectFiles();
    let number = 1;
    const candidate = () => ({ name: `Variable_${number}`, type: 'BOOL' });
    while (countUses(document, candidate().name) > 0 || declarationRefusal(document, undefined, 'local', candidate(), files)) {
      number += 1;
      if (number > 999) return; // the document has another problem, which the build says
    }
    wanted.current = `local:${model.variables?.local.length ?? 0}:name`;
    setRefusal(null);
    onChange(addDeclaration(model, 'local', candidate()));
    announce(t('declare.done.added', candidate()));
  };

  const remove = (row: Row) => {
    setAsked(null);
    setRefusal(null);
    // after the question closes, which gives the focus back to the button that asked: by then that is the one of the next variable
    wanted.current = 'add';
    onChange(removeDeclaration(model, row));
    announce(t('declare.done.deleted', { name: row.variable.name }));
  };

  const nameOf = (row: Row, column: MessageKey) => t('declare.cell', { column: t(column), name: row.variable.name });
  const field = (row: Row, name: DeclarationField, column: MessageKey) => {
    const { variable, section } = row;
    const value = name === 'initialValue' ? initialValueText(variable.initialValue, variable.type) : ((variable[name] as string) ?? '');
    const sample = name === 'address' || name === 'initialValue' ? sampleOf(language, section, name) : '';
    // a section that takes no address, or no initial value, says so instead of taking one that the build would refuse or drop
    if (sample === undefined && value === '')
      return (
        <span className="px-1.5 text-[var(--text-tertiary)]" aria-label={`${nameOf(row, column)}: ${t('declare.noPlace')}`} role="note">
          —
        </span>
      );
    return (
      <CommitField
        aria-label={nameOf(row, column)}
        value={value}
        readOnly={readOnly}
        field={`${keyOf(row)}:${name}`}
        aria-describedby={name === 'address' && warned.has(keyOf(row)) ? warningId : undefined}
        warned={name === 'address' && warned.has(keyOf(row))}
        placeholder={name === 'address' ? `${String(sample).slice(0, 2)}…` : undefined}
        className={name === 'comment' ? 'w-full' : 'w-full font-mono'}
        onRevert={() => setRefusal(null)}
        onCommit={(text) => {
          const typed = name === 'comment' ? text.trimEnd() : text.trim();
          const next = { ...variable, [name]: name === 'initialValue' ? parseInitialValue(typed, variable.type) : typed };
          if (!change(row, section, next)) return undefined;
          return name === 'initialValue' ? initialValueText(next.initialValue, variable.type) : typed;
        }}
      />
    );
  };

  const columns: DataGridColumn<Row>[] = [
    { id: 'name', header: t('declare.column.name'), cell: (row) => field(row, 'name', 'declare.column.name') },
    {
      id: 'section',
      header: t('declare.column.section'),
      cell: (row) => (
        <Select
          aria-label={nameOf(row, 'declare.column.section')}
          value={row.section}
          disabled={readOnly}
          data-applied=""
          data-declare-field={`${keyOf(row)}:section`}
          onChange={(event) => {
            const section = event.target.value as DeclarationSection;
            wanted.current = `${section}:${model.variables?.[section]?.length ?? 0}:section`;
            if (!change(row, section, row.variable)) wanted.current = null;
          }}
        >
          {DECLARATION_SECTIONS.map((section) => (
            <option key={section} value={section}>
              {t(`declare.section.${section}`)}
            </option>
          ))}
        </Select>
      ),
    },
    {
      id: 'type',
      header: t('declare.column.type'),
      cell: (row) => {
        const offered = types[row.section];
        const listed = offered.some((type) => type.toUpperCase() === row.variable.type.toUpperCase());
        return (
          <Select
            aria-label={nameOf(row, 'declare.column.type')}
            className="font-mono"
            value={listed ? offered.find((type) => type.toUpperCase() === row.variable.type.toUpperCase()) : row.variable.type}
            disabled={readOnly}
            data-applied=""
            data-declare-field={`${keyOf(row)}:type`}
            onChange={(event) => change(row, row.section, { ...row.variable, type: event.target.value })}
          >
            {!listed && <option value={row.variable.type}>{row.variable.type}</option>}
            {offered.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </Select>
        );
      },
    },
    { id: 'address', header: t('declare.column.address'), cell: (row) => field(row, 'address', 'declare.column.address') },
    {
      id: 'initialValue',
      header: t('declare.column.initialValue'),
      cell: (row) => field(row, 'initialValue', 'declare.column.initialValue'),
    },
    { id: 'comment', header: t('declare.column.comment'), cell: (row) => field(row, 'comment', 'declare.column.comment') },
    ...(readOnly
      ? []
      : [
          {
            id: 'delete',
            header: '',
            cell: (row: Row) => (
              <IconButton
                size="sm"
                variant="ghost"
                label={t('declare.delete', { name: row.variable.name })}
                icon={<Trash2 size={14} aria-hidden="true" />}
                onClick={() => {
                  const uses = countUses(document, row.variable.name);
                  if (uses === 0) remove(row);
                  else setAsked({ row, uses });
                }}
              />
            ),
          },
        ]),
  ];

  return (
    <div ref={root} data-variable-table className="flex min-h-0 flex-col">
      {/* only the rows scroll; the padding is the height of the header that stays over them: a field that takes the focus clears it */}
      <div className="min-h-0 scroll-pt-8 scroll-pb-1 overflow-auto pb-1">
        {rows.length === 0 ? (
          <p className="px-1 py-2 text-xs text-[var(--text-secondary)]">{t('declare.empty')}</p>
        ) : (
          <DataGrid label={t('declare.table')} className={GRID_CLASS} columns={columns} rows={rows} rowId={keyOf} />
        )}
      </div>
      {/* under the rows and never over them, however many there are: the way to add a variable, and what was refused */}
      <div className="flex shrink-0 items-center gap-2 pt-1">
        {!readOnly && (
          <Button size="sm" className="shrink-0" data-declare-add data-declare-field="add" onClick={add}>
            <Plus size={14} aria-hidden="true" />
            {t('declare.add')}
          </Button>
        )}
        <Refusal text={refusal?.text} />
        {/* in the place of a refusal when there is none: it changes nothing, and it goes when the address does */}
        {warnings.length > 0 && (
          <p
            id={warningId}
            role="status"
            hidden={refusal !== null}
            className="max-h-8 min-w-0 flex-1 overflow-y-auto px-1.5 text-xs text-[var(--color-accent-yellow)]"
          >
            {warnings
              .map((warning) =>
                warning.kind === 'shared'
                  ? t('declare.warn.shared', { name: warning.name, other: warning.other, address: warning.address })
                  : t('declare.warn.size', { name: warning.name, type: warning.type, address: warning.address }),
              )
              .join(' ')}
          </p>
        )}
      </div>
      <AlertDialog
        open={asked !== null}
        title={t('declare.deleteUsed.title', { name: asked?.row.variable.name ?? '' })}
        description={asked ? tn('declare.deleteUsed.body', asked.uses, { name: asked.row.variable.name }) : ''}
        actionLabel={t('declare.delete', { name: asked?.row.variable.name ?? '' })}
        cancelLabel={t('common.cancel')}
        destructive
        onAction={() => asked && remove(asked.row)}
        onCancel={() => setAsked(null)}
      />
    </div>
  );
}
