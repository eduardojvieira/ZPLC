// Loaded into the main process of the development host by one journey (NODE_OPTIONS): the page asks for what only the main process or a
// window manager can do, and the private display has no window manager.
const { app } = require('electron');
app.on('browser-window-created', (_event, window) => {
  window.webContents.on('console-message', (event) => {
    if (event.message === 'journey: minimise the window') window.minimize();
    if (event.message === 'journey: show the window') window.restore();
  });
});
