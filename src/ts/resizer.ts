// Séparateurs entre les panneaux : glisser la barre change la largeur du panneau latéral
// correspondant (gauche ou droite). Double-clic = largeur par défaut.
// Les largeurs sont gardées d'une session à l'autre.
;(() => {
    const STORAGE_KEY = 'bezalel.sidebarWidths'
    const MIN_WIDTH = 200
    const MIN_MAIN_WIDTH = 320 // la vue 3D garde toujours au moins cette largeur
    const SIDES = ['left', 'right'] as const
    type Side = typeof SIDES[number]

    const root = document.documentElement
    const layout = $('.layout-container')

    const variableOf = (side: Side) => `--${side}-sidebar-width`
    const widthOf = (side: Side) => $(`.${side}-sidebar`).getBoundingClientRect().width

    // Largeur maximale : ce qui reste une fois l'autre panneau et la vue 3D placés
    const maxWidth = (side: Side) => {
        const other: Side = side === 'left' ? 'right' : 'left'
        const styles = getComputedStyle(layout)
        const gaps = 2 * (parseFloat(getComputedStyle(root).getPropertyValue('--space-between-element')) || 0)
        const inner = layout.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight)
        return Math.max(MIN_WIDTH, inner - gaps - widthOf(other) - MIN_MAIN_WIDTH)
    }

    const setWidth = (side: Side, width: number) => {
        const clamped = Math.round(Math.min(Math.max(width, MIN_WIDTH), maxWidth(side)))
        root.style.setProperty(variableOf(side), `${clamped}px`)
    }

    const save = () => {
        const widths: Partial<Record<Side, number>> = {}
        for (const side of SIDES) {
            const value = root.style.getPropertyValue(variableOf(side))
            if (value) widths[side] = parseFloat(value)
        }
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(widths)) } catch {}
    }

    // Largeurs enregistrées
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {}
        for (const side of SIDES) {
            if (Number.isFinite(saved[side])) root.style.setProperty(variableOf(side), `${saved[side]}px`)
        }
    } catch {}

    $$('.resizer[data-direction]').forEach((bar) => {
        const side = bar.dataset.direction as Side
        let drag: { startX: number; startWidth: number } | null = null

        bar.addEventListener('pointerdown', (event) => {
            if (event.button !== 0) return
            event.preventDefault()
            bar.setPointerCapture(event.pointerId)
            drag = { startX: event.clientX, startWidth: widthOf(side) }
            bar.classList.add('is-dragging')
            document.body.classList.add('is-resizing')
        })

        bar.addEventListener('pointermove', (event) => {
            if (!drag) return
            const dx = event.clientX - drag.startX
            // Panneau gauche : grandit vers la droite ; panneau droit : grandit vers la gauche
            setWidth(side, drag.startWidth + (side === 'left' ? dx : -dx))
        })

        const end = () => {
            if (!drag) return
            drag = null
            bar.classList.remove('is-dragging')
            document.body.classList.remove('is-resizing')
            save()
        }
        bar.addEventListener('pointerup', end)
        bar.addEventListener('pointercancel', end)

        bar.addEventListener('dblclick', () => {
            root.style.removeProperty(variableOf(side))
            save()
        })
    })

    // Fenêtre rétrécie : les panneaux se réduisent pour laisser de la place à la vue 3D
    window.addEventListener('resize', () => {
        for (const side of SIDES) {
            if (root.style.getPropertyValue(variableOf(side)) && widthOf(side) > maxWidth(side)) {
                setWidth(side, widthOf(side))
            }
        }
    })
})()
