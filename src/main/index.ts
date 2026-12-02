// Processus principal d'Electron : fenêtre, fichiers, données de l'app et pipette d'écran.
// Compilé dans build/src/main/index.js (npm run build).
import { app, BrowserWindow, ipcMain, dialog, Menu, screen, desktopCapturer, type NativeImage, type FileFilter } from 'electron'
import path from 'node:path'
import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

// Racine de l'app (dossier du package.json) : ce fichier est dans build/src/main/
const APP_ROOT = path.join(__dirname, '..', '..', '..')

/* =========================================================
   Installation Windows (Squirrel) : associe les fichiers .bzl à Bezalel
   pour l'utilisateur courant (HKCU, pas besoin de droits administrateur).
   ========================================================= */

const handleSquirrelEvent = () => {
    if (process.platform !== 'win32') return false
    const event = process.argv[1]
    if (!event?.startsWith('--squirrel-')) return false

    // Squirrel place un lanceur stable à la racine de l'installation (il survit aux mises à jour)
    const launcher = path.resolve(path.dirname(process.execPath), '..', path.basename(process.execPath))
    const reg = (...args: string[]) => spawnSync('reg.exe', args, { windowsHide: true })
    const classes = 'HKCU\\Software\\Classes'

    if (event === '--squirrel-install' || event === '--squirrel-updated') {
        reg('add', `${classes}\\.bzl`, '/ve', '/d', 'Bezalel.Project', '/f')
        reg('add', `${classes}\\Bezalel.Project`, '/ve', '/d', 'Bezalel project', '/f')
        reg('add', `${classes}\\Bezalel.Project\\DefaultIcon`, '/ve', '/d', `"${launcher}",0`, '/f')
        reg('add', `${classes}\\Bezalel.Project\\shell\\open\\command`, '/ve', '/d', `"${launcher}" "%1"`, '/f')
    } else if (event === '--squirrel-uninstall') {
        reg('delete', `${classes}\\Bezalel.Project`, '/f')
        reg('delete', `${classes}\\.bzl`, '/f')
    }
    // Raccourcis du menu Démarrer / Bureau, puis l'installeur ferme l'app
    return require('electron-squirrel-startup')
}

if (handleSquirrelEvent()) {
    app.quit()
} else {
    startApp()
}

function startApp () {

const { updateElectronApp } = require('update-electron-app')

updateElectronApp() // ne fait rien en développement (app non empaquetée)

/* =========================================================
   Fichiers ouverts depuis le système (double-clic sur un .bzl ou un .png)
   ========================================================= */

const OPENABLE = /\.(bzl|png)$/i
let mainWindow: BrowserWindow | null = null
let pendingFiles: string[] = []

const filesFromArgv = (argv: string[]) => argv
    .slice(1)
    .filter((arg) => !arg.startsWith('-') && OPENABLE.test(arg))
    .map((arg) => path.resolve(arg))
    .filter((file) => existsSync(file))

const openInApp = (files: string[]) => {
    if (!files.length) return
    if (mainWindow && !mainWindow.webContents.isLoading()) {
        mainWindow.webContents.send('app:open-files', files)
    } else {
        pendingFiles.push(...files)
    }
}

// Un seul exemplaire de l'app : un double-clic alors qu'elle est ouverte l'envoie à la fenêtre existante
if (!app.requestSingleInstanceLock()) {
    app.quit()
    return
}

app.on('second-instance', (_event, argv) => {
    if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore()
        mainWindow.focus()
    }
    openInApp(filesFromArgv(argv))
})

// macOS : fichier ouvert depuis le Finder
app.on('open-file', (event, file) => {
    event.preventDefault()
    openInApp([file])
})

