/**
 * LDFunctionBox - the box of an IEC function in a rung (LNG-028): the name of the function on top, its operands down the left
 * side in pin order, and its output on the right. A comparison has no output: it passes power when it holds.
 *
 * The left wire is EN, the power that reaches the box, and the right wire is ENO, the power that leaves it. Online they take the
 * state the debug map gives them (LNG-006), so a comparison that fails shows power on its left wire and none on its right.
 * The box fits the 80x60 cell of the grid, every text at the 11 px floor (UXV F-032): the name on top, then three rows. Up to
 * three operands take a row each down the left side; the output takes the row under them, or, when there is none, shares the row
 * that leaves it the most room. Four to six operands (REPLACE, MUX) are set in two columns and seven to nine (a MUX takes at most
 * eight inputs after its selector) in three, the output under them or beside the name. Every operand is drawn. A name too long for its room
 * keeps its start and its end, a number is never cut (E notation), and the whole text is in its accessible name and its tooltip.
 */

import { ldFunctionLabel, ldFunctionPins, ldFunctionSpec } from '../../models/ldSupport';
import type { LDElement as LDElementModel } from '../../models/ld';
import type { Reading } from '../../monitoring/elementStates';
import { Tooltip } from '../../ui';
import { BOX_TOP, CELL_HEIGHT, CELL_WIDTH, COLORS, WIRE_Y } from './LDElement';
import { wireOf } from './powerFlow';
import { BOX_TEXT_GAP, BOX_TEXT_ROOM, charactersIn, fitLabel, fitValue, LABEL_FONT_SIZE, MAX_LABEL, ROW_PAIR } from './ldLabels';

const BOX_WIDTH = 76;
const BOX_HEIGHT = 54;
const BOX_X = (CELL_WIDTH - BOX_WIDTH) / 2;
const BOX_Y = BOX_TOP;
const STROKE_WIDTH = 2;
/** Three rows of 11 px text 12 px apart under the name. */
const ROWS = 3;
const ROW = 12;
const rowY = (row: number) => BOX_Y + 25 + row * ROW;
/** Text starts 3 px inside the inner edge of the stroke. */
const TEXT_LEFT = BOX_X + (BOX_WIDTH - BOX_TEXT_ROOM) / 2;
const TEXT_RIGHT = TEXT_LEFT + BOX_TEXT_ROOM;
/** The least an output keeps when it shares a row. */
const SHARED_OUTPUT = 3;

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
  /** The rung it is dragged from: its id is of that rung alone. */
  rungId?: string;
  draggable?: boolean;
}

