// the hidden page talks to the Mac side (tray, dialogs, screen list) only through these few calls
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  info: () => ipcRenderer.invoke('info'),
  sources: () => ipcRenderer.invoke('sources'),
  vdisplays: (sizes) => ipcRenderer.invoke('vdisplays', sizes),
  vdisplaysStop: () => ipcRenderer.invoke('vdisplays-stop'),
  askPair: (name) => ipcRenderer.invoke('ask-pair', name),
  status: (s) => ipcRenderer.send('status', s),
  onCommand: (fn) => ipcRenderer.on('command', (_e, c) => fn(c)),
});
