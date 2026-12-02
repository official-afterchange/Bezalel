// Preload des fenêtres de la pipette d'écran (une par écran)
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('eyedropperOverlay', {
    // callback({ png: Uint8Array, scaleX, scaleY, cursor }) : capture de cet écran
    onInit: (callback: (data: unknown) => void) => ipcRenderer.once('eyedropper:init', (_event, data) => callback(data)),
    ready: () => ipcRenderer.send('eyedropper:ready'),
    pick: (hex: string | null) => ipcRenderer.send('eyedropper:result', hex),
    cancel: () => ipcRenderer.send('eyedropper:result', null)
})
