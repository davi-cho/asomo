import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("asomo", {
  state: () => ipcRenderer.invoke("settings:state"),
  save: (form: unknown, id?: string) => ipcRenderer.invoke("settings:save", form, id),
  remove: (id: string) => ipcRenderer.invoke("settings:remove", id),
  open: (id: string) => ipcRenderer.invoke("settings:open", id),
  setAutostart: (enabled: boolean) => ipcRenderer.invoke("settings:autostart", enabled),
  setMenuEntry: (enabled: boolean) => ipcRenderer.invoke("settings:menu-entry", enabled),
  setLanguage: (language?: string) => ipcRenderer.invoke("settings:language", language),
  quit: () => ipcRenderer.invoke("settings:quit"),
  chooseIcon: () => ipcRenderer.invoke("settings:choose-icon"),
  onChange: (changed: () => void) => ipcRenderer.on("settings:changed", () => changed()),
  onSelect: (selected: (id: string) => void) =>
    ipcRenderer.on("settings:select", (_event, id) => selected(id)),
});
