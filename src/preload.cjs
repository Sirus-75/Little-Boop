const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('buddy', {
  call: (action, payload) => ipcRenderer.invoke('buddy:invoke', action, payload),
  on: callback => { ipcRenderer.on('buddy:event', (_, data) => callback(data)); }
});
