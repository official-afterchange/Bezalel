// Outil actif : barre d'outils, menu Tools, liste déroulante des sélections et raccourcis clavier.
// Options des outils : mode de sélection, taille du pinceau, dessin en miroir.
// Les autres scripts lisent l'outil via window.bezalelTools et l'événement "tool:changed".
;(() => {
    const TOOLS: Record<ToolName, { label: string; key: string; selection?: boolean }> = {
        'brush':        { label: 'Brush',             key: 'b' },
        'fill':         { label: 'Fill',              key: 'g' },
        'eraser':       { label: 'Eraser',            key: 'e' },
        'eyedropper':   { label: 'Eyedropper',        key: 'i' },
        'gradient':     { label: 'Gradient',          key: 'shift+g' },
        'move':         { label: 'Move',              key: 'v' },
        'select-rect':  { label: 'Rectangle select',  key: 'm',      selection: true },
        'select-wand':  { label: 'Magic wand',        key: 'w',      selection: true },
        'select-color': { label: 'Same color select', key: 'shift+w', selection: true }
    }
    const isTool = (name: string): name is ToolName => name in TOOLS

    const toolButtons = $$<HTMLButtonElement>('.toolbar .tool-button[data-tool]')
    const splitMain = $<HTMLButtonElement>('.tool-split-main')
    const splitArrow = $<HTMLButtonElement>('.tool-split-arrow')
    const choiceButtons = $$<HTMLButtonElement>('[data-tool-choice]')

    let current: ToolName = 'brush'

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
    const showSelectionVariant = (tool: ToolName) => {
        const choice = $(`.tool-dropdown [data-tool-choice="${tool}"]`)
        splitMain.dataset.tool = tool
        $('svg', splitMain).replaceWith($('svg', choice).cloneNode(true))
        const { label } = TOOLS[tool]
        const shortcut = $('.submenu-shortcut', choice).textContent
        splitMain.setAttribute('aria-label', label)
        splitMain.title = `${label} (${shortcut})`
    }

    /* ---------- Pipette : prend une couleur n'importe où à l'écran ---------- */

    // Pipette de l'app : capture des écrans + loupe visible partout (voir eyedropper.html).
    // Si la capture est impossible, on se rabat sur la pipette de Chromium (loupe limitée à la fenêtre).
    const pickWithOverlay = async (): Promise<{ hex: string | null } | { error: string }> => {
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
            const hex = 'error' in result ? await pickWithChromium() : result.hex
            const rgb = hex && window.bezalelColor.parse(hex)
            if (rgb) window.bezalelColor.set(rgb)
        } finally {
            picking = false
            current = previous
            render()
        }
    }

    const setTool = (tool: string) => {
        if (!isTool(tool)) return
        closeMenu()
        if (tool === 'eyedropper') {
            pickScreenColor()
            return
        }
        if (TOOLS[tool].selection) showSelectionVariant(tool)
        if (tool === current) return
        current = tool
        render()
        emit('tool:changed', { tool })
    }

    /* ---------- Mode de sélection : nouvelle, ajouter, retirer ---------- */

    const SELECTION_MODES: SelectMode[] = ['replace', 'add', 'subtract']
    const modeButtons = $$<HTMLButtonElement>('[data-selection-mode]')
    let selectionMode: SelectMode = 'replace'

    const setSelectionMode = (mode: SelectMode) => {
        if (!SELECTION_MODES.includes(mode)) return
        selectionMode = mode
        modeButtons.forEach((button) => {
            const active = button.dataset.selectionMode === mode
            button.classList.toggle('active', active)
            button.setAttribute('aria-checked', String(active))
        })
    }

    modeButtons.forEach((button) => {
        button.addEventListener('click', () => setSelectionMode(button.dataset.selectionMode as SelectMode))
    })

    /* ---------- Pinceau et gomme : taille et miroir ---------- */

    const BRUSH_MIN = 1
    const BRUSH_MAX = 8
    const sizeLabel = $('.brush-size-value')
    const sizeDown = $<HTMLButtonElement>('.brush-size-down')
    const sizeUp = $<HTMLButtonElement>('.brush-size-up')
    const mirrorToggle = $<HTMLButtonElement>('.mirror-toggle')
    let brushSize = 1
    let mirror = false

    const setBrushSize = (size: number) => {
        brushSize = Math.min(BRUSH_MAX, Math.max(BRUSH_MIN, Math.round(size)))
        sizeLabel.textContent = `${brushSize} px`
        sizeDown.disabled = brushSize === BRUSH_MIN
        sizeUp.disabled = brushSize === BRUSH_MAX
    }

    const setMirror = (on: boolean) => {
        mirror = on
        mirrorToggle.setAttribute('aria-pressed', String(on))
        mirrorToggle.classList.toggle('active', on)
    }

    sizeDown.addEventListener('click', () => setBrushSize(brushSize - 1))
    sizeUp.addEventListener('click', () => setBrushSize(brushSize + 1))
    mirrorToggle.addEventListener('click', () => setMirror(!mirror))

    window.bezalelTools = {
        get current () { return current },
        set: setTool,
        isSelection: (tool = current) => isTool(tool) && Boolean(TOOLS[tool].selection),
        get selectionMode () { return selectionMode },
        setSelectionMode,
        // Mode du geste : Maj maintenue = ajouter, Alt = retirer, sinon le mode choisi
        selectionModeFor: (event) => (event?.shiftKey ? 'add' : event?.altKey ? 'subtract' : selectionMode),
        get brushSize () { return brushSize },
        setBrushSize,
        get mirror () { return mirror },
        setMirror
    }

    /* ---------- Clics ---------- */

    toolButtons.forEach((button) => {
        button.addEventListener('click', () => setTool(button.dataset.tool ?? ''))
    })

    choiceButtons.forEach((button) => {
        button.addEventListener('click', () => setTool(button.dataset.toolChoice ?? ''))
    })

    // Petite flèche du bouton de sélection : ouvre la liste des sélecteurs
    splitArrow.addEventListener('click', (event) => {
        event.stopPropagation()
        openMenuButton === splitArrow ? closeMenu() : openMenu(splitArrow)
    })

    /* ---------- Raccourcis clavier ---------- */

    document.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.altKey || event.metaKey || isTyping(event)) return
        // [ et ] : taille du pinceau
        if (event.key === '[' || event.key === ']') {
            event.preventDefault()
            setBrushSize(brushSize + (event.key === ']' ? 1 : -1))
            return
        }
        const key = (event.shiftKey ? 'shift+' : '') + event.key.toLowerCase()
        if (key === 'shift+x') {
            event.preventDefault()
            setMirror(!mirror)
            return
        }
        const tool = (Object.keys(TOOLS) as ToolName[]).find((name) => TOOLS[name].key === key)
        if (tool) {
            event.preventDefault()
            setTool(tool)
        }
    })

    setBrushSize(1)
    render()
})()
