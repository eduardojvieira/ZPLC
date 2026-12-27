/**
 * ZPLC type definitions
 *
 * Core types for the IEC 61131-3 Web IDE
 */

// The declaration of `window.electronAPI` is in its own module; importing the types brings it into the program.
import type {} from './electronApi';
import { t } from '../i18n';

// =============================================================================
// IEC 61131-3 Language Types
// =============================================================================

export type PLCLanguage = 'ST' | 'IL' | 'LD' | 'FBD' | 'SFC';
/** What a project file can be: a PLC language, or a scenario file (a test, edited as text). */
export type FileLanguage = PLCLanguage | 'SCENARIO';

export interface PLCLanguageInfo {
  id: PLCLanguage;
  name: string;
  fullName: string;
  /**
   * The extension New File gives a file of this language. It is the name family the folder readers list and the
   * bundled examples use: the visual languages are JSON documents, so `.ld.json`, `.fbd.json` and `.sfc.json`.
   */
  extension: string;
  isVisual: boolean;
  description: string;
}

export const PLC_LANGUAGES: Record<PLCLanguage, PLCLanguageInfo> = {
  ST: {
    id: 'ST',
    name: 'ST',
    fullName: 'Structured Text',
    extension: '.st',
    isVisual: false,
    get description() {
      return t('types.lang.ST');
    },
  },
  IL: {
    id: 'IL',
    name: 'IL',
    fullName: 'Instruction List',
    extension: '.il',
    isVisual: false,
    get description() {
      return t('types.lang.IL');
    },
  },
  LD: {
    id: 'LD',
    name: 'LD',
    fullName: 'Ladder Diagram',
    extension: '.ld.json',
    isVisual: true,
    get description() {
      return t('types.lang.LD');
    },
  },
  FBD: {
    id: 'FBD',
    name: 'FBD',
    fullName: 'Function Block Diagram',
    extension: '.fbd.json',
    isVisual: true,
    get description() {
      return t('types.lang.FBD');
    },
  },
  SFC: {
    id: 'SFC',
    name: 'SFC',
    fullName: 'Sequential Function Chart',
    extension: '.sfc.json',
    isVisual: true,
    get description() {
      return t('types.lang.SFC');
    },
  },
};

// =============================================================================
// Project Structure
// =============================================================================

export interface ProjectFile {
  id: string;
  name: string;
  language: FileLanguage;
  content: string;
  isModified: boolean;
  path: string;
  /**
   * What the file holds on disk as far as Studio knows: what it last read or wrote. A string is that content, and `null`
   * means the file is known to be gone. A change made outside Studio is a disk content that differs from this (IDE-004).
   */
  diskContent?: string | null;
}

export interface Project {
  id: string;
  name: string;
  files: ProjectFile[];
  activeFileId: string | null;
  targetDevice: TargetDevice | null;
}

// =============================================================================
// Target Device / Connection
// =============================================================================

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type PLCState = 'stopped' | 'running' | 'paused' | 'error' | 'unknown';

export interface TargetDevice {
  id: string;
  name: string;
  type: 'zephyr' | 'posix' | 'simulator';
  address: string;
  port: number;
}

export interface ConnectionState {
  status: ConnectionStatus;
  device: TargetDevice | null;
  plcState: PLCState;
  lastError: string | null;
  cycleTime: number | null;
  uptime: number | null;
}

// =============================================================================
// Compiler / Build
// =============================================================================

export type CompilerMessageType = 'info' | 'warning' | 'error';

export interface CompilerMessage {
  type: CompilerMessageType;
  message: string;
  /** The stable code of the kind of problem, as the build reported it (`ERROR_CODES` of the compiler; CMP-006). */
  code?: string;
  file?: string;
  line?: number;
  column?: number;
  /** The element of a diagram or IL source the message is about (LNG-003), as the build named it. */
  element?: string;
  timestamp: Date;
}

