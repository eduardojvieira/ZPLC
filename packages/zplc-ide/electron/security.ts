import { parseRecoveryDiscard, parseRecoveryList, parseRecoveryWrite, type RecoveryRequests } from './recoveryStoreProtocol.js';
import { ERROR_CODE_MIRROR } from './errorCodes.generated.js';
import { parseSessionState } from './sessionStoreProtocol.js';
import { CANDIDATE_CHANGE_CAP, isCandidateChangePath, isCandidateSourcePath } from '../src/ai/candidatePaths.js';
import { manifestSensitivePaths } from '../src/ai/manifestPrivacy.js';
import { canonicalAiEndpoint } from '../src/ai/providerEndpoint.js';
import { safeMessage } from './workspaceCompileFailure.js';

const NATIVE_SIMULATION_METHODS = new Set([
  'program.load',
  'execution.start',
  'execution.stop',
  'execution.pause',
  'execution.resume',
  'execution.step',
  'execution.reset',
  'status.get',
  'simulation.input.set',
  'memory.read',
  'memory.write',
  'breakpoint.add',
  'breakpoint.remove',
  'breakpoint.clear',
  'breakpoint.list',
  'force.set',
  'force.clear',
  'force.clear_all',
  'force.list',
  'simulation.clock.set',
  'scenario.step',
]);

const REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,62}$/;
const HEX = /^[0-9A-Fa-f]+$/;
const WORKSPACE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SCENARIO_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const FIRMWARE_BUILD_ID = /^[a-z0-9][a-z0-9_]{0,63}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const AI_MODE = new Set(['ask', 'plan', 'edit', 'debug']);
const DIAGNOSTIC_CODE = /^[A-Z][A-Z0-9_]{0,95}$/;
const EVIDENCE_SCOPE = 'native-posix-host';
const EXECUTION_JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EXECUTION_ACTORS = new Set(['human-studio', 'cli', 'mcp', 'agent']);
const EXECUTION_PERMISSION_BY_OPERATION = Object.freeze({
  cli: 'compiler:check',
  inspect: 'project:read',
  'migrate-preview': 'project:read',
  migrate: 'project:migrate',
  validate: 'project:read',
  check: 'compiler:check',
  compile: 'compiler:check',
  'symbols-list': 'compiler:check',
  'safety-check': 'safety:check',
  test: 'tests:run',
  'scenario-run': 'tests:run',
  'change-set-review': 'tests:run',
  'toolchain-inspect': 'toolchain:inspect',
  'firmware-build-plan': 'firmware:build',
  'firmware-build': 'firmware:build',
});
export const DEFAULT_DEVELOPMENT_RENDERER_PORT = 3000;
const DEVELOPMENT_RENDERER_PORT = /^(?:[1-9][0-9]*)$/;

/** Accepts only a canonical TCP port for the fixed localhost development renderer. */
export function parseTrustedDevelopmentRendererPort(value: string): number | null {
  if (!DEVELOPMENT_RENDERER_PORT.test(value)) return null;
  const port = Number(value);
  return Number.isSafeInteger(port) && port >= 1024 && port <= 65535 ? port : null;
}

export function trustedDevelopmentRendererUrl(port = DEFAULT_DEVELOPMENT_RENDERER_PORT): string {
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid trusted development renderer port');
  return `http://localhost:${port}/`;
}
const SAFETY_SIGNAL = /^[A-Za-z_][A-Za-z0-9_]{0,63}\.[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const SAFETY_DIAGNOSTIC_CODES = new Set([
  'SAFETY_OUTPUT_INVALID',
  'SAFETY_OUTPUT_DUPLICATE',
  'SAFETY_INTERLOCK_UNCOVERED',
  'SAFETY_SCENARIO_INVALID',
  'SAFETY_SCENARIOS_UNAVAILABLE',
  'SAFETY_UNBOUNDED_WHILE',
  'SAFETY_UNBOUNDED_REPEAT',
  'WORKSPACE_INVALID',
  'WORKSPACE_MISSING',
  'WORKSPACE_INVALID_DIRECTORY',
  'WORKSPACE_SYMLINK',
  'WORKSPACE_INVALID_FILE',
  'WORKSPACE_READ_FAILED',
  'WORKSPACE_LIMIT',
  'PROJECT_INVALID',
  'PROGRAM_NOT_FOUND',
  // the code of a build that did not compile is one of the compiler's registry (CMP-006)
  ...ERROR_CODE_MIRROR,
]);
const CANDIDATE_CONTENT_MAX_LENGTH = 256 * 1024;
const CANDIDATE_MANIFEST_MAX_LENGTH = 128 * 1024;
/**
 * The largest program the native runtime loads, in bytes of the .zplc artifact (header and tables included):
 * ZPLC_MEM_CODE_SIZE in firmware/lib/zplc_core/include/zplc_isa.h. security.test.ts reads that header and fails
 * when this number drifts from it.
 */
export const NATIVE_PROGRAM_MAX_BYTES = 0xb000;
/** The largest value one force holds, a whole STRING[255]: ZPLC_FORCE_MAX_BYTES in zplc_core.h, `forceBytesMax` of the device link. */
export const NATIVE_FORCE_MAX_BYTES = 260;
/**
 * What a request line may hold besides the hex of a program: ZPLC_NATIVE_REQUEST_ENVELOPE_MAX in
 * firmware/apps/posix_host/src/native_runtime_session.h (checked by security.test.ts as well).
 */
export const NATIVE_REQUEST_ENVELOPE_MAX = 8192;
/** The runtime's request buffer, which holds a line, its newline and a terminator: ZPLC_NATIVE_REQUEST_MAX. */
export const NATIVE_REQUEST_BUFFER_SIZE = NATIVE_PROGRAM_MAX_BYTES * 2 + NATIVE_REQUEST_ENVELOPE_MAX;
const NATIVE_REQUEST_LINE_MAX = NATIVE_REQUEST_BUFFER_SIZE - 1;

interface RendererFrame {
  url: string;
}

interface RendererContents {
  mainFrame: RendererFrame | null;
}

interface RendererEvent {
  sender: RendererContents;
  senderFrame: RendererFrame | null;
}

interface MainWindowLike {
  webContents: RendererContents;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function safeRecord(value: unknown): Record<string, unknown> | null {
  try {
    if (
      typeof value !== 'object' ||
      value === null ||
      Array.isArray(value) ||
      Object.getPrototypeOf(value) !== Object.prototype ||
      Object.getOwnPropertySymbols(value).length !== 0
    )
      return null;
    const record = value as Record<string, unknown>;
    for (const key of Object.getOwnPropertyNames(record)) {
      const descriptor = Object.getOwnPropertyDescriptor(record, key);
      if (!descriptor || !descriptor.enumerable || !('value' in descriptor)) return null;
    }
    return record;
  } catch {
    return null;
  }
}

function ownValue(record: Record<string, unknown>, key: string): unknown {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(record, key);
    return descriptor && 'value' in descriptor ? descriptor.value : undefined;
  } catch {
    return undefined;
  }
}

function safeExactRecord(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  const record = safeRecord(value);
  try {
    if (!record) return null;
    const names = Object.getOwnPropertyNames(record);
    return names.length === keys.length && keys.every((key) => names.includes(key)) ? record : null;
  } catch {
    return null;
  }
}

function safeDenseArray(value: unknown, maxLength: number): unknown[] | null {
  try {
    if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || Object.getOwnPropertySymbols(value).length !== 0)
      return null;
    const length = Object.getOwnPropertyDescriptor(value, 'length');
    if (!length || !('value' in length) || !Number.isSafeInteger(length.value) || length.value < 0 || length.value > maxLength) return null;
    const names = Object.getOwnPropertyNames(value);
    if (names.length !== length.value + 1 || !names.includes('length')) return null;
    const snapshot: unknown[] = [];
    for (let index = 0; index < length.value; index += 1) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      if (!descriptor || !('value' in descriptor)) return null;
      snapshot.push(descriptor.value);
    }
    return snapshot;
  } catch {
    return null;
  }
}

