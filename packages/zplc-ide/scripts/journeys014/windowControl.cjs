// Loaded into the main process of the development host by one journey (NODE_OPTIONS): the page asks for what only the main process can do.
// The private display has no window manager, so nothing minimises or covers a window there. `leave` hides it, which ZPLC hears as it does a
// minimised one (`tellMinimised` in electron/windowGuards.ts); `cover` hides it without ZPLC hearing it, which leaves the page as another
// application over the window does on some systems: not shown, and its timers slowed.
const listen = () => {
  const { app, BrowserWindow } = require('electron');
  if (!app) return; // the workers of the application load this file too
  app.on('web-contents-created', (_event, contents) => {
    contents.on('console-message', ({ message }) => {
      const window = BrowserWindow.fromWebContents(contents);
      if (message === 'journey: leave') window.hide();
      if (message === 'journey: show') window.show();
      if (message !== 'journey: cover') return;
      const heard = window.listeners('hide');
      window.removeAllListeners('hide');
      window.hide();
      setTimeout(() => heard.forEach((listener) => window.on('hide', listener)), 500);
    });
  });
};
// before the first turn of the loop the name `electron` is the npm package, and Node would remember that
setImmediate(listen);