/** A value read online as the box shows it; one that was not read is a question mark. */
const valueText = (value: Reading): string =>
  value === undefined ? '?' : typeof value === 'boolean' ? (value ? 'TRUE' : 'FALSE') : String(value);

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
  rungId,
  draggable = false,
}: LDFunctionBoxProps) {
  const operands = element.operands ?? [];
  // a box that takes more inputs (MUX) has a row for each operand it holds: K, IN0, IN1, IN2...
  const spec = ldFunctionSpec(element.functionName);
  const pins = spec ? ldFunctionPins(spec, operands.length) : [];
  const pin = (index: number) => pins[index] ?? `IN${index + 1}`;
  const stroke = selected ? COLORS.selected : COLORS.fb;
  const label = ldFunctionLabel(element);
  const selectable = Boolean(onClick);
  const count = operands.length;
  const columns = Math.min(3, Math.max(1, Math.ceil(count / ROWS)));
  const rowsUsed = Math.max(1, Math.ceil(count / columns));
  const columnWidth = (BOX_TEXT_ROOM - (columns - 1) * BOX_TEXT_GAP) / columns;
  const operandRoom = columns === 1 ? MAX_LABEL : charactersIn(columnWidth);
  const isLive = (index: number) => Boolean(live && pin(index) in live);
  const operandText = (index: number) => (operands[index] === '' ? '—' : isLive(index) ? valueText(live![pin(index)]) : operands[index]!);
  const name = element.functionName ?? '?';
  const outputText = element.output ? (live && 'OUT' in live ? valueText(live.OUT) : element.output) : '';
  // the output's row: its own under the operands while one is free, else the row of the name or an operand that leaves it most room
  const partners = columns === 1 ? [name, ...operands.map((_, index) => operandText(index))] : [name];
  const outputShares = Boolean(element.output) && rowsUsed >= ROWS;
  const sharedWith = outputShares ? partners.reduce((best, text, index) => (text.length < partners[best]!.length ? index : best), 0) : -1;
  const shownOutput = element.output
    ? (live && 'OUT' in live ? fitValue : fitLabel)(
        outputText,
        outputShares ? Math.max(SHARED_OUTPUT, ROW_PAIR - partners[sharedWith]!.length) : MAX_LABEL,
      )
    : '';
  const partnerRoom = (row: number, room: number) =>
    outputShares && sharedWith === row ? Math.min(room, ROW_PAIR - shownOutput.length) : room;
  const outputY = !outputShares ? rowY(rowsUsed) : sharedWith === 0 ? BOX_Y + 11 : rowY(sharedWith - 1);
  const shownName = fitLabel(name, partnerRoom(0, MAX_LABEL));
  const wholeOperand = (index: number) => {
    const full = operandText(index);
    return isLive(index) ? `${operands[index]} = ${full}` : full;
  };
  const outputWhole = element.output ? (live && 'OUT' in live ? `${element.output} = ${outputText}` : element.output) : '';
  const showsLive = Boolean(live && (operands.some((_, index) => isLive(index)) || (Boolean(element.output) && 'OUT' in live)));
  const liveTip = `${name}(${operands.map((_, index) => wholeOperand(index)).join(', ')})${element.output ? ` -> ${outputWhole}` : ''}`;
  const tip = showsLive ? liveTip : label;
  return (
    <g
      transform={`translate(${x * CELL_WIDTH}, ${y * CELL_HEIGHT})`}
      data-ld-function={element.functionName}
      {...(selectable ? {} : { role: 'img', 'aria-label': label })}
    >
      <rect
        x={0}
        y={0}
        width={CELL_WIDTH}
        height={CELL_HEIGHT}
        fill={selected ? 'color-mix(in srgb, var(--color-accent-blue) 15%, transparent)' : 'transparent'}
        style={{ pointerEvents: 'none' }}
      />
      <line x1={0} y1={WIRE_Y} x2={BOX_X} y2={WIRE_Y} {...wireOf(energized)} data-wire="en" />
      <line x1={BOX_X + BOX_WIDTH} y1={WIRE_Y} x2={CELL_WIDTH} y2={WIRE_Y} {...wireOf(energizedOut)} data-wire="eno" />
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
        x={outputShares && sharedWith === 0 ? TEXT_LEFT : CELL_WIDTH / 2}
        y={BOX_Y + 11}
        fill={stroke}
        fontSize={LABEL_FONT_SIZE}
        fontWeight="bold"
        textAnchor={outputShares && sharedWith === 0 ? 'start' : 'middle'}
        fontFamily="monospace"
        data-ld-function-name=""
        {...(shownName === name ? {} : { 'aria-label': name })}
      >
        {shownName}
      </text>
      <line x1={BOX_X + 2} y1={BOX_Y + 15} x2={BOX_X + BOX_WIDTH - 2} y2={BOX_Y + 15} stroke={COLORS.wire} strokeWidth={0.5} />
      {operands.map((operand, index) => {
        const full = operandText(index);
        const shown = operand === '' ? full : (isLive(index) ? fitValue : fitLabel)(full, partnerRoom(index + 1, operandRoom));
        const whole = wholeOperand(index);
        return (
          <text
            key={pin(index)}
            x={TEXT_LEFT + Math.floor(index / rowsUsed) * (columnWidth + BOX_TEXT_GAP)}
            y={rowY(index % rowsUsed)}
            fill={operand === '' ? COLORS.wire : COLORS.textDim}
            fontSize={LABEL_FONT_SIZE}
            fontFamily="monospace"
            data-ld-operand={pin(index)}
            {...(shown === full && !isLive(index) ? {} : { 'aria-label': whole })}
          >
            <title>{whole}</title>
            {shown}
          </text>
        );
      })}
      {element.output ? (
        <text
          x={TEXT_RIGHT}
          y={outputY}
          fill={COLORS.text}
          fontSize={LABEL_FONT_SIZE}
          fontFamily="monospace"
          textAnchor="end"
          data-ld-output=""
          {...(shownOutput === outputText && !(live && 'OUT' in live)
            ? {}
            : { 'aria-label': live && 'OUT' in live ? `${element.output} = ${outputText}` : outputText })}
        >
          <title>{outputWhole}</title>
          {shownOutput}
        </text>
      ) : null}
      {/* foreignObject overlay for selection, keyboard and drag, as the other elements have */}
      <foreignObject x={0} y={0} width={CELL_WIDTH} height={CELL_HEIGHT}>
        <Tooltip content={tip} describes={showsLive}>
          <div
            data-ld-element-id={element.id}
            className={selectable ? 'focus-ring' : undefined}
            draggable={draggable}
            onDragStart={(event) => {
              if (!draggable) return;
              event.dataTransfer.setData(
                'application/zplc-ld-element',
                JSON.stringify({ type: element.type, isMove: true, fromRung: rungId, fromRow: element.row, fromCol: element.col }),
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
        </Tooltip>
      </foreignObject>
    </g>
  );
}