function isUint16(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffff;
}

function isNonZeroUint32(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 0xffff_ffff;
}

function isNonEmptyHex(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length % 2 === 0 && HEX.test(value);
}

function isHexBytes(value: unknown, maxBytes: number): value is string {
  return isNonEmptyHex(value) && value.length <= maxBytes * 2;
}

function isAddressRange(address: unknown, length: number): boolean {
  return isUint16(address) && address + length <= 0x10000;
}

function isAllowedNativeSimulationParams(method: string, params: Record<string, unknown>, request: Record<string, unknown>): boolean {
  switch (method) {
    case 'execution.start':
    case 'execution.stop':
    case 'execution.pause':
    case 'execution.resume':
    case 'execution.step':
    case 'execution.reset':
    case 'status.get':
    case 'breakpoint.clear':
    case 'breakpoint.list':
    case 'force.clear_all':
    case 'force.list':
      return hasExactKeys(params, []);
    case 'program.load':
      return (
        hasExactKeys(params, ['bytecode_hex']) &&
        isHexBytes(params.bytecode_hex, NATIVE_PROGRAM_MAX_BYTES) &&
        new TextEncoder().encode(`${JSON.stringify(request)}\n`).length <= NATIVE_REQUEST_LINE_MAX
      );
    case 'simulation.input.set':
      return (
        hasExactKeys(params, ['input_id', 'active', 'program_generation']) &&
        (params.input_id === 'motor.start' || params.input_id === 'motor.stop' || params.input_id === 'motor.estop') &&
        typeof params.active === 'boolean' &&
        isNonZeroUint32(params.program_generation)
      );
    case 'memory.read':
      return (
        hasExactKeys(params, ['address', 'length']) &&
        Number.isInteger(params.length) &&
        (params.length as number) >= 1 &&
        (params.length as number) <= 64 &&
        isAddressRange(params.address, params.length as number)
      );
    case 'memory.write':
      return (
        hasExactKeys(params, ['address', 'bytes_hex']) &&
        isHexBytes(params.bytes_hex, 64) &&
        isAddressRange(params.address, params.bytes_hex.length / 2)
      );
    case 'force.set':
      return (
        hasExactKeys(params, ['address', 'bytes_hex']) &&
        isHexBytes(params.bytes_hex, NATIVE_FORCE_MAX_BYTES) &&
        isAddressRange(params.address, params.bytes_hex.length / 2)
      );
    case 'force.clear':
      return hasExactKeys(params, ['address']) && isUint16(params.address);
    case 'breakpoint.add':
    case 'breakpoint.remove':
      return hasExactKeys(params, ['pc']) && isUint16(params.pc);
    case 'simulation.clock.set':
      return hasExactKeys(params, ['mode']) && (params.mode === 'virtual' || params.mode === 'free');
    case 'scenario.step':
      return (
        hasExactKeys(params, ['at_ms']) &&
        Number.isInteger(params.at_ms) &&
        (params.at_ms as number) >= 0 &&
        (params.at_ms as number) <= 0xffff_ffff
      );
    default:
      return false;
  }
}

function documentUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    parsed.search = '';
    parsed.hash = '';
    return parsed.href;
  } catch {
    return null;
  }
}

export function isExpectedRendererDocument(candidateUrl: string, expectedRendererUrl: string): boolean {
  const candidate = documentUrl(candidateUrl);
  const expected = documentUrl(expectedRendererUrl);
  return candidate !== null && candidate === expected;
}

/**
 * Whether a navigation that has just started replaces the document of the window, and so ends the authority of the one
 * it replaces (IDE-016). Every navigation to anything but the expected renderer document is refused a moment later by
 * `will-navigate` or `will-redirect` and never commits, so it must not revoke the authority of the document that stays:
 * a link to another site that the window refused would otherwise cost the window its project folder and its IPC.
 */
export function navigationReplacesDocument(
  details: { isMainFrame: boolean; isSameDocument: boolean; url: string },
  expectedRendererUrl: string,
): boolean {
  return details.isMainFrame && !details.isSameDocument && isExpectedRendererDocument(details.url, expectedRendererUrl);
}

/**
 * The renderer document of a packaged build, under the canonical name of its resources folder. The portable Windows
 * build unpacks into %TEMP%, which Windows can name by its short 8.3 form (C:\Users\RUNNER~1\...) while the document
 * commits under the long one: loaded and expected by this one name, the document's URL is the same on both sides of
 * `isExpectedRendererDocument`. A folder that cannot be read keeps the name it was given.
 */
export function canonicalRendererFile(
  file: string,
  resourcesPath: string,
  realpath: (folder: string) => string,
  paths: { join(...parts: string[]): string; relative(from: string, to: string): string },
): string {
  try {
    return paths.join(realpath(resourcesPath), paths.relative(resourcesPath, file));
  } catch {
    return file;
  }
}

export function isTrustedRenderer(event: RendererEvent, mainWindow: MainWindowLike | null, expectedRendererUrl: string): boolean {
  if (!mainWindow || event.sender !== mainWindow.webContents) return false;
  if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) return false;
  return isExpectedRendererDocument(event.senderFrame.url, expectedRendererUrl);
}

