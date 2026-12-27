/**
 * ZPLC - Electron Main Process
 *
 * Handles window management, WebSerial permissions, and native integration.
 * This is the entry point for the Electron desktop application.
 */

import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  nativeTheme,
  session,
  ipcMain,
  safeStorage,
  utilityProcess,
  type IpcMainInvokeEvent,
  type WebContents,
} from 'electron';
import { randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { NativeSimulationSupervisor } from '../shared/nativeSimulationSupervisor.js';
import { nativeRuntimeSwitchedOff, nativeSimulationEnvironment } from '../shared/nativeSimulationEnvironment.js';
import { createFirmwareBuildGateway } from './firmwareBuildGateway.js';
import { createWorkspaceTestGateway } from './workspaceTestGateway.js';
import { createToolExecutionAudit } from './toolExecutionAudit.js';
import { createSerialPortBroker } from './serialPortBroker.js';
import { createAiProvider } from './aiProvider.js';
import { readSolutionsHidden } from '../shared/learnPolicyModel.js';
import { createLessonIndex, lessonIndexPath, type LessonIndexReader } from './lessonIndexLoader.js';
import { createLearnProgressStore } from './learnProgressStore.js';
import { createLessonStageStore } from './lessonStage.js';
import { createRecentProjects } from './recentProjects.js';
import { registerAppLifecycle } from './appLifecycle.js';
import { PRODUCT_NAME as APP_WINDOW_TITLE } from './productName.js';
import { createSessionStore } from './sessionStore.js';
import { createRecoveryStore } from './recoveryStore.js';
import { checkForUpdateInHost } from './updateCheck.js';
import { loadFirmwareImages } from './firmwareImages.js';
import { buildMenuTemplate, describeApplicationMenu, type MenuCategory, type MenuCommand } from './appMenu.js';
import { createShellPreferencesStore, windowSurface, type ShellPreferences } from './shellPreferences.js';
import { migrateUserData } from './userDataMigration.js';
import { createCloseGuard } from './closeGuard.js';
import { completeGuardedAction, createReloadRequest, guardReloadChord, guardWindowClose, tellMinimised } from './windowGuards.js';
import { createProjectFiles } from './projectFiles.js';
import { offerReloadAfterCrash } from './rendererCrash.js';
import { createIpcHandlers, type RendererOwner, type ToolApiModule } from './ipcHandlers.js';
import { resolveMcpCommand } from '../shared/mcpCommand.js';
import { spawnAllowed, spawnVector } from '../shared/spawnAllowList.js';
import { createToolWorkerHost, type ToolWorkerProcess } from './toolWorkerHost.js';
import { registerIpcHandlers } from './ipcRegistry.js';
import {
  CLOSE_GUARD_CHANNEL,
  MENU_CHANNEL,
  PORT_CHOICE_CHANNEL,
  NATIVE_SIMULATION_CHANNEL,
  PROJECT_FILES_EVENT,
  WINDOW_VIEW_CHANNEL,
} from './ipcContract.js';
import { createProjectWatcher } from './projectWatcher.js';
import {
  DEFAULT_DEVELOPMENT_RENDERER_PORT,
  canonicalRendererFile,
  createContentSecurityPolicy,
  isExpectedRendererDocument,
  isTrustedRenderer,
  navigationReplacesDocument,
  parseTrustedDevelopmentRendererPort,
  trustedDevelopmentRendererUrl,
} from './security.js';

// ESM equivalent of __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Before anything opens the userData folder or takes the single-instance lock in it: the folder of the release candidates
// is copied over once (decision D-03).
migrateUserData({ appData: app.getPath('appData'), userData: app.getPath('userData') });

// Keep a global reference of the window object to prevent GC
let mainWindow: BrowserWindow | null = null;
let nativeSimulationSupervisor: NativeSimulationSupervisor | null = null;
let nativeSimulationUnsubscribe: (() => void) | null = null;
let rendererDocumentEpoch = 0;
let activeRendererOwner: RendererOwner | null = null;
let nativeSimulationOwner: RendererOwner | null = null;
const workspaceTestGateway = createWorkspaceTestGateway();
const firmwareBuildGateway = createFirmwareBuildGateway();
const toolExecutionAudit = createToolExecutionAudit();
const closeGuard = createCloseGuard();
let recentProjects: ReturnType<typeof createRecentProjects> | null = null;
let sessionStore: ReturnType<typeof createSessionStore> | null = null;
/** The serial-port questions of the window: asked to its dialog, answered once to Electron (IDE-018). */
const serialPorts = createSerialPortBroker({
  send: (ownerId, offer) => {
    const contents = mainWindow?.webContents;
    if (!contents || contents.isDestroyed() || contents.id !== ownerId) return false;
    contents.send(PORT_CHOICE_CHANNEL.REQUESTED, offer);
    return true;
  },
  newRequestId: () => randomUUID(),
});
let recoveryStore: ReturnType<typeof createRecoveryStore> | null = null;
// Changes made outside ZPLC reach only the window that owns the folder, as relative paths (IDE-004).
const projectWatcher = createProjectWatcher({
  send: (ownerId, change) => {
    const target = mainWindow?.webContents;
    if (target && !target.isDestroyed() && target.id === ownerId) target.send(PROJECT_FILES_EVENT.changed, change);
  },
});
const projectFiles = createProjectFiles(chooseProjectDirectory, () => recentProjects, projectWatcher, {
  dialog,
  getWindow: () => mainWindow,
  isPackaged: app.isPackaged,
  env: process.env,
  t: (key) => say(key),
});
const toolApiUrl = pathToFileURL(path.join(__dirname, '..', 'toolApi.js')).href;
/** The command registry's menu data, bundled from src/commands/menuEntry.ts by `electron:compile` (UX-014, UX-015). */
const commandMenuUrl = pathToFileURL(path.join(__dirname, '..', 'commandMenu.js')).href;
interface CommandMenuModule {
  menuCommands: MenuCommand[];
  menuCategories: MenuCategory[];
  isRegisteredCommandId(value: unknown): boolean;
  menuTranslator(locale: ShellPreferences['language']): (key: string) => string;
}
let commandMenu: CommandMenuModule | null = null;
/** A text of the catalogs in the language of the window, for the dialogs of the operating system. */
const say = (key: string): string => commandMenu?.menuTranslator(shellPreferences.get().language)(key) ?? key;
const shellPreferences = createShellPreferencesStore(app.getPath('userData'));

/**
 * Compile, safety check, tests and candidate review run in a utility process of their own, one per request (IDE-012), from
 * the fixed vector of the allow-list: the bundled `toolWorker.js` and no argument. The environment is the one of the native
 * simulation, so that the worker finds the runtime it starts for scenarios.
 */
function spawnToolWorker(): ToolWorkerProcess {
  const { command, args } = spawnVector({ kind: 'tool-worker', script: path.join(__dirname, '..', 'toolWorker.js') });
  const environment: Record<string, string> = {};
  for (const [name, value] of Object.entries(
    nativeSimulationEnvironment(process.env, isDev, process.resourcesPath, app.getPath('userData')),
  )) {
    if (typeof value === 'string') environment[name] = value;
  }
  const child = utilityProcess.fork(command, args, { serviceName: 'zplc-tool-worker', env: environment, stdio: 'ignore' });
  return {
    get pid() {
      return child.pid;
    },
    postMessage: (message) => child.postMessage(message),
    onMessage: (listener) => {
      child.on('message', listener);
    },
    onExit: (listener) => {
      child.on('exit', (code) => listener(code));
    },
    kill: () => {
      child.kill();
    },
  };
}
const toolWorkerHost = createToolWorkerHost({ spawn: spawnToolWorker });
let aiProvider: ReturnType<typeof createAiProvider> | null = null;
let learnProgress: ReturnType<typeof createLearnProgressStore> | null = null;
let lessonStage: ReturnType<typeof createLessonStageStore> | null = null;
let lessonIndex: LessonIndexReader | null = null;

// Packaging is the trust boundary; inherited NODE_ENV must not enable dev behavior.
const isDev = !app.isPackaged;

function developmentRendererPort(): number {
  if (!isDev || !app.commandLine.hasSwitch('zplc-smoke-port')) return DEFAULT_DEVELOPMENT_RENDERER_PORT;
  if (!app.commandLine.hasSwitch('headless')) throw new Error('--zplc-smoke-port requires --headless');
  const port = parseTrustedDevelopmentRendererPort(app.commandLine.getSwitchValue('zplc-smoke-port'));
  if (port === null) throw new Error('Invalid --zplc-smoke-port');
  return port;
}

const rendererDevelopmentPort = developmentRendererPort();

const appVersion = app.getVersion();

// The built document is loaded and expected under one name (see canonicalRendererFile).
const packagedRendererFile = canonicalRendererFile(
  path.join(__dirname, '../../dist/index.html'),
  process.resourcesPath,
  (folder) => realpathSync.native(folder),
  path,
);

function expectedRendererUrl(): string {
  return isDev ? trustedDevelopmentRendererUrl(rendererDevelopmentPort) : pathToFileURL(packagedRendererFile).href;
}

function rendererOwnerIsCurrent(owner: RendererOwner): boolean {
  return (
    activeRendererOwner?.ownerId === owner.ownerId &&
    activeRendererOwner.epoch === owner.epoch &&
    mainWindow?.webContents.id === owner.ownerId &&
    !mainWindow.webContents.isDestroyed() &&
    isExpectedRendererDocument(mainWindow.webContents.getURL(), expectedRendererUrl())
  );
}

function serialRendererIsCurrent(webContents: WebContents): boolean {
  const owner = activeRendererOwner;
  return owner !== null && webContents === mainWindow?.webContents && webContents.id === owner.ownerId && rendererOwnerIsCurrent(owner);
}

function currentRendererOwner(event: IpcMainInvokeEvent): RendererOwner | null {
  const owner = activeRendererOwner;
  return owner &&
    event.sender.id === owner.ownerId &&
    isTrustedRenderer(event, mainWindow, expectedRendererUrl()) &&
    rendererOwnerIsCurrent(owner)
    ? owner
    : null;
}

function nativeSimulationBelongsTo(owner: RendererOwner): boolean {
  return nativeSimulationOwner?.ownerId === owner.ownerId && nativeSimulationOwner.epoch === owner.epoch && rendererOwnerIsCurrent(owner);
}

function revokeRendererOwner(ownerId: number): void {
  serialPorts.cancelOwner(ownerId);
  workspaceTestGateway.revokeOwner(ownerId);
  firmwareBuildGateway.revokeOwner(ownerId);
  projectFiles.revokeOwner(ownerId);
  aiProvider?.cancel();
  if (activeRendererOwner?.ownerId === ownerId) {
    activeRendererOwner = null;
    rendererDocumentEpoch += 1;
  }
  if (nativeSimulationOwner?.ownerId !== ownerId) return;

  nativeSimulationOwner = null;
  nativeSimulationUnsubscribe?.();
  nativeSimulationUnsubscribe = null;
  const supervisor = nativeSimulationSupervisor;
  nativeSimulationSupervisor = null;
  void supervisor?.stopSession().catch(() => undefined);
}

function activateRendererDocument(ownerId: number): void {
  revokeRendererOwner(ownerId);
  activeRendererOwner = { ownerId, epoch: ++rendererDocumentEpoch };
}

/** Asks the renderer to offer save, discard or cancel; it answers with CLOSE_NOW for save and discard. */
function askRendererBeforeLosingWork(action: 'close' | 'reload'): void {
  const webContents = mainWindow?.webContents;
  if (!webContents || webContents.isDestroyed() || !isExpectedRendererDocument(webContents.getURL(), expectedRendererUrl())) return;
  webContents.send(CLOSE_GUARD_CHANNEL.CLOSE_REQUESTED, action);
}

const requestReload = createReloadRequest({
  guard: closeGuard,
  reload: () => {
    mainWindow?.webContents.reload();
  },
  ask: askRendererBeforeLosingWork,
});

/**
 * The native folder dialog of the main window: the only way a project root is chosen (IDE-001).
 * A host that is not packaged may answer it from a test file (T7.5); a packaged build never does, and its archive
 * does not even hold the module that reads the file (VF-008), so the module is imported only when not packaged.
 */
async function chooseProjectDirectory(ownerId: number): Promise<string | null> {
  const win = mainWindow;
  if (!win || win.isDestroyed() || win.webContents.id !== ownerId) return null;
  if (!app.isPackaged) {
    const { readFolderDialogHook } = await import('./devFolderDialogHook.js');
    const answer = readFolderDialogHook(app.isPackaged, process.env);
    if (answer !== undefined) return answer;
  }
  const result = await dialog.showOpenDialog(win, { title: say('native.chooseFolder'), properties: ['openDirectory', 'createDirectory'] });
  return result.canceled ? null : (result.filePaths[0] ?? null);
}

/** The canvas colour of the theme the renderer applied from its stored preference (light, dark, high contrast or system). */
const RENDERER_SURFACE_SCRIPT = 'getComputedStyle(document.documentElement).backgroundColor';

/** The application menu in the language the window last reported (UX-014); rebuilt when the language changes. */
function installApplicationMenu(): void {
  if (!commandMenu) return;
  const menu = commandMenu;
  const template = buildMenuTemplate(process.platform, menu.menuCommands, menu.menuTranslator(shellPreferences.get().language), {
    isPackaged: app.isPackaged,
    appName: app.getName(),
    categories: menu.menuCategories,
    run: sendMenuCommand,
    requestReload,
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  const registeredMenu = Menu.getApplicationMenu();
  if (registeredMenu) console.info(describeApplicationMenu(registeredMenu));
}

/**
 * A menu item was chosen: its command id goes to the window, which runs it through its own registry and the gates of the
 * button it stands for. Only an id of the registry is sent, and only to the window's trusted page; the menu holds no
 * handler of its own, so it cannot start a device action that the toolbar would not.
 */
function sendMenuCommand(id: string): void {
  const win = mainWindow;
  if (!commandMenu?.isRegisteredCommandId(id) || !win || win.isDestroyed()) return;
  const contents = win.webContents;
  if (contents.isDestroyed() || !isExpectedRendererDocument(contents.getURL(), expectedRendererUrl())) return;
  if (win.isMinimized()) win.restore();
  win.focus();
  contents.send(MENU_CHANNEL.COMMAND, id);
}

/** The window reported its language and theme: the menu follows the language and the window colour follows the theme. */
function applyShellPreferences(next: ShellPreferences): void {
  const before = shellPreferences.get();
  if (!shellPreferences.save(next)) return;
  if (before.language !== next.language) installApplicationMenu();
  if (before.theme !== next.theme && mainWindow && !mainWindow.isDestroyed())
    mainWindow.setBackgroundColor(windowSurface(next.theme, nativeTheme.shouldUseDarkColors));
}

/**
 * Create the main application window
 */
function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 768,
    title: APP_WINDOW_TITLE,
    // Hidden until the page has painted; the colour is the one of the theme the window last reported (shellPreferences.ts).
    show: false,
    backgroundColor: windowSurface(shellPreferences.get().theme, nativeTheme.shouldUseDarkColors),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      preload: path.join(__dirname, '..', 'preload.cjs'),
    },
    // macOS specific
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 16 },
  });
  const ownerWebContentsId = mainWindow.webContents.id;
  const webContents = mainWindow.webContents;
  const win = mainWindow;

  // Show the window once the page has painted, in the canvas colour of the stored theme (UX-016).
  // The colour is also corrected once from the page that painted; a theme switched later reaches the window through the report of
  // shellPreferences.
  const reveal = (): void => {
    if (!win.isDestroyed() && !win.isVisible()) win.show();
  };
  win.once('ready-to-show', () => {
    void webContents
      .executeJavaScript(RENDERER_SURFACE_SCRIPT)
      .then(
        (surface: unknown) => {
          if (typeof surface === 'string' && surface.startsWith('rgb(') && !win.isDestroyed()) win.setBackgroundColor(surface);
        },
        () => undefined,
      )
      .finally(() => {
        const visibleBeforeReveal = win.isVisible();
        reveal();
        console.info(
          `[zplc] window title="${win.getTitle()}" background=${win.getBackgroundColor()} visibleBeforeReveal=${visibleBeforeReveal}`,
        );
      });
  });
  // A page that cannot load must not leave an invisible app.
  webContents.once('did-fail-load', reveal);
  webContents.once('render-process-gone', reveal);

  // Reload chords never reach the page or the menu: a packaged build cannot reload by keyboard, and a development host
  // reloads only through the unsaved-work guard (IDE-005).
  guardReloadChord(webContents, { isPackaged: app.isPackaged, requestReload });

  webContents.on('render-process-gone', () => revokeRendererOwner(ownerWebContentsId));
  webContents.on('render-process-gone', () => closeGuard.release());
  webContents.on('render-process-gone', (_event, { reason }) => {
    void offerReloadAfterCrash(reason, {
      t: (key) => commandMenu?.menuTranslator(shellPreferences.get().language)(key) ?? key,
      ask: async (options) => (await dialog.showMessageBox(win, options)).response,
      reload: () => webContents.reload(),
      alive: () => !win.isDestroyed(),
    });
  });
  mainWindow.on('unresponsive', () => closeGuard.release());
  mainWindow.on('responsive', () => closeGuard.resume());
  webContents.on('destroyed', () => revokeRendererOwner(ownerWebContentsId));
  webContents.on('did-start-navigation', (details) => {
    // Only a navigation that can commit replaces the document; one that the guards below refuse leaves the window as it was.
    if (navigationReplacesDocument(details, expectedRendererUrl())) {
      revokeRendererOwner(ownerWebContentsId);
    }
  });
  webContents.on('did-navigate', (_event, url) => {
    if (!webContents.isDestroyed() && isExpectedRendererDocument(url, expectedRendererUrl())) {
      activateRendererDocument(ownerWebContentsId);
    }
  });

  // Load the app
  if (isDev) {
    // In development, load from Vite dev server
    const rendererLoad = mainWindow.loadURL(expectedRendererUrl());
    // A failed load is also reported as did-fail-load; the rejection only has to be handled.
    rendererLoad.catch((error: unknown) => {
      console.error('Unable to load the renderer', error);
    });
    // Open DevTools in development
    if (!app.commandLine.hasSwitch('headless')) {
      mainWindow.webContents.openDevTools();
    }
  } else {
    // In production, load the built index.html
    const rendererFile = mainWindow.loadFile(packagedRendererFile);
    rendererFile.catch((error: unknown) => {
      console.error('Unable to load the renderer', error);
    });
  }

  // Closing with modified files asks first: save, discard or cancel (cancel keeps the window).
  guardWindowClose(mainWindow, closeGuard, askRendererBeforeLosingWork);
  tellMinimised(mainWindow, () => {
    if (!webContents.isDestroyed()) webContents.send(WINDOW_VIEW_CHANNEL.MINIMISED);
  });

  // Handle window close
  mainWindow.on('closed', () => {
    revokeRendererOwner(ownerWebContentsId);
    mainWindow = null;
  });
}

