// Zoom de la vue 2D : molette = zoomer vers le pointeur, clic droit ou molette enfoncée + glisser = se déplacer,
// bouton "Fit" (ou double-clic droit) = revenir à la vue entière.
// Le zoom est une transformation CSS de la "scène" (texture + grille + sélection) : les outils retrouvent
// le bon pixel sans calcul supplémentaire (getBoundingClientRect tient compte de la transformation).
;(() => {
    const MIN_ZOOM = 1
    const MAX_ZOOM = 16

    const view = $('.view-2d')
    const stage = $('.view-2d-stage', view)
    const fitButton = $<HTMLButtonElement>('.zoom-fit-2d', view)
    const zoomLabel = $('.zoom-level-2d', view)

    let zoom = 1
    let panX = 0
    let panY = 0

    // Empêche la texture de sortir entièrement de la vue
    const clampPan = () => {
        const w = view.clientWidth, h = view.clientHeight
        panX = Math.min(0, Math.max(w - w * zoom, panX))
        panY = Math.min(0, Math.max(h - h * zoom, panY))
    }

    const apply = () => {
        clampPan()
        stage.style.transform = zoom === 1 ? '' : `translate(${panX}px, ${panY}px) scale(${zoom})`
        fitButton.hidden = zoom === 1
        zoomLabel.hidden = zoom === 1
        zoomLabel.textContent = `${Math.round(zoom * 100)} %`
        view.classList.toggle('is-zoomed', zoom > 1)
    }

    // Zoom vers un point de la vue (coordonnées relatives à la vue) : ce point reste sous le pointeur
    const zoomAt = (nextZoom: number, x: number, y: number) => {
        const target = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom))
        if (target === zoom) return
        panX = x - ((x - panX) * target) / zoom
        panY = y - ((y - panY) * target) / zoom
        zoom = target
        apply()
    }

    const reset = () => {
        zoom = 1
        panX = 0
        panY = 0
        apply()
    }

    view.addEventListener('wheel', (event) => {
        event.preventDefault()
        const rect = view.getBoundingClientRect()
        zoomAt(zoom * Math.exp(-event.deltaY * 0.0015), event.clientX - rect.left, event.clientY - rect.top)
    }, { passive: false })

    // Déplacement : clic droit ou clic molette (le clic gauche reste aux outils)
    let pan: { x: number; y: number } | null = null
    view.addEventListener('pointerdown', (event) => {
        if (event.button !== 1 && event.button !== 2) return
        if (event.target instanceof Element && event.target.closest('button')) return
        event.preventDefault()
        view.setPointerCapture(event.pointerId)
        pan = { x: event.clientX, y: event.clientY }
        view.classList.add('is-panning')
    })
    view.addEventListener('pointermove', (event) => {
        if (!pan) return
        panX += event.clientX - pan.x
        panY += event.clientY - pan.y
        pan = { x: event.clientX, y: event.clientY }
        apply()
    })
    const endPan = () => {
        pan = null
        view.classList.remove('is-panning')
    }
    view.addEventListener('pointerup', endPan)
    view.addEventListener('pointercancel', endPan)
    view.addEventListener('contextmenu', (event) => event.preventDefault())
    view.addEventListener('auxclick', (event) => event.preventDefault()) // pas de défilement automatique

    fitButton.addEventListener('click', reset)
    // Nouveau skin affiché : on repart de la vue entière
    document.addEventListener('skin:selected', reset)
    // Le panneau change de taille (séparateur, fenêtre) : on garde la texture dans la vue
    new ResizeObserver(apply).observe(view)

    apply()
})()
