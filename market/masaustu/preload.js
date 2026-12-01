const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('marketim', {
  info: () => ipcRenderer.invoke('info'),
  suggest: () => ipcRenderer.invoke('suggest'),
  pick: () => ipcRenderer.invoke('pick'),
  setFolder: (p) => ipcRenderer.invoke('setFolder', p),
  loadAll: () => ipcRenderer.invoke('loadAll'),
  save: (json) => ipcRenderer.invoke('save', json),
  saveSync: (json) => ipcRenderer.sendSync('saveSync', json),
  backup: (json) => ipcRenderer.invoke('backup', json),
  refocus: () => ipcRenderer.send('refocus'),
  printers: () => ipcRenderer.invoke('printers'),
  attn: (t, b) => ipcRenderer.send('attn', t, b),
  onChanged: (cb) => ipcRenderer.on('changed', () => cb()),
});
