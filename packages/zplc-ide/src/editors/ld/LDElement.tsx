/**
 * LDElement - SVG Ladder Diagram Element Rendering
 *
 * Renders individual LD elements as SVG:
 * - Contacts (NO, NC, P, N) with proper IEC symbols
 * - Coils (Standard, Negated, Set, Reset)
 * - Function Blocks (TON, TOF, CTU, etc.)
 *
 * All elements are designed to fit within an 80x60 cell grid.
 *
 * Debug mode shows:
 * - Energized state (green wires, glow effects)
 * - Live values for contacts/coils (TRUE/FALSE or numeric)
 * - Function block port values (Q, ET, CV, etc.)
 */

import { t } from '../../i18n';
import { type LDElement as LDElementType, isContact, isCoil, isFunctionBlock } from '../../models/ld';
import { getDefaultPorts } from '../../models/fbd';
import type { ProjectBlock } from '../../models/projectBlocks';
import { ldElementKind } from '../../models/ldSupport';
import { Tooltip } from '../../ui';
import { wireOf } from './powerFlow';
import { splitFBIdentifier } from './fbLabel';
import { BOX_TEXT_ROOM, fitLabel, fitValue, LABEL_FONT_SIZE, MAX_LABEL, ROW_PAIR, RUNG_POWER, wrapLabel } from './ldLabels';
import type { DebugValueResult } from '../../hooks/useDebugValue';
import { SIGNAL_PAINT, sampleTone, signalMark, type SignalTone } from '../../theme/signalTone';

// =============================================================================
// Types
// =============================================================================

/** Map of variable paths to their debug values, and whether the user forces the variable (UX-009). */
export type DebugValuesMap = Map<string, DebugValueResult & { forced?: boolean }>;

// =============================================================================
// Constants
// =============================================================================

const CELL_WIDTH = 80;
const CELL_HEIGHT = 60;
const WIRE_Y = CELL_HEIGHT / 2;
/**
 * A row draws nothing in the first 3 px of its cell: the second line of a long name of the row above ends there (SU-38).
 * A function block's box is the rest of the cell, four rows of 11 px text 13 px apart (UXV F-032).
 */
export const BOX_TOP = 4;
const FB_BOX_WIDTH = 76;
const FB_BOX_HEIGHT = 54;
const FB_BOX_X = (CELL_WIDTH - FB_BOX_WIDTH) / 2;
const FB_BOX_Y = BOX_TOP;
const FB_ROWS = 4;
const FB_ROW = 13;
/** Text starts 3 px inside the inner edge of the stroke. */
const FB_TEXT_LEFT = FB_BOX_X + (FB_BOX_WIDTH - BOX_TEXT_ROOM) / 2;
const FB_TEXT_RIGHT = FB_TEXT_LEFT + BOX_TEXT_ROOM;
const STROKE_WIDTH = 2;
/** The two lines of a long name: the first is clear of the coil, and the tails of the second end in the 3 px the row below leaves. */
const LABEL_TOP = 49.75;
const LABEL_ROW = 10.5;

// Colors
const COLORS = {
  wire: 'var(--color-surface-400)',
  contact: 'var(--color-surface-300)',
  contactNC: 'var(--color-surface-300)',
  coil: 'var(--color-accent-blue)',
  coilSet: 'var(--color-accent-blue)', // simplified
  coilReset: 'var(--color-accent-orange)',
  fb: 'var(--color-accent-yellow)',
  text: 'var(--color-surface-100)',
  textDim: 'var(--color-surface-200)',
  selected: 'var(--color-accent-blue)',
};

// =============================================================================
// Props
// =============================================================================

interface LDElementProps {
  element: LDElementType;
  x: number; // Grid column (0-based)
  y: number; // Grid row (0-based)
  selected?: boolean;
  /** Online, the power that reaches the element: its left wire. */
  energized?: boolean;
  /** Online, the power that leaves it: its right wire. */
  energizedOut?: boolean;
  /** Debug values map for rich value display */
  debugValues?: DebugValuesMap;
  projectBlocks?: readonly ProjectBlock[];
  onClick?: () => void;
  onDragStart?: (element: LDElementType) => void;
  /** The rung it is dragged from: its id is of that rung alone. */
  rungId?: string;
  draggable?: boolean;
}

// =============================================================================
// Value Formatting Helpers
// =============================================================================

