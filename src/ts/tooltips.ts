// Infobulles de l'app, à la place des infobulles natives de Windows (attribut title).
// L'attribut title est déplacé dans data-tooltip au premier survol, ce qui garde le code
// existant inchangé : il suffit de continuer à écrire element.title = '...'.
;(() => {
    const SHOW_DELAY = 450 // ms avant l'affichage
    const GAP = 6          // écart entre l'élément et l'infobulle

    const tooltip = document.createElement('div')
    tooltip.className = 'app-tooltip'
    tooltip.setAttribute('role', 'tooltip')
    tooltip.hidden = true
    document.body.append(tooltip)

    let target: HTMLElement | null = null
    let timer: number | undefined

    // Récupère le texte (et retire le title pour bloquer l'infobulle native)
    const adopt = (element: HTMLElement) => {
        const title = element.getAttribute('title')
        if (title !== null) {
            element.dataset.tooltip = title
            element.removeAttribute('title')
            // Le title servait de nom accessible aux boutons sans texte ni aria-label
            if (title && !element.hasAttribute('aria-label') && !element.textContent?.trim()) {
                element.setAttribute('aria-label', title)
            }
        }
        return element.dataset.tooltip
    }

    const hide = () => {
        clearTimeout(timer)
        timer = undefined
        target = null
        tooltip.hidden = true
    }

    const place = (element: HTMLElement) => {
        // Dans une boîte modale (sélecteur de fichiers...), l'infobulle doit être dedans pour passer au-dessus
        const host = element.closest('dialog[open]') ?? document.body
        if (tooltip.parentElement !== host) host.append(tooltip)
        const rect = element.getBoundingClientRect()
        tooltip.style.left = '0px'
        tooltip.style.top = '0px'
        tooltip.hidden = false
        const { offsetWidth: w, offsetHeight: h } = tooltip

        // Sous l'élément, centré ; au-dessus s'il n'y a pas la place ; jamais hors de la fenêtre
        let top = rect.bottom + GAP
        if (top + h > innerHeight - 4) top = rect.top - GAP - h
        const left = Math.min(Math.max(4, rect.left + rect.width / 2 - w / 2), innerWidth - w - 4)
        tooltip.style.left = `${Math.round(left)}px`
        tooltip.style.top = `${Math.round(Math.max(4, top))}px`
    }

    document.addEventListener('pointerover', (event) => {
        if (!(event.target instanceof Element)) return
        const element = event.target.closest<HTMLElement>('[title], [data-tooltip]')
        if (!element || element === target) return
        hide()
        const text = adopt(element)
        if (!text) return
        target = element
        timer = window.setTimeout(() => {
            if (target !== element || !element.isConnected) return
            tooltip.textContent = element.dataset.tooltip ?? '' // le texte a pu changer pendant le délai
            place(element)
        }, SHOW_DELAY)
    })

    document.addEventListener('pointerout', (event) => {
        if (target && !(event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) hide()
    })

    // Toute action cache l'infobulle
    document.addEventListener('pointerdown', hide, true)
    document.addEventListener('keydown', hide, true)
    document.addEventListener('wheel', hide, { capture: true, passive: true })
    window.addEventListener('blur', hide)
})()
