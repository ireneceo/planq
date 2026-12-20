// 코드 입력 창에 여는 것은 두 개뿐 — 코드 보내기 · 문구 받기(Node·파일 접근 없음)
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('cue', {
  pair: (code) => ipcRenderer.invoke('cue:pair', String(code || '')),
  strings: () => ipcRenderer.invoke('cue:strings'),
});
