/**
 * LDToolbox - Element Palette for Ladder Diagram Editor
 *
 * Every item is a button: dragging it onto the grid places it, and pressing it (Enter, Space or a click) inserts it at
 * the cursor of the keyboard editing (LNG-012). The search box above filters the items by name, type and symbol.
 *
 * Provides items for:
 * - Contacts (NO, NC, P, N)
 * - Coils (Standard, Negated, Set, Reset)
 * - Structure (Branch for parallel paths)
 * - Function Blocks (TON, TOF, CTU, etc.)
 * - Functions with EN and ENO (compare, math, move, select) (LNG-028)
 */

import { t } from '../../i18n';
import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { getBlockCategories } from '../../catalog/blockCatalog';
import { blockGroupLabel, functionDescription } from '../fbd/palette';
import { getToolboxItems } from '../../models/ld';
import { Button, TextField } from '../../ui';
import { filterItems } from '../picker';
import { useProjectBlocks } from '../useProjectBlocks';
import { DRAG_MIME_TYPE } from './ldDragData';
import { functionItems, functionKindLabel, type LDPaletteEntry } from './ldFunctions';

/** The smallest text of the scale (UX-006): captions and notes. */
const CAPTION = 'text-[length:var(--font-size-caption)]';

// =============================================================================
// Toolbox Item Component
// =============================================================================

interface ToolboxItemProps {
  item: LDPaletteEntry;
  onInsert?: (item: LDPaletteEntry) => void;
}

function ToolboxItem({ item, onInsert }: ToolboxItemProps) {
  const handleDragStart = (e: React.DragEvent) => {
    // Serialize the item data for transfer
    const data = JSON.stringify({
      type: item.type,
      fbType: item.fbType,
      functionName: item.functionName,
      category: item.category,
    });
    e.dataTransfer.setData(DRAG_MIME_TYPE, data);
    e.dataTransfer.effectAllowed = 'copy';
  };

  // Visual styling based on category
  const getCategoryStyles = (): string => {
    switch (item.category) {
      case 'contact':
        return 'border-[var(--color-accent-green)] hover:bg-[var(--color-accent-green)]/10 text-[var(--color-accent-green)]';
      case 'coil':
        return 'border-[var(--color-accent-blue)] hover:bg-[var(--color-accent-blue)]/10 text-[var(--color-accent-blue)]';
      case 'structure':
        return 'border-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange)]/10 text-[var(--color-accent-orange)]';
      case 'function':
        return 'border-[var(--color-accent-purple)] hover:bg-[var(--color-accent-purple)]/10 text-[var(--color-accent-purple)]';
      case 'function_block':
        return 'border-[var(--color-accent-yellow)] hover:bg-[var(--color-accent-yellow)]/10 text-[var(--color-accent-yellow)]';
      default:
        return (
          'border-[var(--color-surface-500)] hover:bg-[color-mix(in_srgb,var(--text-primary)_12%,transparent)] ' +
          'text-[var(--color-surface-200)]'
        );
    }
  };

  return (
    <Button
      draggable
      onDragStart={handleDragStart}
      onClick={() => onInsert?.(item)}
      data-ld-toolbox-item={`${item.type}${(item.functionName ?? item.fbType) ? `:${item.functionName ?? item.fbType}` : ''}`}
      aria-label={t('editors.insert', { name: item.label })}
      tooltip={(item.functionName && functionDescription(item.functionName)) || t('editors.ld.insertTooltip', { name: item.label })}
      className={
        `flex-col whitespace-normal border-2 bg-transparent p-2 cursor-grab active:cursor-grabbing ` + `select-none ${getCategoryStyles()}`
      }
    >
      <span className="max-w-full break-all text-center font-mono text-xs font-bold leading-tight">{item.symbol}</span>
      <span className={`mt-0.5 max-w-full break-words text-center ${CAPTION} leading-tight text-[var(--color-surface-200)]`}>
        {item.label}
      </span>
    </Button>
  );
}

// =============================================================================
// Toolbox Section
// =============================================================================

interface ToolboxSectionProps {
  title: string;
  items: LDPaletteEntry[];
  onInsert?: (item: LDPaletteEntry) => void;
  /** One item per row, for names too long to share a row without breaking a word (HYSTERESIS, AZURE_C2D_RECV). */
  wide?: boolean;
}

function ToolboxSection({ title, items, onInsert, wide = false }: ToolboxSectionProps) {
  if (items.length === 0) return null;

  return (
    <div className="mb-3">
      <h3 className={`${CAPTION} font-semibold text-[var(--color-surface-300)] uppercase tracking-wider mb-1.5 px-1`}>{title}</h3>
      <div className={`grid ${wide ? 'grid-cols-1' : 'grid-cols-2'} gap-1.5`}>
        {items.map((item, idx) => (
          <ToolboxItem key={`${item.type}-${item.functionName || item.fbType || idx}`} item={item} onInsert={onInsert} />
        ))}
      </div>
    </div>
  );
}

// =============================================================================
// Groups of the compiler's functions (LNG-030)
// =============================================================================

interface FunctionGroup {
  name: string;
  items: LDPaletteEntry[];
}

