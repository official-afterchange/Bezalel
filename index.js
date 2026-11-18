const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("node:path")
const fs = require("node:fs/promises")

const { updateElectronApp } = require('update-electron-app')

updateElectronApp() // ne fait rien en développement (app non empaquetée)

const createWindow = () => {
  const win = new BrowserWindow({
    width: 1372,
    height: 891,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    backgroundColor: '#1e1e1e',
    webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false
    },
    windowStatePersistence: {
        bounds: true,
        displayMode: false
    }
  })

  win.loadFile(path.join(__dirname, '/src/index.html'))

  // Prévient l'interface quand l'état agrandi change (double-clic, raccourcis, etc.)
  win.on('maximize', () => win.webContents.send('window:maximized-changed', true))
  win.on('unmaximize', () => win.webContents.send('window:maximized-changed', false))

  if (!app.isPackaged) win.webContents.openDevTools();
}

// Contrôles de la fenêtre sans cadre
ipcMain.on('window:minimize', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize()
})
ipcMain.on('window:toggle-maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    win.isMaximized() ? win.unmaximize() : win.maximize()
})
ipcMain.on('window:close', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close()
})

// Fichiers .bzl que l'utilisateur a choisis lui-même (ouverts ou enregistrés).
// L'interface ne peut réenregistrer sans dialogue que vers l'un de ces chemins.
const PROJECT_EXTENSION = '.bzl'
const knownProjectPaths = new Set()

// Import : skins (.png) et projets Bezalel (.bzl), renvoie le contenu des fichiers choisis
ipcMain.handle('skin:import', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
        title: 'Import skin or project',
        filters: [
            { name: 'Skins and Bezalel projects', extensions: ['png', 'bzl'] },
            { name: 'Minecraft skin', extensions: ['png'] },
            { name: 'Bezalel project', extensions: ['bzl'] }
        ],
        properties: ['openFile', 'multiSelections']
    })
    if (canceled) return []

    return Promise.all(filePaths.map(async (filePath) => {
        if (path.extname(filePath).toLowerCase() === PROJECT_EXTENSION) knownProjectPaths.add(filePath)
        return {
            name: path.basename(filePath),
            path: filePath,
            data: await fs.readFile(filePath)
        }
    }))
})

// Enregistrement d'un onglet en .bzl. Ouvre le dialogue si l'onglet n'a pas encore
// de fichier (ou pour "Enregistrer sous"), sinon réécrit le même fichier.
ipcMain.handle('project:save', async (event, { filePath, defaultName, content, saveAs }) => {
    if (typeof content !== 'string') throw new Error('Invalid project content')

    let target = !saveAs && knownProjectPaths.has(filePath) ? filePath : null
    if (!target) {
        const win = BrowserWindow.fromWebContents(event.sender)
        const result = await dialog.showSaveDialog(win, {
            title: 'Save tab',
            defaultPath: filePath || `${defaultName || 'Untitled'}${PROJECT_EXTENSION}`,
            filters: [{ name: 'Bezalel project', extensions: ['bzl'] }],
            properties: ['showOverwriteConfirmation']
        })
        if (result.canceled || !result.filePath) return null
        target = result.filePath
        if (path.extname(target).toLowerCase() !== PROJECT_EXTENSION) target += PROJECT_EXTENSION
    }

    await fs.writeFile(target, content, 'utf8')
    knownProjectPaths.add(target)
    return { filePath: target, name: path.basename(target, path.extname(target)) }
})

app.on('ready', () => {
    ipcMain.handle('ping', () => 'pong')
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    })
})
app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
})
