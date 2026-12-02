// Pipette d'écran : affiche la capture de cet écran avec une loupe qui suit la souris.
// Clic = choisir la couleur du pixel sous le curseur ; Échap ou clic droit = annuler.
// (Page à part : src/eyedropper.html. N'utilise pas dom.ts, qui n'y est pas chargé.)
;(() => {
    const LOUPE_PIXELS = 15 // nombre de pixels d'écran visibles dans la loupe (impair : un pixel au centre)
    const LOUPE_ZOOM = 10   // taille d'un pixel d'écran dans la loupe
    const LOUPE_OFFSET = 24 // écart entre le curseur et la loupe

    const get = <T extends HTMLElement>(selector: string) => document.querySelector(selector) as T
    const screenCanvas = get<HTMLCanvasElement>('.screen-capture')
    const screenCtx = screenCanvas.getContext('2d', { willReadFrequently: true })!
    const loupe = get<HTMLElement>('.loupe')
    const loupeCanvas = get<HTMLCanvasElement>('.loupe-canvas')
    const loupeCtx = loupeCanvas.getContext('2d')!
    const swatch = get<HTMLElement>('.loupe-swatch')
    const hexLabel = get<HTMLElement>('.loupe-hex')

    const size = LOUPE_PIXELS * LOUPE_ZOOM
    loupeCanvas.width = size
    loupeCanvas.height = size
    loupeCanvas.style.width = `${size}px`
    loupeCanvas.style.height = `${size}px`

    let scaleX = 1
    let scaleY = 1
    let pixels: ImageData | null = null // toute la capture
    let current: string | null = null   // couleur sous le curseur (#RRGGBB)

    const toHex = (r: number, g: number, b: number) =>
        '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase()

    const colorAt = (image: ImageData, x: number, y: number) => {
        const i = (y * image.width + x) * 4
        return toHex(image.data[i], image.data[i + 1], image.data[i + 2])
    }

    const update = (clientX: number, clientY: number) => {
        if (!pixels) return
        // Position du curseur → pixel physique de la capture
        const px = Math.min(pixels.width - 1, Math.max(0, Math.floor(clientX * scaleX)))
        const py = Math.min(pixels.height - 1, Math.max(0, Math.floor(clientY * scaleY)))
        current = colorAt(pixels, px, py)

        // Zone agrandie autour du pixel visé
        const half = Math.floor(LOUPE_PIXELS / 2)
        loupeCtx.imageSmoothingEnabled = false
        loupeCtx.fillStyle = '#000'
        loupeCtx.fillRect(0, 0, size, size)
        loupeCtx.drawImage(screenCanvas, px - half, py - half, LOUPE_PIXELS, LOUPE_PIXELS, 0, 0, size, size)

        // Grille fine + pixel central encadré
        loupeCtx.strokeStyle = 'rgba(0, 0, 0, 0.18)'
        loupeCtx.lineWidth = 1
        loupeCtx.beginPath()
        for (let i = 1; i < LOUPE_PIXELS; i++) {
            loupeCtx.moveTo(i * LOUPE_ZOOM + 0.5, 0); loupeCtx.lineTo(i * LOUPE_ZOOM + 0.5, size)
            loupeCtx.moveTo(0, i * LOUPE_ZOOM + 0.5); loupeCtx.lineTo(size, i * LOUPE_ZOOM + 0.5)
        }
        loupeCtx.stroke()
        loupeCtx.lineWidth = 2
        loupeCtx.strokeStyle = '#000'
        loupeCtx.strokeRect(half * LOUPE_ZOOM, half * LOUPE_ZOOM, LOUPE_ZOOM, LOUPE_ZOOM)
        loupeCtx.strokeStyle = '#fff'
        loupeCtx.strokeRect(half * LOUPE_ZOOM - 2, half * LOUPE_ZOOM - 2, LOUPE_ZOOM + 4, LOUPE_ZOOM + 4)

        swatch.style.backgroundColor = current
        hexLabel.textContent = current

        // La loupe se place en bas à droite du curseur, ou de l'autre côté près des bords
        loupe.hidden = false
        const { offsetWidth: w, offsetHeight: h } = loupe
        const left = clientX + LOUPE_OFFSET + w > innerWidth ? clientX - LOUPE_OFFSET - w : clientX + LOUPE_OFFSET
        const top = clientY + LOUPE_OFFSET + h > innerHeight ? clientY - LOUPE_OFFSET - h : clientY + LOUPE_OFFSET
        loupe.style.transform = `translate(${left}px, ${top}px)`
    }

    document.addEventListener('pointermove', (event) => update(event.clientX, event.clientY))
    document.addEventListener('pointerleave', () => { loupe.hidden = true })

    document.addEventListener('pointerdown', (event) => {
        if (event.button === 0) {
            update(event.clientX, event.clientY)
            window.eyedropperOverlay.pick(current)
        } else {
            window.eyedropperOverlay.cancel()
        }
    })
    document.addEventListener('contextmenu', (event) => event.preventDefault())
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') window.eyedropperOverlay.cancel()
    })

    window.eyedropperOverlay.onInit(async ({ png, scaleX: sx, scaleY: sy, cursor }) => {
        scaleX = sx
        scaleY = sy
        const bitmap = await createImageBitmap(new Blob([png as Uint8Array<ArrayBuffer>], { type: 'image/png' }))
        screenCanvas.width = bitmap.width
        screenCanvas.height = bitmap.height
        screenCtx.drawImage(bitmap, 0, 0)
        bitmap.close()
        pixels = screenCtx.getImageData(0, 0, screenCanvas.width, screenCanvas.height)
        if (cursor) update(cursor.x, cursor.y)
        window.eyedropperOverlay.ready()
    })
})()