/** The close guard accepts exactly one boolean: whether any file is modified. */
export function isAllowedCloseGuardDirty(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

export function isAllowedNativeSimulationRequest(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  if (Object.keys(value).length !== 4) return false;
  if (!Object.hasOwn(value, 'id') || !Object.hasOwn(value, 'type') || !Object.hasOwn(value, 'method') || !Object.hasOwn(value, 'params'))
    return false;

  return (
    typeof value.id === 'string' &&
    REQUEST_ID.test(value.id) &&
    value.type === 'request' &&
    typeof value.method === 'string' &&
    NATIVE_SIMULATION_METHODS.has(value.method) &&
    isPlainObject(value.params) &&
    isAllowedNativeSimulationParams(value.method, value.params, value)
  );
}

/**
 * Build and safety-check name the workspace and the folder of the window that asks for them (IDE-002): the opaque
 * workspace token and the id that `projectFiles` gave out when the folder was chosen. The main process refuses the
 * request when that id is not the window's folder now, or when the workspace is not that folder's.
 */
export function isAllowedWorkspaceOperationRequest(value: unknown): value is { workspaceId: string; rootId: string } {
  return (
    isPlainObject(value) &&
    hasExactKeys(value, ['workspaceId', 'rootId']) &&
    typeof value.workspaceId === 'string' &&
    WORKSPACE_ID.test(value.workspaceId) &&
    isAllowedWorkspaceRootRequest({ rootId: value.rootId })
  );
}

/** Validates the opaque workspace token envelope accepted by future desktop IPC. */
export function isAllowedWorkspaceTestRequest(value: unknown): value is { workspaceId: string } {
  return (
    isPlainObject(value) &&
    hasExactKeys(value, ['workspaceId']) &&
    typeof value.workspaceId === 'string' &&
    WORKSPACE_ID.test(value.workspaceId)
  );
}

/**
 * Validates the request to use the project folder of the window as the workspace of Build, Tests and Simulate: the
 * opaque id that `projectFiles` gave out when the folder was chosen, and nothing else. The renderer never names a path.
 */
export function isAllowedWorkspaceRootRequest(value: unknown): value is { rootId: string } {
  return (
    isPlainObject(value) &&
    hasExactKeys(value, ['rootId']) &&
    typeof value.rootId === 'string' &&
    value.rootId.length >= 1 &&
    value.rootId.length <= 64
  ); // PROJECT_FILES_LIMITS.maxRootIdChars: the same rule as every project operation
}

/** Loading a session takes the id of the window's project folder and nothing else; the main process finds the folder. */
export function isAllowedSessionLoadRequest(value: unknown): value is { rootId: string } {
  return isAllowedWorkspaceRootRequest(value);
}

/**
 * Saving a session takes that id and one exact session document (`sessionStoreProtocol.ts`: relative tab paths, numbers,
 * bounded count and size). It names no path of the machine, and the main process stores it under the user-data directory.
 */
export function isAllowedSessionSaveRequest(value: unknown): value is { rootId: string; state: unknown } {
  return (
    isPlainObject(value) &&
    hasExactKeys(value, ['rootId', 'state']) &&
    typeof value.rootId === 'string' &&
    value.rootId.length >= 1 &&
    value.rootId.length <= 64 &&
    parseSessionState(value.state) !== null
  );
}

/**
 * The recovery operations (IDE-006) take the id of the window's project folder and, for a write, one relative path and
 * the text of that file; `recoveryStoreProtocol.ts` holds the exact shapes and bounds. They name no path of the machine,
 * and the main process keeps what they carry under the user-data directory.
 */
export function isAllowedRecoveryWriteRequest(value: unknown): value is RecoveryRequests['write'] {
  return parseRecoveryWrite(value) !== null;
}
export function isAllowedRecoveryListRequest(value: unknown): value is RecoveryRequests['list'] {
  return parseRecoveryList(value) !== null;
}
export function isAllowedRecoveryDiscardRequest(value: unknown): value is RecoveryRequests['discard'] {
  return parseRecoveryDiscard(value) !== null;
}

/** Validates a test run: the workspace, the folder of the window, and the narrow optional scenario selector. */
export function isAllowedWorkspaceTestRunRequest(value: unknown): value is { workspaceId: string; rootId: string; scenarioId?: string } {
  if (
    !isPlainObject(value) ||
    !Object.hasOwn(value, 'workspaceId') ||
    typeof value.workspaceId !== 'string' ||
    !WORKSPACE_ID.test(value.workspaceId) ||
    !isAllowedWorkspaceRootRequest({ rootId: value.rootId })
  )
    return false;
  if (hasExactKeys(value, ['workspaceId', 'rootId'])) return true;
  return (
    hasExactKeys(value, ['workspaceId', 'rootId', 'scenarioId']) &&
    typeof value.scenarioId === 'string' &&
    SCENARIO_ID.test(value.scenarioId)
  );
}

/** Validates the sole, root-free firmware build request accepted from the renderer. */
export function isAllowedFirmwareBuildRequest(value: unknown): value is { ideId: string } {
  return isPlainObject(value) && hasExactKeys(value, ['ideId']) && typeof value.ideId === 'string' && FIRMWARE_BUILD_ID.test(value.ideId);
}

/** The name the build reads a program under: case does not tell two programs apart, and main.ld is main.ld.json. */
function candidateKey(path: string): string {
  return path.toLowerCase().replace(/\.(ld|fbd|sfc)$/, '$&.json');
}

function safeCandidateEdit(value: unknown): { path: string; content: string } | null {
  const edit = safeExactRecord(value, ['path', 'content']);
  if (!edit) return null;
  const path = ownValue(edit, 'path');
  const content = ownValue(edit, 'content');
  if (!isCandidateChangePath(path) || typeof content !== 'string') return null;
  if (path === 'zplc.json') {
    // the manifest is a JSON object, and a proposal never adds or changes a sensitive field of it (IDE-030)
    if (content.length > CANDIDATE_MANIFEST_MAX_LENGTH) return null;
    try {
      const parsed = JSON.parse(content) as unknown;
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed) || manifestSensitivePaths(parsed).length > 0) return null;
    } catch {
      return null;
    }
  } else if (content.length > CANDIDATE_CONTENT_MAX_LENGTH) return null;
  return { path, content };
}

/**
 * Validates the sole renderer request that may review, never apply, a candidate change: one `edit` of a program (a person's
 * own buffer), or `edits`, a change set of at most four files that are programs of `src` or the manifest.
 */
export function isAllowedCandidateChangeSetReviewRequest(
  value: unknown,
): value is
  | { workspaceId: string; edit: { path: string; content: string } }
  | { workspaceId: string; edits: Array<{ path: string; content: string }> } {
  const single = safeExactRecord(value, ['workspaceId', 'edit']);
  const several = single ? null : safeExactRecord(value, ['workspaceId', 'edits']);
  const request = single ?? several;
  if (!request) return false;
  const workspaceId = ownValue(request, 'workspaceId');
  if (typeof workspaceId !== 'string' || !WORKSPACE_ID.test(workspaceId)) return false;
  if (single) {
    const edit = safeCandidateEdit(ownValue(single, 'edit'));
    return edit !== null && edit.path !== 'zplc.json';
  }
  const items = safeDenseArray(ownValue(several!, 'edits'), CANDIDATE_CHANGE_CAP);
  if (!items || items.length < 1) return false;
  const edits = items.map(safeCandidateEdit);
  if (edits.some((edit) => edit === null)) return false;
  return new Set(edits.map((edit) => candidateKey(edit!.path))).size === edits.length;
}

