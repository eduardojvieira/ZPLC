import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';
import type { ZPLCProjectV2 } from '../types';
import { SENSITIVE_PROJECT_CONFIG_PATHS } from '../project/sensitiveConfig';
import { AI_SENSITIVE_MANIFEST_PATHS, MAY_GO_OUT, manifestSensitivePaths, manifestView } from './manifestPrivacy';

const MARK = 'ZZMARK7';
const MQTT = 'communication.mqtt';
/** `at('a.b', value)` is `{ a: { b: value } }`, so each case names the path it is about. */
const at = (path: string, value: unknown): Record<string, unknown> =>
  path.split('.').reduceRight<unknown>((inner, key) => ({ [key]: inner }), value) as Record<string, unknown>;

/** The project type with, for each value, a rule: a field added to it does not compile here until it is on the list. */
type Listed<T> = T extends readonly (infer Item)[]
  ? { readonly each: Listed<Item> }
  : T extends object
    ? { readonly [Key in keyof Required<T>]: Listed<NonNullable<T[Key]>> }
    : string | readonly string[];
MAY_GO_OUT satisfies Listed<ZPLCProjectV2>;

type Schema = { $ref?: string; type?: string; enum?: unknown[]; properties?: Record<string, Schema>; items?: Schema };
const SCHEMA = JSON.parse(readFileSync(new URL('../../zplc.schema.json', import.meta.url), 'utf8')) as Schema & {
  definitions: Record<string, Schema>;
};
/** One small manifest for each value a field of the schema may take. */
function samplesOf(node: Schema, path = ''): Array<{ path: string; value: unknown }> {
  const schema = node.$ref ? SCHEMA.definitions[node.$ref.split('/').pop()!]! : node;
  if (schema.properties)
    return Object.entries(schema.properties).flatMap(([key, child]) =>
      samplesOf(child, path ? `${path}.${key}` : key).map((sample) => ({ path: sample.path, value: { [key]: sample.value } })),
    );
  if (schema.items) return samplesOf(schema.items, path).map((sample) => ({ path: sample.path, value: [sample.value] }));
  const values = schema.enum ?? [schema.type === 'boolean' ? true : schema.type === 'integer' ? 2 : 'plain'];
  return values.map((value) => ({ path, value }));
}

// Every value is an invented mark. The field is named and the mark is in no part of the answer.
const PEM = `-----BEGIN PRIVATE KEY-----\n${MARK}\n-----END PRIVATE KEY-----`;
const LEAKS: Array<[string, unknown]> = [
  [`${MQTT}.broker`, `mqtt://:${MARK}@h`],
  [`${MQTT}.broker`, `u:${MARK}@h`],
  [`${MQTT}.broker`, `mqtt://u:${MARK}/w@h`],
  [`${MQTT}.broker`, `mqtt://${MARK}@h`],
  [`${MQTT}.broker`, `mqtt://u:p@h/${MARK}`],
  [`${MQTT}.broker`, `mqtt://h/?password=${MARK}`],
  [`${MQTT}.broker`, `mqtt://h;SharedAccessKey=${MARK}`],
  [`${MQTT}.broker`, `h/${MARK}`],
  [`${MQTT}.broker`, `h#${MARK}`],
  [`${MQTT}.broker`, `mqtt://u%3A${MARK}%40h`],
  [`${MQTT}.broker`, `${MARK}://h`],
  [`${MQTT}.broker`, `mqtt:\\\\u:${MARK}@h`],
  [`${MQTT}.broker`, `u ${MARK}`],
  [`${MQTT}.websocketPath`, `/mqtt?token=${MARK}`],
  [`${MQTT}.websocketPath`, `/mqtt?sig=${MARK}`],
  [`${MQTT}.websocketPath`, `/mqtt;sig=${MARK}`],
  [`${MQTT}.azureDpsEndpoint`, `HostName=h;SharedAccessKey=${MARK}`],
  [`${MQTT}.azureDpsEndpoint`, `h.example;SharedAccessKey=${MARK}`],
  [`${MQTT}.username`, `SharedAccessSignature sr=h&sig=${MARK}`],
  [`${MQTT}.username`, MARK],
  [`${MQTT}.lwtPayload`, MARK],
  [`${MQTT}.websocketPath`, `/mqtt/token/${MARK}`],
  [`${MQTT}.websocketPath`, `/key-${MARK}/mqtt`],
  [`${MQTT}.websocketPath`, `/ws/auth/a/${MARK}`],
  [`${MQTT}.caCertPath`, PEM],
  [`${MQTT}.port`, MARK],
  [`${MQTT}.transport`, MARK],
  [MQTT, MARK],
  ['network.ntp.server', `http://u:${MARK}@h`],
  ['network.wifi.passphrase', MARK],
  ['network.wifi.key', MARK],
  ['network.wifi.wpaKey', MARK],
  ['ftp.auth', MARK],
  ['tls', { pem: PEM }],
  ['note', MARK],
  ['constructor', MARK],
  ['toString', MARK],
  ['description', `password: ${MARK}`],
  ['description', `the wifi password is ${MARK}`],
  ['description', `contraseña ${MARK}`],
  ['description', `clave=${MARK}`],
  ['description', `la clave es ${MARK}`],
  ['description', `credenciales ${MARK}`],
  ['description', `login admin/${MARK}`],
  ['description', `key ${MARK}`],
  ['description', `PIN: ${MARK}`],
  ['network.wifi.ssid', `lab pass ${MARK}`],
  ['network.wifi.ssid', `lab/WPA:${MARK}`],
  [`${MQTT}.clientId`, `dev;pwd=${MARK}`],
  [`${MQTT}.caCertPath`, `/ca.pem?sas=${MARK}`],
  [`${MQTT}.broker`, `mqtt://h:${MARK}`],
  [`${MQTT}.broker`, { url: MARK }],
  ['safety.incompatibleOutputs', [['A.B', `pw: ${MARK}`]]],
  ['description', `see https://h/x?a=${MARK}`],
  ['description', `broker u:${MARK}@h`],
  ['author', `Bearer ${MARK}${MARK}`],
  ['tasks', [{ name: `password ${MARK}` }]],
  ['tasks', [{ programs: ['Main.st', `pwd=${MARK}`] }]],
  ['communication.bindings', [{ name: 'Lamp', description: `password: ${MARK}` }]],
];

