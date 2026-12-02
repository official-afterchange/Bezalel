// Moteur d'édition, partagé par la vue 2D (ici) et la vue 3D (viewer3d.ts).
// Les vues convertissent la position du pointeur en pixel de texture puis appellent
// window.bezalelEditor.pointerDown / pointerMove / pointerUp.
// Les outils modifient le calque actif du skin ; le skin est ensuite refusionné (document.ts)
// et "skin:edited" met à jour les vues, les miniatures et l'onglet (marqué non enregistré).
;(() => {
    const view2d = $<HTMLCanvasElement>('.view-2d .skin-canvas')
    const overlay = $<HTMLCanvasElement>('.view-2d .selection-overlay')
    const overlayCtx = context2d(overlay)
    const { faceRectAt, mirrorTexel } = window.BezalelSkinLayout
    const { combineMasks, rectMask, brushPixels, extractClip, stampClip, pastePosition, moveMasked } = window.BezalelPixels

    const WAND_TOLERANCE = 32  // écart max par canal pour la baguette magique
    const GRADIENT_RANGE = 30  // dégradé : de (luminosité - 30 %) au départ à (luminosité + 30 %) à l'arrivée
    const OVERLAY_SCALE = 8    // résolution de l'affichage de la sélection (8 px par pixel de skin)

    type Rgba = [number, number, number, number]
    type Point = { x: number; y: number }
    type Stroke =
        | { kind: 'paint'; image: ImageData; rgba: Rgba; last: (Point & { bounds: Rect }) | null }
        | { kind: 'gradient'; base: ImageData; region: number[]; start: Point; end: Point; shades: { h: number; s: number; dark: number; light: number } }
        | { kind: 'select-rect'; start: Point; bounds: Rect | null; base: Uint8Array | null; mode: SelectMode }
        | { kind: 'move'; base: ImageData; mask: Uint8Array; start: Point; moveSelection: boolean }

    let skin: SkinDoc | null = null           // skin affiché dans l'onglet actif
    let selection: { mask: Uint8Array } | null = null // rien de sélectionné = tout est modifiable
    let stroke: Stroke | null = null          // geste en cours
    let clipboard: PixelClip | null = null    // dernier morceau copié (gardé d'un onglet à l'autre)

    const tools = () => window.bezalelTools
    const tool = (): ToolName => tools()?.current ?? 'brush'

    /* =========================================================
       Accès aux pixels du calque actif
       ========================================================= */

    const readActive = (s: SkinDoc) => readLayer(activeLayer(s))
    const writeActive = (s: SkinDoc, image: ImageData) => writeLayer(activeLayer(s), image)

    const colorAt = (data: Uint8ClampedArray, w: number, x: number, y: number): Rgba => {
        const i = (y * w + x) * 4
        return [data[i], data[i + 1], data[i + 2], data[i + 3]]
    }

    const sameColor = (a: Rgba, b: Rgba) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]
    const closeColor = (a: Rgba, b: Rgba, tol: number) =>
        Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]), Math.abs(a[3] - b[3])) <= tol

    const inBounds = (x: number, y: number, b: Rect) => x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h
    const fullBounds = (s: SkinDoc): Rect => ({ x: 0, y: 0, w: s.width, h: s.height })

    // Avec une sélection active, seuls les pixels sélectionnés sont modifiables
    const editable = (s: SkinDoc, x: number, y: number) => !selection || selection.mask[y * s.width + x] === 1

    const paintColor = (): Rgba => {
        if (tool() === 'eraser') return [0, 0, 0, 0]
        const { r, g, b } = window.bezalelColor.get()
        return [r, g, b, 255]
    }

    // Un calque masqué ne se modifie pas : on ne verrait pas le résultat
    const warnHiddenLayer = (s: SkinDoc) => {
        if (activeLayer(s).visible) return false
        bezalelDialog.alert({ title: 'This layer is hidden', message: `Show "${activeLayer(s).name}" (eye icon in the layer list) to edit it.` })
        return true
    }

    /* =========================================================
       Dessin : pinceau et gomme (taille réglable, miroir, traits continus)
       ========================================================= */

    const plot = (s: SkinDoc, data: Uint8ClampedArray, x: number, y: number, rgba: Rgba, bounds: Rect) => {
        if (!inBounds(x, y, bounds) || !editable(s, x, y)) return
        data.set(rgba, (y * s.width + x) * 4)
    }

    // Un "coup" de pinceau : carré de la taille choisie, et son reflet si le miroir est actif
    const stamp = (s: SkinDoc, data: Uint8ClampedArray, x: number, y: number, rgba: Rgba, bounds: Rect) => {
        const mirror = tools()?.mirror ?? false
        for (const [px, py] of brushPixels(x, y, tools()?.brushSize ?? 1)) {
            plot(s, data, px, py, rgba, bounds)
            if (!mirror) continue
            const twin = mirrorTexel(px, py, s.width, s.height, s.model)
            if (twin) plot(s, data, twin.x, twin.y, rgba, fullBounds(s))
        }
    }

    // Tracé de Bresenham entre deux pixels
    const line = (s: SkinDoc, data: Uint8ClampedArray, x0: number, y0: number, x1: number, y1: number, rgba: Rgba, bounds: Rect) => {
        const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0)
        const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1
        let err = dx + dy
        for (;;) {
            stamp(s, data, x0, y0, rgba, bounds)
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
    const floodRegion = (s: SkinDoc, x: number, y: number, bounds: Rect, match: (x: number, y: number) => boolean) => {
        const w = s.width
        const visited = new Uint8Array(w * s.height)
        const region: number[] = []
        const stack: [number, number][] = [[x, y]]
        while (stack.length) {
            const [px, py] = stack.pop()!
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

    const fill = (s: SkinDoc, x: number, y: number, bounds: Rect) => {
        if (!editable(s, x, y)) return
        const image = readActive(s)
        const { data } = image
        const target = colorAt(data, s.width, x, y)
        const rgba = paintColor()
        if (sameColor(target, rgba)) return

        const region = floodRegion(s, x, y, bounds, (px, py) =>
            editable(s, px, py) && sameColor(colorAt(data, s.width, px, py), target))
        pushHistory(s)
        for (const index of region) data.set(rgba, index * 4)
        writeActive(s, image)
        skinPixelsChanged(s)
    }

    /* =========================================================
       Dégradé : du plus foncé (là où on appuie) au plus clair (là où on relâche),
       à partir de la couleur courante. S'applique à la sélection, ou sinon à toute la face
       qui contient le point de départ.
       ========================================================= */

    const gradientShades = () => {
        const { r, g, b } = window.bezalelColor.get()
        const { h, s, l } = window.bezalelColor.rgbToHsl({ r, g, b })
        const clamp = (n: number) => Math.min(100, Math.max(0, n))
        return { h, s, dark: clamp(l - GRADIENT_RANGE), light: clamp(l + GRADIENT_RANGE) }
    }

    // Zone du dégradé : la sélection s'il y en a une, sinon toute la face du modèle qui contient le pixel
    // (en 3D la face touchée, en 2D la face retrouvée dans le plan du skin)
    const gradientRegion = (s: SkinDoc, x: number, y: number, bounds: Rect, source: '2d' | '3d') => {
        const region: number[] = []
        if (selection) {
            selection.mask.forEach((selected, index) => {
                if (selected && inBounds(index % s.width, Math.floor(index / s.width), bounds)) region.push(index)
            })
            return region
        }
        const face = source === '3d' ? bounds : faceRectAt(x, y, s.width, s.height, s.model)
        if (!face) return region // zone inutilisée de la texture
        for (let py = face.y; py < face.y + face.h; py++) {
            for (let px = face.x; px < face.x + face.w; px++) region.push(py * s.width + px)
        }
        return region
    }

    // Recalcule le dégradé depuis l'image de départ (aperçu en direct pendant le glisser)
    const applyGradient = (s: SkinDoc, g: Extract<Stroke, { kind: 'gradient' }>) => {
        const image = new ImageData(new Uint8ClampedArray(g.base.data), s.width, s.height)
        const dx = g.end.x - g.start.x, dy = g.end.y - g.start.y
        const length2 = dx * dx + dy * dy
        for (const index of g.region) {
            const px = index % s.width, py = Math.floor(index / s.width)
            // Position du pixel le long du trait départ → arrivée (0 = départ, 1 = arrivée)
            const t = length2 ? Math.min(1, Math.max(0, ((px - g.start.x) * dx + (py - g.start.y) * dy) / length2)) : 0
            const { r, g: green, b } = window.bezalelColor.hslToRgb({
                h: g.shades.h, s: g.shades.s, l: g.shades.dark + (g.shades.light - g.shades.dark) * t
            })
            image.data.set([r, green, b, 255], index * 4)
        }
        writeActive(s, image)
        skinPixelsChanged(s)
    }

    const setSelection = (mask: Uint8Array | null) => {
        selection = mask && mask.some((v) => v) ? { mask } : null
        drawSelection()
        // mask sert à la vue 3D pour afficher la sélection sur le modèle
        emit('selection:changed', { hasSelection: Boolean(selection), mask: selection?.mask ?? null, skin })
    }

    const selectWand = (s: SkinDoc, x: number, y: number, bounds: Rect) => {
        const { data } = readActive(s)
        const target = colorAt(data, s.width, x, y)
        const mask = new Uint8Array(s.width * s.height)
        for (const index of floodRegion(s, x, y, bounds, (px, py) =>
            closeColor(colorAt(data, s.width, px, py), target, WAND_TOLERANCE))) mask[index] = 1
        return mask
    }

    const selectSameColor = (s: SkinDoc, x: number, y: number) => {
        const { data } = readActive(s)
        const target = colorAt(data, s.width, x, y)
        const mask = new Uint8Array(s.width * s.height)
        for (let i = 0; i < mask.length; i++) {
            if (sameColor(colorAt(data, s.width, i % s.width, Math.floor(i / s.width)), target)) mask[i] = 1
        }
        return mask
    }

    // Efface les pixels du masque (la sélection par défaut) dans le calque actif
    const erase = (s: SkinDoc, mask: Uint8Array | null) => {
        const image = readActive(s)
        pushHistory(s)
        if (mask) {
            mask.forEach((selected, index) => { if (selected) image.data.fill(0, index * 4, index * 4 + 4) })
        } else {
            image.data.fill(0)
        }
        writeActive(s, image)
        skinPixelsChanged(s)
    }

    const deleteSelection = () => {
        if (!skin || !selection) return false
        erase(skin, selection.mask)
        return true
    }

    /* =========================================================
       Copier / couper / coller
       - Copier : pixels sélectionnés du calque actif (tout le calque sans sélection)
       - Coller : dans un nouveau calque, à la même position, sélectionné et prêt à être déplacé
         (l'outil Déplacer est activé). Une image copiée dans une autre application se colle aussi.
       ========================================================= */

    const clipToBlob = async (clip: PixelClip): Promise<Blob | null> => {
        const canvas = document.createElement('canvas')
        canvas.width = clip.w
        canvas.height = clip.h
        context2d(canvas).putImageData(new ImageData(new Uint8ClampedArray(clip.data), clip.w, clip.h), 0, 0)
        return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    }

    // Image du presse-papiers du système (copiée ici ou dans une autre application), ou null
    const readSystemImage = async (): Promise<ImageBitmap | null> => {
        try {
            for (const item of await navigator.clipboard.read()) {
                const type = item.types.find((t) => t.startsWith('image/'))
                if (type) return await createImageBitmap(await item.getType(type))
            }
        } catch {}
        return null
    }

    const copy = async () => {
        if (!skin) return false
        const clip = extractClip(readActive(skin).data, skin.width, skin.height, selection?.mask ?? null)
        if (!clip) return false
        clipboard = clip
        // Aussi dans le presse-papiers du système, pour coller l'image ailleurs (sans bloquer si refusé)
        try {
            const blob = await clipToBlob(clip)
            if (blob) await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        } catch {}
        return true
    }

    const cut = async () => {
        if (!skin || warnHiddenLayer(skin)) return false
        const s = skin
        if (!(await copy())) return false
        erase(s, selection?.mask ?? null)
        return true
    }

    const paste = async () => {
        if (!skin) return false
        const s = skin
        let clip = clipboard
        const image = await readSystemImage()
        // Une image de même taille que notre dernière copie est cette copie : on garde sa position.
        // Sinon c'est une image venue d'ailleurs : collée en haut à gauche.
        if (image && !(clip && image.width === clip.w && image.height === clip.h)) {
            const w = Math.min(image.width, s.width), h = Math.min(image.height, s.height)
            const canvas = document.createElement('canvas')
            canvas.width = w
            canvas.height = h
            context2d(canvas).drawImage(image, 0, 0)
            clip = { x: 0, y: 0, w, h, data: context2d(canvas).getImageData(0, 0, w, h).data }
        }
        image?.close()
        if (!clip || skin !== s) return false

        pushHistory(s)
        const layer = createLayer(s.width, s.height, { name: 'Pasted' })
        const data = new Uint8ClampedArray(s.width * s.height * 4)
        const { x, y } = pastePosition(clip, s.width, s.height)
        const placed = stampClip(data, s.width, s.height, clip, x, y)
        writeLayer(layer, new ImageData(data, s.width, s.height))
        s.layers.splice(s.layers.indexOf(activeLayer(s)) + 1, 0, layer)
        s.activeLayerId = layer.id
        skinLayersChanged(s)
        setSelection(placed)
        tools()?.set('move')
        return true
    }

    /* =========================================================
       Déplacer : glisse les pixels sélectionnés du calque actif (tout le calque sans sélection)
       ========================================================= */

    const startMove = (s: SkinDoc, x: number, y: number): Stroke | null => {
        const base = readActive(s)
        const mask = selection?.mask ?? new Uint8Array(s.width * s.height).map((_, i) => (base.data[i * 4 + 3] ? 1 : 0))
        if (!mask.some((v) => v)) return null
        pushHistory(s)
        return { kind: 'move', base, mask, start: { x, y }, moveSelection: Boolean(selection) }
    }

    const applyMove = (s: SkinDoc, m: Extract<Stroke, { kind: 'move' }>, dx: number, dy: number) => {
        const moved = moveMasked(m.base.data, s.width, s.height, m.mask, dx, dy)
        writeActive(s, new ImageData(moved.data as Uint8ClampedArray<ArrayBuffer>, s.width, s.height))
        if (m.moveSelection) setSelection(moved.mask)
        skinPixelsChanged(s)
    }

    // Flèches du clavier avec l'outil Déplacer : 1 pixel (8 avec Maj)
    const nudge = (dx: number, dy: number) => {
        if (!skin || stroke || warnHiddenLayer(skin)) return
        const m = startMove(skin, 0, 0)
        if (m?.kind === 'move') applyMove(skin, m, dx, dy)
    }

    /* =========================================================
       Affichage de la sélection sur la vue 2D (remplissage + contour)
       ========================================================= */

    function drawSelection () {
        overlayCtx.clearRect(0, 0, overlay.width, overlay.height)
        if (!skin || !selection) return
        const { mask } = selection
        const w = skin.width, h = skin.height, s = OVERLAY_SCALE
        const selected = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1

        overlayCtx.fillStyle = 'rgba(90, 160, 255, 0.28)'
        overlayCtx.beginPath()
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) if (selected(x, y)) overlayCtx.rect(x * s, y * s, s, s)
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

    const gridCanvas = $<HTMLCanvasElement>('.view-2d .grid-overlay')
    const gridToggle = $<HTMLButtonElement>('.grid-toggle-2d')
    const gridCtx = context2d(gridCanvas)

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
        for (const [step, color] of [[1, thin], [8, strong]] as const) {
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
       bounds limite le geste à une face du modèle 3D (sinon toute la texture)
       mode : mode de sélection du geste ('replace' | 'add' | 'subtract'), voir tools.ts
       ========================================================= */

    const pointerDown = (x: number, y: number, { bounds, source = '2d', mode }: PointerOptions = {}) => {
        if (!skin) return false
        const s = skin
        const area = bounds ?? fullBounds(s)
        const current = tool()
        const selectionMode = mode ?? tools()?.selectionMode ?? 'replace'
        const base = selection?.mask ?? null

        // Les sélecteurs fonctionnent même sur un calque masqué ; les autres outils non
        if (current === 'select-wand') {
            setSelection(combineMasks(base, selectWand(s, x, y, area), selectionMode))
            return true
        }
        if (current === 'select-color') {
            setSelection(combineMasks(base, selectSameColor(s, x, y), selectionMode))
            return true
        }
        if (current === 'select-rect') {
            // En 3D, le rectangle reste dans la face touchée au départ
            stroke = { kind: 'select-rect', start: { x, y }, bounds: source === '3d' ? area : null, base, mode: selectionMode }
            setSelection(combineMasks(base, rectMask(s.width, s.height, x, y, x, y), selectionMode))
            return true
        }
        if (current === 'move' && source === '3d') return false // déplacement : dans la vue 2D seulement

        if (!['brush', 'eraser', 'fill', 'gradient', 'move'].includes(current)) return false
        if (warnHiddenLayer(s)) return true

        if (current === 'brush' || current === 'eraser') {
            pushHistory(s)
            const paint: Stroke = { kind: 'paint', image: readActive(s), rgba: paintColor(), last: { x, y, bounds: area } }
            stamp(s, paint.image.data, x, y, paint.rgba, area)
            writeActive(s, paint.image)
            skinPixelsChanged(s)
            stroke = paint
            return true
        }
        if (current === 'fill') {
            fill(s, x, y, area)
            return true
        }
        if (current === 'gradient') {
            if (!editable(s, x, y)) return true
            const region = gradientRegion(s, x, y, area, source)
            if (!region.length) return true
            pushHistory(s)
            const gradient: Stroke = { kind: 'gradient', base: readActive(s), region, start: { x, y }, end: { x, y }, shades: gradientShades() }
            stroke = gradient
            applyGradient(s, gradient)
            return true
        }
        // Déplacer
        stroke = startMove(s, x, y)
        return true
    }

    // x / y à null : le pointeur est sorti du modèle (pas de trait entre deux faces)
    const pointerMove = (x: number | null, y: number | null, { bounds }: { bounds?: Rect } = {}) => {
        if (!stroke || !skin) return
        const s = skin
        if (stroke.kind === 'paint') {
            if (x === null || y === null) {
                stroke.last = null
                return
            }
            const area = bounds ?? fullBounds(s)
            const { last } = stroke
            const sameFace = last && last.bounds.x === area.x && last.bounds.y === area.y &&
                last.bounds.w === area.w && last.bounds.h === area.h
            if (sameFace) line(s, stroke.image.data, last.x, last.y, x, y, stroke.rgba, area)
            else stamp(s, stroke.image.data, x, y, stroke.rgba, area)
            stroke.last = { x, y, bounds: area }
            writeActive(s, stroke.image)
            skinPixelsChanged(s)
        } else if (x === null || y === null) {
            return
        } else if (stroke.kind === 'gradient') {
            // L'arrivée peut sortir de la zone : seule la direction compte
            stroke.end = { x, y }
            applyGradient(s, stroke)
        } else if (stroke.kind === 'select-rect') {
            const area = stroke.bounds ?? fullBounds(s)
            const cx = Math.min(Math.max(x, area.x), area.x + area.w - 1)
            const cy = Math.min(Math.max(y, area.y), area.y + area.h - 1)
            setSelection(combineMasks(stroke.base, rectMask(s.width, s.height, stroke.start.x, stroke.start.y, cx, cy), stroke.mode))
        } else if (stroke.kind === 'move') {
            applyMove(s, stroke, x - stroke.start.x, y - stroke.start.y)
        }
    }

    const pointerUp = () => {
        stroke = null
    }

    /* =========================================================
       Vue 2D : position du pointeur → pixel de la texture
       (le canvas garde ses proportions avec object-fit: contain ; le zoom de view2d.ts
       est une transformation CSS, déjà prise en compte par getBoundingClientRect)
       ========================================================= */

    const pixelFromEvent = (event: PointerEvent, clamp = false): Point | null => {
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
        const mode = tools()?.selectionModeFor(event)
        // Déplacement : on peut attraper le calque même en dehors de la texture
        const pixel = pixelFromEvent(event, tool() === 'move')
        if (!pixel) {
            // Clic hors de la texture avec un sélecteur (mode "nouvelle sélection") : désélectionne
            if (tools()?.isSelection() && mode === 'replace') setSelection(null)
            return
        }
        if (pointerDown(pixel.x, pixel.y, { source: '2d', mode })) view2d.setPointerCapture(event.pointerId)
    })

    view2d.addEventListener('pointermove', (event) => {
        if (!stroke) return
        // Sélection rectangle, dégradé et déplacement suivent le pointeur même hors de la texture
        const pixel = pixelFromEvent(event, stroke.kind !== 'paint')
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

    const undo = () => { if (skin) stepHistory(skin, 'undo', 'redo') }
    const redo = () => { if (skin) stepHistory(skin, 'redo', 'undo') }

    document.addEventListener('keydown', (event) => {
        if (isTyping(event)) return
        const key = event.key.toLowerCase()
        if (event.ctrlKey && !event.altKey) {
            if (key === 'z' && !event.shiftKey) { event.preventDefault(); undo() }
            else if (key === 'y' || (key === 'z' && event.shiftKey)) { event.preventDefault(); redo() }
            else if (key === 'd') { event.preventDefault(); setSelection(null) }
            else if (key === 'c' && !event.shiftKey) { event.preventDefault(); copy() }
            else if (key === 'x' && !event.shiftKey) { event.preventDefault(); cut() }
            else if (key === 'v' && !event.shiftKey) { event.preventDefault(); paste() }
        }
        if (event.key === 'Escape' && selection) setSelection(null)

        // Flèches avec l'outil Déplacer
        const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
        if (tool() === 'move' && arrows[event.key] && !event.ctrlKey && !event.altKey) {
            event.preventDefault()
            const step = event.shiftKey ? 8 : 1
            nudge(arrows[event.key][0] * step, arrows[event.key][1] * step)
        }
    })

    window.bezalelEditor = {
        pointerDown,
        pointerMove,
        pointerUp,
        undo,
        redo,
        clearSelection: () => setSelection(null),
        deleteSelection,
        copy,
        cut,
        paste,
        nudge,
        get hasSelection () { return Boolean(selection) }
    }

    resizeOverlay()
})()
