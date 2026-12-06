/**
 * LDFunctionBox - the box of an IEC function in a rung (LNG-028): the name of the function on top, its operands down the left
 * side in pin order, and its output on the right. A comparison has no output: it passes power when it holds.
 *
 * The left wire is EN, the power that reaches the box, and the right wire is ENO, the power that leaves it. Online they take the
 * state the debug map gives them (LNG-006), so a comparison that fails shows power on its left wire and none on its right.
 * The box fits the 80x60 cell of the grid, every text at the 11 px floor (UXV F-032): the name on top, then one row for each
 * operand down the left side and the output on a row of its own at the right. A box with more than three of them sets its operands
 * in a narrow column and the output beside them. A name too long for its room keeps its start and its end and is shown whole in its
 * tooltip.
 */

import { ldFunctionLabel, ldFunctionPins, ldFunctionSpec } from '../../models/ldSupport';
import type { LDElement as LDElementModel } from '../../models/ld';
import type { Reading } from '../../monitoring/elementStates';
import { SIGNAL_PAINT } from '../../theme/signalTone';
import { CELL_HEIGHT, CELL_WIDTH, COLORS, WIRE_Y } from './LDElement';
import { fitLabel, LABEL_FONT_SIZE, MAX_LABEL } from './ldLabels';

const BOX_WIDTH = 70;
const BOX_HEIGHT = 56;
const BOX_X = (CELL_WIDTH - BOX_WIDTH) / 2;
const BOX_Y = (CELL_HEIGHT - BOX_HEIGHT) / 2;
const STROKE_WIDTH = 2;
const ENERGIZED_STROKE_WIDTH = 3;
/** Three rows of 11 px text 12 px apart under the name. */
const ROWS = 3;
const ROW = 12;
const rowY = (row: number) => BOX_Y + 27 + row * ROW;
/** In the narrow layout an operand keeps five characters and the output four, a space between them. */
const NARROW_OPERAND = 5;
const NARROW_OUTPUT = MAX_LABEL - 1 - NARROW_OPERAND;

export interface LDFunctionBoxProps {
  element: LDElementModel;
  /** Grid column and row (0-based). */
  x: number;
  y: number;
  selected?: boolean;
  /** EN: power reaches the box. */
  energized?: boolean;
  /** ENO: power leaves the box. */
  energizedOut?: boolean;
  /** Online, the value each variable operand and the output hold, by pin (IN1, IN2, …, OUT): they replace the names (LNG-006). */
  pins?: Readonly<Record<string, Reading>>;
  onClick?: () => void;
  onDragStart?: (element: LDElementModel) => void;
  draggable?: boolean;
}

/** A value read online as the box shows it; one that was not read is a question mark. */
const valueText = (value: Reading): string =>
  value === undefined ? '?' : typeof value === 'boolean' ? (value ? 'TRUE' : 'FALSE') : String(value);

const wireOf = (energized: boolean | undefined) => ({
  color: energized ? SIGNAL_PAINT.true.border : COLORS.wire,
  width: energized ? ENERGIZED_STROKE_WIDTH : STROKE_WIDTH,
});