const AI_DIAGNOSTIC_KEYS = ['code', 'message', 'path', 'line', 'column', 'element'] as const;
const AI_ELEMENT = /^(?:rung|block|step|transition):[A-Za-z0-9_.-]{1,64}$/;
const AI_SIGNAL = /^[A-Za-z_][A-Za-z0-9_.:]{0,127}$/;
const AI_FACT = /^fact:[A-Za-z0-9_.]{1,64}$/;
const AI_LESSON_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const AI_STAGE = /^[a-z][a-z0-9-]{0,63}$/;

/** A record with exactly the required keys and at most the optional ones. */
function safeKeyedRecord(value: unknown, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> | null {
  const record = safeRecord(value);
  try {
    if (!record) return null;
    const names = Object.getOwnPropertyNames(record);
    return names.every((name) => required.includes(name) || optional.includes(name)) && required.every((key) => names.includes(key))
      ? record
      : null;
  } catch {
    return null;
  }
}

function safeAiDiagnostic(value: unknown): boolean {
  const diagnostic = safeKeyedRecord(value, ['code'], AI_DIAGNOSTIC_KEYS);
  if (!diagnostic || typeof ownValue(diagnostic, 'code') !== 'string' || !DIAGNOSTIC_CODE.test(ownValue(diagnostic, 'code') as string))
    return false;
  const message = ownValue(diagnostic, 'message');
  const path = ownValue(diagnostic, 'path');
  const line = ownValue(diagnostic, 'line');
  const column = ownValue(diagnostic, 'column');
  const element = ownValue(diagnostic, 'element');
  return (
    (message === undefined || (typeof message === 'string' && message.length <= 256)) &&
    (path === undefined || Boolean(safeEvidencePath(path))) &&
    (line === undefined || Boolean(safeEvidenceLocation(line))) &&
    (column === undefined || Boolean(safeEvidenceLocation(column))) &&
    (element === undefined || (typeof element === 'string' && AI_ELEMENT.test(element)))
  );
}

function isCheckValue(value: unknown): boolean {
  return (
    typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && value.length <= 64)
  );
}

/** At most 4 scenarios of at most 8 failed assertions with at most 8 checks each (the caps of `src/ai/projectContext.ts`). */
function safeAiFailedScenarios(value: unknown): boolean {
  const scenarios = safeDenseArray(value, 4);
  return Boolean(
    scenarios?.every((scenario) => {
      const record = safeExactRecord(scenario, ['id', 'assertions']);
      const id = record && ownValue(record, 'id');
      const assertions = record && safeDenseArray(ownValue(record, 'assertions'), 8);
      return (
        typeof id === 'string' &&
        SCENARIO_ID.test(id) &&
        Boolean(
          assertions?.every((item) => {
            const assertion = safeExactRecord(item, ['index', 'kind', 'atMs', 'checks']);
            if (!assertion) return false;
            const index = ownValue(assertion, 'index');
            const kind = ownValue(assertion, 'kind');
            const atMs = ownValue(assertion, 'atMs');
            const checks = safeDenseArray(ownValue(assertion, 'checks'), 8);
            return (
              Number.isSafeInteger(index) &&
              (index as number) >= 0 &&
              (index as number) < 10_000 &&
              typeof kind === 'string' &&
              /^[a-zA-Z]{1,32}$/.test(kind) &&
              Number.isSafeInteger(atMs) &&
              (atMs as number) >= 0 &&
              (atMs as number) <= 86_400_000 &&
              Boolean(
                checks?.every((entry) => {
                  const check = safeExactRecord(entry, ['signal', 'expected', 'observed']);
                  const signal = check && ownValue(check, 'signal');
                  return (
                    typeof signal === 'string' &&
                    AI_SIGNAL.test(signal) &&
                    isCheckValue(ownValue(check!, 'expected')) &&
                    isCheckValue(ownValue(check!, 'observed'))
                  );
                }),
              )
            );
          }),
        )
      );
    }),
  );
}

function safeAiFacts(value: unknown): boolean {
  const facts = safeRecord(value);
  if (!facts) return false;
  const names = Object.getOwnPropertyNames(facts);
  return (
    names.length <= 32 &&
    names.every((name) => {
      const fact = ownValue(facts, name);
      return (
        AI_FACT.test(name) && (typeof fact === 'boolean' || (typeof fact === 'number' && Number.isFinite(fact) && Math.abs(fact) <= 1e12))
      );
    })
  );
}

/** Lines of the open program, or one element of its diagram; the text is bounded and scanned for secrets by the provider. */
function safeAiSelection(value: unknown): boolean {
  const range = safeExactRecord(value, ['startLine', 'endLine', 'text']);
  if (range) {
    const start = safeEvidenceLocation(ownValue(range, 'startLine'));
    const end = safeEvidenceLocation(ownValue(range, 'endLine'));
    const text = ownValue(range, 'text');
    return start !== undefined && end !== undefined && end >= start && typeof text === 'string' && Buffer.byteLength(text) <= 4 * 1024;
  }
  const element = safeExactRecord(value, ['element']);
  const name = element && ownValue(element, 'element');
  return typeof name === 'string' && AI_ELEMENT.test(name);
}

function safeAiLessonContext(value: unknown): boolean {
  const lesson = safeKeyedRecord(value, ['lessonId'], ['stage']);
  const id = lesson && ownValue(lesson, 'lessonId');
  const stage = lesson && ownValue(lesson, 'stage');
  return typeof id === 'string' && AI_LESSON_ID.test(id) && (stage === undefined || (typeof stage === 'string' && AI_STAGE.test(stage)));
}

/** The earlier exchanges of one conversation (AI-18): at most three, each a user or assistant text of at most 2 KiB. */
function safeAiHistory(value: unknown): boolean {
  const turns = safeDenseArray(value, 6);
  return Boolean(
    turns?.every((entry) => {
      const turn = safeExactRecord(entry, ['role', 'text']);
      const role = turn && ownValue(turn, 'role');
      const text = turn && ownValue(turn, 'text');
      return (role === 'user' || role === 'assistant') && typeof text === 'string' && text.length > 0 && Buffer.byteLength(text) <= 2048;
    }),
  );
}

function safeAiTrace(value: unknown): boolean {
  const trace = safeExactRecord(value, ['atMs', 'signal', 'value']);
  if (!trace) return false;
  const atMs = ownValue(trace, 'atMs');
  const signal = ownValue(trace, 'signal');
  const signalValue = ownValue(trace, 'value');
  return (
    typeof atMs === 'number' &&
    Number.isSafeInteger(atMs) &&
    atMs >= 0 &&
    atMs <= 86_400_000 &&
    typeof signal === 'string' &&
    /^[A-Za-z_][A-Za-z0-9_.]{0,127}$/.test(signal) &&
    (typeof signalValue === 'boolean' || (typeof signalValue === 'number' && Number.isFinite(signalValue) && Math.abs(signalValue) <= 1e12))
  );
}

