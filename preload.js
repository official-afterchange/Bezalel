const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld('versions', {
    node: () => process.versions.node,
    chrome: () => process.versions.chrome,
    electron: () => process.versions.electron,
    ping: () => ipcRenderer.invoke('ping')
})

contextBridge.exposeInMainWorld('skinFiles', {
    // Renvoie [{ name, path, data: Uint8Array }] (tableau vide si annulé)
    import: () => ipcRenderer.invoke('skin:import'),
    // options : { defaultName, data: Uint8Array (PNG) } → chemin enregistré ou null si annulé
    export: (options) => ipcRenderer.invoke('skin:export', options)
})

contextBridge.exposeInMainWorld('projectFiles', {
    // options : { filePath, defaultName, content, saveAs } → { filePath, name } ou null si annulé
    save: (options) => ipcRenderer.invoke('project:save', options)
})

contextBridge.exposeInMainWorld('windowControls', {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
    onMaximizedChange: (callback) => {
        ipcRenderer.on('window:maximized-changed', (_event, isMaximized) => callback(isMaximized))
    }
})