/**
 * Setup WebSerial permissions and port selection
 *
 * Electron doesn't show the native browser serial port picker,
 * so we need to handle the 'select-serial-port' event manually.
 */
function setupWebSerial(): void {
  session.defaultSession.setPermissionCheckHandler(
    (webContents, permission) => permission === 'serial' && webContents !== null && serialRendererIsCurrent(webContents),
  );

  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
}

function setupContentSecurityPolicy(): void {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [createContentSecurityPolicy(isDev, rendererDevelopmentPort)],
      },
    });
  });
}

/**
 * Setup serial port selection handler and security policies.
 * This is called when navigator.serial.requestPort() is invoked.
 * Both concerns are consolidated into a single 'web-contents-created'
 * listener to avoid stacking duplicate session handlers on HMR reloads.
 */
function setupSerialPortSelection(): void {
  app.on('web-contents-created', (_event, contents) => {
    // Security: Prevent new window creation
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event, url) => {
      if (!isExpectedRendererDocument(url, expectedRendererUrl())) {
        event.preventDefault();
      }
    });
    contents.on('will-redirect', (details) => {
      if (!isExpectedRendererDocument(details.url, expectedRendererUrl())) {
        details.preventDefault();
      }
    });
    contents.on('will-attach-webview', (event) => event.preventDefault());

    // Guard: register serial session handlers only once per session.
    // In dev mode, Vite HMR can trigger multiple 'web-contents-created'
    // events on the same defaultSession, which would stack duplicate
    // 'select-serial-port' handlers and cause the one-time callback to
    // be called twice → "One-time callback was called more than once".
    const sess = contents.session;
    if ((sess as unknown as Record<string, boolean>)._serialHandlerRegistered) return;
    (sess as unknown as Record<string, boolean>)._serialHandlerRegistered = true;

    sess.on('select-serial-port', (event, portList, requestingContents, callback) => {
      event.preventDefault();
      // The window is asked with the ports the system lists; the choice is made in its dialog (IDE-018).
      if (!serialRendererIsCurrent(requestingContents)) {
        callback('');
        return;
      }
      serialPorts.open({ ownerId: requestingContents.id, ports: portList, callback });
    });
    sess.on('serial-port-added', (_event, port, requestingContents) => serialPorts.added(requestingContents.id, port));
    sess.on('serial-port-removed', (_event, port, requestingContents) => serialPorts.removed(requestingContents.id, port.portId));
  });
}

