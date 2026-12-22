const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('lt4', {
  call: (m, ...a) => ipcRenderer.invoke('call', m, a),
  on: f => ipcRenderer.on('event', (e, t, m) => f(t, m)),
  path: f => webUtils.getPathForFile(f)
});
