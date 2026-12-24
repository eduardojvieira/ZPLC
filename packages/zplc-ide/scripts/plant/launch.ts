/** The Electron flags of the plant capture's window (capture.ts withWindow). */
export function electronFlags(
  gpu: boolean,
  options: { port: number; cdpPort: number; profile: string; uncapped?: boolean; platform?: NodeJS.Platform },
): string[] {
  const shape = gpu
    ? // A window covered by another one must keep drawing: Chromium otherwise stops its animation frames.
      [
        '--window-size=1920,1080',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
        ...(options.uncapped ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []),
      ]
    : ['--headless', '--use-angle=swiftshader-webgl', '--use-gl=angle', '--enable-unsafe-swiftshader', `--zplc-smoke-port=${options.port}`];
  return [
    ...shape,
    // the X display the run was given (xvfb-run), as journeyApp.ts HOST_FLAGS: in a Wayland session ELECTRON_OZONE_PLATFORM_HINT
    // and XDG_SESSION_TYPE otherwise send Electron to a Wayland display the run took away, and the window never opens (F-073)
    ...((options.platform ?? process.platform) === 'linux' ? ['--ozone-platform=x11'] : []),
    '--lang=en-US',
    `--remote-debugging-port=${options.cdpPort}`,
    `--user-data-dir=${options.profile}`,
  ];
}

const NETWORK_CHANGED = 'net::ERR_NETWORK_CHANGED';

/**
 * Runs `task` in the page, after `reload` when it must find the page `fresh`. Chromium aborts every request in flight when a network
 * interface of the host comes or goes (a container that restarts), and a task whose modules were lost to that fails: it is started again
 * on a page loaded again, twice at most, and `note` says so each time. A task that fails any other way fails at once.
 */
export async function runSteady<T>(
  page: { errors: string[] },
  reload: () => Promise<void>,
  task: () => Promise<T>,
  note: (line: string) => void,
  fresh: boolean,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    if (fresh || attempt > 1) await reload();
    const before = page.errors.length;
    try {
      return await task();
    } catch (error) {
      if (attempt === 3 || !page.errors.slice(before).some((line) => line.includes(NETWORK_CHANGED))) throw error;
      note(`started again: try ${attempt} of 3 lost a module of the page to ${NETWORK_CHANGED}`);
    }
  }
}
