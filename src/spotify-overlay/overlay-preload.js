const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlayApi', {
  onState: (cb) => ipcRenderer.on('slocal:state', (_e, s) => cb(s)),
  command: (cmd) => ipcRenderer.send('splocal:command-req', cmd),
  hide: () => ipcRenderer.send('splocal:overlay-hide'),
});