/**
 * Format a debug value for display
 */
function formatValue(info: DebugValueResult | undefined): string {
  // a value that was not read is unavailable: the dash says so, and it is not a FALSE (LNG-006)
  if (!info || !info.exists || info.value === undefined || info.value === null) {
    return '—';
  }

  if (info.type === 'BOOL') {
    return info.value ? 'T' : 'F';
  }
  if (info.type === 'TIME') {
    const ms = typeof info.value === 'number' ? info.value : 0;
    if (ms >= 60000) {
      const mins = Math.floor(ms / 60000);
      const secs = Math.floor((ms % 60000) / 1000);
      return `${mins}m${secs}s`;
    }
    if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
    return `${ms}ms`;
  }
  if (typeof info.value === 'number') {
    return Number.isInteger(info.value) ? info.value.toString() : info.value.toFixed(1);
  }
  return String(info.value);
}

/**
 * The variable under a contact or a coil, at the text floor: on one line, or on two between the symbol and the next row (SU-38). A name
 * in parts is whole in its accessible name; one two lines do not hold is cut with an ellipsis and its element shows the whole name in
 * its tooltip (UXV-004).
 */
function VariableLabel({ name }: { name?: string }) {
  const lines = wrapLabel(name || '???');
  const split = lines.length > 1;
  return (
    <text
      x={CELL_WIDTH / 2}
      y={CELL_HEIGHT - 6}
      fill={COLORS.textDim}
      fontSize={LABEL_FONT_SIZE}
      textAnchor="middle"
      fontFamily="monospace"
      {...(split ? { 'aria-label': name } : {})}
    >
      {split && <title>{name}</title>}
      {split
        ? lines.map((line, index) => (
            <tspan key={index} x={CELL_WIDTH / 2} y={LABEL_TOP + index * LABEL_ROW}>
              {line}
            </tspan>
          ))
        : lines[0]}
    </text>
  );
}

/** The glyph and the value of a state: the glyph is the cue that does not depend on colour. */
const markedValue = (tone: SignalTone, text: string): string => [signalMark(tone), text].filter(Boolean).join(' ');

/** The label of a live badge and whether `fitValue` had to cut the value to fit it. */
function badgeValue(tone: SignalTone, text: string): { label: string; cut: boolean } {
  const mark = signalMark(tone);
  const fitted = fitValue(text, MAX_LABEL - (mark ? mark.length + 1 : 0));
  return { label: markedValue(tone, fitted), cut: fitted !== text };
}

/**
 * The live value of an element in a small badge. Its border and text take the state's tokens; an unread value is dashed.
 */
function ValueBadge({ x, y, tone, text }: { x: number; y: number; tone: SignalTone; text: string }) {
  const { label } = badgeValue(tone, text);
  // 11 px monospace, the text floor, is about 7 px a character; the badge stays inside its own cell
  const width = Math.max(14, label.length * 7 + 6);
  const left = Math.max(0, Math.min(x, CELL_WIDTH - 1 - width));
  return (
    <g data-signal={tone}>
      <rect
        x={left}
        y={y}
        width={width}
        height={14}
        fill="var(--color-surface-800)"
        stroke={SIGNAL_PAINT[tone].border}
        strokeWidth={1}
        strokeDasharray={tone === 'unknown' ? '2 2' : undefined}
        rx={2}
      />
      <text
        x={left + width / 2}
        y={y + 7}
        fill={SIGNAL_PAINT[tone].fg}
        fontSize={LABEL_FONT_SIZE}
        fontWeight="bold"
        textAnchor="middle"
        dominantBaseline="middle"
        fontFamily="monospace"
      >
        <title>{`${tone} ${text}`}</title>
        {label}
      </text>
    </g>
  );
}

// =============================================================================
// Contact Symbol Component
// =============================================================================

interface ContactSymbolProps {
  type: 'contact_no' | 'contact_nc' | 'contact_p' | 'contact_n';
  variable?: string;
  selected?: boolean;
  energized?: boolean;
  energizedOut?: boolean;
  /** Value display string (e.g., "T" for TRUE, "F" for FALSE) */
  valueDisplay?: string;
  /** The state of the value (UX-009) */
  valueTone?: SignalTone;
}