/** Rejects every renderer-controlled provider, source, filesystem, and physical-control field. */
export function isAllowedAiProviderRequest(value: unknown): value is {
  workspaceId: string;
  mode: 'ask' | 'plan' | 'edit' | 'debug';
  prompt: string;
  preparedFor: string;
  activeFile?: { fileId: string; path: string };
  diagnostics?: Array<{ code: string; message?: string; path?: string; line?: number; column?: number; element?: string }>;
  trace?: Array<{ atMs: number; signal: string; value: boolean | number }>;
  failedScenarios?: unknown[];
  facts?: Record<string, boolean | number>;
  selection?: { startLine: number; endLine: number; text: string } | { element: string };
  lessonContext?: { lessonId: string; stage?: string };
  locale?: 'en' | 'es';
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
} {
  const request = safeRecord(value);
  if (!request) return false;
  const keys = Object.getOwnPropertyNames(request);
  const allowedKeys = [
    'workspaceId',
    'mode',
    'prompt',
    'preparedFor',
    'activeFile',
    'diagnostics',
    'trace',
    'failedScenarios',
    'facts',
    'selection',
    'lessonContext',
    'locale',
    'history',
  ];
  if (!keys.every((key) => allowedKeys.includes(key))) return false;
  const workspaceId = ownValue(request, 'workspaceId');
  const mode = ownValue(request, 'mode');
  const prompt = ownValue(request, 'prompt');
  if (
    typeof workspaceId !== 'string' ||
    !WORKSPACE_ID.test(workspaceId) ||
    typeof mode !== 'string' ||
    !AI_MODE.has(mode) ||
    typeof prompt !== 'string' ||
    prompt.length === 0 ||
    Buffer.byteLength(prompt) > 4 * 1024
  )
    return false;
  // it names no destination: the provider refuses the request when the address it has stored is another one (AI-18)
  if (!isAiProviderAddress(ownValue(request, 'preparedFor'))) return false;
  const activeFile = ownValue(request, 'activeFile');
  const diagnostics = ownValue(request, 'diagnostics');
  const trace = ownValue(request, 'trace');
  // the open program, in any of the five languages, may come with a request in every mode; edit mode needs it
  if (activeFile !== undefined || mode === 'edit') {
    const file = safeExactRecord(activeFile, ['fileId', 'path']);
    const path = file && ownValue(file, 'path');
    const fileId = file && ownValue(file, 'fileId');
    if (!file || !isCandidateSourcePath(path) || fileId !== `file:${path}`) return false;
  }
  const allowedDiagnostics = diagnostics === undefined ? [] : safeDenseArray(diagnostics, 32);
  const allowedTrace = trace === undefined ? [] : safeDenseArray(trace, 32);
  if (!allowedDiagnostics || !allowedTrace || !allowedDiagnostics.every(safeAiDiagnostic) || !allowedTrace.every(safeAiTrace)) return false;
  // the context of the project (AIX-001) goes with a request in every mode; a trace only with a debug request
  const failedScenarios = ownValue(request, 'failedScenarios');
  const facts = ownValue(request, 'facts');
  const selection = ownValue(request, 'selection');
  const lessonContext = ownValue(request, 'lessonContext');
  const locale = ownValue(request, 'locale');
  const history = ownValue(request, 'history');
  if (
    (history !== undefined && !safeAiHistory(history)) ||
    (failedScenarios !== undefined && !safeAiFailedScenarios(failedScenarios)) ||
    (facts !== undefined && !safeAiFacts(facts)) ||
    (selection !== undefined && !safeAiSelection(selection)) ||
    (lessonContext !== undefined && !safeAiLessonContext(lessonContext)) ||
    (locale !== undefined && locale !== 'en' && locale !== 'es')
  )
    return false;
  return mode === 'debug' || trace === undefined;
}

export function isAllowedAiProviderConfig(value: unknown): value is { enabled: boolean; endpoint: string; model: string } {
  const config = safeExactRecord(value, ['enabled', 'endpoint', 'model']);
  return Boolean(
    config &&
    typeof ownValue(config, 'enabled') === 'boolean' &&
    // only a hosted https endpoint or exactly the loopback hosts of src/ai/providerEndpoint.ts
    canonicalAiEndpoint(ownValue(config, 'endpoint')) !== null &&
    typeof ownValue(config, 'model') === 'string',
  );
}

/** An address as the main process gives it to a window (`canonicalAiEndpoint`), sent back to be compared with the stored one. */
export const isAiProviderAddress = (value: unknown): value is string => typeof value === 'string' && canonicalAiEndpoint(value) === value;

export function isAllowedAiProviderKey(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    Buffer.byteLength(value) <= 16 * 1024 &&
    !/\s/.test(value) &&
    !Array.from(value).some((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code < 0x20 || code === 0x7f;
    })
  );
}

function safeSha256(value: unknown): string | undefined {
  return typeof value === 'string' && value.length === 64 && SHA256.test(value) ? value : undefined;
}

function safeByteLength(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= CANDIDATE_CONTENT_MAX_LENGTH
    ? value
    : undefined;
}

function safeArtifactByteLength(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 64 * 1024 * 1024 ? value : undefined;
}

function safeEvidencePath(value: unknown): string | undefined {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > 512 ||
    value.includes('\0') ||
    value.startsWith('/') ||
    value.startsWith('\\') ||
    /^[a-zA-Z]:/.test(value)
  )
    return undefined;
  return value.split(/[\\/]/).some((part) => part === '..') ? undefined : value;
}

function safeEvidenceLocation(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 1_000_000 ? value : undefined;
}

function safeExecutionTimestamp(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value ? value : undefined;
}

