/**
 * @file connectionManager.ts
 * @brief Global Serial Connection Manager for ZPLC
 *
 * Manages a single shared SerialAdapter instance that can be used by:
 * - Toolbar (connect/disconnect, upload)
 * - Terminal (shell commands)
 * - ControllerView (status polling)
 *
 * Implements passthrough mode to pause polling when terminal is active.
 */

import type { SerialAdapter } from './serialAdapter';
import { FramedSerialAdapter } from './framedSerialAdapter';
import type { PlantBoardPort } from '../plant/board/portTypes';
import { LinkError } from './link/deviceLink';
import type { FirmwareReport } from './link/firmwareProtocol';
import type { RouterStatus } from './link/eventRouter';
import type { CommunicationMapEntry, MqttRuntimeStatus, SystemInfo, StatusInfo } from './serialAdapter';
import type { ZPLCProjectConfig } from '../types';
import type { LoadProgramOptions, RuntimeSnapshot } from './debugAdapter';
import { deriveHardwareDebugState } from './debugStatus';
import type { UploadTraceCallback } from './uploadTrace';
import { DeviceAdmissionError, DEVICE_ADMISSION_CODE, parseDeviceHandshake, validateHardwareDeployAdmission } from './deviceHandshake';
import { DeployInterruptedError, StopCancelledError, StopInterruptedError } from './stopErrors';

/** Connection state change callback */
export type ConnectionCallback = (connected: boolean) => void;

/** Status update callback */
export type StatusCallback = (status: StatusInfo) => void;
export type RuntimeSnapshotCallback = (snapshot: RuntimeSnapshot) => void;

/** System info update callback */
export type SystemInfoCallback = (info: SystemInfo) => void;

/** What the firmware speaks and how the state of the device is known (COM-025, COM-029). */
export interface LinkInfo {
  firmware: FirmwareReport | null;
  router: RouterStatus | null;
}
export type LinkInfoCallback = (info: LinkInfo) => void;

/** Communication map update callback */
export type CommunicationMapCallback = (entries: CommunicationMapEntry[]) => void;
export type MqttStatusCallback = (status: MqttRuntimeStatus | null) => void;

/** The events after which a status that was asked for before them is old. */
const STATE_EVENTS: ReadonlySet<string> = new Set(['EVT_STATUS', 'EVT_BREAKPOINT', 'EVT_FAULT', 'EVT_DROPPED']);

/** An answer with another line of the board inside never gets whole: a pass gives up sooner than a command, and the next one asks again. */
const STATUS_PASS_TIMEOUT_MS = 3000;
/** The page must stay shown this long before the pass of a visibility change runs: a page covered again holds no link. */
const VISIBILITY_SETTLE_MS = 500;

/**
 * Global connection manager singleton
 */