function ContactSymbol({ type, variable, selected, energized, energizedOut, valueDisplay, valueTone }: ContactSymbolProps) {
  const isNC = type === 'contact_nc';
  const isEdge = type === 'contact_p' || type === 'contact_n';
  const edgeLetter = type === 'contact_p' ? 'P' : type === 'contact_n' ? 'N' : '';

  const strokeColor = selected ? COLORS.selected : isNC ? COLORS.contactNC : COLORS.contact;
  const boxWidth = 20;
  const boxHeight = 24;
  const boxX = (CELL_WIDTH - boxWidth) / 2;
  const boxY = (CELL_HEIGHT - boxHeight) / 2 - 4;

  return (
    <g>
      {/* Left wire segment */}
      <line x1={0} y1={WIRE_Y} x2={boxX} y2={WIRE_Y} {...wireOf(energized)} data-wire="in" />

      {/* Right wire segment */}
      <line x1={boxX + boxWidth} y1={WIRE_Y} x2={CELL_WIDTH} y2={WIRE_Y} {...wireOf(energizedOut)} data-wire="out" />

      {/* Contact box (vertical lines) */}
      <line x1={boxX} y1={boxY} x2={boxX} y2={boxY + boxHeight} stroke={strokeColor} strokeWidth={STROKE_WIDTH} />
      <line x1={boxX + boxWidth} y1={boxY} x2={boxX + boxWidth} y2={boxY + boxHeight} stroke={strokeColor} strokeWidth={STROKE_WIDTH} />

      {/* NC diagonal line */}
      {isNC && (
        <line
          x1={boxX + 3}
          y1={boxY + boxHeight - 3}
          x2={boxX + boxWidth - 3}
          y2={boxY + 3}
          stroke={strokeColor}
          strokeWidth={STROKE_WIDTH}
        />
      )}

      {/* Edge detection letter */}
      {isEdge && (
        <text
          x={CELL_WIDTH / 2}
          y={WIRE_Y + 1}
          fill={strokeColor}
          fontSize={12}
          fontWeight="bold"
          textAnchor="middle"
          dominantBaseline="middle"
        >
          {edgeLetter}
        </text>
      )}

      {/* Live value indicator (top right corner) */}
      {valueDisplay && <ValueBadge x={boxX + boxWidth + 2} y={BOX_TOP} tone={valueTone ?? 'unknown'} text={valueDisplay} />}

      {/* Variable name below */}
      <VariableLabel name={variable} />
    </g>
  );
}

// =============================================================================
// Coil Symbol Component
// =============================================================================

interface CoilSymbolProps {
  type: 'coil' | 'coil_negated' | 'coil_set' | 'coil_reset' | 'coil_p' | 'coil_n';
  variable?: string;
  selected?: boolean;
  energized?: boolean;
  energizedOut?: boolean;
  /** Value display string */
  valueDisplay?: string;
  /** The state of the value (UX-009) */
  valueTone?: SignalTone;
}

function CoilSymbol({ type, variable, selected, energized, energizedOut, valueDisplay, valueTone }: CoilSymbolProps) {
  const radius = 12;
  const centerX = CELL_WIDTH / 2;
  const centerY = WIRE_Y;

  // Determine color and inner symbol
  let strokeColor = COLORS.coil;
  let innerText = '';

  switch (type) {
    case 'coil_negated':
      strokeColor = selected ? COLORS.selected : COLORS.contactNC;
      innerText = '/';
      break;
    case 'coil_set':
      strokeColor = selected ? COLORS.selected : COLORS.coilSet;
      innerText = 'S';
      break;
    case 'coil_reset':
      strokeColor = selected ? COLORS.selected : COLORS.coilReset;
      innerText = 'R';
      break;
    case 'coil_p':
      strokeColor = selected ? COLORS.selected : COLORS.coil;
      innerText = 'P';
      break;
    case 'coil_n':
      strokeColor = selected ? COLORS.selected : COLORS.coil;
      innerText = 'N';
      break;
    default:
      strokeColor = selected ? COLORS.selected : COLORS.coil;
  }

  return (
    <g>
      {/* Left wire segment */}
      <line x1={0} y1={WIRE_Y} x2={centerX - radius} y2={WIRE_Y} {...wireOf(energized)} data-wire="in" />

      {/* Right wire segment */}
      <line x1={centerX + radius} y1={WIRE_Y} x2={CELL_WIDTH} y2={WIRE_Y} {...wireOf(energizedOut)} data-wire="out" />

      {/* Coil circle (parentheses shape) */}
      <ellipse cx={centerX} cy={centerY} rx={radius} ry={radius - 2} fill="none" stroke={strokeColor} strokeWidth={STROKE_WIDTH} />

      {/* Inner symbol */}
      {innerText && (
        <text
          x={centerX}
          y={centerY + 1}
          fill={strokeColor}
          fontSize={LABEL_FONT_SIZE}
          fontWeight="bold"
          textAnchor="middle"
          dominantBaseline="middle"
        >
          {innerText}
        </text>
      )}

      {/* Live value indicator (top right of coil) */}
      {valueDisplay && <ValueBadge x={centerX + radius + 2} y={BOX_TOP} tone={valueTone ?? 'unknown'} text={valueDisplay} />}

      {/* Variable name below */}
      <VariableLabel name={variable} />
    </g>
  );
}

