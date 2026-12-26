// 입력 창(코드 · API 키)에 여는 것은 두 개뿐 — 보내기 · 문구 받기(Node·파일 접근 없음)
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('cue', {
  submit: (text) => ipcRenderer.invoke('cue:submit', String(text || '')),
  strings: () => ipcRenderer.invoke('cue:strings'),
});
