const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld('versions', {
    node: () => process.versions.node,
    chrome: () => process.versions.chrome,
    electron: () => process.versions.electron,
    ping: () => ipcRenderer.invoke('ping')
})

contextBridge.exposeInMainWorld('skinFiles', {
    // Renvoie [{ name, data: Uint8Array }] (tableau vide si annulé)
    import: () => ipcRenderer.invoke('skin:import')
})

contextBridge.exposeInMainWorld('windowControls', {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
    onMaximizedChange: (callback) => {
        ipcRenderer.on('window:maximized-changed', (_event, isMaximized) => callback(isMaximized))
    }
})