/** Ephemeral feedback for the project's ST files, from the compiler's front end while typing. Never build evidence. */
export interface STLiveDiagnostic {
  code: 'ST_LEXER' | 'ST_PARSER' | 'ST_SEMANTIC' | 'ST_WARNING' | 'ST_SOURCE_LIMIT' | 'ST_ANALYSIS_UNAVAILABLE';
  type: Extract<CompilerMessageType, 'warning' | 'error'>;
  message: string;
  /** The project-relative file the diagnostic is in; absent for the buffer of the editor alone. */
  file?: string;
  line?: number;
  column?: number;
  /** The position just after the last character, when the front end knows the extent. */
  endLine?: number;
  endColumn?: number;
  /** The stable code of the kind of problem: the one the build reports for the same source (CMP-006). */
  errorCode?: string;
}

/** Identity-fenced result for one active Structured Text buffer. */
export interface STBufferDiagnostics {
  projectSession: number;
  compilerRunId: number;
  fileId: string;
  file: string;
  diagnostics: STLiveDiagnostic[];
}

export interface BuildResult {
  success: boolean;
  messages: CompilerMessage[];
  bytecodeSize: number | null;
  buildTime: number;
}

// =============================================================================
// Console / Output
// =============================================================================

export type ConsoleTab =
  | 'explorer'
  | 'inspector'
  | 'output'
  | 'problems'
  | 'tests'
  | 'lab'
  | 'learn'
  | 'changes'
  | 'agent'
  | 'terminal'
  | 'watch'
  | 'trace'
  | 'interlocks';

export interface ConsoleEntry {
  id: string;
  type: 'info' | 'warning' | 'error' | 'success' | 'command';
  message: string;
  timestamp: Date;
  source?: string;
  /**
   * The call site reports a step the user asked for (MSG-005): shown at the normal level of Output, as are errors, warnings and successes.
   */
  step?: true;
}

// =============================================================================
// Project Configuration (from project.yaml)
// =============================================================================

export type TaskMode = 'cyclic' | 'freewheeling';

// =============================================================================
// IEC 61131-3 POU Types
// =============================================================================

/** Program Organization Unit types per IEC 61131-3 */
export type POUType = 'PRG' | 'FB' | 'FUN' | 'GVL';

export interface POUInfo {
  type: POUType;
  name: string;
  fullName: string;
  extension: string;
  description: string;
}

export const POU_TYPES: Record<POUType, POUInfo> = {
  PRG: {
    type: 'PRG',
    name: 'Program',
    fullName: 'Program',
    extension: '.st',
    get description() {
      return t('types.pou.PRG');
    },
  },
  FB: {
    type: 'FB',
    name: 'Function Block',
    fullName: 'Function Block',
    extension: '.st',
    get description() {
      return t('types.pou.FB');
    },
  },
  FUN: {
    type: 'FUN',
    name: 'Function',
    fullName: 'Function',
    extension: '.st',
    get description() {
      return t('types.pou.FUN');
    },
  },
  GVL: {
    type: 'GVL',
    name: 'Global Variables',
    fullName: 'Global Variable List',
    extension: '.gvl',
    get description() {
      return t('types.pou.GVL');
    },
  },
};

// =============================================================================
// Task Definition (IEC 61131-3 Task Configuration)
// =============================================================================

/** Task trigger type */
export type TaskTrigger = 'cyclic' | 'event' | 'freewheeling';

/** Task definition for zplc.json (v1.4.3+ format) */
export interface TaskDefinition {
  name: string;
  trigger: TaskTrigger;
  interval_ms?: number; // Cycle time in ms (for cyclic tasks)
  priority: number; // 0 = highest, 255 = lowest
  programs: string[]; // List of program names assigned to this task

  // Deprecated fields (for backwards compatibility)
  /** @deprecated Use interval_ms instead */
  interval?: number;
  /** @deprecated Use programs[] instead */
  file?: string;
  /** @deprecated Use trigger instead */
  type?: string;
}

// =============================================================================
// zplc.json - Project Configuration File
// =============================================================================