pendingFiles.push(...filesFromArgv(process.argv))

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
    // Taille et position de la fenêtre gardées d'une session à l'autre
    ...({ windowStatePersistence: { bounds: true, displayMode: false } } as object)
  })

  win.loadFile(path.join(APP_ROOT, 'src', 'index.html'))
  mainWindow = win
  win.on('closed', () => { if (mainWindow === win) mainWindow = null })
  // Fichiers reçus au lancement : envoyés quand la page est prête
  win.webContents.on('did-finish-load', () => {
      if (!pendingFiles.length) return
      const files = pendingFiles
      pendingFiles = []
      win.webContents.send('app:open-files', files)
  })

  // Fermeture : l'interface vérifie d'abord les onglets non enregistrés (renderer.ts),
  // puis renvoie "app:confirm-close" pour fermer pour de bon
  win.on('close', (event) => {
      if (closeConfirmed.has(win.webContents.id) || win.webContents.isCrashed()) return
      event.preventDefault()
      win.webContents.send('app:close-requested')
  })

  // Prévient l'interface quand l'état agrandi change (double-clic, raccourcis, etc.)
  win.on('maximize', () => win.webContents.send('window:maximized-changed', true))
  win.on('unmaximize', () => win.webContents.send('window:maximized-changed', false))

  if (!app.isPackaged) win.webContents.openDevTools();
}

// Fenêtres dont l'interface a accepté la fermeture
const closeConfirmed = new Set<number>()
let quitting = false
app.on('before-quit', () => { quitting = true })

ipcMain.on('app:confirm-close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    closeConfirmed.add(event.sender.id)
    win.close()
    // macOS : Cmd+Q passe par la fermeture des fenêtres, on termine ensuite l'app
    if (quitting) app.quit()
})

// Nom et version pour la boîte "À propos"
ipcMain.handle('app:info', () => ({ name: 'Bezalel', version: app.getVersion() }))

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

/* =========================================================
   Pipette d'écran : capture chaque écran puis affiche par-dessus une fenêtre
   plein écran avec la capture et une loupe. Le clic renvoie la couleur du pixel.
   (La pipette de Chromium ne montre sa loupe qu'à l'intérieur de la fenêtre.)
   ========================================================= */

let pickerSession: { windows: BrowserWindow[]; resolve: (hex: string | null) => void } | null = null

const closePicker = (hex: unknown) => {
    if (!pickerSession) return
    const { windows, resolve } = pickerSession
    pickerSession = null
    windows.forEach((win) => { if (!win.isDestroyed()) win.destroy() })
    resolve(typeof hex === 'string' && /^#[0-9A-F]{6}$/i.test(hex) ? hex.toUpperCase() : null)
}

ipcMain.handle('eyedropper:pick', async () => {
    if (pickerSession) return { hex: null }
    const displays = screen.getAllDisplays()

    // Une capture par écran, à sa résolution réelle (pixels physiques)
    const maxSize = displays.reduce((size, d) => ({
        width: Math.max(size.width, Math.round(d.bounds.width * d.scaleFactor)),
        height: Math.max(size.height, Math.round(d.bounds.height * d.scaleFactor))
    }), { width: 0, height: 0 })
    let sources: Electron.DesktopCapturerSource[]
    try {
        sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: maxSize })
    } catch {
        return { error: 'capture-failed' }
    }
    const captures = displays.map((display, index) => {
        const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[index]
        return { display, image: source?.thumbnail as NativeImage | undefined }
    })
    if (captures.some(({ image }) => !image || image.isEmpty())) return { error: 'capture-failed' }
    const shots = captures as { display: Electron.Display; image: NativeImage }[]

    return new Promise((resolve) => {
        const windows: BrowserWindow[] = []
        pickerSession = { windows, resolve: (hex) => resolve({ hex }) }
        let ready = 0

        for (const { display, image } of shots) {
            const { x, y, width, height } = display.bounds
            const win = new BrowserWindow({
                x, y, width, height,
                frame: false,
                resizable: false,
                movable: false,
                minimizable: false,
                maximizable: false,
                fullscreenable: false,
                skipTaskbar: true,
                hasShadow: false,
                enableLargerThanScreen: true,
                show: false,
                backgroundColor: '#000000',
                webPreferences: {
                    preload: path.join(__dirname, 'eyedropper-preload.js'),
                    contextIsolation: true,
                    nodeIntegration: false
                }
            })
            win.setAlwaysOnTop(true, 'screen-saver')
            win.setBounds(display.bounds) // corrige la taille sur les écrans à échelle différente
            windows.push(win)

            win.loadFile(path.join(APP_ROOT, 'src', 'eyedropper.html'))
            win.webContents.once('did-finish-load', () => {
                // Position du curseur dans cet écran, pour afficher la loupe tout de suite
                const cursor = screen.getCursorScreenPoint()
                const inside = cursor.x >= x && cursor.y >= y && cursor.x < x + width && cursor.y < y + height
                win.webContents.send('eyedropper:init', {
                    png: image.toPNG(),
                    scaleX: image.getSize().width / width,
                    scaleY: image.getSize().height / height,
                    cursor: inside ? { x: cursor.x - x, y: cursor.y - y } : null
                })
            })
            // Fenêtre fermée autrement (Alt+F4...) : on annule
            win.on('closed', () => closePicker(null))
        }

        // Toutes les captures sont dessinées : on affiche les fenêtres d'un coup
        ipcMain.removeAllListeners('eyedropper:ready')
        ipcMain.on('eyedropper:ready', () => {
            ready++
            if (ready < windows.length || !pickerSession) return
            const cursor = screen.getCursorScreenPoint()
            const under = screen.getDisplayNearestPoint(cursor)
            windows.forEach((win, i) => {
                win.showInactive()
                if (shots[i].display.id === under.id) win.focus()
            })
        })
    })
})

