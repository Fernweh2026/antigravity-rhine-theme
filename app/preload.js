// Preload for the Rhine splash settings window.
// Exposes a minimal, explicit config API to the renderer (contextIsolation on).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rhineConfig', {
  load: () => ipcRenderer.invoke('config:load'),
  loadDsh: () => ipcRenderer.invoke('config:load-dsh'),
  save: (cfg) => ipcRenderer.invoke('config:save', cfg),
  reset: () => ipcRenderer.invoke('config:reset'),
  preview: () => ipcRenderer.invoke('config:preview'),
  close: () => ipcRenderer.invoke('app:close-settings'),
});
