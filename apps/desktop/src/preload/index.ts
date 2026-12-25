import type { ProvidersState } from '@rumpus/protocol';
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { ReportToast, RumpusBridge, UpdateState } from '../shared/bridge.js';

// The core's port arrives here; it is handed to the page, which talks to the core directly.
ipcRenderer.on('rumpus:port', (event) => {
  window.postMessage({ rumpus: 'port' }, window.location.origin === 'null' ? '*' : window.location.origin, event.ports);
});

const bridge: RumpusBridge = {
  shell: {
    pickFolder: () => ipcRenderer.invoke('shell:pickFolder'),
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
    openFile: (url) => ipcRenderer.invoke('shell:openFile', url),
    openFolder: (path) => ipcRenderer.invoke('shell:openFolder', path),
    showInFolder: (path) => ipcRenderer.invoke('shell:showInFolder', path),
    pathOf: (file) => webUtils.getPathForFile(file),
    copy: (text) => ipcRenderer.invoke('shell:copy', text),
    saveFile: (name, data) => ipcRenderer.invoke('shell:saveFile', name, data),
    appInfo: () => ipcRenderer.invoke('shell:appInfo'),
    setTitleBar: (colors) => ipcRenderer.invoke('shell:setTitleBar', colors),
    setZoom: (factor) => ipcRenderer.invoke('shell:setZoom', factor),
    notify: (title, body, silent) => ipcRenderer.invoke('shell:notify', title, body, silent === true),
    setActivity: (activity) => ipcRenderer.invoke('shell:setActivity', activity),
    setBackground: (background) => ipcRenderer.invoke('shell:setBackground', background),
    onShown: (listener) => {
      const h = (_e: unknown, shown: boolean) => listener(shown === true);
      ipcRenderer.on('window:shown', h);
      return () => ipcRenderer.off('window:shown', h);
    },
  },
  toast: {
    show: (toast) => ipcRenderer.invoke('toast:show', toast),
    onShow: (listener) => {
      const h = (_e: unknown, toast: ReportToast) => listener(toast);
      ipcRenderer.on('toast:data', h);
      return () => ipcRenderer.off('toast:data', h);
    },
    pending: () => ipcRenderer.invoke('toast:pending'),
    open: (id) => ipcRenderer.invoke('toast:open', id),
    hide: () => ipcRenderer.invoke('toast:hide'),
    solid: (on) => ipcRenderer.invoke('toast:solid', on),
    onOpen: (listener) => {
      const h = (_e: unknown, id: string) => listener(id);
      ipcRenderer.on('toast:open', h);
      return () => ipcRenderer.off('toast:open', h);
    },
  },
  links: {
    pending: () => ipcRenderer.invoke('link:pending'),
    onJoin: (listener) => {
      const h = (_e: unknown, link: string) => listener(link);
      ipcRenderer.on('link:join', h);
      return () => ipcRenderer.off('link:join', h);
    },
  },
  quick: {
    open: () => ipcRenderer.invoke('quick:open'),
    hide: () => ipcRenderer.invoke('quick:hide'),
    solid: (on) => ipcRenderer.invoke('quick:solid', on),
    openApp: () => ipcRenderer.invoke('quick:openApp'),
    setKey: (combo) => ipcRenderer.invoke('quick:setKey', combo),
    key: () => ipcRenderer.invoke('quick:key'),
    onKey: (listener) => {
      const h = (_e: unknown, combo: string) => listener(combo);
      ipcRenderer.on('quick:key', h);
      return () => ipcRenderer.off('quick:key', h);
    },
  },
  providers: {
    state: () => ipcRenderer.invoke('providers:state'),
    save: (input) => ipcRenderer.invoke('providers:save', input),
    remove: (id) => ipcRenderer.invoke('providers:remove', id),
    removeKey: (id, keyId) => ipcRenderer.invoke('providers:removeKey', id, keyId),
    models: (id) => ipcRenderer.invoke('providers:models', id),
    onChange: (listener) => {
      const h = (_e: unknown, state: ProvidersState) => listener(state);
      ipcRenderer.on('providers:changed', h);
      return () => ipcRenderer.off('providers:changed', h);
    },
  },
  updates: {
    state: () => ipcRenderer.invoke('update:state'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    onChange: (listener) => {
      const h = (_e: unknown, state: UpdateState) => listener(state);
      ipcRenderer.on('update:changed', h);
      return () => ipcRenderer.off('update:changed', h);
    },
  },
};

contextBridge.exposeInMainWorld('rumpus', bridge);
