const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('lt4', {
  call: async (n, ...a) => { const r = await ipcRenderer.invoke('api', n, a); if (r.error) throw Object.assign(new Error(r.error), { code: r.code }); return r.ok; },
  on: f => ipcRenderer.on('ev', (e, t, d) => f(t, d)),
  path: f => webUtils.getPathForFile(f)
});
