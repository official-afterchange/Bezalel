// Test de démarrage : lance la vraie app Electron et vérifie ses fonctions principales.
// Lancer avec : npm run test:smoke   (sous Linux sans écran : xvfb-run -a npm run test:smoke)
// Code de sortie 0 si tout passe, 1 sinon.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

// WebGL logiciel sur les machines de CI sans carte graphique
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.commandLine.appendSwitch('ignore-gpu-blocklist')

// Données de l'app isolées : le test ne touche jamais aux vraies données
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bezalel-smoke-'))
app.setPath('userData', path.join(tmp, 'user-data'))

const fixture = path.resolve(__dirname, '..', 'fixtures', 'skin.png')
const projectFile = path.join(tmp, 'smoke.bzl')

require('../../index.js')

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const consoleErrors = []

const finish = (code) => {
    for (const { name, ok, detail } of results) {
        process.stdout.write(`${ok ? 'ok    ' : 'FAIL  '} ${name}${detail ? `  (${detail})` : ''}\n`)
    }
    for (const error of consoleErrors) process.stdout.write(`FAIL   console error: ${error}\n`)
    const failed = results.filter((r) => !r.ok).length + consoleErrors.length
    process.stdout.write(`\n${results.length} checks, ${failed} failure(s)\n`)
    try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {}
    app.exit(code ?? (failed ? 1 : 0))
}

// Sécurité : jamais plus de 2 minutes
setTimeout(() => {
    results.push({ name: 'test finished in time', ok: false, detail: 'timeout after 120 s' })
    finish(1)
}, 120000).unref()

app.on('browser-window-created', (_event, win) => {
    if (BrowserWindow.getAllWindows().length > 1) return // fenêtres de la pipette
    win.webContents.on('console-message', (e) => {
        if (e.level === 'error') consoleErrors.push(e.message)
    })
    win.webContents.once('did-finish-load', async () => {
        const js = (code) => win.webContents.executeJavaScript(code)
        const check = async (name, code, expected) => {
            try {
                const value = await js(code)
                const ok = expected === undefined ? value === true : JSON.stringify(value) === JSON.stringify(expected)
                results.push({ name, ok, detail: ok ? '' : `got ${JSON.stringify(value)}` })
            } catch (error) {
                results.push({ name, ok: false, detail: error.message })
            }
        }

        try {
            win.webContents.closeDevTools()
            await wait(1000)

            await check('app opens on the home tab', `document.body.classList.contains('is-home') && document.querySelectorAll('.tab-item').length === 1`)
            await check('3D view has a WebGL context', `!!document.querySelector('.view-3d .skin-canvas').getContext('webgl2')`)

            await js(`importPaths([${JSON.stringify(fixture)}])`)
            await wait(800)
            await check('importing a PNG opens a new tab with the skin',
                `!activeWorkspace.isHome && activeWorkspace.skins.length === 1 && activeWorkspace.skins[0].width === 64`)

            const texel = (x, y) => `[...getSelectedSkin(activeWorkspace).texture.getContext('2d').getImageData(${x}, ${y}, 1, 1).data]`

            await js(`window.bezalelTools.set('brush'); window.bezalelColor.set({ r: 1, g: 2, b: 3 }); window.bezalelEditor.pointerDown(30, 40); window.bezalelEditor.pointerUp(); 0`)
            await check('brush paints the clicked pixel', texel(30, 40), [1, 2, 3, 255])
            await check('editing marks the tab as unsaved', `activeWorkspace.dirty`)

            await js(`window.bezalelEditor.undo(); 0`)
            await check('undo restores the pixel', `${texel(30, 40)}[3]`, 0)

            // Dégradé sur la face avant de la tête (8..15, 8..15), départ à gauche, arrivée à droite
            await js(`window.bezalelTools.set('gradient'); window.bezalelColor.set({ r: 200, g: 0, b: 0 }); window.bezalelEditor.pointerDown(9, 12); window.bezalelEditor.pointerMove(14, 12); window.bezalelEditor.pointerUp(); 0`)
            await check('gradient covers the whole face, dark to light',
                `(() => { const a = ${texel(8, 8)}, b = ${texel(15, 15)}, out = ${texel(16, 12)}; return a[0] < b[0] && a[3] === 255 && b[3] === 255 && out[0] !== b[0] })()`)

            await js(`(async () => { await window.projectFiles.save({ filePath: ${JSON.stringify(projectFile)}, content: await serializeWorkspace(activeWorkspace) }); return 0 })()`)
            const saved = fs.existsSync(projectFile) ? JSON.parse(fs.readFileSync(projectFile, 'utf8')) : null
            results.push({
                name: 'saving writes a .bzl project with the skin',
                ok: saved?.format === 'bezalel' && saved.skins.length === 1,
                detail: saved ? '' : 'file not written'
            })

            await js(`window.bezalelTheme.set('blossom'); 0`)
            await check('theme can switch to Blossom', `document.documentElement.dataset.theme`, 'blossom')
            await js(`window.bezalelTheme.set('neutral'); 0`)
            await check('theme can switch back to Neutral', `document.documentElement.dataset.theme`, 'neutral')

            finish()
        } catch (error) {
            results.push({ name: 'smoke test ran without crashing', ok: false, detail: error.stack || String(error) })
            finish(1)
        }
    })
})
