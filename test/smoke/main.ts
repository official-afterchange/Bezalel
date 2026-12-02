// Test de démarrage : lance la vraie app Electron et vérifie ses fonctions principales.
// Lancer avec : npm run test:smoke   (sous Linux sans écran : xvfb-run -a npm run test:smoke)
// Compilé dans build/test/smoke/main.js. Code de sortie 0 si tout passe, 1 sinon.
import { app, BrowserWindow } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// WebGL logiciel sur les machines de CI sans carte graphique
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.commandLine.appendSwitch('ignore-gpu-blocklist')

// Données de l'app isolées : le test ne touche jamais aux vraies données
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bezalel-smoke-'))
app.setPath('userData', path.join(tmp, 'user-data'))

// Ce fichier est compilé dans build/test/smoke/ : la racine du projet est 3 dossiers au-dessus
const ROOT = path.resolve(__dirname, '..', '..', '..')
const fixture = path.join(ROOT, 'test', 'fixtures', 'skin.png')
const projectFile = path.join(tmp, 'smoke.bzl')
const legacyProjectFile = path.join(tmp, 'legacy.bzl')

require(path.join(ROOT, 'build', 'src', 'main', 'index.js'))

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const results: { name: string; ok: boolean; detail: string }[] = []
const consoleErrors: string[] = []

const finish = (code?: number) => {
    for (const { name, ok, detail } of results) {
        process.stdout.write(`${ok ? 'ok    ' : 'FAIL  '} ${name}${detail ? `  (${detail})` : ''}\n`)
    }
    for (const error of consoleErrors) process.stdout.write(`FAIL   console error: ${error}\n`)
    const failed = results.filter((r) => !r.ok).length + consoleErrors.length
    process.stdout.write(`\n${results.length} checks, ${failed} failure(s)\n`)
    try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {}
    // exit (et pas quit) : ne passe pas par la confirmation de fermeture de la fenêtre
    app.exit(code ?? (failed ? 1 : 0))
}

// Sécurité : jamais plus de 3 minutes
setTimeout(() => {
    results.push({ name: 'test finished in time', ok: false, detail: 'timeout after 180 s' })
    finish(1)
}, 180000).unref()

