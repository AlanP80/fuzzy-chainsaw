const { contextBridge, ipcRenderer } = require('electron');

const on = (ch, fn) => ipcRenderer.on(ch, (_e, ...a) => fn(...a));

contextBridge.exposeInMainWorld('zinny', {
  state: () => ipcRenderer.invoke('state'),
  setKey: (k) => ipcRenderer.invoke('set-key', k),
  send: (t) => ipcRenderer.invoke('send', t),
  setVoice: (v) => ipcRenderer.invoke('set-voice', v),
  setSize: (p) => ipcRenderer.invoke('set-size', p),
  setPos: (p) => ipcRenderer.invoke('set-pos', p),
  clearHistory: () => ipcRenderer.invoke('clear-history'),
  ignoreMouse: (b) => ipcRenderer.send('ignore-mouse', b),
  focus: () => ipcRenderer.send('focus'),
  onDelta: (f) => on('chat-delta', f),
  onMood: (f) => on('chat-mood', f),
  onCharacter: (f) => on('character', f),
  onSize: (f) => on('size', f),
  onResetPos: (f) => on('reset-pos', f),
  onOpenChat: (f) => on('open-chat', f),
  onNeedKey: (f) => on('need-key', f),
  onVoice: (f) => on('voice', f),
  onHistoryCleared: (f) => on('history-cleared', f),
});