/** Projects metadata only. This intentionally excludes roots, request payloads, logs, values, and source text. */
export function sanitizeToolExecution(value: unknown): {
  schemaVersion: 1;
  jobId: string;
  actor: string;
  permission: string;
  operation: string;
  outcome: 'passed' | 'failed' | 'cancelled';
  startedAt: string;
  finishedAt: string;
} | null {
  const execution = safeExactRecord(value, [
    'schemaVersion',
    'jobId',
    'actor',
    'permission',
    'operation',
    'outcome',
    'startedAt',
    'finishedAt',
  ]);
  if (!execution || ownValue(execution, 'schemaVersion') !== 1) return null;
  const jobId = ownValue(execution, 'jobId');
  const actor = ownValue(execution, 'actor');
  const permission = ownValue(execution, 'permission');
  const operation = ownValue(execution, 'operation');
  const outcome = ownValue(execution, 'outcome');
  const startedAt = safeExecutionTimestamp(ownValue(execution, 'startedAt'));
  const finishedAt = safeExecutionTimestamp(ownValue(execution, 'finishedAt'));
  if (
    typeof jobId !== 'string' ||
    !EXECUTION_JOB_ID.test(jobId) ||
    typeof actor !== 'string' ||
    !EXECUTION_ACTORS.has(actor) ||
    typeof operation !== 'string' ||
    !Object.hasOwn(EXECUTION_PERMISSION_BY_OPERATION, operation) ||
    typeof permission !== 'string' ||
    permission !== EXECUTION_PERMISSION_BY_OPERATION[operation as keyof typeof EXECUTION_PERMISSION_BY_OPERATION] ||
    (outcome !== 'passed' && outcome !== 'failed' && outcome !== 'cancelled') ||
    !startedAt ||
    !finishedAt ||
    Date.parse(finishedAt) < Date.parse(startedAt)
  )
    return null;
  return { schemaVersion: 1, jobId, actor, permission, operation, outcome, startedAt, finishedAt };
}

function safeCandidateDiagnostic(value: unknown): { code: string } | null {
  const diagnostic = safeRecord(value);
  const code = diagnostic && ownValue(diagnostic, 'code');
  return typeof code === 'string' && DIAGNOSTIC_CODE.test(code) ? { code } : null;
}

type SafeEvidenceDiagnostic = { code: string; message?: string; path?: string; line?: number; column?: number };
/** The words of a diagnostic pass only for an error of the compiler, whose message is about the proposed program (R4-33). */
function safeEvidenceDiagnostic(value: unknown): SafeEvidenceDiagnostic | null {
  const diagnostic = safeRecord(value);
  if (!diagnostic) return null;
  const code = ownValue(diagnostic, 'code');
  if (typeof code !== 'string' || !DIAGNOSTIC_CODE.test(code)) return null;
  const path = ownValue(diagnostic, 'path');
  const line = ownValue(diagnostic, 'line');
  const column = ownValue(diagnostic, 'column');
  const message = ERROR_CODE_MIRROR.includes(code) ? safeMessage(ownValue(diagnostic, 'message')) : undefined;
  return {
    code,
    ...(message ? { message } : {}),
    ...(safeEvidencePath(path) ? { path: safeEvidencePath(path) } : {}),
    ...(safeEvidenceLocation(line) ? { line: safeEvidenceLocation(line) } : {}),
    ...(safeEvidenceLocation(column) ? { column: safeEvidenceLocation(column) } : {}),
  };
}

function safeEvidence(value: unknown): {
  schemaVersion: 1;
  operation: 'test';
  outcome: 'passed' | 'failed';
  diagnostics: SafeEvidenceDiagnostic[];
  artifacts: Array<{ kind: 'zplc' | 'trace'; sha256: string; byteLength: number }>;
} | null {
  const evidence = safeRecord(value);
  if (!evidence || ownValue(evidence, 'schemaVersion') !== 1 || ownValue(evidence, 'operation') !== 'test') return null;
  const outcome = ownValue(evidence, 'outcome');
  const diagnostics = safeDenseArray(ownValue(evidence, 'diagnostics'), 128);
  const artifacts = safeDenseArray(ownValue(evidence, 'artifacts'), 2);
  if ((outcome !== 'passed' && outcome !== 'failed') || !diagnostics || !artifacts) return null;
  // a program that does not compile leaves no artifact, and one that stops before its trace leaves one; a pass has both
  if (outcome === 'passed' && artifacts.length !== 2) return null;
  const projectedDiagnostics = diagnostics.map(safeEvidenceDiagnostic);
  if (projectedDiagnostics.some((diagnostic) => diagnostic === null)) return null;
  const projectedArtifacts = artifacts.map((item) => {
    const artifact = safeRecord(item);
    const kind = artifact && ownValue(artifact, 'kind');
    const sha256 = artifact && safeSha256(ownValue(artifact, 'sha256'));
    const byteLength = artifact && safeArtifactByteLength(ownValue(artifact, 'byteLength'));
    return (kind === 'zplc' || kind === 'trace') && sha256 && byteLength !== undefined ? { kind, sha256, byteLength } : null;
  });
  if (
    projectedArtifacts.some((artifact) => artifact === null) ||
    new Set(projectedArtifacts.map((artifact) => artifact!.kind)).size !== artifacts.length
  )
    return null;
  return {
    schemaVersion: 1,
    operation: 'test',
    outcome,
    diagnostics: projectedDiagnostics as SafeEvidenceDiagnostic[],
    artifacts: projectedArtifacts as Array<{ kind: 'zplc' | 'trace'; sha256: string; byteLength: number }>,
  };
}

/** A value a scenario expects or observed: a boolean, a number, or a range with one bound or two. */
function safeCheckValue(value: unknown): boolean | number | { min?: number; max?: number } | undefined {
  if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;
  const range = safeKeyedRecord(value, [], ['min', 'max']);
  if (!range) return undefined;
  const bounds = Object.getOwnPropertyNames(range).map((name) => [name, ownValue(range, name)] as const);
  return bounds.length > 0 && bounds.every(([, bound]) => typeof bound === 'number' && Number.isFinite(bound))
    ? (Object.fromEntries(bounds) as { min?: number; max?: number })
    : undefined;
}

/** What failed in the scenarios of a review: at most 8 expectations, each with what was expected and observed, no sample (R4-33). */
function safeReviewFailures(preview: unknown): unknown[] {
  const scenarios = safeDenseArray(ownValue(safeRecord(preview) ?? {}, 'scenarios'), 64) ?? [];
  return scenarios
    .flatMap((value) => {
      const scenario = safeRecord(value);
      const id = scenario && ownValue(scenario, 'id');
      const path = scenario && safeEvidencePath(ownValue(scenario, 'path'));
      if (!scenario || typeof id !== 'string' || !SCENARIO_ID.test(id) || !path) return [];
      return (safeDenseArray(ownValue(scenario, 'assertions'), 4096) ?? []).flatMap((item) => {
        const assertion = safeRecord(item);
        const kind = assertion && ownValue(assertion, 'kind');
        const index = assertion && ownValue(assertion, 'index');
        const atMs = assertion && ownValue(assertion, 'atMs');
        if (!assertion || ownValue(assertion, 'passed') !== false || typeof kind !== 'string' || !/^[A-Z]{1,32}$/.test(kind)) return [];
        if (!Number.isSafeInteger(index) || (index as number) < 0) return [];
        const checks = (safeDenseArray(ownValue(assertion, 'checks'), 8) ?? []).flatMap((entry) => {
          const check = safeRecord(entry);
          const signal = check && ownValue(check, 'signal');
          const expected = check ? safeCheckValue(ownValue(check, 'expected')) : undefined;
          const observed = check ? safeCheckValue(ownValue(check, 'observed')) : undefined;
          return typeof signal === 'string' && /^[A-Za-z_][A-Za-z0-9_.:-]{0,127}$/.test(signal) && expected !== undefined
            ? [{ signal, expected, ...(observed === undefined || typeof observed === 'object' ? {} : { observed }) }]
            : [];
        });
        const time = Number.isSafeInteger(atMs) && (atMs as number) >= 0 && (atMs as number) <= 3_600_000 ? { atMs } : {};
        return checks.length > 0 ? [{ id, path, kind, index, ...time, checks }] : [];
      });
    })
    .slice(0, 8);
}

