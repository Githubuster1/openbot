const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('openbotNative', {
  platform: process.platform,
  call: (method, args) => ipcRenderer.invoke('ob:call', method, args),
  on: (fn) => ipcRenderer.on('ob:event', (_e, ev, data) => fn(ev, data)),
});