// =============================================================================
// Function Block Symbol Component
// =============================================================================

type FBPorts = ReturnType<typeof getDefaultPorts>;

/** The debug value of a port, with the TIME type its pin declares (SU-38). */
function portDebug(
  ports: FBPorts,
  debugValues: DebugValuesMap | undefined,
  instance: string | undefined,
  portName: string,
): DebugValueResult | undefined {
  if (!debugValues || !instance) return undefined;
  const info = debugValues.get(`${instance}.${portName}`);
  const isTime = ports.outputs.some((port) => port.name === portName && port.type === 'TIME');
  return info && isTime ? { ...info, type: 'TIME' } : info;
}

/** Ports and their values as a person reads them whole: `Q = ● T, ET = 1.5s`. */
function portValuesText(
  ports: FBPorts,
  debugValues: DebugValuesMap | undefined,
  instance: string | undefined,
  list: readonly { name: string }[] = ports.outputs,
): string {
  return list
    .map((port) => {
      const info = portDebug(ports, debugValues, instance, port.name);
      return `${port.name} = ${markedValue(sampleTone(info), formatValue(info))}`;
    })
    .join(', ');
}

/** The preset of a block as a person reads it; the power of the rung has its own words. */
function presetTextOf(preset: string | undefined): string {
  return preset === RUNG_POWER ? t('ld.rungPower') : (preset ?? '');
}

/** The whole text of a function block, as its tooltip gives it: type, instance, preset and, online, its output values. */
function fbWholeText(
  element: LDElementType,
  debugValues: DebugValuesMap | undefined,
  projectBlocks: readonly ProjectBlock[] | undefined,
): string {
  const ports = element.fbType ? getDefaultPorts(element.fbType, projectBlocks) : { inputs: [], outputs: [] };
  const presetText = presetTextOf(element.parameters?.PT || element.parameters?.PV);
  const values = debugValues && element.instance && ports.outputs.length > 0 ? portValuesText(ports, debugValues, element.instance) : '';
  return [element.fbType || t('editors.ld.fb'), element.instance, presetText, values].filter(Boolean).join(', ');
}

interface FBSymbolProps {
  fbType?: string;
  instance?: string;
  /** The preset of a timer or a counter (PT, PV): drawn under the instance while no value is, if a row is left. */
  preset?: string;
  selected?: boolean;
  energized?: boolean;
  energizedOut?: boolean;
  /** Debug values map for port value display */
  debugValues?: DebugValuesMap;
  projectBlocks?: readonly ProjectBlock[];
}

