// Outil actif : barre d'outils, menu Tools, liste déroulante des sélections et raccourcis clavier.
// Les autres scripts lisent l'outil via window.bezalelTools.current et l'événement "tool:changed".
;(() => {
    const TOOLS = {
        'brush':        { label: 'Brush',             key: 'b' },
        'fill':         { label: 'Fill',              key: 'g' },
        'eraser':       { label: 'Eraser',            key: 'e' },
        'eyedropper':   { label: 'Eyedropper',        key: 'i' },
        'gradient':     { label: 'Gradient',          key: 'shift+g' },
        'select-rect':  { label: 'Rectangle select',  key: 'm',      selection: true },
        'select-wand':  { label: 'Magic wand',        key: 'w',      selection: true },
        'select-color': { label: 'Same color select', key: 'shift+w', selection: true }
    }

    const toolButtons = document.querySelectorAll('.toolbar .tool-button[data-tool]')
    const splitMain = document.querySelector('.tool-split-main')
    const splitArrow = document.querySelector('.tool-split-arrow')
    const choiceButtons = document.querySelectorAll('[data-tool-choice]')

    let current = 'brush'

    const render = () => {
        toolButtons.forEach((button) => {
            const active = button.dataset.tool === current
            button.classList.toggle('active', active)
            if (!button.disabled) button.setAttribute('aria-pressed', String(active))
        })
        choiceButtons.forEach((button) => {
            button.classList.toggle('is-checked', button.dataset.toolChoice === current)
            if (button.getAttribute('role') === 'menuitemradio') {
                button.setAttribute('aria-checked', String(button.dataset.toolChoice === current))
            }
        })
        document.body.dataset.tool = current
    }

    // Le bouton de sélection affiche le dernier sélecteur choisi
    const showSelectionVariant = (tool) => {
        const choice = document.querySelector(`.tool-dropdown [data-tool-choice="${tool}"]`)
        splitMain.dataset.tool = tool
        splitMain.querySelector('svg').replaceWith(choice.querySelector('svg').cloneNode(true))
        const { label } = TOOLS[tool]
        const shortcut = choice.querySelector('.submenu-shortcut').textContent
        splitMain.setAttribute('aria-label', label)
        splitMain.title = `${label} (${shortcut})`
    }

    /* ---------- Pipette : prend une couleur n'importe où à l'écran ---------- */

    // Pipette de l'app : capture des écrans + loupe visible partout (voir eyedropper.html).
    // Si la capture est impossible, on se rabat sur la pipette de Chromium (loupe limitée à la fenêtre).
    const pickWithOverlay = async () => {
        if (!window.screenPicker) return { error: 'unavailable' }
        try {
            return await window.screenPicker.pick()
        } catch {
            return { error: 'capture-failed' }
        }
    }

    const pickWithChromium = async () => {
        if (!('EyeDropper' in window)) {
            bezalelDialog.alert({ title: 'Eyedropper unavailable', message: 'The screen eyedropper is not available on this system.' })
            return null
        }
        try {
            return (await new EyeDropper().open()).sRGBHex
        } catch {
            return null // Échap ou annulation
        }
    }

    let picking = false
    const pickScreenColor = async () => {
        if (picking) return
        picking = true
        const previous = current
        current = 'eyedropper'
        render()
        try {
            const result = await pickWithOverlay()
            const hex = result.error ? await pickWithChromium() : result.hex
            const rgb = hex && window.bezalelColor.parse(hex)
            if (rgb) window.bezalelColor.set(rgb)
        } finally {
            picking = false
            current = previous
            render()
        }
    }

    const setTool = (tool) => {
        if (!TOOLS[tool]) return
        closeMenu()
        if (tool === 'eyedropper') {
            pickScreenColor()
            return
        }
        if (TOOLS[tool].selection) showSelectionVariant(tool)
        if (tool === current) return
        current = tool
        render()
        document.dispatchEvent(new CustomEvent('tool:changed', { detail: { tool } }))
    }

    window.bezalelTools = {
        get current () { return current },
        set: setTool,
        isSelection: (tool = current) => Boolean(TOOLS[tool]?.selection)
    }

    /* ---------- Clics ---------- */

    toolButtons.forEach((button) => {
        button.addEventListener('click', () => setTool(button.dataset.tool))
    })

    choiceButtons.forEach((button) => {
        button.addEventListener('click', () => setTool(button.dataset.toolChoice))
    })

    // Petite flèche du bouton de sélection : ouvre la liste des sélecteurs
    splitArrow.addEventListener('click', (event) => {
        event.stopPropagation()
        openMenuButton === splitArrow ? closeMenu() : openMenu(splitArrow)
    })

    /* ---------- Raccourcis clavier ---------- */

    document.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.altKey || event.metaKey) return
        if (event.target.closest?.('input, textarea, [contenteditable]')) return
        const key = (event.shiftKey ? 'shift+' : '') + event.key.toLowerCase()
        const tool = Object.keys(TOOLS).find((name) => TOOLS[name].key === key)
        if (tool) {
            event.preventDefault()
            setTool(tool)
        }
    })

    render()
})()
