// Loaded into the main process of the development host by one journey (NODE_OPTIONS): the page asks for what only the main process or a
// window manager can do, and the private display has no window manager.
const listen = () => {
  const { app, BrowserWindow } = require('electron');
  if (!app) return void setImmediate(listen); // this early the name is still the npm package, not the module of Electron
  app.on('web-contents-created', (_event, contents) => {
    contents.on('console-message', (event) => {
      if (event.message === 'journey: minimise the window') BrowserWindow.fromWebContents(contents).minimize();
      if (event.message === 'journey: show the window') BrowserWindow.fromWebContents(contents).restore();
    });
  });
};
listen();
