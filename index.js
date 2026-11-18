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

// Import de skins : ouvre le sélecteur de fichiers et renvoie le contenu des PNG choisis
ipcMain.handle('skin:import', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
        title: 'Import skin',
        filters: [{ name: 'Minecraft skin', extensions: ['png'] }],
        properties: ['openFile', 'multiSelections']
    })
    if (canceled) return []

    return Promise.all(filePaths.map(async (filePath) => ({
        name: path.basename(filePath),
        data: await fs.readFile(filePath)
    })))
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
