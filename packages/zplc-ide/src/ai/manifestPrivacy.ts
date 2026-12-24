/**
 * What of zplc.json an assistant may see and may propose (IDE-030). The Assistant and zplc-mcp read the file through
 * `manifestView`: a list of what may go out, taken from the project schema. Whatever is not on it is left out and named by its
 * path, never by its value. A proposal that holds a credential is refused by `manifestSensitivePaths`.
 */

/** The list of `project/sensitiveConfig.ts`, kept here without its imports so the main process can use it; a test holds the two equal. */
export const AI_SENSITIVE_MANIFEST_PATHS = [
  'network.wifi.password',
  'communication.mqtt.password',
  'communication.mqtt.azureSasKey',
  'communication.mqtt.clientKeyPath',
  'communication.mqtt.awsClaimKeyPath',
] as const;

/**
 * How one value may go out. `flag`: a number or true/false. `name`: an identifier or a path. `text`: what a person wrote.
 * `address`: scheme, host and port alone. `route`: the path of an address, without parameters. `withheld`: never. A list of
 * words: one of them.
 */
type Rule = 'flag' | 'name' | 'text' | 'address' | 'route' | 'withheld' | readonly [string, string, ...string[]];
type Shape = Rule | { readonly each: Shape } | { readonly [key: string]: Shape };

const PIN = {
  name: 'name',
  address: 'name',
  description: 'text',
  pin: 'flag',
  channel: 'flag',
  type: ['BOOL', 'BYTE', 'WORD', 'DWORD', 'INT', 'REAL'],
  safe: 'flag',
} as const;
const ANALOG = { name: 'name', address: 'name', channel: 'flag', bits: 'flag', description: 'text' } as const;
const IPV4 = { dhcp: 'flag', ip: 'address', netmask: 'address', gateway: 'address', dns: 'address' } as const;
const TAG = {
  name: 'name',
  symbol: 'name',
  type: ['BOOL', 'INT', 'UINT', 'REAL'],
  mode: ['publish', 'subscribe', 'modbus'],
  publish: 'flag',
  subscribe: 'flag',
  modbusAddress: 'flag',
  modbusArea: ['coil', 'discrete-input', 'input-register', 'holding-register'],
  description: 'text',
} as const;