ipcMain.on('eyedropper:result', (_event, hex) => closePicker(hex))

// Fichiers .bzl que l'utilisateur a choisis lui-même (ouverts ou enregistrés).
// L'interface ne peut réenregistrer sans dialogue que vers l'un de ces chemins.
const PROJECT_EXTENSION = '.bzl'
const knownProjectPaths = new Set<string>()

/* =========================================================
   Données de l'app (AppData/bezalel) : projets récents et palettes globales
   ========================================================= */

const dataFile = (name: string) => path.join(app.getPath('userData'), name)

const readJson = async (name: string, fallback: unknown): Promise<unknown> => {
    try {
        return JSON.parse(await fs.readFile(dataFile(name), 'utf8'))
    } catch {
        return fallback
    }
}

const writeJson = async (name: string, value: unknown) => {
    await fs.mkdir(app.getPath('userData'), { recursive: true })
    await fs.writeFile(dataFile(name), JSON.stringify(value, null, 2), 'utf8')
}

const RECENT_FILE = 'recent-projects.json'
const RECENT_LIMIT = 12

// [{ filePath, name, thumbnail (PNG 8x8 en base64), lastOpened (ISO) }]
interface Recent { filePath: string; name: string; thumbnail: string | null; lastOpened: string }

const readRecents = async (): Promise<Recent[]> => {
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
ipcMain.handle('recent:add', async (_event, { filePath, name, thumbnail }: { filePath: string; name?: string; thumbnail?: unknown }) => {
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

ipcMain.handle('recent:remove', async (_event, filePath: string) => {
    await writeJson(RECENT_FILE, (await readRecents()).filter((r) => r.filePath !== filePath))
})

// Ouvre un projet récent : seulement un chemin présent dans la liste
ipcMain.handle('recent:open', async (_event, filePath: string) => {
    const recents = await readRecents()
    if (!recents.some((r) => r.filePath === filePath)) throw new Error('Unknown recent project')
    const data = await fs.readFile(filePath)
    knownProjectPaths.add(filePath)
    return { name: path.basename(filePath), path: filePath, data }
})

const PALETTES_FILE = 'palettes.json'

// Palettes globales (communes à tous les onglets) ; null si jamais enregistrées
ipcMain.handle('palettes:load', () => readJson(PALETTES_FILE, null))

ipcMain.handle('palettes:save', async (_event, palettes: unknown) => {
    if (!Array.isArray(palettes)) throw new Error('Invalid palettes')
    const clean = palettes.slice(0, 100).map((p) => ({
        name: String(p?.name ?? 'Palette').slice(0, 40),
        colors: (Array.isArray(p?.colors) ? p.colors : [])
            .filter((c: unknown) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 256)
    }))
    await writeJson(PALETTES_FILE, clean)
})

/* =========================================================
   Fichiers : le sélecteur de fichiers de l'app (file-picker.js) parcourt les dossiers ici.
   Lecture limitée aux .png / .bzl, écriture limitée à .png (export) et .bzl (projet).
   ========================================================= */

const READABLE_EXTENSIONS = ['.png', PROJECT_EXTENSION]
const HIDDEN_NAMES = new Set(['desktop.ini', 'thumbs.db', 'ntuser.dat', 'system volume information', '$recycle.bin'])
const LIST_LIMIT = 2000

const extOf = (filePath: string) => path.extname(filePath).toLowerCase()

const assertAbsolute = (filePath: unknown, extensions?: string[]) => {
    if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) throw new Error('Invalid path')
    if (extensions && !extensions.includes(extOf(filePath))) throw new Error('File type not allowed')
    return path.resolve(filePath)
}

// Chemin découpé pour le fil d'Ariane : C: › Users › Admin › Documents
const pathSegments = (dir: string) => {
    const { root } = path.parse(dir)
    const segments = [{ name: root.replace(/[\\/]+$/, '') || root, path: root }]
    let current = root
    for (const part of dir.slice(root.length).split(/[\\/]/).filter(Boolean)) {
        current = path.join(current, part)
        segments.push({ name: part, path: current })
    }
    return segments
}

// Raccourcis du panneau de gauche : dossiers de l'utilisateur + disques
ipcMain.handle('fs:places', async () => {
    const exists = (p: string) => fs.access(p).then(() => true, () => false)
    type PathName = Parameters<typeof app.getPath>[0]
    const folders: [string, PathName][] = [
        ['Desktop', 'desktop'], ['Documents', 'documents'], ['Downloads', 'downloads'],
        ['Pictures', 'pictures'], ['Home', 'home']
    ]
    const places: { name: string; path: string; kind: string }[] = []
    for (const [name, key] of folders) {
        try {
            const p = app.getPath(key)
            if (await exists(p)) places.push({ name, path: p, kind: key })
        } catch {}
    }

    const drives: { name: string; path: string; kind: string }[] = []
    if (process.platform === 'win32') {
        const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
        const found = await Promise.all(letters.map(async (l) => ((await exists(`${l}:\\`)) ? l : null)))
        for (const l of found.filter((x): x is string => Boolean(x))) drives.push({ name: `${l}:`, path: `${l}:\\`, kind: 'drive' })
    } else {
        drives.push({ name: '/', path: '/', kind: 'drive' })
        if (process.platform === 'darwin') {
            const volumes = await fs.readdir('/Volumes').catch(() => [])
            for (const v of volumes) drives.push({ name: v, path: path.join('/Volumes', v), kind: 'drive' })
        }
    }
    return { places, drives }
})

// Contenu d'un dossier : sous-dossiers + fichiers des extensions demandées
ipcMain.handle('fs:list', async (_event, dirPath: string, { extensions = [] }: { extensions?: string[] } = {}) => {
    const dir = assertAbsolute(dirPath)
    const wanted = extensions.map((e) => `.${String(e).toLowerCase().replace(/^\./, '')}`)
    const dirents = await fs.readdir(dir, { withFileTypes: true })

    const entries = (await Promise.all(dirents.slice(0, LIST_LIMIT * 2).map(async (d) => {
        const name = d.name
        if (name.startsWith('.') || name.startsWith('~$') || HIDDEN_NAMES.has(name.toLowerCase())) return null
        const full = path.join(dir, name)
        try {
            const stat = await fs.stat(full) // suit les raccourcis symboliques
            const isDir = stat.isDirectory()
            if (!isDir && !wanted.includes(extOf(name))) return null
            return { name, path: full, isDir, size: isDir ? null : stat.size, mtime: stat.mtimeMs }
        } catch {
            return null // dossier protégé, lien cassé...
        }
    }))).filter((e): e is NonNullable<typeof e> => Boolean(e))

    entries.sort((a, b) => (a.isDir !== b.isDir ? (a.isDir ? -1 : 1)
        : a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })))

    const parent = path.dirname(dir)
    return {
        path: dir,
        parent: parent !== dir ? parent : null,
        segments: pathSegments(dir),
        separator: path.sep,
        entries: entries.slice(0, LIST_LIMIT),
        truncated: entries.length > LIST_LIMIT
    }
})

