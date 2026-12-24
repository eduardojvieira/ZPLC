/**
 * The words of a refusal (AIX-010, AIX-015): what happened and what to do next, for the refusals that only had a code, and the
 * boundary of AGENTS.md rule 8 for a tool or an argument that would reach a device.
 */
type Body = Record<string, unknown>;

/** How a wrong name is answered everywhere (AIX-015): the valid ones sorted, at most 32, and `more` counting the rest. */
export function validNames(names: readonly string[]): { validValues: string[]; more?: number } {
  const sorted = [...new Set(names)].sort();
  return { validValues: sorted.slice(0, 32), ...(sorted.length > 32 ? { more: sorted.length - 32 } : {}) };
}

const WORDS: Record<string, { message: string; nextStep: string }> = {
  MCP_BUSY: {
    message: 'The server is still answering another call.',
    nextStep: 'Wait for that answer and call again: this server answers one call at a time.',
  },
  MCP_CANCELLED: { message: 'The call was cancelled before it ended.', nextStep: 'Call the tool again if you still need the answer.' },
  MCP_INVALID_ARGUMENTS: {
    message: 'The arguments are not the ones this takes.',
    nextStep: 'Read the input schema of the tool, or the address of the resource, and call again.',
  },
  MCP_WORKSPACE_CHANGED: {
    message: 'The folder the server was started with is not there, or another one took its place.',
    nextStep: 'Ask the person to start zplc-mcp again on the project folder.',
  },
  MCP_WORKSPACE_UNREADABLE: {
    message: 'The project cannot be read as it is now.',
    nextStep: 'Call project_validate: its diagnostics name the file and the cause.',
  },
  MCP_CAPABILITY_UNAVAILABLE: {
    message: 'The server was not started with the folder this needs, or that folder changed.',
    nextStep:
      'Ask the person to start zplc-mcp with --repository <a ZPLC checkout> for boards_list, toolchain_inspect and firmware_build, ' +
      'or with --user-data <the ZPLC data folder> for the course and the lessons.',
  },
  MCP_NOT_FOUND: {
    message: 'The project does not have what was asked for.',
    nextStep: 'Call project_inspect and scenarios_list for the names it has.',
  },
  MCP_OUTPUT_LIMIT: {
    message: 'The answer is over the 512 KiB an answer can hold.',
    nextStep: 'Ask for less: one scenario, or trace_get with mode "summary" or a window.',
  },
  MCP_INTERNAL_ERROR: {
    message: 'The server could not build a valid answer.',
    nextStep: 'Call the tool again; if it fails again, call server_self_check.',
  },
};

/** The refusal with a message and a next step when it has none; what it already says is kept, and any other answer is untouched. */
export function explained(body: Body): Body {
  const words = body.ok === false && typeof body.error === 'string' ? WORDS[body.error] : undefined;
  return words ? { ...body, message: body.message ?? words.message, nextStep: body.nextStep ?? words.nextStep } : body;
}

/** A name that asks for a device, a port, a shell or a session of a person. Only the words of the refusal depend on it. */
const PHYSICAL = new RegExp(
  'port|serial|baud|device|deploy|flash|force|shell|command|exec|download|upload|connect|plant_?io|mirror|' +
    '(?:^|_|board)(?:run|stop|reset|start|halt)$|^(?:host|address|session|studioSession)$',
  'i',
);

const BOUNDARY_NEXT_STEP =
  "Tell the person to do that step themselves: in ZPLC, or with the board's own tool for flashing. To try the program, use " +
  'scenario_run, or debug_session_start for a simulation of your own.';

/** The answer to a tool this server does not have. */
export function unknownTool(name: string, tools: readonly string[]): Body {
  const shown = JSON.stringify(name.slice(0, 64));
  return PHYSICAL.test(name)
    ? {
        ok: false,
        error: 'MCP_BOUNDARY_REFUSED',
        message: `There is no tool ${shown}: no tool of this server acts on a device or on a session of a person.`,
        cause: 'AGENTS.md rule 8: an agent never flashes, deploys, forces, runs or stops a board, or opens a serial port or a shell.',
        nextStep: BOUNDARY_NEXT_STEP,
      }
    : {
        ok: false,
        error: 'MCP_NOT_FOUND',
        message: `There is no tool ${shown}.`,
        nextStep: 'Use one of validValues.',
        ...validNames(tools),
      };
}

type Issue = { code?: string; keys?: string[]; path: PropertyKey[]; message: string };

/** The answer to arguments that the closed schema of a tool refuses: the argument, why, and the ones the tool takes. */
export function argumentsRefusal(tool: string, issues: readonly Issue[], accepted: readonly string[]): Body {
  const extra = issues.flatMap((issue) => (issue.code === 'unrecognized_keys' ? (issue.keys ?? []) : []));
  const physical = extra.find((key) => PHYSICAL.test(key));
  if (physical !== undefined)
    return {
      ok: false,
      error: 'MCP_BOUNDARY_REFUSED',
      message:
        `${tool} takes no ${JSON.stringify(physical.slice(0, 64))}: no tool of this server reaches a device, a port or a session of ` +
        'a person.',
      cause: 'AGENTS.md rule 8: an agent never flashes, deploys, forces, runs or stops a board, or opens a serial port or a shell.',
      nextStep: BOUNDARY_NEXT_STEP,
    };
  const first = issues[0];
  const place = first?.path.map(String).join('.');
  return {
    ok: false,
    error: 'MCP_INVALID_ARGUMENTS',
    message: `The arguments of ${tool} are not valid.`,
    cause: `${place ? `${place}: ` : ''}${first?.message ?? 'not an object of the arguments'}`.slice(0, 512),
    nextStep:
      accepted.length > 0
        ? 'Pass only the arguments of validValues, as the input schema describes them.'
        : `${tool} takes no arguments: call it with {}.`,
    ...(accepted.length > 0 ? validNames(accepted) : {}),
  };
}
