const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld('versions', {
    node: () => process.versions.node,
    chrome: () => process.versions.chrome,
    electron: () => process.versions.electron,
    ping: () => ipcRenderer.invoke('ping')
})

contextBridge.exposeInMainWorld('skinFiles', {
    // Lit les fichiers choisis dans le sélecteur → [{ name, path, data: Uint8Array }]
    read: (filePaths) => ipcRenderer.invoke('fs:read-files', filePaths),
    // options : { filePath, data: Uint8Array (PNG) } → chemin écrit
    export: (options) => ipcRenderer.invoke('skin:export', options)
})

// Parcours des dossiers pour le sélecteur de fichiers de l'app (file-picker.js)
contextBridge.exposeInMainWorld('fileSystem', {
    places: () => ipcRenderer.invoke('fs:places'),
    list: (dirPath, options) => ipcRenderer.invoke('fs:list', dirPath, options),
    mkdir: (parentDir, name) => ipcRenderer.invoke('fs:mkdir', parentDir, name),
    thumbnail: (filePath) => ipcRenderer.invoke('fs:thumbnail', filePath),
    // Explorateur du système en secours → liste de chemins (vide si annulé)
    systemDialog: (options) => ipcRenderer.invoke('dialog:system', options)
})

contextBridge.exposeInMainWorld('recentProjects', {
    list: () => ipcRenderer.invoke('recent:list'),
    add: (entry) => ipcRenderer.invoke('recent:add', entry),
    remove: (filePath) => ipcRenderer.invoke('recent:remove', filePath),
    // → { name, path, data: Uint8Array }
    open: (filePath) => ipcRenderer.invoke('recent:open', filePath)
})

contextBridge.exposeInMainWorld('screenPicker', {
    // → { hex: '#RRGGBB' | null } ou { error: 'capture-failed' }
    pick: () => ipcRenderer.invoke('eyedropper:pick')
})

contextBridge.exposeInMainWorld('appPalettes', {
    load: () => ipcRenderer.invoke('palettes:load'),
    save: (palettes) => ipcRenderer.invoke('palettes:save', palettes)
})

contextBridge.exposeInMainWorld('projectFiles', {
    // options : { filePath, content } → { filePath, name }
    save: (options) => ipcRenderer.invoke('project:save', options)
})

// Fichiers ouverts depuis le système (double-clic sur un .bzl) : gardés jusqu'à ce que l'interface écoute
let openFilesListener = null
const queuedFiles = []
ipcRenderer.on('app:open-files', (_event, files) => {
    if (openFilesListener) openFilesListener(files)
    else queuedFiles.push(...files)
})

contextBridge.exposeInMainWorld('appEvents', {
    onOpenFiles: (callback) => {
        openFilesListener = callback
        if (queuedFiles.length) callback(queuedFiles.splice(0))
    }
})

contextBridge.exposeInMainWorld('windowControls', {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
    onMaximizedChange: (callback) => {
        ipcRenderer.on('window:maximized-changed', (_event, isMaximized) => callback(isMaximized))
    }
})
