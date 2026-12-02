// Preload de la fenêtre principale : API exposées à l'interface (types : src/ts/types/globals.d.ts)
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('versions', {
    node: () => process.versions.node,
    chrome: () => process.versions.chrome,
    electron: () => process.versions.electron,
    ping: () => ipcRenderer.invoke('ping')
})

// Nom et version de l'app (boîte "À propos")
contextBridge.exposeInMainWorld('appInfo', {
    get: () => ipcRenderer.invoke('app:info')
})

contextBridge.exposeInMainWorld('skinFiles', {
    // Lit les fichiers choisis dans le sélecteur → [{ name, path, data: Uint8Array }]
    read: (filePaths: string[]) => ipcRenderer.invoke('fs:read-files', filePaths),
    // options : { filePath, data: Uint8Array (PNG) } → chemin écrit
    export: (options: { filePath: string; data: Uint8Array }) => ipcRenderer.invoke('skin:export', options)
})

// Parcours des dossiers pour le sélecteur de fichiers de l'app (file-picker.js)
contextBridge.exposeInMainWorld('fileSystem', {
    places: () => ipcRenderer.invoke('fs:places'),
    list: (dirPath: string, options?: { extensions?: string[] }) => ipcRenderer.invoke('fs:list', dirPath, options),
    mkdir: (parentDir: string, name: string) => ipcRenderer.invoke('fs:mkdir', parentDir, name),
    thumbnail: (filePath: string) => ipcRenderer.invoke('fs:thumbnail', filePath),
    // Explorateur du système en secours → liste de chemins (vide si annulé)
    systemDialog: (options: object) => ipcRenderer.invoke('dialog:system', options)
})

contextBridge.exposeInMainWorld('recentProjects', {
    list: () => ipcRenderer.invoke('recent:list'),
    add: (entry: object) => ipcRenderer.invoke('recent:add', entry),
    remove: (filePath: string) => ipcRenderer.invoke('recent:remove', filePath),
    // → { name, path, data: Uint8Array }
    open: (filePath: string) => ipcRenderer.invoke('recent:open', filePath)
})

contextBridge.exposeInMainWorld('screenPicker', {
    // → { hex: '#RRGGBB' | null } ou { error: 'capture-failed' }
    pick: () => ipcRenderer.invoke('eyedropper:pick')
})

contextBridge.exposeInMainWorld('appPalettes', {
    load: () => ipcRenderer.invoke('palettes:load'),
    save: (palettes: unknown) => ipcRenderer.invoke('palettes:save', palettes)
})

contextBridge.exposeInMainWorld('projectFiles', {
    // options : { filePath, content } → { filePath, name }
    save: (options: { filePath: string; content: string }) => ipcRenderer.invoke('project:save', options)
})

// Fichiers ouverts depuis le système (double-clic sur un .bzl) : gardés jusqu'à ce que l'interface écoute
let openFilesListener: ((files: string[]) => void) | null = null
const queuedFiles: string[] = []
ipcRenderer.on('app:open-files', (_event, files) => {
    if (openFilesListener) openFilesListener(files)
    else queuedFiles.push(...files)
})

contextBridge.exposeInMainWorld('appEvents', {
    onOpenFiles: (callback: (files: string[]) => void) => {
        openFilesListener = callback
        if (queuedFiles.length) callback(queuedFiles.splice(0))
    }
})

contextBridge.exposeInMainWorld('windowControls', {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
    onMaximizedChange: (callback: (isMaximized: boolean) => void) => {
        ipcRenderer.on('window:maximized-changed', (_event, isMaximized: boolean) => callback(isMaximized))
    },
    // La fenêtre va se fermer : l'interface vérifie les onglets non enregistrés puis appelle confirmClose()
    onCloseRequested: (callback: () => void) => {
        ipcRenderer.on('app:close-requested', () => callback())
    },
    confirmClose: () => ipcRenderer.send('app:confirm-close')
})
