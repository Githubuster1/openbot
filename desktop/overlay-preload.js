const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('overlay', {
  onInit: (fn) => ipcRenderer.on('overlay:init', (_e, d) => fn(d)),
  onCursor: (fn) => ipcRenderer.on('overlay:cursor', (_e, d) => fn(d)),
});