export class ConnectionManager {
  private adapter: SerialAdapter | null = null;
  private generation = 0;
  private linkUnsubscribe: (() => void) | null = null;
  private pollInFlight = false;
  private _linkInfo: LinkInfo = { firmware: null, router: null };
  private linkInfoCallbacks: Set<LinkInfoCallback> = new Set();
  private connectPromise: Promise<void> | null = null;
  private disconnectPromise: Promise<void> | null = null;
  private connectionPublished = false;
  private _passthroughMode = false;
  private pollInterval: ReturnType<typeof setInterval> | null = null;
  private visibilityWatched = false;
  private visibilityTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.watchVisibility();
  }

  private hidden(): boolean {
    return typeof document !== 'undefined' && document.hidden;
  }

  private cancelVisibilityPass(): void {
    if (this.visibilityTimer === null) return;
    clearTimeout(this.visibilityTimer);
    this.visibilityTimer = null;
  }

  private readonly onVisibilityChange = (): void => {
    this.cancelVisibilityPass();
    if (this.hidden()) this.stopPolling(); // its slowed tick would be overdue, and come as soon as the page is shown
    if (this.hidden() || !this.connected || this._passthroughMode) return;
    this.visibilityTimer = setTimeout(() => {
      this.visibilityTimer = null;
      if (this.hidden() || !this.connected || this._passthroughMode) return;
      this.refreshStatus();
      this.startPolling();
    }, VISIBILITY_SETTLE_MS);
  };

  private watchVisibility(): void {
    if (this.visibilityWatched || typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.visibilityWatched = true;
  }

  private unwatchVisibility(): void {
    this.cancelVisibilityPass();
    if (!this.visibilityWatched || typeof document === 'undefined') return;
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.visibilityWatched = false;
  }

  // Callbacks
  private connectionCallbacks: Set<ConnectionCallback> = new Set();
  private statusCallbacks: Set<StatusCallback> = new Set();
  private runtimeSnapshotCallbacks: Set<RuntimeSnapshotCallback> = new Set();
  private systemInfoCallbacks: Set<SystemInfoCallback> = new Set();
  private communicationMapCallbacks: Set<CommunicationMapCallback> = new Set();
  private mqttStatusCallbacks: Set<MqttStatusCallback> = new Set();

  // Cached state
  private _systemInfo: SystemInfo | null = null;
  private _status: StatusInfo | null = null;
  private _runtimeSnapshot: RuntimeSnapshot | null = null;
  private _communicationMap: CommunicationMapEntry[] = [];
  private _mqttStatus: MqttRuntimeStatus | null = null;

  /**
   * Poll interval in ms for a firmware that does not push its state: the labelled fallback (COM-025).
   * A firmware that does is read when it says something changed, and this slow pass only reconciles.
   */
  private readonly POLL_INTERVAL = 1000;
  private readonly RECONCILE_INTERVAL = 5000;

  // =========================================================================
  // Connection Management
  // =========================================================================

  /**
   * Check if connected
   */
  get connected(): boolean {
    return this.connectionPublished && (this.adapter?.connected ?? false);
  }

  /**
   * Get passthrough mode state
   */
  get passthroughMode(): boolean {
    return this._passthroughMode;
  }

  /**
   * Get cached system info
   */
  get systemInfo(): SystemInfo | null {
    return this._systemInfo;
  }

  /**
   * Get cached status
   */
  get status(): StatusInfo | null {
    return this._status;
  }

  get runtimeSnapshot(): RuntimeSnapshot | null {
    return this._runtimeSnapshot;
  }

  get communicationMap(): CommunicationMapEntry[] {
    return this._communicationMap;
  }

  get mqttStatus(): MqttRuntimeStatus | null {
    return this._mqttStatus;
  }

  /** What the firmware speaks, and whether the state is pushed by the device or polled (COM-025, COM-029). */
  get linkInfo(): LinkInfo {
    return this._linkInfo;
  }

  onLinkInfoUpdate(callback: LinkInfoCallback): () => void {
    this.linkInfoCallbacks.add(callback);
    callback(this._linkInfo);
    return () => this.linkInfoCallbacks.delete(callback);
  }

  /** The adapter that speaks the framed link, or null for any other (a plain serial adapter is the text shell). */
  private framedOf(adapter: SerialAdapter | null): FramedSerialAdapter | null {
    return adapter !== null && typeof (adapter as Partial<FramedSerialAdapter>).linkStatus === 'function'
      ? (adapter as FramedSerialAdapter)
      : null;
  }

  private publishLinkInfo(adapter: SerialAdapter | null): void {
    const framed = this.framedOf(adapter);
    this._linkInfo = framed ? { firmware: framed.firmware, router: framed.linkStatus() } : { firmware: null, router: null };
    this.linkInfoCallbacks.forEach((callback) => callback(this._linkInfo));
  }

  /**
   * Get the adapter instance (for terminal/upload)
   */
  get serialAdapter(): SerialAdapter | null {
    return this.adapter;
  }

  /** The plant I/O link port of the framed adapter, or null for any other adapter (LNK-012). Only a person's command uses it. */
  plantBoardPort(): PlantBoardPort | null {
    return this.framedOf(this.adapter)?.plantBoardPort() ?? null;
  }

  private isCurrent(generation: number, adapter: SerialAdapter): boolean {
    return this.generation === generation && this.adapter === adapter;
  }

  private clearConnectionState(): void {
    this.stopPolling();
    this.unwatchVisibility();
    this.linkUnsubscribe?.();
    this.linkUnsubscribe = null;
    this.publishLinkInfo(null);
    this._systemInfo = null;
    this._status = null;
    this._runtimeSnapshot = null;
    this._communicationMap = [];
    this._mqttStatus = null;
    this._passthroughMode = false;
    this.notifyCommunicationMap(this._communicationMap);
    this.notifyMqttStatus(this._mqttStatus);
  }

  private publishDisconnected(): void {
    if (!this.connectionPublished) {
      return;
    }
    this.connectionPublished = false;
    this.notifyConnectionChange(false);
  }

  private handleUnexpectedDisconnect = (adapter: SerialAdapter): void => {
    if (adapter !== this.adapter) {
      return;
    }
    this.generation += 1;
    this.adapter = null;
    this.clearConnectionState();
    this.publishDisconnected();
  };

  /** Connect to a device. Concurrent callers share one physical attempt. */
  connect(): Promise<void> {
    if (this.connected) {
      return Promise.resolve();
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    const attempt = (async () => {
      if (this.disconnectPromise) {
        await this.disconnectPromise;
      }

      const generation = ++this.generation;
      const adapter = this.adapter ?? new FramedSerialAdapter(this.handleUnexpectedDisconnect);
      adapter.disableAutoPolling = true;
      this.adapter = adapter;

      try {
        await adapter.connect();
        if (!this.isCurrent(generation, adapter)) {
          throw new Error('Connection attempt cancelled');
        }

        this.connectionPublished = true;
        this.watchVisibility();
        this.notifyConnectionChange(true);
        // A firmware that pushes events is read when it says something changed; one that does not is polled.
        this.publishLinkInfo(adapter);
        this.linkUnsubscribe?.();
        this.linkUnsubscribe =
          this.framedOf(adapter)?.linkEvents.subscribe((event) => {
            this.publishLinkInfo(adapter);
            if (!this.isCurrent(generation, adapter) || this._passthroughMode) return;
            if (this.pollInFlight && STATE_EVENTS.has(event.name)) this.pollAgain = this.stateMoved = true;
            else void this.poll(generation, adapter);
          }) ?? null;

        try {
          const systemInfo = await adapter.getSystemInfo();
          if (!this.isCurrent(generation, adapter)) throw new Error('Connection attempt cancelled');
          this._systemInfo = systemInfo;
          this.notifySystemInfo(systemInfo);
        } catch (error) {
          if (!this.isCurrent(generation, adapter)) throw new Error('Connection attempt cancelled');
          console.error('Failed to fetch system info:', error);
        }

        try {
          const communicationMap = await adapter.getCommunicationMap();
          if (!this.isCurrent(generation, adapter)) throw new Error('Connection attempt cancelled');
          this._communicationMap = communicationMap;
          this.notifyCommunicationMap(communicationMap);
        } catch (error) {
          if (!this.isCurrent(generation, adapter)) throw new Error('Connection attempt cancelled');
          console.error('Failed to fetch communication map:', error);
        }

        try {
          const mqttStatus = await adapter.getMqttStatus();
          if (!this.isCurrent(generation, adapter)) throw new Error('Connection attempt cancelled');
          this._mqttStatus = mqttStatus;
          this.notifyMqttStatus(mqttStatus);
        } catch (error) {
          if (!this.isCurrent(generation, adapter)) throw new Error('Connection attempt cancelled');
          console.error('Failed to fetch MQTT status:', error);
        }

        if (!this.isCurrent(generation, adapter)) {
          throw new Error('Connection attempt cancelled');
        }
        if (!this._passthroughMode) {
          this.startPolling(generation, adapter);
        }
      } catch (error) {
        if (this.isCurrent(generation, adapter)) {
          this.adapter = null;
          this.clearConnectionState();
          this.publishDisconnected();
          try {
            await adapter.disconnect();
          } catch (disconnectError) {
            console.warn('[ConnectionManager] Error cleaning up failed connection:', disconnectError);
          }
          throw error;
        }
        throw new Error('Connection attempt cancelled');
      }
    })();

    this.connectPromise = attempt;
    void attempt.then(
      () => {
        if (this.connectPromise === attempt) this.connectPromise = null;
      },
      () => {
        if (this.connectPromise === attempt) this.connectPromise = null;
      },
    );
    return attempt;
  }

  /** Disconnect from device. Concurrent callers share one physical close. */
  disconnect(): Promise<void> {
    if (this.disconnectPromise) {
      return this.disconnectPromise;
    }

    this.generation += 1;
    const adapter = this.adapter;
    const pendingConnect = this.connectPromise;
    this.connectPromise = null;
    this.adapter = null;
    this.clearConnectionState();
    this.publishDisconnected();

    const attempt = (async () => {
      let disconnectFailed = false;
      let disconnectError: unknown;
      try {
        await adapter?.disconnect();
      } catch (error) {
        disconnectFailed = true;
        disconnectError = error;
        console.warn('[ConnectionManager] Error during adapter disconnect:', error);
      }
      if (pendingConnect) {
        await pendingConnect.catch(() => undefined);
      }
      if (disconnectFailed) {
        throw disconnectError;
      }
    })();

    this.disconnectPromise = attempt;
    void attempt.then(
      () => {
        if (this.disconnectPromise === attempt) this.disconnectPromise = null;
      },
      () => {
        if (this.disconnectPromise === attempt) this.disconnectPromise = null;
      },
    );
    return attempt;
  }

  // =========================================================================
  // Passthrough Mode (for Terminal)
  // =========================================================================

  /**
   * Enable passthrough mode - pauses polling for terminal use
   */
  enablePassthrough(): void {
    this._passthroughMode = true;
    this.stopPolling();

    if (this.adapter) {
      this.adapter.setPassthroughMode(true);
    }
  }

  /**
   * Disable passthrough mode - resumes polling
   */
  disablePassthrough(): void {
    this._passthroughMode = false;

    if (this.adapter) {
      this.adapter.setPassthroughMode(false);
    }

    if (this.connected) {
      this.refreshStatus(); // nobody read it meanwhile: a fault of that time is still without its cause (R4-08)
      this.startPolling();
    }
  }

  // =========================================================================
  // Polling Control (for operations that need exclusive serial access)
  // =========================================================================

  /**
   * Pause polling temporarily for serial operations.
   * This pauses BOTH connectionManager and SerialAdapter polling.
   * Call resumePolling() when done.
   */
  pausePolling(): void {
    this.stopPolling();
    // Also stop the adapter's internal polling
    if (this.adapter) {
      this.adapter.setPassthroughMode(true);
    }
  }

  /**
   * Resume polling after pausePolling().
   * Only resumes if not in passthrough mode.
   */
  resumePolling(): void {
    // Resume adapter polling first
    if (this.adapter && !this._passthroughMode) {
      this.adapter.setPassthroughMode(false);
    }
    if (!this._passthroughMode && this.connected) {
      this.startPolling();
    }
  }

  // =========================================================================
  // Data Access (for Terminal)
  // =========================================================================

  /**
   * Send raw data (for terminal)
   */
  async sendRaw(data: string): Promise<void> {
    const adapter = this.adapter;
    if (!adapter) {
      throw new Error('Not connected');
    }
    const generation = this.generation;
    await adapter.sendRaw(data);
    if (this._passthroughMode && this.isCurrent(generation, adapter) && /[\r\n]$/.test(data)) {
      void this.readTerminalStatus(generation, adapter);
    }
  }

  /** With the Terminal open polling is off: the state after a line of the person is read once, without showing it in the Terminal. */
  private async readTerminalStatus(generation: number, adapter: SerialAdapter): Promise<void> {
    const status = await adapter.readStatusAfterTerminalLine(STATUS_PASS_TIMEOUT_MS).catch(() => null);
    if (status === null || !this.isCurrent(generation, adapter) || !this.connected) return;
    this._status = status;
    this.notifyStatus(status);
  }

  /**
   * Get receive buffer (for terminal)
   */
  getRxBuffer(): string {
    return this.adapter?.getRxBuffer() ?? '';
  }

  /**
   * Clear receive buffer
   */
  clearRxBuffer(): void {
    this.adapter?.clearRxBuffer();
  }

  // =========================================================================
  // Status Polling
  // =========================================================================

  private startPolling(generation = this.generation, adapter = this.adapter): void {
    if (this.pollInterval !== null || this._passthroughMode || !adapter || this.hidden()) {
      return;
    }

    // Start polling after a short delay to let serial buffer settle
    // Don't poll immediately to avoid conflicts with recent commands
    this.pollInterval = setInterval(
      () => {
        void this.poll(generation, adapter);
      },
      this.framedOf(adapter)?.linkStatus().source === 'events' ? this.RECONCILE_INTERVAL : this.POLL_INTERVAL,
    );
  }

  private stopPolling(): void {
    if (this.pollInterval !== null) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
  }

  /** Reads the status now, not at the next pass: a device that pushes its state says that it faulted, and only the status says why. */
  refreshStatus(): void {
    // a pass in flight can have read the status of before
    if (this.pollInFlight) this.pollAgain = true;
    else if (this.adapter) void this.poll(this.generation, this.adapter);
  }

  private pollAgain = false;
  /** The board pushed another state while a pass was in flight: the status of that pass can be of before. */
  private stateMoved = false;

  private async poll(generation: number, adapter: SerialAdapter): Promise<void> {
    if (!this.isCurrent(generation, adapter) || !this.connected || this._passthroughMode || this.pollInFlight || this.hidden()) {
      return;
    }

    this.pollInFlight = true;
    this.stateMoved = false;
    try {
      const status = await adapter.getStatus(STATUS_PASS_TIMEOUT_MS);
      if (!this.isCurrent(generation, adapter) || this._passthroughMode || this.stateMoved) return;
      this._status = status;
      this.notifyStatus(status);
      const runtimeSnapshot = await adapter.getRuntimeSnapshot();
      if (!this.isCurrent(generation, adapter) || this._passthroughMode) return;
      this._runtimeSnapshot = runtimeSnapshot;
      this.notifyRuntimeSnapshot(runtimeSnapshot);
      const mqttStatus = await adapter.getMqttStatus();
      if (!this.isCurrent(generation, adapter) || this._passthroughMode) return;
      this._mqttStatus = mqttStatus;
      this.notifyMqttStatus(mqttStatus);
    } catch (e) {
      // Silently ignore poll errors
      console.debug('Poll error:', e);
    } finally {
      this.pollInFlight = false;
      if (this.pollAgain) {
        this.pollAgain = false;
        this.refreshStatus();
      }
    }
  }

  /**
   * Force a refresh of system info
   */
  async refreshSystemInfo(): Promise<SystemInfo | null> {
    const adapter = this.adapter;
    const generation = this.generation;
    if (!adapter?.connected) {
      return null;
    }

    try {
      const systemInfo = await adapter.getSystemInfo();
      if (!this.isCurrent(generation, adapter)) {
        return null;
      }
      this._systemInfo = systemInfo;
      this.notifySystemInfo(systemInfo);
      return systemInfo;
    } catch (e) {
      if (!this.isCurrent(generation, adapter)) {
        return null;
      }
      console.error('Failed to refresh system info:', e);
      return null;
    }
  }

  async refreshCommunicationMap(): Promise<CommunicationMapEntry[]> {
    const adapter = this.adapter;
    const generation = this.generation;
    if (!adapter?.connected) {
      return [];
    }

    try {
      const communicationMap = await adapter.getCommunicationMap();
      if (!this.isCurrent(generation, adapter)) {
        return [];
      }
      this._communicationMap = communicationMap;
      this.notifyCommunicationMap(communicationMap);
      return communicationMap;
    } catch (e) {
      if (!this.isCurrent(generation, adapter)) {
        return [];
      }
      console.error('Failed to refresh communication map:', e);
      return this._communicationMap;
    }
  }

  async setModbusAddress(index: number, address: number): Promise<void> {
    if (!this.adapter?.connected) {
      throw new Error('Not connected');
    }

    // also after a failure: the board says which address it has
    await this.adapter.setModbusAddress(index, address).finally(() => this.refreshCommunicationMap());
  }

  async clearModbusAddress(index: number): Promise<void> {
    if (!this.adapter?.connected) {
      throw new Error('Not connected');
    }

    await this.adapter.clearModbusAddress(index).finally(() => this.refreshCommunicationMap());
  }

  // =========================================================================
  // Subscription Management
  // =========================================================================

  /**
   * Subscribe to connection state changes
   */
  onConnectionChange(callback: ConnectionCallback): () => void {
    this.connectionCallbacks.add(callback);
    // Immediately notify current state
    callback(this.connected);
    return () => this.connectionCallbacks.delete(callback);
  }

  /**
   * Subscribe to status updates
   */
  onStatusUpdate(callback: StatusCallback): () => void {
    this.statusCallbacks.add(callback);
    // Immediately notify if we have cached data
    if (this._status) {
      callback(this._status);
    }
    return () => this.statusCallbacks.delete(callback);
  }

  onRuntimeSnapshotUpdate(callback: RuntimeSnapshotCallback): () => void {
    this.runtimeSnapshotCallbacks.add(callback);
    if (this._runtimeSnapshot) {
      callback(this._runtimeSnapshot);
    }
    return () => this.runtimeSnapshotCallbacks.delete(callback);
  }

  /**
   * Subscribe to system info updates
   */
  onSystemInfoUpdate(callback: SystemInfoCallback): () => void {
    this.systemInfoCallbacks.add(callback);
    // Immediately notify if we have cached data
    if (this._systemInfo) {
      callback(this._systemInfo);
    }
    return () => this.systemInfoCallbacks.delete(callback);
  }

  onCommunicationMapUpdate(callback: CommunicationMapCallback): () => void {
    this.communicationMapCallbacks.add(callback);
    callback(this._communicationMap);
    return () => this.communicationMapCallbacks.delete(callback);
  }

  onMqttStatusUpdate(callback: MqttStatusCallback): () => void {
    this.mqttStatusCallbacks.add(callback);
    callback(this._mqttStatus);
    return () => this.mqttStatusCallbacks.delete(callback);
  }

  private notifyConnectionChange(connected: boolean): void {
    this.connectionCallbacks.forEach((cb) => cb(connected));
  }

  private notifyStatus(status: StatusInfo): void {
    this.statusCallbacks.forEach((cb) => cb(status));
  }

  private notifyRuntimeSnapshot(snapshot: RuntimeSnapshot): void {
    this.runtimeSnapshotCallbacks.forEach((cb) => cb(snapshot));
  }

  private notifySystemInfo(info: SystemInfo): void {
    this.systemInfoCallbacks.forEach((cb) => cb(info));
  }

  private notifyCommunicationMap(entries: CommunicationMapEntry[]): void {
    this.communicationMapCallbacks.forEach((cb) => cb(entries));
  }

  private notifyMqttStatus(status: MqttRuntimeStatus | null): void {
    this.mqttStatusCallbacks.forEach((cb) => cb(status));
  }

  // =========================================================================
  // Upload (delegates to adapter)
  // =========================================================================

  async provisionProjectConfig(config: ZPLCProjectConfig, trace?: UploadTraceCallback): Promise<void> {
    if (!this.adapter?.connected) {
      throw new Error('Not connected');
    }

    await this.adapter.provisionProjectConfig(config, trace);
  }

  /**
   * Triggers WiFi / network bring-up after the program is loaded.
   * Best-effort: never throws. Call without await to keep it non-blocking.
   */
  async triggerNetworkBringUp(config: ZPLCProjectConfig): Promise<void> {
    if (!this.adapter?.connected) {
      return;
    }
    await this.adapter.triggerNetworkBringUp(config);
  }

  /**
   * Upload bytecode to device
   * NOTE: Caller should use pausePolling()/resumePolling() to manage polling
   */
  async deployProgram(bytecode: Uint8Array, projectBoard: string | undefined, options?: LoadProgramOptions): Promise<void> {
    const adapter = this.adapter;
    const generation = this.generation;
    if (!adapter || !this.connected) {
      throw new DeviceAdmissionError(DEVICE_ADMISSION_CODE.PREFLIGHT_STALE);
    }

    const handshake = parseDeviceHandshake(this._systemInfo);
    validateHardwareDeployAdmission(bytecode, projectBoard, handshake);
    if (!this.isCurrent(generation, adapter) || !this.connected) {
      throw new DeviceAdmissionError(DEVICE_ADMISSION_CODE.PREFLIGHT_STALE);
    }

    let freshSystemInfo: unknown;
    try {
      freshSystemInfo = await adapter.getSystemInfo();
    } catch {
      throw new DeviceAdmissionError(DEVICE_ADMISSION_CODE.PREFLIGHT_STALE);
    }
    if (!this.isCurrent(generation, adapter) || !this.connected) {
      throw new DeviceAdmissionError(DEVICE_ADMISSION_CODE.PREFLIGHT_STALE);
    }
    validateHardwareDeployAdmission(bytecode, projectBoard, parseDeviceHandshake(freshSystemInfo));
    if (!this.isCurrent(generation, adapter) || !this.connected) {
      throw new DeviceAdmissionError(DEVICE_ADMISSION_CODE.PREFLIGHT_STALE);
    }

    // A program is replaced while the runtime is stopped (RT-023), and only the person stops it: the dialog said so, or nothing is sent.
    const isStopped = async () => !['running', 'paused'].includes(deriveHardwareDebugState(await adapter.getStatus()).vmState);
    let stopped: boolean;
    let hadProgram: boolean;
    try {
      stopped = await isStopped();
      hadProgram = await adapter.holdsProgram();
    } catch {
      throw new DeviceAdmissionError(DEVICE_ADMISSION_CODE.PREFLIGHT_STALE);
    }
    if (!stopped) {
      if (!options?.stopAccepted) throw new DeviceAdmissionError(DEVICE_ADMISSION_CODE.RUNNING);
      try {
        await adapter.stop();
      } catch {
        throw new DeviceAdmissionError(DEVICE_ADMISSION_CODE.STOP_FAILED);
      }
    }

    try {
      await adapter.loadProgram(bytecode, options);
    } catch (error) {
      if (error instanceof DeployInterruptedError)
        throw new DeviceAdmissionError(
          error.programKept ? DEVICE_ADMISSION_CODE.STOP_INTERRUPTED_KEPT : DEVICE_ADMISSION_CODE.STOP_INTERRUPTED_UNKNOWN,
        );
      if (error instanceof StopCancelledError || error instanceof StopInterruptedError)
        throw new DeviceAdmissionError(DEVICE_ADMISSION_CODE.STOP_INTERRUPTED_KEPT);
      // Only a refusal says what the board holds. After a lost answer it can have taken the program, and nothing it says later tells it.
      // FAILED is no refusal at the commit: the device can have stored the new program, or cleared both (lk_program_commit, shell_cmds.c).
      const refused = error instanceof LinkError && !(error.request === 'PROGRAM_COMMIT' && error.errorName === 'FAILED');
      if (refused && this.isCurrent(generation, adapter) && (await isStopped().catch(() => false)))
        throw new DeviceAdmissionError(
          hadProgram ? DEVICE_ADMISSION_CODE.PROGRAM_KEPT : DEVICE_ADMISSION_CODE.PROGRAM_REFUSED,
          error.message,
        );
      throw new DeviceAdmissionError(DEVICE_ADMISSION_CODE.RESULT_UNKNOWN);
    }
    if (!this.isCurrent(generation, adapter) || !this.connected) {
      throw new DeviceAdmissionError(DEVICE_ADMISSION_CODE.RESULT_UNKNOWN);
    }
  }

  /**
   * Start PLC execution
   */
  async start(): Promise<void> {
    if (!this.adapter?.connected) {
      throw new Error('Not connected');
    }
    await this.adapter.start();
  }

  /**
   * Stop PLC execution
   */
  async stop(): Promise<void> {
    if (!this.adapter?.connected) {
      throw new Error('Not connected');
    }
    await this.adapter.stop();
  }

  /**
   * Reset PLC
   */
  async reset(): Promise<void> {
    if (!this.adapter?.connected) {
      throw new Error('Not connected');
    }
    await this.adapter.reset();
  }
}

// Singleton instance
export const connectionManager = new ConnectionManager();