/**
 * Setup IPC handlers for native features: the table of `ipcHandlers.ts`, registered through `ipcRegistry.ts`, which
 * checks the sender and the message of every call before a handler runs (IDE-017).
 */
function setupIPC(): void {
  const handlers = createIpcHandlers({
    appInfo: () => ({ version: appVersion, platform: process.platform, arch: process.arch, isPackaged: app.isPackaged }),
    isCurrent: rendererOwnerIsCurrent,
    closeGuard,
    // ponytail: on macOS a vetoed Cmd+Q is not resumed after Discard; a second Cmd+Q quits.
    completeGuardedAction: (action) =>
      completeGuardedAction(action, { reload: () => mainWindow?.webContents.reload(), destroy: () => mainWindow?.destroy() }),
    projectFiles,
    recoveryStore: () => recoveryStore,
    sessionStore: () => sessionStore,
    serialPorts,
    learnProgress: () => learnProgress,
    learnWorkspaceRoot: () => path.join(app.getPath('userData'), 'learn-workspaces'),
    lessonStage: () => lessonStage,
    lessonStages: (lessonId) => (lessonIndex ? lessonIndex.stagesOf(lessonId) : Promise.resolve(undefined)),
    userDataFolder: () => app.getPath('userData'),
    mcpCommand: () => resolveMcpCommand(process.env),
    mcpSelfCheck: (request) =>
      new Promise((resolve) => {
        const child = spawnAllowed(
          { kind: 'mcp-self-check', ...request },
          { stdio: ['ignore', 'pipe', 'ignore'], timeout: 20_000, windowsHide: true },
        );
        let stdout = '';
        child.stdout?.on('data', (chunk: Buffer) => void (stdout = (stdout + chunk).slice(0, 64 * 1024)));
        child.once('error', () => resolve({ code: null, stdout: '' }));
        child.once('close', (code) => resolve({ code, stdout }));
      }),
    aiProvider: () => aiProvider,
    toolExecutionAudit,
    workspaceGateway: workspaceTestGateway,
    firmwareGateway: firmwareBuildGateway,
    loadToolApi: () => import(toolApiUrl) as Promise<ToolApiModule>,
    toolWorker: toolWorkerHost,
    nativeSimulation: {
      async start(owner) {
        const switchedOff = nativeRuntimeSwitchedOff(process.env, isDev);
        if (switchedOff !== null) throw new Error(switchedOff);
        if (!nativeSimulationSupervisor) {
          nativeSimulationSupervisor = new NativeSimulationSupervisor({
            clientName: 'zplc-ide',
            clientVersion: appVersion,
            environment: nativeSimulationEnvironment(process.env, isDev, process.resourcesPath, app.getPath('userData')),
          });
        }
        const supervisor = nativeSimulationSupervisor;
        nativeSimulationOwner = owner;
        nativeSimulationUnsubscribe?.();
        nativeSimulationUnsubscribe = supervisor.onEvent((nativeEvent) => {
          if (!nativeSimulationBelongsTo(owner)) return;
          if (
            !mainWindow ||
            mainWindow.webContents.isDestroyed() ||
            !isExpectedRendererDocument(mainWindow.webContents.getURL(), expectedRendererUrl())
          )
            return;
          mainWindow.webContents.send(NATIVE_SIMULATION_CHANNEL.EVENT, nativeEvent);
        });
        const hello = await supervisor.startSession();
        if (!nativeSimulationBelongsTo(owner) || nativeSimulationSupervisor !== supervisor) throw new Error('Request denied');
        return hello;
      },
      async stop(owner) {
        if (!nativeSimulationSupervisor) return;
        if (!nativeSimulationBelongsTo(owner)) throw new Error('Request denied');
        const supervisor = nativeSimulationSupervisor;
        nativeSimulationOwner = null;
        nativeSimulationUnsubscribe?.();
        nativeSimulationUnsubscribe = null;
        nativeSimulationSupervisor = null;
        await supervisor.stopSession();
      },
      async request(owner, request) {
        if (!nativeSimulationSupervisor || !nativeSimulationBelongsTo(owner)) throw new Error('Native simulation session is not active');
        const supervisor = nativeSimulationSupervisor;
        const response = await supervisor.request(request);
        if (!nativeSimulationBelongsTo(owner) || nativeSimulationSupervisor !== supervisor) throw new Error('Request denied');
        return response;
      },
    },
    pickToolchainRepository: async () => {
      const ownerWindow = mainWindow;
      if (!ownerWindow) throw new Error('Request denied');
      const selection = await dialog.showOpenDialog(ownerWindow, { properties: ['openDirectory'] });
      return selection.canceled || selection.filePaths.length !== 1 ? null : (selection.filePaths[0] ?? null);
    },
    confirmFirmwareBuild: async (ideId) => {
      const ownerWindow = mainWindow;
      if (!ownerWindow) throw new Error('Request denied');
      const response = await dialog.showMessageBox(ownerWindow, {
        type: 'warning',
        title: say('native.firmware.title'),
        buttons: [say('native.firmware.cancel'), say('native.firmware.build')],
        defaultId: 0,
        cancelId: 0,
        message: say('native.firmware.question').replace('{board}', () => ideId),
        detail: say('native.firmware.detail'),
      });
      return response.response === 1;
    },
    checkForUpdate: () =>
      checkForUpdateInHost({
        isPackaged: app.isPackaged,
        env: process.env,
        currentVersion: appVersion,
        fetch: (url, init) => fetch(url, init),
      }),
    // The images the installer put beside the application (REL-025); a build with no firmware folder answers `absent`.
    firmwareImages: () => loadFirmwareImages(path.join(process.resourcesPath, 'firmware')),
    reportShellPreferences: applyShellPreferences,
  });
  registerIpcHandlers(
    ipcMain,
    handlers,
    {
      authorize: (event) => currentRendererOwner(event as IpcMainInvokeEvent),
      isCurrent: rendererOwnerIsCurrent,
    },
    // the renderer gets a fixed text; the error itself, its code included (PROGRAM_LOAD_FAILED, ...), stays in this log
    (channel, error) => console.error(`IPC ${channel} failed:`, error),
    (channel, reason) => console.warn(`IPC ${channel} refused: ${reason}`),
  );
}