type SafeCandidateChange = {
  path: string;
  kind: 'modify' | 'create';
  before?: { sha256: string; byteLength: number };
  after: { sha256: string; byteLength: number };
};

function safeCandidateChange(value: unknown): SafeCandidateChange | null {
  const record = safeRecord(value);
  const kind = record && ownValue(record, 'kind');
  const change =
    kind === 'modify'
      ? safeExactRecord(value, ['path', 'kind', 'before', 'after'])
      : kind === 'create'
        ? safeExactRecord(value, ['path', 'kind', 'after'])
        : null;
  if (!change) return null;
  const path = ownValue(change, 'path');
  const after = safeExactRecord(ownValue(change, 'after'), ['sha256', 'byteLength']);
  const afterSha = after && safeSha256(ownValue(after, 'sha256'));
  const afterByteLength = after ? safeByteLength(ownValue(after, 'byteLength')) : undefined;
  if (!isCandidateChangePath(path) || !afterSha || afterByteLength === undefined) return null;
  if (kind === 'create') return { path, kind, after: { sha256: afterSha, byteLength: afterByteLength } };
  const before = safeExactRecord(ownValue(change, 'before'), ['sha256', 'byteLength']);
  const beforeSha = before && safeSha256(ownValue(before, 'sha256'));
  const beforeByteLength = before ? safeByteLength(ownValue(before, 'byteLength')) : undefined;
  if (!beforeSha || beforeByteLength === undefined) return null;
  return {
    path,
    kind: 'modify',
    before: { sha256: beforeSha, byteLength: beforeByteLength },
    after: { sha256: afterSha, byteLength: afterByteLength },
  };
}

/**
 * Removes private candidate-workspace data and derives acceptance solely from verified host evidence. `requested` is the one
 * path of a single edit (which only modifies) or the paths of a change set, whose review must name exactly those files.
 */
export function sanitizeCandidateChangeSetReview(value: unknown, requested: string | readonly string[]): unknown | null {
  try {
    const wanted = typeof requested === 'string' ? [requested] : [...requested];
    if (
      wanted.length < 1 ||
      wanted.length > CANDIDATE_CHANGE_CAP ||
      !wanted.every((path) => isCandidateChangePath(path)) ||
      new Set(wanted).size !== wanted.length
    )
      return null;
    const result = safeRecord(value);
    if (!result || ownValue(result, 'schemaVersion') !== 1 || ownValue(result, 'evidenceScope') !== EVIDENCE_SCOPE) return null;
    const evidence = safeEvidence(ownValue(result, 'evidence'));
    const diagnosticsValue = ownValue(result, 'diagnostics');
    const diagnosticItems = diagnosticsValue === undefined ? undefined : safeDenseArray(diagnosticsValue, 32);
    if (diagnosticsValue !== undefined && !diagnosticItems) return null;
    const diagnostics = diagnosticItems?.map(safeCandidateDiagnostic);
    if (diagnostics?.some((diagnostic) => diagnostic === null)) return null;
    const changeSet = safeRecord(ownValue(result, 'changeSet'));
    const changes = changeSet && safeDenseArray(ownValue(changeSet, 'changes'), CANDIDATE_CHANGE_CAP);
    const projected = changes?.map(safeCandidateChange);
    const changeSetSha = changeSet && safeSha256(ownValue(changeSet, 'sha256'));
    const candidate =
      projected &&
      changeSetSha &&
      projected.length === wanted.length &&
      projected.every((change) => change !== null) &&
      new Set(projected.map((change) => change!.path)).size === wanted.length &&
      wanted.every((path) => projected.some((change) => change!.path === path)) &&
      (typeof requested !== 'string' || projected[0]!.kind === 'modify')
        ? { sha256: changeSetSha, changes: projected as SafeCandidateChange[] }
        : undefined;
    const identity = safeExactRecord(ownValue(result, 'savedTestInputIdentity'), ['schemaVersion', 'sha256', 'fileCount']);
    const savedTestInputIdentity =
      identity &&
      ownValue(identity, 'schemaVersion') === 1 &&
      safeSha256(ownValue(identity, 'sha256')) &&
      typeof ownValue(identity, 'fileCount') === 'number' &&
      Number.isSafeInteger(ownValue(identity, 'fileCount')) &&
      (ownValue(identity, 'fileCount') as number) >= 1 &&
      (ownValue(identity, 'fileCount') as number) <= 4096
        ? {
            schemaVersion: 1 as const,
            sha256: ownValue(identity, 'sha256') as string,
            fileCount: ownValue(identity, 'fileCount') as number,
          }
        : undefined;
    const accepted =
      ownValue(result, 'accepted') === true &&
      evidence?.outcome === 'passed' &&
      candidate !== undefined &&
      savedTestInputIdentity !== undefined;
    if (ownValue(result, 'accepted') === true && !accepted) return null;
    const failures = evidence?.outcome === 'failed' ? safeReviewFailures(ownValue(result, 'preview')) : [];
    return {
      schemaVersion: 1,
      accepted,
      evidenceScope: EVIDENCE_SCOPE,
      ...(candidate ? { changeSet: candidate } : {}),
      ...(diagnostics ? { diagnostics } : {}),
      ...(evidence ? { evidence } : {}),
      ...(failures.length > 0 ? { failures } : {}),
      ...(savedTestInputIdentity ? { savedTestInputIdentity } : {}),
    };
  } catch {
    return null;
  }
}

type SafetyPair = { outputs: [string, string] };

function safeSafetyPair(value: unknown): SafetyPair | null {
  const pair = safeExactRecord(value, ['outputs']);
  const outputs = pair && safeDenseArray(ownValue(pair, 'outputs'), 2);
  if (
    !outputs ||
    outputs.length !== 2 ||
    !outputs.every((output) => typeof output === 'string' && output.length <= 128 && SAFETY_SIGNAL.test(output))
  )
    return null;
  if (outputs[0] === outputs[1]) return null;
  return { outputs: [outputs[0] as string, outputs[1] as string] };
}

function safetyPairKey(pair: SafetyPair): string {
  return [...pair.outputs].sort().join('\0');
}

function safeSafetyPairs(value: unknown): SafetyPair[] | null {
  const values = safeDenseArray(value, 64);
  if (!values) return null;
  const pairs = values.map(safeSafetyPair);
  if (pairs.some((pair) => pair === null)) return null;
  const keys = pairs.map((pair) => safetyPairKey(pair!));
  return new Set(keys).size === keys.length ? (pairs as SafetyPair[]) : null;
}