describe('the manifest an assistant reads or proposes (IDE-030)', () => {
  test('its list of sensitive fields is the project rule, not a copy that can drift', () => {
    expect([...AI_SENSITIVE_MANIFEST_PATHS]).toEqual([...SENSITIVE_PROJECT_CONFIG_PATHS]);
  });

  test('every field of the published schema goes out, with each of its words, except the user name of the broker and its last will', () => {
    const samples = samplesOf(SCHEMA);
    expect(samples.length).toBeGreaterThan(150);
    const cut = samples.filter(({ value }) => JSON.stringify(manifestView(value)) !== JSON.stringify({ shown: value, omitted: [] }));
    expect(cut.map(({ path }) => path)).toEqual([`${MQTT}.username`, `${MQTT}.lwtPayload`]);
  });

  test('the version the assistant reads has no sensitive field, with or without a value, and keeps the rest', () => {
    const manifest = {
      name: 'Plant',
      network: { wifi: { ssid: 'lab', password: 'hunter2' } },
      communication: {
        mqtt: { broker: 'b.example', password: '', azureSasKey: 'k', clientKeyPath: '/k', awsClaimKeyPath: '/c', apiToken: 'x' },
      },
      tasks: [{ name: 'Main', programs: ['Main.st'] }],
    };
    const { shown, omitted } = manifestView(manifest);
    expect(shown).toEqual({
      name: 'Plant',
      network: { wifi: { ssid: 'lab' } },
      communication: { mqtt: { broker: 'b.example' } },
      tasks: manifest.tasks,
    });
    expect(omitted).toEqual([
      'network.wifi.password',
      `${MQTT}.azureSasKey`,
      `${MQTT}.clientKeyPath`,
      `${MQTT}.awsClaimKeyPath`,
      `${MQTT}.apiToken`,
    ]);
    expect(manifest.network.wifi.password).toBe('hunter2');
  });

  test('a credential is named and never shown, whatever the field and however it is written', () => {
    for (const [path, value] of LEAKS) {
      const { shown, omitted } = manifestView({ name: 'Plant', ...at(path, value) });
      const label = `${path} = ${JSON.stringify(value)}`;
      expect(JSON.stringify(shown), label).not.toContain(MARK);
      expect(omitted.length, label).toBe(1);
      expect(omitted[0], label).toStartWith(path.split('.')[0]!);
      expect(omitted[0], label).not.toContain(MARK);
    }
  });

  test('an address goes out as scheme, host and port', () => {
    const shown = (path: string, value: string) => manifestView(at(path, value));
    for (const address of ['b.example', 'b.example:1883', 'mqtts://b.example:8883', '192.168.1.10', '[fe80::1]:1883', 'localhost'])
      expect(shown(`${MQTT}.broker`, address)).toEqual({ shown: at(`${MQTT}.broker`, address), omitted: [] });
    expect(shown(`${MQTT}.broker`, 'wss://b.example:443/mqtt?x=1')).toEqual({
      shown: at(`${MQTT}.broker`, 'wss://b.example:443'),
      omitted: [`${MQTT}.broker`],
    });
    expect(shown(`${MQTT}.websocketPath`, '/mqtt/v5')).toEqual({ shown: at(`${MQTT}.websocketPath`, '/mqtt/v5'), omitted: [] });
  });

  test('a generated key is not shown wherever it is, and an ordinary name is', () => {
    for (const key of ['q7Zp2LxV9tKd4MnR8sWb1YcF', '9f86d081884c7d659a2feaa0c55ad015', 'dGhpczFpczJhM2ZhazRrZXk1Zm9yNnRlc3Q3='])
      expect(manifestView({ name: key, tasks: [{ programs: [key] }] }), key).toEqual({
        shown: { tasks: [{ programs: [null] }] },
        omitted: ['name', 'tasks[0].programs[0]'],
      });
    for (const name of [
      'plant-colour-separation-il starter',
      'src/MainConveyorMotorSpeedSetpoint01.st',
      'BeltToSensorStation12Emergency3Stop.ld',
      'TokenRing.st',
    ])
      expect(manifestView({ tasks: [{ programs: [name] }] }), name).toEqual({ shown: { tasks: [{ programs: [name] }] }, omitted: [] });
    // what a plant says of itself is not taken for a secret
    for (const description of ['Conveyor with a key switch', 'Pin 4 drives the lamp', 'The passage of boxes', 'Authorised operators only'])
      expect(manifestView({ description }), description).toEqual({ shown: { description }, omitted: [] });
    const cloud = at(`${MQTT}.broker`, 'a3k7odshaiipe8-ats.iot.us-east-1.amazonaws.com');
    expect(manifestView(cloud)).toEqual({ shown: cloud, omitted: [] });
  });

  test('a field the schema does not have is named once, whatever is inside it; a name that is like a secret is not repeated', () => {
    expect(manifestView({ custom: { a: 1, b: [2] }, io: { spare: true } })).toEqual({ shown: { io: {} }, omitted: ['custom', 'io.spare'] });
    expect(manifestView({ [`password=${MARK}`]: 1 })).toEqual({ shown: {}, omitted: ['<name not shown>'] });
  });

  test('a proposal that adds or changes a sensitive field is found, an empty one is not', () => {
    expect(manifestSensitivePaths({ network: { wifi: { password: 'x' } } })).toEqual(['network.wifi.password']);
    expect(manifestSensitivePaths({ communication: { mqtt: { clientKeyPath: '/k' } } })).toEqual(['communication.mqtt.clientKeyPath']);
    expect(manifestSensitivePaths({ custom: { apiToken: 'x' } })).toEqual(['custom.apiToken']);
    expect(manifestSensitivePaths({ network: { wifi: { password: '  ' } }, name: 'x' })).toEqual([]);
    expect(manifestSensitivePaths({ name: 'x', tasks: [] })).toEqual([]);
  });

  test('a proposal that holds a credential in another field or in a text is found; a text with such a word is not', () => {
    const cases: Array<[string, string]> = [
      ['network.wifi.passphrase', MARK],
      ['network.wifi.key', MARK],
      ['network.wifi.wpaKey', MARK],
      ['ftp.auth', MARK],
      ['note', PEM],
      [`${MQTT}.broker`, `mqtt://${MARK}@h`],
      [`${MQTT}.broker`, `mqtt://u:${MARK}/w@h`],
      [`${MQTT}.websocketPath`, `/mqtt?sig=${MARK}`],
      ['description', `password: ${MARK}`],
    ];
    for (const [path, value] of cases) expect(manifestSensitivePaths(at(path, value)), path).toEqual([path]);
    for (const text of ['Reset the password at the panel', 'Counts one token per pallet', 'https://zplc.example/docs?page=2'])
      expect(manifestSensitivePaths({ description: text }), text).toEqual([]);
  });

  test('a key that holds a credential word anywhere, in any case, is a credential; an innocent key is not', () => {
    for (const key of [
      'password2',
      'wifiPass',
      'WIFI_PASS',
      'userPwd',
      'db-passwd',
      'mySecretValue',
      'authToken2',
      'credentialsFile',
      'api_key',
      'apiKeyId',
      'private_key_pem',
      'sas_key',
      'clientKeyPath',
      'bypass',
      'compass',
    ])
      expect(manifestSensitivePaths({ custom: { [key]: 'x' } }), key).toEqual([`custom.${key}`]);
    // bypass and compass end in "pass" and are taken for a credential on purpose: a false positive only refuses a field nobody reads
    for (const key of ['keyboardLayout', 'passive', 'compassion', 'clientId', 'passes', 'interval_ms', 'author'])
      expect(manifestSensitivePaths({ custom: { [key]: 'x' } }), key).toEqual([]);
  });
});