/** I/O Pin configuration */
export interface IOPinConfig {
  name: string;
  address: string; // e.g., "%I0.0", "%Q0.0", "%IW0", "%QW0"
  description?: string;
  pin?: number; // Physical GPIO pin
  channel?: number; // ADC/DAC channel index (e.g., 0 for ADC0/GP26)
  type?: 'BOOL' | 'INT' | 'REAL';
  /**
   * Digital outputs only (RT-023): the value the output takes whenever the program does not control it (STOP, a
   * pause, a fault, the boot, a deploy in progress). Absent is off, unless the board description says otherwise.
   */
  safe?: boolean;
}

/** Target hardware configuration */
export interface TargetConfig {
  board: string; // e.g., "rpi_pico", "arduino_giga_r1"
  cpu?: string; // e.g., "rp2040", "stm32h747"
  clock_mhz?: number;
}

export interface NetworkIPv4Config {
  dhcp: boolean;
  ip?: string;
  netmask?: string;
  gateway?: string;
  dns?: string;
}

export interface WifiNetworkConfig {
  enabled: boolean;
  ssid?: string;
  password?: string;
  security: 'open' | 'wpa2-psk' | 'wpa3-sae';
  hiddenSsid: boolean;
  ipv4: NetworkIPv4Config;
}

export interface EthernetNetworkConfig {
  enabled: boolean;
  macAddress?: string;
  ipv4: NetworkIPv4Config;
}

export interface NetworkConfig {
  hostname?: string;
  wifi?: WifiNetworkConfig;
  ethernet?: EthernetNetworkConfig;
  ntp?: {
    enabled: boolean;
    server: string;
  };
}

/** Compiler settings */
export interface CompilerConfig {
  optimization?: 'none' | 'speed' | 'size';
  debug?: boolean;
  warnings?: 'none' | 'default' | 'all';
  strictTypes?: boolean;
}

/** I/O configuration */
export interface IOConfig {
  inputs?: IOPinConfig[];
  outputs?: IOPinConfig[];
  /** Image words or bits no pin of the board drives; exempt from the board channel check (IO-003). */
  virtual?: IOPinConfig[];
}

export type CommunicationTagMode = 'publish' | 'subscribe' | 'modbus';

export type ModbusAddressSpace = 'coil' | 'discrete-input' | 'input-register' | 'holding-register';

export type CommunicationTagType = 'BOOL' | 'INT' | 'UINT' | 'REAL';

export interface CommunicationTagConfig {
  name: string;
  symbol: string;
  type: CommunicationTagType;
  mode?: CommunicationTagMode;
  publish?: boolean;
  subscribe?: boolean;
  modbusAddress?: number;
  modbusArea?: ModbusAddressSpace;
  description?: string;
}

export interface MQTTCommunicationConfig {
  enabled: boolean;
  profile: 'sparkplug-b' | 'generic-broker' | 'aws-iot-core' | 'azure-iot-hub' | 'azure-event-grid-mqtt';
  protocolVersion: '3.1.1' | '5.0';
  transport: 'tcp' | 'tls' | 'ws' | 'wss';
  broker: string;
  port: number;
  clientId: string;
  keepAliveSec: number;
  cleanSession: boolean;
  sessionExpirySec: number;
  username?: string;
  password?: string;
  topicNamespace: string;
  /** Sparkplug B group ID — used in topic: spBv1.0/{groupId}/{msgType}/{nodeId} */
  groupId?: string;
  publishIntervalMs: number;
  publishQos: 0 | 1 | 2;
  subscribeQos: 0 | 1 | 2;
  publishRetain: boolean;
  securityLevel: 'none' | 'tls-no-verify' | 'tls-server-verify' | 'tls-mutual';
  websocketPath?: string;
  alpnProtocols?: string;
  caCertPath?: string;
  clientCertPath?: string;
  clientKeyPath?: string;
  lwtEnabled: boolean;
  lwtTopic?: string;
  lwtPayload?: string;
  lwtQos: 0 | 1;
  lwtRetain: boolean;
  /** Azure IoT Hub — base64-encoded SharedAccessKey (primary or secondary key from Azure Portal) */
  azureSasKey?: string;
  /** Azure IoT Hub — SAS token validity window in seconds. Default: 3600 (1 hour). */
  azureSasExpirySec?: number;
  /** Azure IoT Hub — enable Device Twin synchronisation (GET on connect + PATCH reported). Default: false. */
  azureTwinEnabled?: boolean;
  /** Azure IoT Hub — enable Direct Methods (subscribe to $iothub/methods/POST/# and respond). Default: false. */
  azureDirectMethodsEnabled?: boolean;
  azureC2dEnabled?: boolean;
  azureDpsEnabled?: boolean;
  azureDpsIdScope?: string;
  azureDpsRegistrationId?: string;
  azureDpsEndpoint?: string;
  azureEventGridTopic?: string;
  azureEventGridSource?: string;
  azureEventGridEventType?: string;
  /** AWS IoT Core — enable Device Shadow synchronisation (delta subscription + reported publish). Default: false. */
  awsShadowEnabled?: boolean;
  /** AWS IoT Core — enable Jobs (subscribe to $aws/things/{clientId}/jobs/notify). Default: false. */
  awsJobsEnabled?: boolean;
  awsFleetEnabled?: boolean;
  awsFleetTemplateName?: string;
  awsClaimCertPath?: string;
  awsClaimKeyPath?: string;
}

