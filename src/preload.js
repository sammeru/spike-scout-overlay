const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('scout', {
  on: (ch, cb) => ['lobby', 'status', 'clickthrough'].includes(ch) && ipcRenderer.on(ch, (_, d) => cb(d)),
  hide: () => ipcRenderer.send('hide'),
  clickThrough: on => ipcRenderer.send('clickthrough', !!on),
  ready: () => ipcRenderer.send('ready')
});