function safeSafetyDiagnostic(value: unknown): { code: string; path?: string; line?: number; column?: number } | null {
  const diagnostic = safeRecord(value);
  if (!diagnostic) return null;
  const keys = Object.getOwnPropertyNames(diagnostic);
  if (!keys.every((key) => ['code', 'path', 'line', 'column', 'message', 'phase'].includes(key))) return null;
  const code = ownValue(diagnostic, 'code');
  const rawPath = ownValue(diagnostic, 'path');
  const rawLine = ownValue(diagnostic, 'line');
  const rawColumn = ownValue(diagnostic, 'column');
  const path = safeEvidencePath(rawPath);
  const line = safeEvidenceLocation(rawLine);
  const column = safeEvidenceLocation(rawColumn);
  const message = ownValue(diagnostic, 'message');
  const phase = ownValue(diagnostic, 'phase');
  if (
    typeof code !== 'string' ||
    !SAFETY_DIAGNOSTIC_CODES.has(code) ||
    (rawPath !== undefined && !path) ||
    (rawLine !== undefined && !line) ||
    (rawColumn !== undefined && !column) ||
    (message !== undefined && (typeof message !== 'string' || message.length > 512)) ||
    (phase !== undefined && (typeof phase !== 'string' || phase.length > 64))
  )
    return null;
  return { code, ...(path ? { path } : {}), ...(line ? { line } : {}), ...(column ? { column } : {}) };
}

/** Projects the bounded logical interlock report; it deliberately carries no runtime or physical evidence. */
export function sanitizeWorkspaceSafetyCheck(value: unknown): unknown | null {
  try {
    const result = safeRecord(value);
    if (
      !result ||
      !Object.hasOwn(result, 'ok') ||
      !Object.hasOwn(result, 'evidence') ||
      Object.getOwnPropertyNames(result).length < 2 ||
      Object.getOwnPropertyNames(result).length > 4 ||
      typeof ownValue(result, 'ok') !== 'boolean'
    )
      return null;
    const ok = ownValue(result, 'ok') as boolean;
    const summaryValue = ownValue(result, 'summary');
    const hasSummary = summaryValue !== undefined;
    if (!hasSummary && ok) return null;
    const executionValue = ownValue(result, 'execution');
    const execution = executionValue === undefined ? undefined : sanitizeToolExecution(executionValue);
    if (executionValue !== undefined && !execution) return null;
    if (hasSummary && !safeExactRecord(result, execution ? ['ok', 'summary', 'evidence', 'execution'] : ['ok', 'summary', 'evidence']))
      return null;
    if (!hasSummary && !safeExactRecord(result, execution ? ['ok', 'evidence', 'execution'] : ['ok', 'evidence'])) return null;
    const evidence = safeExactRecord(ownValue(result, 'evidence'), ['schemaVersion', 'operation', 'outcome', 'diagnostics', 'artifacts']);
    const diagnostics = evidence && safeDenseArray(ownValue(evidence, 'diagnostics'), 64);
    const artifacts = evidence && safeDenseArray(ownValue(evidence, 'artifacts'), 0);
    const outcome = evidence && ownValue(evidence, 'outcome');
    if (
      !evidence ||
      ownValue(evidence, 'schemaVersion') !== 1 ||
      ownValue(evidence, 'operation') !== 'safety-check' ||
      (outcome !== 'passed' && outcome !== 'failed') ||
      !diagnostics ||
      !artifacts ||
      artifacts.length !== 0
    )
      return null;
    const projectedDiagnostics = diagnostics.map(safeSafetyDiagnostic);
    if (projectedDiagnostics.some((diagnostic) => diagnostic === null)) return null;
    if (!hasSummary)
      return !ok && outcome === 'failed' && projectedDiagnostics.length > 0
        ? {
            ok: false,
            evidence: { schemaVersion: 1, operation: 'safety-check', outcome: 'failed', diagnostics: projectedDiagnostics, artifacts: [] },
            ...(execution ? { execution } : {}),
          }
        : null;
    const summary = safeExactRecord(summaryValue, ['configured', 'declared', 'covered', 'uncovered']);
    const configured = summary && ownValue(summary, 'configured');
    const declared = summary && safeSafetyPairs(ownValue(summary, 'declared'));
    const covered = summary && safeSafetyPairs(ownValue(summary, 'covered'));
    const uncovered = summary && safeSafetyPairs(ownValue(summary, 'uncovered'));
    if (!summary || typeof configured !== 'boolean' || !declared || !covered || !uncovered) return null;
    const declaredKeys = new Set(declared.map(safetyPairKey));
    const coverageKeys = [...covered, ...uncovered].map(safetyPairKey);
    if (
      coverageKeys.length !== declared.length ||
      new Set(coverageKeys).size !== coverageKeys.length ||
      coverageKeys.some((key) => !declaredKeys.has(key))
    )
      return null;
    if ((!configured && (declared.length !== 0 || covered.length !== 0 || uncovered.length !== 0)) || (configured && declared.length === 0))
      return null;
    const uncoveredDiagnostic =
      projectedDiagnostics.length === 1 &&
      projectedDiagnostics[0]?.code === 'SAFETY_INTERLOCK_UNCOVERED' &&
      projectedDiagnostics[0].path === undefined;
    if (ok !== (uncovered.length === 0) || (outcome === 'passed') !== ok || (ok ? projectedDiagnostics.length !== 0 : !uncoveredDiagnostic))
      return null;
    return {
      ok,
      summary: { configured, declared, covered, uncovered },
      evidence: { schemaVersion: 1, operation: 'safety-check', outcome, diagnostics: projectedDiagnostics, artifacts: [] },
      ...(execution ? { execution } : {}),
    };
  } catch {
    return null;
  }
}

export function createContentSecurityPolicy(isDev: boolean, developmentRendererPort = DEFAULT_DEVELOPMENT_RENDERER_PORT): string {
  const sources = [
    "default-src 'self'",
    // 'wasm-unsafe-eval' lets the page compile WebAssembly, which is all the browser runtime needs (IDE-025). It does not
    // allow eval, Function or an inline script, and the module is a file of the application's own bundle.
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-src 'none'",
  ];

  if (isDev) {
    const developmentRendererUrl = trustedDevelopmentRendererUrl(developmentRendererPort);
    const developmentWebSocketUrl = developmentRendererUrl.replace(/^http:/, 'ws:').replace(/\/$/, '');
    sources[1] = "script-src 'self' 'wasm-unsafe-eval' 'unsafe-inline'";
    sources[6] = `connect-src 'self' ${developmentRendererUrl.slice(0, -1)} ${developmentWebSocketUrl}`;
  }

  return sources.join('; ');
}
