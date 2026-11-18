// Preload des fenêtres de la pipette d'écran (une par écran)
const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld('eyedropperOverlay', {
    // callback({ png: Uint8Array, scaleX, scaleY }) : capture de cet écran
    onInit: (callback) => ipcRenderer.once('eyedropper:init', (_event, data) => callback(data)),
    ready: () => ipcRenderer.send('eyedropper:ready'),
    pick: (hex) => ipcRenderer.send('eyedropper:result', hex),
    cancel: () => ipcRenderer.send('eyedropper:result', null)
})