/** The standard functions beyond the 15 boxes, by the groups of the block catalogue; the conversions are one group, by source type. */
const functionGroups = (() => {
  let built: FunctionGroup[] | undefined;
  return (): FunctionGroup[] => {
    if (built) return built;
    const byName = new Map(functionItems().map((item) => [item.functionName!, item] as const));
    built = getBlockCategories()
      .map((category) => ({
        name: category.name,
        items: category.blocks.flatMap((name) => {
          const item = byName.get(name);
          return item?.kind === 'function' ? [item] : [];
        }),
      }))
      .filter((group) => group.items.length > 0);
    return built;
  };
})();

interface GroupSectionProps {
  group: FunctionGroup;
  /** Searching opens every group that has a match. */
  open: boolean;
  onToggle: (name: string) => void;
  onInsert?: (item: LDPaletteEntry) => void;
}

function GroupSection({ group, open, onToggle, onInsert }: GroupSectionProps) {
  return (
    <div className="mb-1" data-ld-group={group.name}>
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={open}
        onClick={() => onToggle(group.name)}
        className="w-full justify-start gap-1 px-1 py-1 text-left"
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <span className={`${CAPTION} font-semibold text-[var(--color-surface-300)] uppercase tracking-wider`}>
          {blockGroupLabel(group.name)}
        </span>
      </Button>
      {open ? (
        // one entry per row, as the wide sections: names such as SINT_TO_USINT cannot share a row without breaking
        <div className="mb-2 grid grid-cols-1 gap-1.5">
          {group.items.map((item) => (
            <ToolboxItem key={item.functionName} item={item} onInsert={onInsert} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

// =============================================================================
// Main Toolbox Component
// =============================================================================

interface LDToolboxProps {
  /** An item was pressed: it is inserted at the cursor of the editor. */
  onInsert?: (item: LDPaletteEntry) => void;
  className?: string;
}

export default function LDToolbox({ onInsert, className = '' }: LDToolboxProps) {
  // the function blocks of the project are placeable like the standard ones (LNG-008)
  const projectItems: LDPaletteEntry[] = [...getToolboxItems(useProjectBlocks()), ...functionItems()];
  const [query, setQuery] = useState('');
  const idOf = (item: LDPaletteEntry) => `${item.type}:${item.functionName ?? item.fbType ?? ''}`;
  const found = new Set(
    filterItems(
      projectItems.map((item) => ({
        id: idOf(item),
        label: item.label,
        detail: item.kind ? functionKindLabel(item.kind) : item.category,
        keywords: [item.type, item.symbol, item.fbType ?? '', ...(item.kind ? [item.kind] : [])],
      })),
      query,
    ).map((item) => item.id),
  );
  const allItems = projectItems.filter((item) => found.has(idOf(item)));
  // the groups of the other functions are shown closed and render no entry until opened; a search opens those that match
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(new Set());
  const toggleGroup = (name: string) =>
    setOpenGroups((previous) => {
      const next = new Set(previous);
      if (!next.delete(name)) next.add(name);
      return next;
    });
  const searching = query.trim() !== '';
  const groups = useMemo(
    () =>
      functionGroups()
        .map((group) => ({ ...group, items: group.items.filter((item) => found.has(idOf(item))) }))
        .filter((group) => group.items.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `found` follows the query
    [query],
  );

  const contacts = allItems.filter((i) => i.category === 'contact');
  const coils = allItems.filter((i) => i.category === 'coil');
  const structure = allItems.filter((i) => i.category === 'structure');
  const functionBlocks = allItems.filter((i) => i.category === 'function_block');
  const functions = allItems.filter((i) => i.category === 'function' && i.kind !== 'function');

  return (
    <div
      className={
        'w-[12rem] h-full bg-[var(--color-surface-800)] border-r border-[var(--color-surface-600)] ' +
        `p-2 overflow-y-auto flex-shrink-0 ${className}`
      }
      data-ld-toolbox
    >
      <h2 className="text-xs font-bold text-[var(--color-surface-100)] mb-2 px-1">{t('editors.ld.toolbox')}</h2>
      <TextField
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label={t('editors.ld.searchToolbox')}
        placeholder={t('editors.search')}
        className="mb-3 w-full"
      />

      <ToolboxSection title={t('editors.ld.contacts')} items={contacts} onInsert={onInsert} />
      <ToolboxSection title={t('editors.ld.coils')} items={coils} onInsert={onInsert} />
      <ToolboxSection title={t('editors.ld.structure')} items={structure} onInsert={onInsert} />
      <ToolboxSection title={t('editors.ld.functionBlocks')} items={functionBlocks} onInsert={onInsert} wide />
      <ToolboxSection title={t('editors.ld.functions')} items={functions} onInsert={onInsert} />
      {groups.map((group) => (
        <GroupSection
          key={group.name}
          group={group}
          open={searching || openGroups.has(group.name)}
          onToggle={toggleGroup}
          onInsert={onInsert}
        />
      ))}
      {allItems.length === 0 ? <p className={`px-1 ${CAPTION} text-[var(--color-surface-300)]`}>{t('editors.nothingMatches')}</p> : null}

      {/* Instructions */}
      <div className="mt-4 pt-3 border-t border-[var(--color-surface-700)]">
        <p className={`${CAPTION} text-[var(--color-surface-300)] leading-relaxed`}>{t('editors.ld.help')}</p>
      </div>
    </div>
  );
}
