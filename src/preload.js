const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  info: () => ipcRenderer.invoke('app:info'),

  launchRoblox: () => ipcRenderer.invoke('roblox:launch'),
  joinGame: (input, linkCode) => ipcRenderer.invoke('roblox:join', input, linkCode),

  getFlags: () => ipcRenderer.invoke('flags:get'),
  saveFlags: (flags) => ipcRenderer.invoke('flags:save', flags),

  listSkies: () => ipcRenderer.invoke('sky:list'),
  applySky: (name) => ipcRenderer.invoke('sky:apply', name),
  turnOffSky: () => ipcRenderer.invoke('sky:off'),
  importSky: () => ipcRenderer.invoke('sky:import'),
  openRbxcache: (arg) => ipcRenderer.invoke('rbxcache:open', arg),
  openRbxcacheFolder: (which) => ipcRenderer.invoke('rbxcache:openFolder', which),
  pickRbxcache: () => ipcRenderer.invoke('rbxcache:pick'),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),

  getLocal: () => ipcRenderer.invoke('splocal:get'),
  localCommand: (cmd) => ipcRenderer.invoke('splocal:command', cmd),
  setLocalOverlay: (on) => ipcRenderer.invoke('splocal:overlay', on),
  localOverlayState: () => ipcRenderer.invoke('splocal:overlayState'),
  onLocalState: (cb) => ipcRenderer.on('splocal:state', (_e, state) => cb(state)),
  onOverlayState: (cb) => ipcRenderer.on('splocal:overlay', (_e, on) => cb(on)),

  spotifyLogin: () => ipcRenderer.invoke('spotify:login'),
  spotifyLogout: () => ipcRenderer.invoke('spotify:logout'),
  spotifyStatus: () => ipcRenderer.invoke('spotify:status'),
  spotifyRequest: (method, endpoint, body) => ipcRenderer.invoke('spotify:request', method, endpoint, body),
  spotifyOpen: (uri) => ipcRenderer.invoke('spotify:open', uri),
});
