// Moteur d'édition des textures, partagé par la vue 2D (ici) et la vue 3D (viewer3d.js).
// Les vues convertissent la position du pointeur en pixel de texture puis appellent
// window.bezalelEditor.pointerDown / pointerMove / pointerUp.
// Chaque modification envoie "skin:edited" ({ skin }) : la vue 2D, la vue 3D, la miniature
// et l'onglet se mettent à jour, et l'onglet est marqué comme non enregistré.
;(() => {
    const view2d = document.querySelector('.view-2d .skin-canvas')
    const overlay = document.querySelector('.view-2d .selection-overlay')
    const overlayCtx = overlay.getContext('2d')

    const WAND_TOLERANCE = 32  // écart max par canal pour la baguette magique
    const GRADIENT_RANGE = 30  // dégradé : de (luminosité - 30 %) au départ à (luminosité + 30 %) à l'arrivée
    const HISTORY_LIMIT = 50   // nombre d'étapes d'annulation gardées par skin
    const OVERLAY_SCALE = 8    // résolution de l'affichage de la sélection (8 px par pixel de skin)

    let skin = null       // skin affiché dans l'onglet actif
    let selection = null  // { mask: Uint8Array } ou null (rien de sélectionné = tout est modifiable)
    let stroke = null     // geste en cours

    const tool = () => window.bezalelTools?.current ?? 'brush'

    /* =========================================================
       Accès aux pixels
       ========================================================= */

    const ctxOf = (s) => s.texture.getContext('2d', { willReadFrequently: true })
    const readPixels = (s) => ctxOf(s).getImageData(0, 0, s.width, s.height)
    const writePixels = (s, imageData) => ctxOf(s).putImageData(imageData, 0, 0)

    const notifyEdited = (s) => document.dispatchEvent(new CustomEvent('skin:edited', { detail: { skin: s } }))

    const colorAt = (data, w, x, y) => {
        const i = (y * w + x) * 4
        return [data[i], data[i + 1], data[i + 2], data[i + 3]]
    }

    const sameColor = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]
    const closeColor = (a, b, tol) =>
        Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]), Math.abs(a[3] - b[3])) <= tol

    const inBounds = (x, y, b) => x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h
    const fullBounds = (s) => ({ x: 0, y: 0, w: s.width, h: s.height })

    // Avec une sélection active, seuls les pixels sélectionnés sont modifiables
    const editable = (x, y) => !selection || selection.mask[y * skin.width + x] === 1

    const paintColor = () => {
        if (tool() === 'eraser') return [0, 0, 0, 0]
        const { r, g, b } = window.bezalelColor.get()
        return [r, g, b, 255]
    }

    /* =========================================================
       Historique (Ctrl+Z / Ctrl+Y), par skin
       ========================================================= */

    const historyOf = (s) => (s.history ??= { undo: [], redo: [] })

    const pushUndo = (s) => {
        const history = historyOf(s)
        history.undo.push(readPixels(s))
        if (history.undo.length > HISTORY_LIMIT) history.undo.shift()
        history.redo.length = 0
    }

    const stepHistory = (from, to) => {
        if (!skin) return
        const history = historyOf(skin)
        const snapshot = history[from].pop()
        if (!snapshot) return
        history[to].push(readPixels(skin))
        writePixels(skin, snapshot)
        notifyEdited(skin)
    }

    /* =========================================================
       Dessin : pinceau et gomme (1 pixel, traits continus)
       ========================================================= */

    const plot = (data, x, y, rgba, bounds) => {
        if (!inBounds(x, y, bounds) || !editable(x, y)) return
        const i = (y * skin.width + x) * 4
        data[i] = rgba[0]; data[i + 1] = rgba[1]; data[i + 2] = rgba[2]; data[i + 3] = rgba[3]
    }

    // Tracé de Bresenham entre deux pixels
    const line = (data, x0, y0, x1, y1, rgba, bounds) => {
        const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0)
        const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1
        let err = dx + dy
        for (;;) {
            plot(data, x0, y0, rgba, bounds)
            if (x0 === x1 && y0 === y1) break
            const e2 = 2 * err
            if (e2 >= dy) { err += dy; x0 += sx }
            if (e2 <= dx) { err += dx; y0 += sy }
        }
    }

    /* =========================================================
       Remplissage et sélections
       ========================================================= */

    // Parcours des pixels voisins (4 directions) qui vérifient match(), limité à bounds
    const floodRegion = (x, y, bounds, match) => {
        const w = skin.width
        const visited = new Uint8Array(w * skin.height)
        const region = []
        const stack = [[x, y]]
        while (stack.length) {
            const [px, py] = stack.pop()
            if (!inBounds(px, py, bounds)) continue
            const index = py * w + px
            if (visited[index]) continue
            visited[index] = 1
            if (!match(px, py)) continue
            region.push(index)
            stack.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1])
        }
        return region
    }

    const fill = (x, y, bounds) => {
        if (!editable(x, y)) return
        const image = readPixels(skin)
        const { data } = image
        const target = colorAt(data, skin.width, x, y)
        const rgba = paintColor()
        if (sameColor(target, rgba)) return

        const region = floodRegion(x, y, bounds, (px, py) =>
            editable(px, py) && sameColor(colorAt(data, skin.width, px, py), target))
        pushUndo(skin)
        for (const index of region) data.set(rgba, index * 4)
        writePixels(skin, image)
        notifyEdited(skin)
    }

    /* =========================================================
       Dégradé : du plus foncé (là où on appuie) au plus clair (là où on relâche),
       à partir de la couleur courante. S'applique à la sélection, ou sinon à la zone
       de même couleur sous le point de départ (comme le remplissage).
       ========================================================= */

    const gradientShades = () => {
        const { r, g, b } = window.bezalelColor.get()
        const { h, s, l } = window.bezalelColor.rgbToHsl({ r, g, b })
        const clamp = (n) => Math.min(100, Math.max(0, n))
        return { h, s, dark: clamp(l - GRADIENT_RANGE), light: clamp(l + GRADIENT_RANGE) }
    }

    // Zone du dégradé, quelle que soit la couleur du pixel cliqué :
    // la sélection s'il y en a une, sinon toute la face du modèle qui contient le pixel
    // (en 3D la face touchée, en 2D la face retrouvée dans le plan du skin)
    const gradientRegion = (x, y, bounds, source) => {
        const region = []
        if (selection) {
            selection.mask.forEach((selected, index) => {
                if (selected && inBounds(index % skin.width, Math.floor(index / skin.width), bounds)) region.push(index)
            })
            return region
        }
        const face = source === '3d' ? bounds : window.BezalelSkinLayout.faceRectAt(x, y, skin.width, skin.height)
        if (!face) return region // zone inutilisée de la texture
        for (let py = face.y; py < face.y + face.h; py++) {
            for (let px = face.x; px < face.x + face.w; px++) region.push(py * skin.width + px)
        }
        return region
    }

    // Recalcule le dégradé depuis l'image de départ (aperçu en direct pendant le glisser)
    const applyGradient = () => {
        const { base, region, start, end, shades } = stroke
        const image = new ImageData(new Uint8ClampedArray(base.data), skin.width, skin.height)
        const dx = end.x - start.x, dy = end.y - start.y
        const length2 = dx * dx + dy * dy
        for (const index of region) {
            const px = index % skin.width, py = Math.floor(index / skin.width)
            // Position du pixel le long du trait départ → arrivée (0 = départ, 1 = arrivée)
            const t = length2 ? Math.min(1, Math.max(0, ((px - start.x) * dx + (py - start.y) * dy) / length2)) : 0
            const { r, g, b } = window.bezalelColor.hslToRgb({
                h: shades.h, s: shades.s, l: shades.dark + (shades.light - shades.dark) * t
            })
            image.data.set([r, g, b, 255], index * 4)
        }
        writePixels(skin, image)
        notifyEdited(skin)
    }

    const setSelection = (mask) => {
        selection = mask && mask.some((v) => v) ? { mask } : null
        drawSelection()
        document.dispatchEvent(new CustomEvent('selection:changed', { detail: { hasSelection: Boolean(selection) } }))
    }

    const selectRect = (x0, y0, x1, y1) => {
        const mask = new Uint8Array(skin.width * skin.height)
        const [left, right] = [Math.min(x0, x1), Math.max(x0, x1)]
        const [top, bottom] = [Math.min(y0, y1), Math.max(y0, y1)]
        for (let y = top; y <= bottom; y++) mask.fill(1, y * skin.width + left, y * skin.width + right + 1)
        return mask
    }

    const selectWand = (x, y, bounds) => {
        const { data } = readPixels(skin)
        const target = colorAt(data, skin.width, x, y)
        const mask = new Uint8Array(skin.width * skin.height)
        for (const index of floodRegion(x, y, bounds, (px, py) =>
            closeColor(colorAt(data, skin.width, px, py), target, WAND_TOLERANCE))) mask[index] = 1
        return mask
    }

    const selectSameColor = (x, y) => {
        const { data } = readPixels(skin)
        const target = colorAt(data, skin.width, x, y)
        const mask = new Uint8Array(skin.width * skin.height)
        for (let i = 0; i < mask.length; i++) {
            if (sameColor(colorAt(data, skin.width, i % skin.width, Math.floor(i / skin.width)), target)) mask[i] = 1
        }
        return mask
    }

    const deleteSelection = () => {
        if (!skin || !selection) return false
        const image = readPixels(skin)
        pushUndo(skin)
        selection.mask.forEach((selected, index) => {
            if (selected) image.data.fill(0, index * 4, index * 4 + 4)
        })
        writePixels(skin, image)
        notifyEdited(skin)
        return true
    }

    /* =========================================================
       Affichage de la sélection sur la vue 2D (remplissage + contour)
       ========================================================= */

    function drawSelection () {
        overlayCtx.clearRect(0, 0, overlay.width, overlay.height)
        if (!skin || !selection) return
        const w = skin.width, h = skin.height, s = OVERLAY_SCALE
        const selected = (x, y) => x >= 0 && y >= 0 && x < w && y < h && selection.mask[y * w + x] === 1

        overlayCtx.fillStyle = 'rgba(90, 160, 255, 0.28)'
        overlayCtx.beginPath()
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                if (!selected(x, y)) continue
                overlayCtx.rect(x * s, y * s, s, s)
            }
        }
        overlayCtx.fill()

        // Contour : un trait sur chaque bord entre un pixel sélectionné et un pixel non sélectionné
        overlayCtx.beginPath()
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                if (!selected(x, y)) continue
                if (!selected(x, y - 1)) { overlayCtx.moveTo(x * s, y * s); overlayCtx.lineTo((x + 1) * s, y * s) }
                if (!selected(x, y + 1)) { overlayCtx.moveTo(x * s, (y + 1) * s); overlayCtx.lineTo((x + 1) * s, (y + 1) * s) }
                if (!selected(x - 1, y)) { overlayCtx.moveTo(x * s, y * s); overlayCtx.lineTo(x * s, (y + 1) * s) }
                if (!selected(x + 1, y)) { overlayCtx.moveTo((x + 1) * s, y * s); overlayCtx.lineTo((x + 1) * s, (y + 1) * s) }
            }
        }
        overlayCtx.lineWidth = 2
        overlayCtx.strokeStyle = '#000'
        overlayCtx.stroke()
        overlayCtx.setLineDash([4, 4])
        overlayCtx.strokeStyle = '#fff'
        overlayCtx.stroke()
        overlayCtx.setLineDash([])
    }

    /* =========================================================
       Grille de pixels de la vue 2D (bouton en haut à droite de la vue)
       ========================================================= */

    const gridCanvas = document.querySelector('.view-2d .grid-overlay')
    const gridToggle = document.querySelector('.grid-toggle-2d')
    const gridCtx = gridCanvas.getContext('2d')

    const drawGrid = () => {
        const w = skin?.width ?? 64, h = skin?.height ?? 64, s = OVERLAY_SCALE
        gridCanvas.width = w * s
        gridCanvas.height = h * s
        gridCtx.clearRect(0, 0, gridCanvas.width, gridCanvas.height)
        if (!skin) return
        // Une ligne fine entre chaque pixel, plus marquée tous les 8 pixels (taille d'une face de tête).
        // Couleurs lues dans le thème (variables.css)
        const styles = getComputedStyle(document.documentElement)
        const thin = styles.getPropertyValue('--grid-line').trim() || 'rgba(255, 255, 255, 0.14)'
        const strong = styles.getPropertyValue('--grid-line-strong').trim() || 'rgba(255, 255, 255, 0.32)'
        for (const [step, color] of [[1, thin], [8, strong]]) {
            gridCtx.beginPath()
            for (let x = 0; x <= w; x += step) { gridCtx.moveTo(x * s + 0.5, 0); gridCtx.lineTo(x * s + 0.5, h * s) }
            for (let y = 0; y <= h; y += step) { gridCtx.moveTo(0, y * s + 0.5); gridCtx.lineTo(w * s, y * s + 0.5) }
            gridCtx.strokeStyle = color
            gridCtx.lineWidth = 1
            gridCtx.stroke()
        }
    }

    // Changement de thème : la grille est redessinée avec les nouvelles couleurs
    document.addEventListener('theme:changed', drawGrid)

    gridToggle.addEventListener('click', () => {
        const on = gridToggle.getAttribute('aria-pressed') !== 'true'
        gridToggle.setAttribute('aria-pressed', String(on))
        gridCanvas.hidden = !on
    })

    const resizeOverlay = () => {
        overlay.width = (skin?.width ?? 64) * OVERLAY_SCALE
        overlay.height = (skin?.height ?? 64) * OVERLAY_SCALE
        drawSelection()
        drawGrid()
    }

    /* =========================================================
       Gestes (communs aux vues 2D et 3D)
       options : { bounds, source: '2d' | '3d' }
       bounds limite le geste à une face du modèle 3D (sinon toute la texture)
       ========================================================= */

    const pointerDown = (x, y, { bounds, source = '2d' } = {}) => {
        if (!skin) return false
        bounds ??= fullBounds(skin)
        const current = tool()

        if (current === 'brush' || current === 'eraser') {
            pushUndo(skin)
            stroke = { kind: 'paint', image: readPixels(skin), rgba: paintColor(), last: { x, y, bounds } }
            plot(stroke.image.data, x, y, stroke.rgba, bounds)
            writePixels(skin, stroke.image)
            notifyEdited(skin)
            return true
        }
        if (current === 'fill') {
            fill(x, y, bounds)
            return true
        }
        if (current === 'gradient') {
            if (!editable(x, y)) return true
            const base = readPixels(skin)
            const region = gradientRegion(x, y, bounds, source)
            if (!region.length) return true
            pushUndo(skin)
            stroke = { kind: 'gradient', base, region, start: { x, y }, end: { x, y }, shades: gradientShades() }
            applyGradient()
            return true
        }
        if (current === 'select-wand') {
            setSelection(selectWand(x, y, bounds))
            return true
        }
        if (current === 'select-color') {
            setSelection(selectSameColor(x, y))
            return true
        }
        if (current === 'select-rect' && source === '2d') {
            stroke = { kind: 'select-rect', start: { x, y } }
            setSelection(selectRect(x, y, x, y))
            return true
        }
        return false
    }

    // x / y à null : le pointeur est sorti du modèle (pas de trait entre deux faces)
    const pointerMove = (x, y, { bounds } = {}) => {
        if (!stroke || !skin) return
        if (stroke.kind === 'paint') {
            if (x === null) {
                stroke.last = null
                return
            }
            bounds ??= fullBounds(skin)
            const { last } = stroke
            const sameFace = last && last.bounds.x === bounds.x && last.bounds.y === bounds.y &&
                last.bounds.w === bounds.w && last.bounds.h === bounds.h
            if (sameFace) line(stroke.image.data, last.x, last.y, x, y, stroke.rgba, bounds)
            else plot(stroke.image.data, x, y, stroke.rgba, bounds)
            stroke.last = { x, y, bounds }
            writePixels(skin, stroke.image)
            notifyEdited(skin)
        } else if (stroke.kind === 'gradient' && x !== null) {
            // L'arrivée peut sortir de la zone : seule la direction compte
            stroke.end = { x, y }
            applyGradient()
        } else if (stroke.kind === 'select-rect' && x !== null) {
            const cx = Math.min(Math.max(x, 0), skin.width - 1)
            const cy = Math.min(Math.max(y, 0), skin.height - 1)
            setSelection(selectRect(stroke.start.x, stroke.start.y, cx, cy))
        }
    }

    const pointerUp = () => {
        stroke = null
    }

    /* =========================================================
       Vue 2D : position du pointeur → pixel de la texture
       (le canvas garde ses proportions avec object-fit: contain)
       ========================================================= */

    const pixelFromEvent = (event, clamp = false) => {
        if (!skin) return null
        const rect = view2d.getBoundingClientRect()
        const scale = Math.min(rect.width / skin.width, rect.height / skin.height)
        const offsetX = (rect.width - skin.width * scale) / 2
        const offsetY = (rect.height - skin.height * scale) / 2
        let x = Math.floor((event.clientX - rect.left - offsetX) / scale)
        let y = Math.floor((event.clientY - rect.top - offsetY) / scale)
        if (clamp) {
            x = Math.min(Math.max(x, 0), skin.width - 1)
            y = Math.min(Math.max(y, 0), skin.height - 1)
        } else if (x < 0 || y < 0 || x >= skin.width || y >= skin.height) {
            return null
        }
        return { x, y }
    }

    view2d.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return
        const pixel = pixelFromEvent(event)
        if (!pixel) {
            // Clic hors de la texture avec un sélecteur : désélectionne
            if (window.bezalelTools?.isSelection()) setSelection(null)
            return
        }
        if (pointerDown(pixel.x, pixel.y, { source: '2d' })) view2d.setPointerCapture(event.pointerId)
    })

    view2d.addEventListener('pointermove', (event) => {
        if (!stroke) return
        // Sélection rectangle et dégradé suivent le pointeur même hors de la texture
        const pixel = pixelFromEvent(event, stroke.kind === 'select-rect' || stroke.kind === 'gradient')
        pointerMove(pixel?.x ?? null, pixel?.y ?? null)
    })

    view2d.addEventListener('pointerup', pointerUp)
    view2d.addEventListener('pointercancel', pointerUp)

    /* =========================================================
       Suivi du skin affiché + raccourcis
       ========================================================= */

    document.addEventListener('skin:selected', (event) => {
        const next = event.detail
        if (next !== skin) {
            stroke = null
            skin = next
            setSelection(null)
            resizeOverlay()
        }
    })

    document.addEventListener('keydown', (event) => {
        if (event.target.closest?.('input, textarea, [contenteditable]')) return
        const key = event.key.toLowerCase()
        if (event.ctrlKey && !event.altKey) {
            if (key === 'z' && !event.shiftKey) { event.preventDefault(); stepHistory('undo', 'redo') }
            else if (key === 'y' || (key === 'z' && event.shiftKey)) { event.preventDefault(); stepHistory('redo', 'undo') }
            else if (key === 'd') { event.preventDefault(); setSelection(null) }
        }
        if (event.key === 'Escape' && selection) setSelection(null)
    })

    window.bezalelEditor = {
        pointerDown,
        pointerMove,
        pointerUp,
        undo: () => stepHistory('undo', 'redo'),
        redo: () => stepHistory('redo', 'undo'),
        clearSelection: () => setSelection(null),
        deleteSelection,
        get hasSelection () { return Boolean(selection) }
    }

    resizeOverlay()
})()
