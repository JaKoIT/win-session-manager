const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  loadConfig: () => ipcRenderer.invoke('load-config'),
  saveConfig: (config) => ipcRenderer.invoke('save-config', config),
  startRdp: (params) => ipcRenderer.invoke('start-rdp', params),
  startSsh: (params) => ipcRenderer.invoke('start-ssh', params),
  startPs: (params) => ipcRenderer.invoke('start-ps', params),
  pingHost: (host) => ipcRenderer.invoke('ping-host', host),
  keepassAvailable: () => ipcRenderer.invoke('keepass-available'),
  keepassGetCredentials: (url) => ipcRenderer.invoke('keepass-get-credentials', url),
  selectKdbx: () => ipcRenderer.invoke('select-kdbx'),
  saveMasterPassword: (pw) => ipcRenderer.invoke('save-master-password', pw),
  getMasterPassword: () => ipcRenderer.invoke('get-master-password'),
  keepassSearch: (search) => ipcRenderer.invoke('keepass-search', search),
  keepassGetEntry: (entry) => ipcRenderer.invoke('keepass-get-entry', entry),
  saveKdbxPath: (path) => ipcRenderer.invoke('save-kdbx-path', path),
  checkFileExists: (path) => ipcRenderer.invoke('check-file-exists', path),
  openUrl: (url) => ipcRenderer.invoke('open-url', url),
  exportConfig: (groupIndex) => ipcRenderer.invoke('export-config', groupIndex),
  importConfig: () => ipcRenderer.invoke('import-config')
})