/** The list: a test holds its fields equal to the ones of the project type and of the JSON schema. */
export const MAY_GO_OUT = {
  $schema: 'text',
  schemaVersion: 'flag',
  name: 'text',
  version: 'name',
  description: 'text',
  author: 'text',
  target: { board: 'name', cpu: 'name', clock_mhz: 'flag' },
  compiler: {
    optimization: ['none', 'speed', 'size'],
    debug: 'flag',
    warnings: ['none', 'default', 'all'],
    strictTypes: 'flag',
  },
  libraries: { each: 'name' },
  io: { inputs: { each: PIN }, outputs: { each: PIN }, virtual: { each: PIN }, analog: { adc: { each: ANALOG }, dac: { each: ANALOG } } },
  communication: {
    mqtt: {
      enabled: 'flag',
      profile: ['sparkplug-b', 'generic-broker', 'aws-iot-core', 'azure-iot-hub', 'azure-event-grid-mqtt'],
      protocolVersion: ['3.1.1', '5.0'],
      transport: ['tcp', 'tls', 'ws', 'wss'],
      broker: 'address',
      port: 'flag',
      clientId: 'text',
      keepAliveSec: 'flag',
      cleanSession: 'flag',
      sessionExpirySec: 'flag',
      username: 'withheld', // several brokers take an access token as the user name
      password: 'withheld',
      topicNamespace: 'text',
      groupId: 'text',
      publishIntervalMs: 'flag',
      publishQos: 'flag',
      subscribeQos: 'flag',
      publishRetain: 'flag',
      securityLevel: ['none', 'tls-no-verify', 'tls-server-verify', 'tls-mutual'],
      websocketPath: 'route',
      alpnProtocols: 'text',
      caCertPath: 'name',
      clientCertPath: 'name',
      clientKeyPath: 'withheld',
      lwtEnabled: 'flag',
      lwtTopic: 'text',
      lwtPayload: 'withheld', // whatever the program publishes, in a format of its own
      lwtQos: 'flag',
      lwtRetain: 'flag',
      azureSasKey: 'withheld',
      azureSasExpirySec: 'flag',
      azureTwinEnabled: 'flag',
      azureDirectMethodsEnabled: 'flag',
      azureC2dEnabled: 'flag',
      azureDpsEnabled: 'flag',
      azureDpsIdScope: 'text',
      azureDpsRegistrationId: 'text',
      azureDpsEndpoint: 'address',
      azureEventGridTopic: 'text',
      azureEventGridSource: 'text',
      azureEventGridEventType: 'text',
      awsShadowEnabled: 'flag',
      awsJobsEnabled: 'flag',
      awsFleetEnabled: 'flag',
      awsFleetTemplateName: 'text',
      awsClaimCertPath: 'name',
      awsClaimKeyPath: 'withheld',
    },
    modbus: {
      enabled: 'flag',
      unitId: 'flag',
      tcpEnabled: 'flag',
      tcpPort: 'flag',
      rtuEnabled: 'flag',
      rtuBaud: 'flag',
      rtuParity: ['none', 'even', 'odd'],
      pollIntervalMs: 'flag',
      client: {
        rtuClientEnabled: 'flag',
        rtuClientSlaveId: 'flag',
        rtuClientPollMs: 'flag',
        tcpClientEnabled: 'flag',
        tcpClientHost: 'address',
        tcpClientPort: 'flag',
        tcpClientUnitId: 'flag',
        tcpClientPollMs: 'flag',
        tcpClientTimeoutMs: 'flag',
      },
    },
    bindings: { each: TAG },
    tags: { each: TAG },
  },
  network: {
    hostname: 'address',
    wifi: {
      enabled: 'flag',
      ssid: 'text',
      password: 'withheld',
      security: ['open', 'wpa2-psk', 'wpa3-sae'],
      hiddenSsid: 'flag',
      ipv4: IPV4,
    },
    ethernet: { enabled: 'flag', macAddress: 'name', ipv4: IPV4 },
    ntp: { enabled: 'flag', server: 'address' },
  },
  safety: { incompatibleOutputs: { each: { each: 'name' } } },
  tasks: {
    each: {
      name: 'name',
      trigger: ['cyclic', 'event', 'freewheeling'],
      interval_ms: 'flag',
      priority: 'flag',
      programs: { each: 'name' },
      interval: 'flag',
      file: 'name',
      type: 'name',
      watchdog: 'flag',
      watchdog_ms: 'flag',
    },
  },
  build: { outDir: 'name', entryPoints: { each: 'name' }, generateDebugInfo: 'flag' },
} as const satisfies Shape;

// A credential by its name, stricter than the project parser (projectModel.ts, which only looks at the end of the key): the words
// anywhere in the key, and the short ones at its end (wifiPass, and bypass with it). It decides what a proposal may not hold.
const CREDENTIAL_KEY = new RegExp(
  'password|passwd|passphrase|passcode|pwd|secret|token|credential|apikey|accesskey|privatekey|saskey|clientkey|bearer|psk|' +
    '(?:pass|key|auth|pem|sig)$',
);

