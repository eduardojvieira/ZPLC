// Loaded into the main process of the development host by one journey (NODE_OPTIONS): the page asks for what only the main process
// can do. The window is hidden and not minimised, because only a window manager minimises and the private display has none; both reach the
// page by the same way (`tellMinimised` in electron/windowGuards.ts).
const listen = () => {
  const { app, BrowserWindow } = require('electron');
  if (!app) return void setImmediate(listen); // this early the name is still the npm package, not the module of Electron
  app.on('web-contents-created', (_event, contents) => {
    contents.on('console-message', (event) => {
      if (event.message === 'journey: hide the window') BrowserWindow.fromWebContents(contents).hide();
      if (event.message === 'journey: show the window') BrowserWindow.fromWebContents(contents).show();
    });
  });
};
listen();