app.on('browser-window-created', (_event, win) => {
    if (BrowserWindow.getAllWindows().length > 1) return // fenêtres de la pipette
    win.webContents.on('console-message', (e) => {
        if (e.level === 'error') consoleErrors.push(e.message)
    })
    win.webContents.once('did-finish-load', async () => {
        const js = (code: string) => win.webContents.executeJavaScript(code)
        const check = async (name: string, code: string, expected?: unknown) => {
            try {
                const value = await js(code)
                const ok = expected === undefined ? value === true : JSON.stringify(value) === JSON.stringify(expected)
                results.push({ name, ok, detail: ok ? '' : `got ${JSON.stringify(value)}` })
            } catch (error) {
                results.push({ name, ok: false, detail: error instanceof Error ? error.message : String(error) })
            }
        }
        // Vraie souris (événements envoyés à la fenêtre comme par le système)
        const mouse = async (type: 'mouseDown' | 'mouseMove' | 'mouseUp', x: number, y: number) => {
            win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 })
            await wait(50)
        }
        const centerOf = (selector: string): Promise<[number, number]> =>
            js(`(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)

        // Pixel de la texture fusionnée (ce que montrent les vues) / du calque actif
        const texel = (x: number, y: number) => `[...activeWorkspace.skin.texture.getContext('2d').getImageData(${x}, ${y}, 1, 1).data]`
        const layerTexel = (x: number, y: number) => `[...readLayer(activeLayer(activeWorkspace.skin)).data.slice(${(y * 64 + x) * 4}, ${(y * 64 + x) * 4 + 4})]`
        const editor = 'window.bezalelEditor'

        try {
            win.webContents.closeDevTools()
            await wait(1000)

            await check('app opens on the home tab', `document.body.classList.contains('is-home') && document.querySelectorAll('.tab-item').length === 1`)
            await check('3D view has a WebGL context', `!!document.querySelector('.view-3d .skin-canvas').getContext('webgl2')`)

            // ---------- Import et dessin ----------
            await js(`importPaths([${JSON.stringify(fixture)}])`)
            await wait(800)
            await check('importing a PNG opens a new tab with a one-layer skin',
                `!activeWorkspace.isHome && activeWorkspace.skin.layers.length === 1 && activeWorkspace.skin.width === 64`)
            // Le presse-papiers du système est ignoré pendant le test (celui de l'utilisateur pourrait contenir une image)
            await js(`navigator.clipboard.read = async () => []; navigator.clipboard.write = async () => {}; 0`)

            await js(`window.bezalelTools.set('brush'); window.bezalelTools.setBrushSize(1); window.bezalelColor.set({ r: 1, g: 2, b: 3 }); ${editor}.pointerDown(30, 40); ${editor}.pointerUp(); 0`)
            await check('brush paints the clicked pixel', texel(30, 40), [1, 2, 3, 255])
            await check('editing marks the tab as unsaved', `activeWorkspace.dirty`)
            await js(`${editor}.undo(); 0`)
            await check('undo restores the pixel', `${texel(30, 40)}[3]`, 0)

            await js(`window.bezalelTools.setBrushSize(3); ${editor}.pointerDown(30, 40); ${editor}.pointerUp(); window.bezalelTools.setBrushSize(1); 0`)
            await check('a 3 px brush paints a 3x3 square', `[${texel(29, 39)}[3], ${texel(31, 41)}[3], ${texel(32, 42)}[3]]`, [255, 255, 0])
            await js(`${editor}.undo(); 0`)

            // Miroir : un pixel du devant du bras droit a son jumeau sur le devant du bras gauche
            await js(`window.bezalelTools.setMirror(true); window.bezalelColor.set({ r: 9, g: 8, b: 7 }); ${editor}.pointerDown(44, 25); ${editor}.pointerUp(); window.bezalelTools.setMirror(false); 0`)
            await check('mirror drawing paints the other arm too',
                `(() => { const s = activeWorkspace.skin; const t = window.BezalelSkinLayout.mirrorTexel(44, 25, 64, 64, s.model); const p = [...s.texture.getContext('2d').getImageData(t.x, t.y, 1, 1).data]; return t.x !== 44 && p[0] === 9 && p[2] === 7 })()`)
            await js(`${editor}.undo(); 0`)

            // Dégradé sur la face avant de la tête (8..15, 8..15), départ à gauche, arrivée à droite
            await js(`window.bezalelTools.set('gradient'); window.bezalelColor.set({ r: 200, g: 0, b: 0 }); ${editor}.pointerDown(9, 12); ${editor}.pointerMove(14, 12); ${editor}.pointerUp(); 0`)
            await check('gradient covers the whole face, dark to light',
                `(() => { const a = ${texel(8, 8)}, b = ${texel(15, 15)}, out = ${texel(16, 12)}; return a[0] < b[0] && a[3] === 255 && b[3] === 255 && out[0] !== b[0] })()`)

            // ---------- Sélections ----------
            await js(`${editor}.clearSelection(); window.bezalelTools.set('select-rect'); 0`)
            const [cx, cy] = await centerOf('.view-3d .skin-canvas')
            await mouse('mouseDown', cx, cy)
            await mouse('mouseMove', cx + 15, cy + 15)
            await mouse('mouseUp', cx + 15, cy + 15)
            await check('rectangle select works in the 3D view', `${editor}.hasSelection`)
            await js(`${editor}.clearSelection(); 0`)

            // 2 rectangles ajoutés, puis un pixel retiré
            await js(`(() => {
                window.__mask = null
                document.addEventListener('selection:changed', (e) => { window.__mask = e.detail.mask })
                const E = ${editor}
                E.pointerDown(0, 0, { mode: 'replace' }); E.pointerMove(1, 1); E.pointerUp()
                E.pointerDown(10, 10, { mode: 'add' }); E.pointerUp()
                E.pointerDown(1, 1, { mode: 'subtract' }); E.pointerUp()
                return 0
            })()`)
            await check('selection modes add and subtract',
                `(() => { const m = window.__mask, at = (x, y) => m[y * 64 + x]; return [at(0, 0), at(1, 1), at(10, 10), at(5, 5)] })()`, [1, 0, 1, 0])
            await js(`${editor}.clearSelection(); 0`)

            // ---------- Calques ----------
            await js(`document.querySelector('[data-layer-action="add"]').click(); 0`)
            await check('the + button adds a layer above and makes it active',
                `activeWorkspace.skin.layers.length === 2 && activeLayer(activeWorkspace.skin) === activeWorkspace.skin.layers[1] && document.querySelectorAll('.layer-item').length === 2`)
            await js(`window.bezalelTools.set('brush'); window.bezalelColor.set({ r: 250, g: 0, b: 0 }); ${editor}.pointerDown(9, 9); ${editor}.pointerUp(); 0`)
            await check('painting goes to the active layer', `${layerTexel(9, 9)}[0] === 250 && readLayer(activeWorkspace.skin.layers[0]).data[(9 * 64 + 9) * 4] !== 250`)
            await js(`document.querySelector('.layer-item.active .visibility-toggle').click(); 0`)
            await check('the eye hides the layer from the skin', `${texel(9, 9)}[0] !== 250 && document.querySelector('.layer-item.active').classList.contains('is-hidden')`)
            await js(`document.querySelector('.layer-item.active .visibility-toggle').click(); 0`)
            await check('the eye shows the layer again', `${texel(9, 9)}[0] === 250`)
            await js(`document.querySelector('[data-layer-action="down"]').click(); 0`)
            await check('a layer can move below another', `activeWorkspace.skin.layers[0] === activeLayer(activeWorkspace.skin)`)
            await js(`document.querySelector('[data-layer-action="up"]').click(); 0`)

            // Calque de couleur : recolore ce qui est dessous, sans créer de pixels sur le vide
            const [ex, ey]: [number, number] = await js(`(() => {
                const d = activeWorkspace.skin.texture.getContext('2d').getImageData(0, 0, 64, 64).data
                for (let i = 0; i < 64 * 64; i++) if (!d[i * 4 + 3]) return [i % 64, Math.floor(i / 64)]
                return [-1, -1]
            })()`)
            await js(`document.querySelector('[data-layer-action="add-color"]').click(); window.bezalelColor.set({ r: 0, g: 0, b: 255 }); ${editor}.pointerDown(9, 9); ${editor}.pointerUp(); ${editor}.pointerDown(${ex}, ${ey}); ${editor}.pointerUp(); 0`)
            await check('a color layer recolors the pixels below it',
                `(() => { const p = ${texel(9, 9)}; return activeLayer(activeWorkspace.skin).type === 'color' && p[2] > p[0] && p[3] === 255 })()`)
            await check('a color layer leaves empty areas empty', `${ex >= 0 && `${layerTexel(ex, ey)}[3] === 255`} && ${texel(ex, ey)}[3] === 0`)
            await js(`document.querySelector('[data-layer-action="delete"]').click(); 0`)
            await check('a layer can be deleted', `activeWorkspace.skin.layers.length === 2`)
            await js(`${editor}.undo(); 0`)
            await check('deleting a layer can be undone', `activeWorkspace.skin.layers.length === 3`)
            await js(`document.querySelector('[data-layer-action="delete"]').click(); 0`)

            // ---------- Copier / coller / déplacer ----------
            await js(`window.bezalelTools.set('select-rect'); ${editor}.pointerDown(9, 9); ${editor}.pointerMove(10, 9); ${editor}.pointerUp(); 0`)
            await js(`(async () => { await ${editor}.copy(); await ${editor}.paste(); return 0 })()`)
            await check('paste creates a new selected layer at the same place and picks the Move tool',
                `activeLayer(activeWorkspace.skin).name === 'Pasted' && activeWorkspace.skin.layers.length === 3 && ${editor}.hasSelection && window.bezalelTools.current === 'move' && ${layerTexel(9, 9)}[0] === 250`)
            await js(`${editor}.pointerDown(9, 9); ${editor}.pointerMove(12, 11); ${editor}.pointerUp(); 0`)
            await check('the Move tool drags the selected pixels', `[${layerTexel(9, 9)}[3], ${layerTexel(12, 11)}[0]]`, [0, 250])
            await js(`${editor}.nudge(1, 0); 0`)
            await check('arrow keys nudge the selection', `${layerTexel(13, 11)}[0]`, 250)
            await js(`(async () => { await ${editor}.cut(); return 0 })()`)
            await check('cut erases the selected pixels', `${layerTexel(13, 11)}[3]`, 0)
            await js(`${editor}.clearSelection(); 0`)

            // ---------- Enregistrement et réouverture ----------
            await js(`(async () => { await window.projectFiles.save({ filePath: ${JSON.stringify(projectFile)}, content: await serializeWorkspace(activeWorkspace) }); return 0 })()`)
            const saved = fs.existsSync(projectFile) ? JSON.parse(fs.readFileSync(projectFile, 'utf8')) : null
            results.push({
                name: 'saving writes a .bzl project with its layers',
                ok: saved?.format === 'bezalel' && saved.version === 3 && saved.layers?.length === 3,
                detail: saved ? `version ${saved.version}, ${saved.layers?.length} layers` : 'file not written'
            })
            await js(`importPaths([${JSON.stringify(projectFile)}])`)
            await wait(800)
            await check('a saved project opens again with its layers',
                `activeWorkspace.filePath === ${JSON.stringify(projectFile)} && activeWorkspace.skin.layers.length === 3 && !activeWorkspace.dirty`)

            // Ancien format (v2) : chaque skin devient un calque, seul le skin choisi reste visible
            const png = fs.readFileSync(fixture).toString('base64')
            fs.writeFileSync(legacyProjectFile, JSON.stringify({
                format: 'bezalel', version: 2, title: 'legacy', selectedSkin: 1, palettes: [],
                skins: [{ name: 'a.png', width: 64, height: 64, png }, { name: 'b.png', width: 64, height: 64, png }]
            }))
            await js(`importPaths([${JSON.stringify(legacyProjectFile)}])`)
            await wait(800)
            await check('an old project (v2) opens with one layer per skin',
                `activeWorkspace.skin.layers.map((l) => l.visible).join()`, 'false,true')

            // ---------- Skin vierge et modèle Steve / Alex ----------
            await js(`document.querySelector('.submenu-button[data-action="new-skin"]').click(); 0`)
            await check('File › New blank skin opens a grey mannequin',
                `activeWorkspace.skin.layers.length === 1 && ${texel(8, 8)}[3] === 255 && ${texel(40, 8)}[3] === 0`)
            await js(`document.querySelector('.view-3d .model-toggle').click(); 0`)
            await check('the Steve / Alex button switches to slim arms',
                `activeWorkspace.skin.model === 'slim' && document.querySelector('.view-3d .model-toggle').textContent === 'Alex'`)
            await js(`document.querySelector('.view-3d .model-toggle').click(); 0`)

            // ---------- Zoom 2D ----------
            await js(`(() => { const v = document.querySelector('.view-2d'); const r = v.getBoundingClientRect(); v.dispatchEvent(new WheelEvent('wheel', { deltaY: -600, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true })); return 0 })()`)
            await check('the mouse wheel zooms the 2D view',
                `document.querySelector('.view-2d-stage').style.transform.includes('scale') && !document.querySelector('.zoom-fit-2d').hidden`)
            await js(`window.bezalelTools.set('brush'); window.bezalelColor.set({ r: 5, g: 6, b: 7 }); 0`)
            // Centre du pixel (30, 28) à l'écran, d'après la position de la texture zoomée
            const [zx, zy]: [number, number] = await js(`(() => {
                const r = document.querySelector('.view-2d .skin-canvas').getBoundingClientRect()
                return [r.left + 30.5 * r.width / 64, r.top + 28.5 * r.height / 64]
            })()`)
            await mouse('mouseDown', zx, zy)
            await mouse('mouseUp', zx, zy)
            await check('drawing still hits the pixel under the pointer when zoomed', `${texel(30, 28)}`, [5, 6, 7, 255])
            await js(`document.querySelector('.zoom-fit-2d').click(); 0`)
            await check('the Fit button resets the zoom', `document.querySelector('.view-2d-stage').style.transform`, '')

            // ---------- Séparateur ----------
            const [rx, ry] = await centerOf('.resizer[data-direction="left"]')
            const before: number = await js(`document.querySelector('.left-sidebar').getBoundingClientRect().width`)
            await mouse('mouseDown', rx, ry)
            await mouse('mouseMove', rx + 40, ry)
            await mouse('mouseUp', rx + 40, ry)
            await check('dragging the resizer widens the left panel',
                `document.querySelector('.left-sidebar').getBoundingClientRect().width > ${before + 20}`)
            await js(`document.querySelector('.resizer[data-direction="left"]').dispatchEvent(new MouseEvent('dblclick')); 0`)

            // ---------- Aide ----------
            await js(`document.querySelector('.submenu-button[data-action="about"]').click(); 0`)
            await wait(300)
            await check('Help › About opens a dialog with the version',
                `bezalelDialog.isOpen && document.querySelector('.app-dialog-title').textContent.startsWith('About') && /Version \\d/.test(document.querySelector('.app-dialog-message').textContent)`)
            await js(`document.querySelector('.app-dialog').close('cancel'); 0`)

            // ---------- Fermeture avec des onglets non enregistrés ----------
            win.close()
            await wait(400)
            await check('closing the window with unsaved tabs asks first',
                `bezalelDialog.isOpen && document.querySelector('.app-dialog-title').textContent.startsWith('Quit without saving')`)
            await js(`document.querySelector('.app-dialog').close('cancel'); 0`)
            await wait(200)
            results.push({ name: 'cancelling keeps the window open', ok: !win.isDestroyed(), detail: '' })

            // ---------- Thèmes ----------
            await js(`window.bezalelTheme.set('blossom'); 0`)
            await check('theme can switch to Blossom', `document.documentElement.dataset.theme`, 'blossom')
            await js(`window.bezalelTheme.set('neutral'); 0`)
            await check('theme can switch back to Neutral', `document.documentElement.dataset.theme`, 'neutral')

            finish()
        } catch (error) {
            results.push({ name: 'smoke test ran without crashing', ok: false, detail: error instanceof Error ? error.stack ?? error.message : String(error) })
            finish(1)
        }
    })
})