function FBSymbol({ fbType, instance, preset, selected, energized, energizedOut, debugValues, projectBlocks }: FBSymbolProps) {
  const strokeColor = selected ? COLORS.selected : COLORS.fb;

  // Get ports for this FB type from the shared FBD/LD block spec
  const ports = fbType ? getDefaultPorts(fbType, projectBlocks) : { inputs: [], outputs: [] };
  const showsOutputValues = Boolean(debugValues && instance && ports.outputs.length > 0);
  // Offline the type and the instance take up to two rows each. In debug every output takes a row of its own, its name and its
  // value side by side: the type and the instance keep a row each while two outputs or fewer leave room, and share one,
  // `C1:CTUD`, for three. A block with more outputs than three rows shows the first two and `+N`, the count of the others,
  // which its accessible name and its tooltip list with their values (UXV F-032).
  const merged = showsOutputValues && ports.outputs.length > 2;
  const typeLines = merged
    ? [fitLabel(`${instance}:${fbType || 'FB'}`)]
    : showsOutputValues
      ? [fitLabel(fbType || 'FB')]
      : splitFBIdentifier(fbType || 'FB');
  const instanceLines = merged ? [] : showsOutputValues ? [fitLabel(instance || '')] : splitFBIdentifier(instance || '').slice(0, 2);
  const outputRows = FB_ROWS - typeLines.length - instanceLines.length;
  const outputs = showsOutputValues ? (ports.outputs.length > outputRows ? ports.outputs.slice(0, outputRows - 1) : ports.outputs) : [];
  const others = showsOutputValues ? ports.outputs.slice(outputs.length) : [];
  const presetText = presetTextOf(preset);
  const presetWhole = preset === RUNG_POWER ? wrapLabel(presetText) : [presetText];
  const presetLines =
    !presetText || showsOutputValues || outputRows < 1
      ? []
      : presetWhole.length > 1 && presetWhole.length <= outputRows
        ? presetWhole
        : [fitLabel(presetText)];
  const used = typeLines.length + instanceLines.length + outputs.length + (others.length > 0 ? 1 : presetLines.length);
  const rowY = (row: number) => FB_BOX_Y + 11 + (row + Math.floor((FB_ROWS - used) / 2)) * FB_ROW;
  const headerRows = typeLines.length + instanceLines.length;

  // Get debug value for a port
  const getPortDebug = (portName: string): DebugValueResult | undefined => portDebug(ports, debugValues, instance, portName);
  /** Ports and their values as a person reads them whole: `Q = ● T, ET = 1.5s`. */
  const portValues = (list: readonly { name: string }[]) => portValuesText(ports, debugValues, instance, list);

  return (
    <g>
      {/* Left wire segment */}
      <line x1={0} y1={WIRE_Y} x2={FB_BOX_X} y2={WIRE_Y} {...wireOf(energized)} data-wire="in" />

      {/* Right wire segment */}
      <line x1={FB_BOX_X + FB_BOX_WIDTH} y1={WIRE_Y} x2={CELL_WIDTH} y2={WIRE_Y} {...wireOf(energizedOut)} data-wire="out" />

      {/* FB box */}
      <rect
        x={FB_BOX_X}
        y={FB_BOX_Y}
        width={FB_BOX_WIDTH}
        height={FB_BOX_HEIGHT}
        fill="var(--color-surface-700)"
        stroke={strokeColor}
        strokeWidth={STROKE_WIDTH}
        rx={3}
      />

      {/* FB type, one row a line */}
      {typeLines.map((line, index) => (
        <text
          key={`type-${line}-${index}`}
          x={CELL_WIDTH / 2}
          y={rowY(index)}
          fill={strokeColor}
          fontSize={LABEL_FONT_SIZE}
          fontWeight="bold"
          textAnchor="middle"
          fontFamily="monospace"
          {...(merged && line !== `${instance}:${fbType}` ? { 'aria-label': `${instance}:${fbType}` } : {})}
        >
          {index === 0 && <title>{merged ? `${instance}:${fbType}` : fbType || t('editors.ld.fb')}</title>}
          {line}
        </text>
      ))}

      {/* Instance name remains inside the fixed IEC block. */}
      <title>{[instance || fbType || t('editors.ld.fb'), presetText].filter(Boolean).join(', ')}</title>
      {presetLines.map((line, index) => (
        <text
          key={`preset-${index}`}
          x={CELL_WIDTH / 2}
          y={rowY(headerRows + index)}
          fill={COLORS.textDim}
          fontSize={LABEL_FONT_SIZE}
          textAnchor="middle"
          fontFamily="monospace"
          data-ld-preset=""
          {...(presetLines.length === 1 && line !== presetText ? { 'aria-label': presetText } : {})}
        >
          {line}
        </text>
      ))}
      {instanceLines.map((line, index) => (
        <text
          key={`instance-${line}-${index}`}
          x={CELL_WIDTH / 2}
          y={rowY(typeLines.length + index)}
          fill={COLORS.textDim}
          fontSize={LABEL_FONT_SIZE}
          textAnchor="middle"
          fontFamily="monospace"
        >
          {line}
        </text>
      ))}

      {/* Output port values: a row each, under the header */}
      {showsOutputValues && (
        <g>
          <title>{portValues(ports.outputs)}</title>
          <line
            x1={FB_BOX_X + 2}
            y1={rowY(headerRows - 1) + 3}
            x2={FB_BOX_X + FB_BOX_WIDTH - 2}
            y2={rowY(headerRows - 1) + 3}
            stroke={COLORS.wire}
            strokeWidth={0.5}
          />
          {outputs.map((port, index) => {
            const info = getPortDebug(port.name);
            const tone = sampleTone(info);
            const mark = signalMark(tone);
            const shownValue = formatValue(info);
            const whole = markedValue(tone, shownValue);
            // the name and the value share the row; a number is never cut, it takes the E notation (fitValue)
            const name = fitLabel(port.name, Math.max(3, ROW_PAIR - whole.length));
            const value = markedValue(tone, fitValue(shownValue, ROW_PAIR - name.length - (mark ? mark.length + 1 : 0)));
            const y = rowY(headerRows + index);
            return (
              <g key={port.name}>
                <text
                  x={FB_TEXT_LEFT}
                  y={y}
                  fill={COLORS.textDim}
                  fontSize={LABEL_FONT_SIZE}
                  fontFamily="monospace"
                  {...(name === port.name ? {} : { 'aria-label': port.name })}
                >
                  {name}
                </text>
                <text
                  x={FB_TEXT_RIGHT}
                  y={y}
                  fill={SIGNAL_PAINT[tone].fg}
                  data-signal={tone}
                  fontSize={LABEL_FONT_SIZE}
                  fontWeight="bold"
                  textAnchor="end"
                  fontFamily="monospace"
                  {...(value === whole ? {} : { 'aria-label': whole })}
                >
                  {value}
                </text>
              </g>
            );
          })}
          {others.length > 0 && (
            <text
              x={FB_TEXT_LEFT}
              y={rowY(headerRows + outputs.length)}
              fill={COLORS.textDim}
              fontSize={LABEL_FONT_SIZE}
              fontFamily="monospace"
              aria-label={portValues(others)}
              data-ld-more-outputs=""
            >
              <title>{portValues(others)}</title>
              {`+${others.length}`}
            </text>
          )}
        </g>
      )}
    </g>
  );
}