export interface ModbusClientConfig {
  rtuClientEnabled: boolean;
  rtuClientSlaveId: number;
  rtuClientPollMs: number;
  tcpClientEnabled: boolean;
  tcpClientHost: string;
  tcpClientPort: number;
  tcpClientUnitId: number;
  tcpClientPollMs: number;
  tcpClientTimeoutMs: number;
}

export interface ModbusCommunicationConfig {
  enabled: boolean;
  unitId: number;
  tcpEnabled: boolean;
  tcpPort: number;
  rtuEnabled: boolean;
  rtuBaud: number;
  rtuParity: 'none' | 'even' | 'odd';
  pollIntervalMs: number;
  client?: ModbusClientConfig;
}

export interface CommunicationConfig {
  mqtt?: MQTTCommunicationConfig;
  modbus?: ModbusCommunicationConfig;
  bindings?: CommunicationTagConfig[];
  tags?: CommunicationTagConfig[];
}

/**
 * zplc.json - Main project configuration file
 * This is the new standard format replacing project.yaml
 */
export interface ZPLCProjectConfig {
  // Metadata
  name: string;
  version: string;
  description?: string;
  author?: string;

  // Hardware target
  target?: TargetConfig;

  // Compiler settings
  compiler?: CompilerConfig;

  /** Folders of source files compiled with the project in addition to src/. */
  libraries?: string[];

  // I/O Mapping
  io?: IOConfig;

  // Communication configuration
  communication?: CommunicationConfig;

  // Network configuration (board-specific: Wi-Fi or Ethernet)
  network?: NetworkConfig;

  /** Declarative logical interlocks checked against compiled scenario assertions. */
  safety?: {
    incompatibleOutputs: [string, string][];
  };

  // Task configuration (IEC 61131-3 style)
  tasks: TaskDefinition[];

  // Build settings
  build?: {
    outDir?: string; // Output directory (default: "build")
    entryPoints?: string[]; // Override: explicit entry points
    generateDebugInfo?: boolean; // The CLI writes the debug map beside the artifact
  };
}

/** Canonical in-memory project configuration after v1 migration. */
export interface ZPLCProjectV2 extends ZPLCProjectConfig {
  schemaVersion: 2;
}

/** Alias for ZPLCProjectConfig (shorter name for common usage) */
export type ZPLCConfig = ZPLCProjectConfig;

