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