/** A value that says itself that it is a credential: `password: x`, `sig=x`, an address with a user part, a key block. */
const CREDENTIAL_TEXT = [
  /(?:password|passwd|passphrase|passcode|contrase[nñ]a|secret|token|credentials?|pwd|psk|jwt)["']?\s*[:=]\s*\S/i,
  /(?:api|access|private|account|sas)[_. -]?key["']?\s*[:=]\s*\S/i,
  // these are also ordinary words (`Signature: J. Perez`): with a colon, only a value with a digit in it is a credential
  /(?<![a-z])(?:pass|clave|auth|authorization|sig|signature|sas)["']?\s*(?:=\s*\S|:\s*(?=\S*\d)\S{4})/i,
  /(?:bearer|authorization["']?\s*:\s*basic)\s+\S{8}|SharedAccessSignature|-----\s*BEGIN|eyJ[\w-]{10,}\./i,
  /(?<![A-Za-z0-9])(?:sk-|gh[opsu]_|github_pat_|AKIA|xox[abp]-)[\w-]{8,}/,
  // a user name does not begin with a digit, a time does (`10:30@noon`)
  /:\/\/\S*@|(?<![^\s"'=,;(])[^\s\d:@/][^\s:@/]*:[^\s@]+@\S/,
];
/** Words that say a credential is near, and an address with parameters: a value with one may be harmless, and is still not shown. */
const CREDENTIAL_WORDS = [
  /\S:\S+@\S/,
  /passw|passphrase|passcode|contrase[nñ]a|secret|credential|credencial|token|bearer|(?:api|access|private)[_. -]?key/i,
  /(?<![a-z])(?:pass|pwd?|psk|wpa\d?|clave|login|auth|sas)(?![a-z])/i,
  /key["']?\s*[:=]|(?<![a-z])key\s+\S*\d|(?<![a-z])pin\s*[:=]\s*\S{4}|\?[^\s=]*=/i,
];

/** A run of 20 characters or more that mixes digits and letters as a generated key does, and an identifier does not. */
function looksGenerated(text: string): boolean {
  return (text.match(/[A-Za-z0-9+/=_-]{20,}/g) ?? []).some((run) => {
    if (/[0-9a-f]{32}/i.test(run)) return true;
    // ponytail: counts the changes of kind, so a key of letters alone passes; a real entropy measure if one ever does
    const changes = run.match(/[0-9](?=[A-Za-z])|[A-Za-z](?=[0-9])|[a-z](?=[A-Z])/g)?.length ?? 0;
    return /[0-9].*[0-9]/.test(run) && changes / run.length >= 0.28;
  });
}
const holdsCredential = (text: string): boolean => CREDENTIAL_TEXT.some((pattern) => pattern.test(text));
const looksSecret = (text: string, rule: 'name' | 'text'): boolean =>
  holdsCredential(text) ||
  looksGenerated(text) ||
  ((rule === 'text' || /[\s,;]/.test(text)) && CREDENTIAL_WORDS.some((pattern) => pattern.test(text)));

const HOST = /^(?:([a-z][a-z0-9+.-]{0,9}):\/\/)?(\[[0-9a-f:.]+\]|[a-z0-9._-]{1,253})(:\d{1,5})?$/i;
const SCHEMES = ['mqtt', 'mqtts', 'tcp', 'ssl', 'tls', 'ws', 'wss', 'http', 'https'];

/** Scheme, host and port of an address, or undefined when it has a user part or is not an address. */
function addressOnly(value: string): string | undefined {
  if (value.includes('@')) return undefined;
  const start = value.indexOf('://');
  const end = value.slice(start < 0 ? 0 : start + 3).search(/[/?#;]/);
  const address = end < 0 ? value : value.slice(0, (start < 0 ? 0 : start + 3) + end);
  const [, scheme, host] = HOST.exec(address) ?? [];
  if (!host || looksGenerated(host) || (scheme && !SCHEMES.includes(scheme.toLowerCase()))) return undefined;
  return address;
}
const ROUTE_WORD = /passw|pwd|secret|credential|token|bearer|jwt|(?:^|[_.~-])(?:pass|auth|key|sig|sas)(?:$|[_.~-])|key$/i;
/** The path of an address without its parameters, and up to a part that names a credential: `/mqtt/token/x` is `/mqtt/token`. */
function routeOnly(value: string): string | undefined {
  const route = value.split(/[?#;]/, 1)[0]!;
  if (!/^[\w./~-]*$/.test(route) || looksSecret(route, 'name')) return undefined;
  const parts = route.split('/');
  const named = parts.findIndex((part) => ROUTE_WORD.test(part));
  if (named < 0) return route;
  // a part that is the word alone is shown, one that joins it to something else is not
  return parts.slice(0, /^[a-z]+$/i.test(parts[named]!) ? named + 1 : named).join('/');
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
const filled = (value: unknown): boolean => value !== undefined && value !== null && (typeof value !== 'string' || value.trim().length > 0);
const isRule = (shape: Shape): shape is Rule => typeof shape === 'string' || Array.isArray(shape);
/** The path of a field. A name is written by the file too, so one that is itself like a secret is not repeated. */
export function placeOf(path: string, key: string): string {
  const name = key.length > 64 || holdsCredential(key) || looksGenerated(key) ? '<name not shown>' : key;
  return path ? `${path}.${name}` : name;
}

/** What of a value may go out under a rule: undefined for nothing. */
function permitted(value: unknown, rule: Rule): unknown {
  if (rule === 'flag') return typeof value === 'number' || typeof value === 'boolean' ? value : undefined;
  if (typeof value !== 'string' || rule === 'withheld') return undefined;
  if (typeof rule !== 'string') return rule.includes(value) ? value : undefined;
  if (value === '') return value;
  if (rule === 'address') return addressOnly(value);
  if (rule === 'route') return routeOnly(value);
  return looksSecret(value, rule) ? undefined : value;
}

type Step = string | number;
/** One place that is left out or shortened: how it is called, the way to it in the file, and what is shown of it. */
interface Hidden {
  path: string;
  steps: Step[];
  shown: unknown;
}

/** The copy of the manifest that may go out, and the places it leaves out or shortens; their values are in neither. */
export function manifestView(manifest: unknown): { shown: unknown; omitted: string[] } {
  const { shown, hidden } = viewOf(manifest);
  return { shown, omitted: [...new Set(hidden.map(({ path }) => path))] };
}

function viewOf(manifest: unknown): { shown: unknown; hidden: Hidden[] } {
  const hidden: Hidden[] = [];
  const view = (value: unknown, shape: Shape, path: string, steps: Step[]): unknown => {
    const hide = (at = path, way = steps, shown?: unknown) => void hidden.push({ path: at, steps: way, shown });
    if (value === null) return null;
    if (isRule(shape)) {
      const shown = permitted(value, shape);
      if (shown !== value && (shape !== 'withheld' || filled(value))) hide(path, steps, shown);
      return shown;
    }
    if ('each' in shape && Array.isArray(value)) {
      // an item that is not shown keeps its place, so the ones after it do not take its number
      return value.map((item, index) => view(item, shape.each as Shape, `${path}[${index}]`, [...steps, index]) ?? null);
    }
    if ('each' in shape || !isObject(value)) {
      hide();
      return undefined;
    }
    const copy: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      const place = placeOf(path, key);
      if (!Object.hasOwn(shape, key)) hide(place, [...steps, key]);
      else {
        const shown = view(child, shape[key]!, place, [...steps, key]);
        if (shown !== undefined) copy[key] = shown;
      }
    }
    return copy;
  };
  return { shown: view(manifest, MAY_GO_OUT, '', []), hidden };
}

const same = (left: unknown, right: unknown): boolean => JSON.stringify(left) === JSON.stringify(right);
const nameOf = (item: unknown): unknown => (isObject(item) ? item.name : undefined);

/** Where the item `index` of a list is in the list that comes back: by the name that was shown, or by its place in a list as long. */
function itemAt(shown: unknown[], next: unknown[], index: number): number {
  const name = nameOf(shown[index]);
  if (typeof name === 'string') {
    const [first, second] = next.flatMap((item, at) => (nameOf(item) === name ? [at] : []));
    if (second === undefined) return first ?? -1;
  }
  return next.length === shown.length ? index : -1;
}
/** Writes a key where the saved file has it, between the ones that are there. */
function setInOrder(target: Record<string, unknown>, saved: Record<string, unknown>, key: string): void {
  const order = Object.keys(saved);
  const later = new Set(order.slice(order.indexOf(key) + 1));
  const entries = Object.entries(target).filter(([name]) => name !== key);
  const at = entries.findIndex(([name]) => later.has(name));
  entries.splice(at < 0 ? entries.length : at, 0, [key, saved[key]]);
  for (const name of Object.keys(target)) delete target[name];
  for (const [name, value] of entries) Object.defineProperty(target, name, { value, enumerable: true, configurable: true, writable: true });
}

/** `place` is what `names` allows to go: the same place, or one inside it. */
export const isNamedDrop = (place: string, names: readonly string[]): boolean =>
  names.some((name) => place === name || place.startsWith(`${name}.`) || place.startsWith(`${name}[`));

/**
 * The manifest an assistant sends back, with what it was not shown put back from the saved file (R4-26): it cannot keep a field it
 * does not know of. `kept` is what was put back; `replaced`, the places where it wrote something else over what it was not shown. A place
 * `removed` names stays out. A field of an item that is gone is not put back: the item is missed instead (manifestDrops.ts).
 */
export function restoreHidden(
  saved: unknown,
  sent: unknown,
  removed: readonly string[] = [],
): { value: unknown; kept: string[]; replaced: string[] } {
  const { shown, hidden } = viewOf(saved);
  const value = structuredClone(sent);
  const kept: string[] = [];
  const replaced: string[] = [];
  /** The gaps of each list as it was sent: an item that is not shown was given as null, and one gap is put back for each. */
  const gaps = new Map<unknown[], number[]>();
  for (const { path, steps, shown: part } of hidden) {
    if (isNamedDrop(path, removed)) continue;
    const last = steps.at(-1);
    let from: unknown = saved;
    let seen: unknown = shown;
    let to: unknown = value;
    for (const step of steps.slice(0, -1)) {
      const at = typeof step === 'number' && Array.isArray(to) ? itemAt(seen as unknown[], to, step) : step;
      from = (from as Record<Step, unknown>)[step];
      seen = (seen as Record<Step, unknown>)[step];
      to = (Array.isArray(to) || isObject(to)) && Object.hasOwn(to, at) ? (to as Record<Step, unknown>)[at] : undefined;
    }
    if (typeof last === 'string' && isObject(to) && isObject(from)) {
      const sentThere = Object.hasOwn(to, last) ? to[last] : undefined;
      if (!filled(sentThere) || same(sentThere, part)) {
        setInOrder(to, from, last);
        kept.push(path);
      } else replaced.push(path); // also when it is the saved value: an answer that told the two apart would confirm a guess
    } else if (typeof last === 'number' && Array.isArray(to) && Array.isArray(from) && Array.isArray(seen)) {
      if (!gaps.has(to))
        gaps.set(
          to,
          to.flatMap((item, at) => (item === null ? [at] : [])),
        );
      const open = gaps.get(to)!;
      const missing = seen.flatMap((item, at) => (item === null ? [at] : []));
      const gap = open.length === missing.length ? open[missing.indexOf(last)] : undefined;
      if (gap === undefined) replaced.push(path);
      else {
        to[gap] = from[last];
        kept.push(path);
      }
    }
  }
  return { value, kept, replaced };
}

/** The places that hold a credential, by the name of the field or by what the value says: a proposal with one is refused. */
export function manifestSensitivePaths(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((item, index) => manifestSensitivePaths(item, `${path}[${index}]`));
  if (typeof value === 'string') return holdsCredential(value) ? [path] : [];
  if (!isObject(value)) return [];
  return Object.entries(value).flatMap(([key, child]) => {
    const place = placeOf(path, key);
    const credential =
      CREDENTIAL_KEY.test(key.replace(/[_-]/g, '').toLowerCase()) ||
      (AI_SENSITIVE_MANIFEST_PATHS as readonly string[]).includes(place) ||
      (ADDRESSES.includes(place) && typeof child === 'string' && child.includes('@'));
    return credential && filled(child) ? [place] : manifestSensitivePaths(child, place);
  });
}
/** The fields that hold an address: a user part in one is a credential, also without a password (mqtt://token@host). */
const ADDRESSES = ['communication.mqtt.broker', 'communication.mqtt.azureDpsEndpoint', 'network.ntp.server'];