// =============================================================================
// Wire (empty cell with wire)
// =============================================================================

interface WireProps {
  hasWire: boolean;
  energized?: boolean;
}

function Wire({ hasWire, energized }: WireProps) {
  if (!hasWire) return null;

  return <line x1={0} y1={WIRE_Y} x2={CELL_WIDTH} y2={WIRE_Y} {...wireOf(energized)} />;
}

// =============================================================================
// Main Element Component
// =============================================================================

export default function LDElement({
  element,
  x,
  y,
  selected,
  energized,
  energizedOut,
  debugValues,
  projectBlocks,
  onClick,
  onDragStart,
  rungId,
  draggable = false,
}: LDElementProps) {
  const translateX = x * CELL_WIDTH;
  const translateY = y * CELL_HEIGHT;
  const selectable = Boolean(onClick);
  const elementName = isFunctionBlock(element.type) ? [element.fbType, element.instance].filter(Boolean).join(' ') : element.variable;
  const elementKind = ldElementKind(element.type);
  const selectionLabel = `Select ${elementKind}${elementName ? ` ${elementName}` : ''}`;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!onClick || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    onClick();
  };

  // Handle drag start for moving elements
  // This is called from the foreignObject div which supports HTML5 drag
  const handleDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    if (!draggable) return;

    // Set drag data with element info for move operation
    const data = JSON.stringify({
      type: element.type,
      fbType: element.fbType,
      category: element.type === 'function_block' ? 'function_block' : element.type.startsWith('contact') ? 'contact' : 'coil',
      isMove: true,
      fromRung: rungId,
      fromRow: element.row,
      fromCol: element.col,
    });
    e.dataTransfer.setData('application/zplc-ld-element', data);
    e.dataTransfer.effectAllowed = 'move';

    // Set a custom drag image (optional - browser default works too)
    if (e.currentTarget) {
      e.dataTransfer.setDragImage(e.currentTarget, CELL_WIDTH / 2, CELL_HEIGHT / 2);
    }

    onDragStart?.(element);
  };

  // Get debug value info for this element (for contacts and coils)
  const getElementDebug = (): { display: string; tone: SignalTone } | undefined => {
    if (!debugValues || !element.variable) return undefined;
    const info = debugValues.get(element.variable);
    return {
      display: formatValue(info),
      tone: sampleTone(info),
    };
  };

  const elementDebug = getElementDebug();
  const fbWhole = isFunctionBlock(element.type) ? fbWholeText(element, debugValues, projectBlocks) : undefined;
  const variableName = element.variable || '???';
  const narrative = isContact(element.type) || isCoil(element.type);
  const nameCut = narrative && wrapLabel(variableName).join('') !== variableName;
  const valueCut = narrative && elementDebug !== undefined && badgeValue(elementDebug.tone, elementDebug.display).cut;
  const narrativeTip =
    narrative && (nameCut || valueCut) ? (elementDebug ? `${variableName} = ${elementDebug.display}` : variableName) : undefined;
  const elementTip = fbWhole ?? narrativeTip;
  const describesTip = fbWhole !== undefined || (narrativeTip !== undefined && elementDebug !== undefined);
  const interactive = (
    <div
      data-ld-element-id={element.id}
      className={selectable ? 'focus-ring' : undefined}
      draggable={draggable}
      onDragStart={handleDragStart}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      tabIndex={selectable ? 0 : undefined}
      role={selectable ? 'button' : undefined}
      aria-pressed={selectable ? selected : undefined}
      aria-label={selectable ? selectionLabel : undefined}
      style={{
        width: '100%',
        height: '100%',
        cursor: draggable ? 'grab' : onClick ? 'pointer' : 'default',
        background: 'transparent',
      }}
      // Using namespace for React/SVG foreignObject compatibility
      // @ts-expect-error xmlns required for foreignObject children
      xmlns="http://www.w3.org/1999/xhtml"
    />
  );

  // Render the appropriate symbol based on element type
  const renderElement = () => {
    if (isContact(element.type)) {
      return (
        <ContactSymbol
          type={element.type as 'contact_no' | 'contact_nc' | 'contact_p' | 'contact_n'}
          variable={element.variable}
          selected={selected}
          energized={energized}
          energizedOut={energizedOut}
          valueDisplay={elementDebug?.display}
          valueTone={elementDebug?.tone}
        />
      );
    }

    if (isCoil(element.type)) {
      return (
        <CoilSymbol
          type={element.type as 'coil' | 'coil_negated' | 'coil_set' | 'coil_reset' | 'coil_p' | 'coil_n'}
          variable={element.variable}
          selected={selected}
          energized={energized}
          energizedOut={energizedOut}
          valueDisplay={elementDebug?.display}
          valueTone={elementDebug?.tone}
        />
      );
    }

    if (isFunctionBlock(element.type)) {
      return (
        <FBSymbol
          fbType={element.fbType}
          instance={element.instance}
          preset={element.parameters?.PT || element.parameters?.PV}
          selected={selected}
          energized={energized}
          energizedOut={energizedOut}
          debugValues={debugValues}
          projectBlocks={projectBlocks}
        />
      );
    }

    // Default: just draw a wire
    return <Wire hasWire energized={energized} />;
  };

  return (
    <g transform={`translate(${translateX}, ${translateY})`}>
      {/* Background rect for selection highlight */}
      <rect
        x={0}
        y={0}
        width={CELL_WIDTH}
        height={CELL_HEIGHT}
        fill={selected ? 'color-mix(in srgb, var(--color-accent-blue) 15%, transparent)' : 'transparent'}
        className="transition-colors"
        style={{ pointerEvents: 'none' }}
      />

      {/* Element content (SVG graphics) */}
      {renderElement()}

      {/* foreignObject overlay for drag-and-drop support */}
      {/* SVG <g> elements don't support HTML5 drag, so we use foreignObject */}
      <foreignObject x={0} y={0} width={CELL_WIDTH} height={CELL_HEIGHT}>
        {elementTip ? (
          <Tooltip content={elementTip} describes={describesTip}>
            {interactive}
          </Tooltip>
        ) : (
          interactive
        )}
      </foreignObject>
    </g>
  );
}

// Export constants and types for use in other components
export { CELL_WIDTH, CELL_HEIGHT, WIRE_Y, COLORS };