ipcMain.handle('fs:mkdir', async (_event, parentDir: string, name: string) => {
    const parent = assertAbsolute(parentDir)
    const clean = String(name ?? '').trim()
    if (!clean || clean === '.' || clean === '..' || /[<>:"/\\|?*\x00-\x1f]/.test(clean) || clean.length > 200) {
        throw new Error('This folder name is not allowed.')
    }
    const target = path.join(parent, clean)
    await fs.mkdir(target)
    return target
})

// Petit aperçu des PNG dans la liste (fichiers de 2 Mo maximum)
ipcMain.handle('fs:thumbnail', async (_event, filePath: string) => {
    const target = assertAbsolute(filePath, ['.png'])
    const stat = await fs.stat(target)
    if (stat.size > 2 * 1024 * 1024) return null
    return fs.readFile(target)
})

// Lecture des fichiers choisis dans le sélecteur (skins et projets)
ipcMain.handle('fs:read-files', async (_event, filePaths: unknown) => {
    if (!Array.isArray(filePaths)) throw new Error('Invalid file list')
    return Promise.all(filePaths.slice(0, 200).map(async (filePath) => {
        const target = assertAbsolute(filePath, READABLE_EXTENSIONS)
        if (extOf(target) === PROJECT_EXTENSION) knownProjectPaths.add(target)
        return { name: path.basename(target), path: target, data: await fs.readFile(target) }
    }))
})

// Explorateur du système, en secours depuis le sélecteur de l'app
ipcMain.handle('dialog:system', async (event, { mode, title, filters, defaultPath, multiple }:
    { mode: string; title?: string; filters?: FileFilter[]; defaultPath?: unknown; multiple?: boolean }) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return []
    const options = { title, filters, defaultPath: typeof defaultPath === 'string' ? defaultPath : undefined }
    if (mode === 'save') {
        const result = await dialog.showSaveDialog(win, { ...options, properties: ['showOverwriteConfirmation'] })
        return result.canceled || !result.filePath ? [] : [result.filePath]
    }
    const result = await dialog.showOpenDialog(win, {
        ...options,
        properties: multiple ? ['openFile', 'multiSelections'] : ['openFile']
    })
    return result.canceled ? [] : result.filePaths
})

// Export d'un skin en PNG, vers le chemin choisi dans le sélecteur
ipcMain.handle('skin:export', async (_event, { filePath, data }: { filePath: string; data: unknown }) => {
    if (!(data instanceof Uint8Array)) throw new Error('Invalid PNG data')
    const target = assertAbsolute(filePath, ['.png'])
    await fs.writeFile(target, data)
    return target
})

// Enregistrement d'un onglet en .bzl, vers le chemin choisi dans le sélecteur
ipcMain.handle('project:save', async (_event, { filePath, content }: { filePath: string; content: unknown }) => {
    if (typeof content !== 'string') throw new Error('Invalid project content')
    const target = assertAbsolute(filePath, [PROJECT_EXTENSION])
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

} // fin de startApp
