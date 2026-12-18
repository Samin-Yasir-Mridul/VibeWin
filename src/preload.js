const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('vibe', {
  pathForFile: (file) => webUtils.getPathForFile(file),
  expandPaths: (paths) => ipcRenderer.invoke('expand-paths', paths),
  openDialog: () => ipcRenderer.invoke('open-dialog'),
  readMeta: (p, withCover) => ipcRenderer.invoke('read-meta', p, withCover),
  readFile: (p) => ipcRenderer.invoke('read-file', p),
  setFullScreen: (flag) => ipcRenderer.invoke('set-fullscreen', flag),
  onFullScreenChange: (cb) => ipcRenderer.on('fullscreen-changed', (_e, flag) => cb(Boolean(flag))),
  onMediaCommand: (cb) => ipcRenderer.on('media-command', (_e, cmd) => cb(cmd)),
  sendPlaybackState: (state) => ipcRenderer.send('playback-state', state),
});
