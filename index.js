const { app, BrowserWindow, ipcMain, dialog, Menu } = require("electron");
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

/* =========================================================
   Données de l'app (AppData/bezalel) : projets récents et palettes globales
   ========================================================= */

const dataFile = (name) => path.join(app.getPath('userData'), name)

const readJson = async (name, fallback) => {
    try {
        return JSON.parse(await fs.readFile(dataFile(name), 'utf8'))
    } catch {
        return fallback
    }
}

const writeJson = async (name, value) => {
    await fs.mkdir(app.getPath('userData'), { recursive: true })
    await fs.writeFile(dataFile(name), JSON.stringify(value, null, 2), 'utf8')
}

const RECENT_FILE = 'recent-projects.json'
const RECENT_LIMIT = 12

// [{ filePath, name, thumbnail (PNG 8x8 en base64), lastOpened (ISO) }]
const readRecents = async () => {
    const list = await readJson(RECENT_FILE, [])
    return Array.isArray(list) ? list.filter((r) => typeof r?.filePath === 'string') : []
}

ipcMain.handle('recent:list', async () => {
    const recents = await readRecents()
    return Promise.all(recents.map(async (recent) => ({
        ...recent,
        exists: await fs.access(recent.filePath).then(() => true, () => false)
    })))
})

// Ajouté après un enregistrement ou une ouverture réussis (chemin choisi par l'utilisateur)
ipcMain.handle('recent:add', async (_event, { filePath, name, thumbnail }) => {
    if (!knownProjectPaths.has(filePath)) return
    const recents = (await readRecents()).filter((r) => r.filePath !== filePath)
    recents.unshift({
        filePath,
        name: String(name ?? path.basename(filePath, PROJECT_EXTENSION)).slice(0, 200),
        thumbnail: typeof thumbnail === 'string' && thumbnail.length < 10000 ? thumbnail : null,
        lastOpened: new Date().toISOString()
    })
    await writeJson(RECENT_FILE, recents.slice(0, RECENT_LIMIT))
})

ipcMain.handle('recent:remove', async (_event, filePath) => {
    await writeJson(RECENT_FILE, (await readRecents()).filter((r) => r.filePath !== filePath))
})

// Ouvre un projet récent : seulement un chemin présent dans la liste
ipcMain.handle('recent:open', async (_event, filePath) => {
    const recents = await readRecents()
    if (!recents.some((r) => r.filePath === filePath)) throw new Error('Unknown recent project')
    const data = await fs.readFile(filePath)
    knownProjectPaths.add(filePath)
    return { name: path.basename(filePath), path: filePath, data }
})

const PALETTES_FILE = 'palettes.json'

// Palettes globales (communes à tous les onglets) ; null si jamais enregistrées
ipcMain.handle('palettes:load', () => readJson(PALETTES_FILE, null))

ipcMain.handle('palettes:save', async (_event, palettes) => {
    if (!Array.isArray(palettes)) throw new Error('Invalid palettes')
    const clean = palettes.slice(0, 100).map((p) => ({
        name: String(p?.name ?? 'Palette').slice(0, 40),
        colors: (Array.isArray(p?.colors) ? p.colors : [])
            .filter((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 256)
    }))
    await writeJson(PALETTES_FILE, clean)
})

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

// Export d'un skin en PNG : toujours via le dialogue d'enregistrement
ipcMain.handle('skin:export', async (event, { defaultName, data }) => {
    if (!(data instanceof Uint8Array)) throw new Error('Invalid PNG data')
    const win = BrowserWindow.fromWebContents(event.sender)
    const result = await dialog.showSaveDialog(win, {
        title: 'Export skin as PNG',
        defaultPath: `${defaultName || 'skin'}.png`,
        filters: [{ name: 'PNG image', extensions: ['png'] }],
        properties: ['showOverwriteConfirmation']
    })
    if (result.canceled || !result.filePath) return null
    let target = result.filePath
    if (path.extname(target).toLowerCase() !== '.png') target += '.png'
    await fs.writeFile(target, data)
    return target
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
    // Pas de menu natif (la fenêtre est sans cadre) : ses raccourcis cachés (Ctrl+W, Ctrl+Z...)
    // entreraient en conflit avec ceux de l'éditeur
    Menu.setApplicationMenu(null)
    ipcMain.handle('ping', () => 'pong')
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    })
})
app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
})