export default function LDFunctionBox({
  element,
  x,
  y,
  selected,
  energized,
  energizedOut,
  pins: live,
  onClick,
  onDragStart,
  draggable = false,
}: LDFunctionBoxProps) {
  const operands = element.operands ?? [];
  // a box that takes more inputs (MUX) has a row for each operand it holds: K, IN0, IN1, IN2...
  const spec = ldFunctionSpec(element.functionName);
  const pins = spec ? ldFunctionPins(spec, operands.length) : [];
  const pin = (index: number) => pins[index] ?? `IN${index + 1}`;
  const stroke = selected ? COLORS.selected : COLORS.fb;
  const left = wireOf(energized);
  const right = wireOf(energizedOut);
  const label = ldFunctionLabel(element);
  const selectable = Boolean(onClick);
  const narrow = operands.length + (element.output ? 1 : 0) > ROWS;
  // a narrow box with more operands than rows shows the first two and an ellipsis row; the tooltip and the label hold them all
  const shownOperands = narrow && operands.length > ROWS ? operands.slice(0, ROWS - 1) : operands;
  const hiddenOperands = operands.slice(shownOperands.length);
  const operandRoom = narrow ? NARROW_OPERAND : MAX_LABEL;
  const outputRow = narrow ? Math.min(1, shownOperands.length) : operands.length;

  return (
    <g transform={`translate(${x * CELL_WIDTH}, ${y * CELL_HEIGHT})`} data-ld-function={element.functionName}>
      <title>{label}</title>
      <rect
        x={0}
        y={0}
        width={CELL_WIDTH}
        height={CELL_HEIGHT}
        fill={selected ? 'color-mix(in srgb, var(--color-accent-blue) 15%, transparent)' : 'transparent'}
        style={{ pointerEvents: 'none' }}
      />
      <line x1={0} y1={WIRE_Y} x2={BOX_X} y2={WIRE_Y} stroke={left.color} strokeWidth={left.width} data-wire="en" />
      <line x1={BOX_X + BOX_WIDTH} y1={WIRE_Y} x2={CELL_WIDTH} y2={WIRE_Y} stroke={right.color} strokeWidth={right.width} data-wire="eno" />
      <rect
        x={BOX_X}
        y={BOX_Y}
        width={BOX_WIDTH}
        height={BOX_HEIGHT}
        fill="var(--color-surface-700)"
        stroke={stroke}
        strokeWidth={STROKE_WIDTH}
        rx={3}
      />
      <text
        x={CELL_WIDTH / 2}
        y={BOX_Y + 11}
        fill={stroke}
        fontSize={LABEL_FONT_SIZE}
        fontWeight="bold"
        textAnchor="middle"
        fontFamily="monospace"
        data-ld-function-name=""
      >
        {fitLabel(element.functionName ?? '?')}
      </text>
      <line x1={BOX_X + 2} y1={BOX_Y + 15} x2={BOX_X + BOX_WIDTH - 2} y2={BOX_Y + 15} stroke={COLORS.wire} strokeWidth={0.5} />
      {shownOperands.map((operand, index) => (
        <text
          key={pin(index)}
          x={BOX_X + 2}
          y={rowY(index)}
          fill={operand === '' ? COLORS.wire : COLORS.textDim}
          fontSize={LABEL_FONT_SIZE}
          fontFamily="monospace"
          data-ld-operand={pin(index)}
        >
          <title>{live && pin(index) in live ? `${operand} = ${valueText(live[pin(index)])}` : operand}</title>
          {operand === '' ? '—' : fitLabel(live && pin(index) in live ? valueText(live[pin(index)]) : operand, operandRoom)}
        </text>
      ))}
      {hiddenOperands.length > 0 ? (
        <text
          x={BOX_X + 2}
          y={rowY(ROWS - 1)}
          fill={COLORS.textDim}
          fontSize={LABEL_FONT_SIZE}
          fontFamily="monospace"
          data-ld-operand-more=""
        >
          <title>{hiddenOperands.join(', ')}</title>…
        </text>
      ) : null}
      {element.output ? (
        <text
          x={BOX_X + BOX_WIDTH - 2}
          y={rowY(outputRow)}
          fill={COLORS.text}
          fontSize={LABEL_FONT_SIZE}
          fontFamily="monospace"
          textAnchor="end"
          data-ld-output=""
        >
          <title>{live && 'OUT' in live ? `${element.output} = ${valueText(live.OUT)}` : element.output}</title>
          {fitLabel(live && 'OUT' in live ? valueText(live.OUT) : element.output, narrow ? NARROW_OUTPUT : MAX_LABEL)}
        </text>
      ) : null}
      {/* foreignObject overlay for selection, keyboard and drag, as the other elements have */}
      <foreignObject x={0} y={0} width={CELL_WIDTH} height={CELL_HEIGHT}>
        <div
          data-ld-element-id={element.id}
          className={selectable ? 'focus-ring' : undefined}
          draggable={draggable}
          onDragStart={(event) => {
            if (!draggable) return;
            event.dataTransfer.setData(
              'application/zplc-ld-element',
              JSON.stringify({ type: element.type, isMove: true, elementId: element.id, fromRow: element.row, fromCol: element.col }),
            );
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setDragImage(event.currentTarget, CELL_WIDTH / 2, CELL_HEIGHT / 2);
            onDragStart?.(element);
          }}
          onClick={onClick}
          onKeyDown={(event) => {
            if (
              !onClick ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey ||
              event.shiftKey ||
              (event.key !== 'Enter' && event.key !== ' ')
            )
              return;
            event.preventDefault();
            onClick();
          }}
          tabIndex={selectable ? 0 : undefined}
          role={selectable ? 'button' : undefined}
          aria-pressed={selectable ? selected : undefined}
          aria-label={selectable ? label : undefined}
          style={{
            width: '100%',
            height: '100%',
            cursor: draggable ? 'grab' : onClick ? 'pointer' : 'default',
            background: 'transparent',
          }}
          // @ts-expect-error xmlns required for foreignObject children
          xmlns="http://www.w3.org/1999/xhtml"
        />
      </foreignObject>
    </g>
  );
}