/** Default project configuration (v1.4.3+ format) */
export const DEFAULT_ZPLC_CONFIG: ZPLCProjectV2 = {
  schemaVersion: 2,
  name: 'New Project',
  version: '1.0.0',
  communication: {
    // COM-014: a new project has no broker, and MQTT is off until one is named. The transport is TLS with the
    // broker's certificate verified; plain TCP and an unverified TLS session are choices the person makes.
    mqtt: {
      enabled: false,
      profile: 'sparkplug-b',
      protocolVersion: '5.0',
      transport: 'tls',
      broker: '',
      port: 8883,
      clientId: 'zplc-device',
      keepAliveSec: 60,
      cleanSession: true,
      sessionExpirySec: 0,
      topicNamespace: 'spBv1.0/ZPLC',
      groupId: 'ZPLC',
      publishIntervalMs: 2000,
      publishQos: 0,
      subscribeQos: 0,
      publishRetain: false,
      securityLevel: 'tls-server-verify',
      websocketPath: '/mqtt',
      lwtEnabled: false,
      lwtPayload: 'offline',
      lwtQos: 0,
      lwtRetain: false,
      azureTwinEnabled: false,
      azureDirectMethodsEnabled: false,
      azureC2dEnabled: false,
      azureDpsEnabled: false,
      azureDpsEndpoint: 'global.azure-devices-provisioning.net',
      awsShadowEnabled: false,
      awsJobsEnabled: false,
      awsFleetEnabled: false,
    },
    modbus: {
      enabled: true,
      unitId: 1,
      tcpEnabled: true,
      tcpPort: 502,
      rtuEnabled: false,
      rtuBaud: 19200,
      rtuParity: 'none',
      pollIntervalMs: 100,
      client: {
        rtuClientEnabled: false,
        rtuClientSlaveId: 1,
        rtuClientPollMs: 100,
        tcpClientEnabled: false,
        tcpClientHost: '192.168.1.100',
        tcpClientPort: 502,
        tcpClientUnitId: 1,
        tcpClientPollMs: 100,
        tcpClientTimeoutMs: 500,
      },
    },
    bindings: [],
    tags: [],
  },
  tasks: [
    {
      name: 'MainTask',
      trigger: 'cyclic',
      interval_ms: 10,
      priority: 1,
      programs: ['main.st'],
    },
  ],
};

// =============================================================================
// Legacy Project Configuration (for backward compatibility)
// =============================================================================

/** @deprecated Use ZPLCProjectConfig instead */
export interface ProjectConfig {
  name: string;
  taskMode: TaskMode;
  cycleTimeMs: number;
  priority: number;
  startPOU: string; // Entry point program name
}

/** @deprecated */
export const DEFAULT_PROJECT_CONFIG: ProjectConfig = {
  name: 'ZPLC Demo',
  taskMode: 'cyclic',
  cycleTimeMs: 10,
  priority: 1,
  startPOU: 'Main',
};

/** Complete project.yaml structure - legacy format */
export interface ProjectYAML {
  name: string;
  description?: string;
  version: string;
  author?: string;

  target?: TargetConfig;
  compiler?: CompilerConfig;
  io?: IOConfig;
  tasks?: {
    name: string;
    description?: string;
    command: 'compile' | 'upload' | 'simulate' | 'clean';
    default?: boolean;
    depends_on?: string;
  }[];

  entry_point: string;
  include?: string[];
  exclude?: string[];
}

// =============================================================================
// Serializable Project (for Import/Export)
// =============================================================================

export interface SerializableProject {
  version: string;
  config: ProjectConfig;
  files: Omit<ProjectFile, 'isModified'>[];
  exportedAt: string;
}

/** Loaded project with all files and configuration */
export interface LoadedProject {
  path: string; // Folder path
  zplcConfig: ZPLCProjectConfig; // Parsed zplc.json
  files: ProjectFile[]; // All source files
  config: ProjectConfig; // Runtime config (derived from zplcConfig)
}

// =============================================================================
// File System Types (File System Access API)
// =============================================================================

/** Extended ProjectFile with file handle for direct disk access */
export interface ProjectFileWithHandle extends ProjectFile {
  handle?: FileSystemFileHandle; // Browser file handle (if opened from disk)
  parentPath: string; // Parent directory path
  encoding?: string; // What the file on disk was read as, when it is not UTF-8
}