// App lifecycle handlers
app
  .whenReady()
  .then(async () => {
    // ZPLC asks nothing of another machine by itself (NT-01). Off alone, here or in the window, the spelling checker of Chromium still
    // fetches its dictionary from Google on the first start (measured on Linux); with no language there is nothing to fetch.
    session.defaultSession.setSpellCheckerEnabled(false);
    session.defaultSession.setSpellCheckerLanguages([]);
    const toolApi = (await import(toolApiUrl)) as Pick<ToolApiModule, 'isToolExecutionEnvelope'>;
    await toolExecutionAudit.open(app.getPath('userData'), toolApi.isToolExecutionEnvelope);
    // the classroom setting and the open stage are read from <userData> on every request, fail closed;
    // the lesson text is read from the generated index, and a failure to read it means no lesson block
    lessonIndex = createLessonIndex(
      lessonIndexPath({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath, mainDirectory: __dirname }),
    );
    const lessonStageStore = createLessonStageStore(app.getPath('userData'));
    lessonStage = lessonStageStore;
    aiProvider = createAiProvider({
      userDataPath: app.getPath('userData'),
      vault: safeStorage,
      solutionsHidden: () => readSolutionsHidden(app.getPath('userData')),
      lessonStage: async () => {
        const read = await lessonStageStore.read();
        return read.status === 'ok' ? read.stage : undefined;
      },
      lessonOf: lessonIndex.lessonOf,
    });
    learnProgress = createLearnProgressStore(app.getPath('userData'));
    recentProjects = createRecentProjects(app.getPath('userData'));
    sessionStore = createSessionStore(app.getPath('userData'));
    recoveryStore = createRecoveryStore(app.getPath('userData'));
    // Sessions of projects that dropped off the recent list would otherwise stay for ever.
    try {
      await sessionStore.prune(new Set((await recentProjects.list()).map((entry) => entry.id)));
    } catch {
      /* a leftover file is harmless */
    }
    try {
      await recoveryStore.prune();
    } catch {
      /* a leftover file is harmless */
    }
    setupContentSecurityPolicy();
    setupWebSerial();
    setupSerialPortSelection();
    setupIPC();
    await shellPreferences.load();
    commandMenu = (await import(commandMenuUrl)) as CommandMenuModule;
    installApplicationMenu();
    createWindow();

    // macOS: Re-create window when dock icon is clicked
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  })
  .catch((error: unknown) => {
    // Without the audit log, the stores and the IPC handlers there is nothing safe to show: leave instead of idling without a window.
    console.error('ZPLC failed to start', error);
    app.exit(1);
  });

// A worker that is still running when the application quits is killed with it, and the process leaves only once the
// session that the closing window sent has been written (IDE-008).
registerAppLifecycle(app, {
  platform: process.platform,
  onQuit: () => toolWorkerHost.dispose(),
  writesSettled: () => Promise.all([sessionStore?.settled(), shellPreferences.settled(), lessonStage?.settled()]).then(() => undefined),
});

// Handle second instance (single instance lock)
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    // Focus the main window if user tries to open another instance
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}