/** Directory tree node for sidebar rendering */
export interface FileTreeNode {
  id: string;
  name: string;
  type: 'file' | 'directory';
  path: string;
  children?: FileTreeNode[];
  // File-specific
  language?: FileLanguage;
  pouType?: POUType;
  handle?: FileSystemFileHandle;
  // Directory-specific
  dirHandle?: FileSystemDirectoryHandle;
  isExpanded?: boolean;
}

/** Project state when opened from file system */
export interface FileSystemProject {
  rootHandle: FileSystemDirectoryHandle;
  rootPath: string; // Display name of root folder
  config: ZPLCProjectConfig; // Parsed zplc.json
  fileTree: FileTreeNode; // Recursive file tree
  files: Map<string, ProjectFileWithHandle>; // Flat map of loaded files
}

/** Folder access exists in the desktop app (native dialog through the bridge) or in a browser with the picker. */
export function isFileSystemAccessSupported(): boolean {
  return Boolean(window.electronAPI?.projectFiles) || 'showDirectoryPicker' in window;
}

// =============================================================================
// UI State
// =============================================================================

export interface PanelSizes {
  sidebar: number;
  console: number;
}

export interface EditorTab {
  fileId: string;
  isActive: boolean;
}

// =============================================================================
// File Helpers
// =============================================================================

/** The language of a project file by its name: a scenario file is `SCENARIO`, any other name as `getLanguageFromFilename`. */
export function getFileLanguage(filename: string): FileLanguage {
  return filename.toLowerCase().endsWith('.scenario.json') ? 'SCENARIO' : getLanguageFromFilename(filename);
}

export function getLanguageFromFilename(filename: string): PLCLanguage {
  const normalized = filename.toLowerCase();
  if (normalized.endsWith('.st')) return 'ST';
  if (normalized.endsWith('.il')) return 'IL';
  if (normalized.endsWith('.ld.json') || normalized.endsWith('.ld')) return 'LD';
  if (normalized.endsWith('.fbd.json') || normalized.endsWith('.fbd')) return 'FBD';
  if (normalized.endsWith('.sfc.json') || normalized.endsWith('.sfc')) return 'SFC';
  return 'ST'; // default
}

export function getExtensionForLanguage(language: PLCLanguage): string {
  return PLC_LANGUAGES[language].extension;
}

export function createEmptyFileContent(language: PLCLanguage): string {
  switch (language) {
    case 'ST':
      return `(* New Program *)
PROGRAM NewProgram
VAR
    (* Declare variables here *)
END_VAR

(* Program logic here *)

END_PROGRAM`;
    case 'IL':
      return `(* New Program - Instruction List *)
PROGRAM NewProgram
VAR
    Output : BOOL;
END_VAR

        LD      TRUE
        ST      Output
        RET

END_PROGRAM`;
    case 'LD':
      return JSON.stringify(
        {
          name: 'NewProgram',
          description: 'New Ladder Diagram',
          version: '1.0.0',
          variables: {
            local: [],
            outputs: [],
          },
          rungs: [],
          metadata: {
            created: new Date().toISOString().split('T')[0],
            iecStandard: 'IEC 61131-3',
          },
        },
        null,
        2,
      );
    case 'FBD':
      return JSON.stringify(
        {
          name: 'NewProgram',
          description: 'New Function Block Diagram',
          version: '1.0.0',
          variables: {
            local: [],
            outputs: [],
          },
          blocks: [],
          connections: [],
          metadata: {
            created: new Date().toISOString().split('T')[0],
            iecStandard: 'IEC 61131-3',
          },
        },
        null,
        2,
      );
    case 'SFC':
      return JSON.stringify(
        {
          name: 'NewProgram',
          description: 'New Sequential Function Chart',
          version: '1.0.0',
          variables: {
            local: [],
            outputs: [],
          },
          steps: [{ id: 'step_init', name: 'Init', isInitial: true, position: { x: 200, y: 100 }, actions: [] }],
          transitions: [],
          actions: [],
          metadata: {
            created: new Date().toISOString().split('T')[0],
            iecStandard: 'IEC 61131-3',
          },
        },
        null,
        2,
      );
    default:
      return '';
  }
}
