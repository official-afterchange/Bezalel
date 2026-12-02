// Sélecteur de couleur et palettes du panneau de droite.
// La couleur courante est stockée en HSV (teinte, saturation, valeur), comme le carré + la barre de teinte.
// Chaque changement envoie l'événement "color:changed" ({ hex, rgb, hsl }).
// Les autres scripts lisent / changent la couleur via window.bezalelColor.
;(() => {
    const swatch = $('.color-swatch')
    const codeLabel = $('.color-hex-code')
    const satBox = $('.color-saturation-box')
    const satHandle = $('.color-picker-handle', satBox)
    const hueSlider = $('.color-hue-slider')
    const hueHandle = $('.hue-slider-handle', hueSlider)
    const modeButtons = $$<HTMLButtonElement>('.color-mode-button')
    const paletteList = $('.palette-list')
    const newPaletteButton = $<HTMLButtonElement>('.palette-new')

    const color = { h: 0, s: 0, v: 1 } // blanc
    let mode = 'HEX'

    // Conversions et lecture des codes tapés à la main : module partagé (testé) lib/color.ts
    const { hsvToRgb, rgbToHsv, rgbToHsl, hslToRgb, toHex, parseHex, parseAnyColor } = window.BezalelColorLib

    /* =========================================================
       Affichage
       ========================================================= */

    const formatCode = (rgb: Rgb) => {
        if (mode === 'RGB') return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`
        if (mode === 'HSL') {
            const { h, s, l } = rgbToHsl(rgb)
            return `hsl(${h}, ${s}%, ${l}%)`
        }
        return toHex(rgb)
    }

    const getRgb = () => hsvToRgb(color)

    const render = () => {
        const rgb = getRgb()
        const hex = toHex(rgb)

        swatch.style.backgroundColor = hex
        if (!codeLabel.querySelector('input')) codeLabel.textContent = formatCode(rgb)
        // Fond du carré = teinte pure ; les dégradés CSS ajoutent blanc et noir par-dessus
        satBox.style.backgroundColor = `hsl(${color.h}, 100%, 50%)`
        satHandle.style.left = `${color.s * 100}%`
        satHandle.style.top = `${(1 - color.v) * 100}%`
        satHandle.style.backgroundColor = hex
        hueHandle.style.top = `${(color.h / 360) * 100}%`

        emit('color:changed', { hex, rgb, hsl: rgbToHsl(rgb) })
    }

    const setRgb = (rgb: Rgb) => {
        const hsv = rgbToHsv(rgb)
        // Garde la teinte actuelle pour les gris (sinon le carré repasserait au rouge)
        if (hsv.s === 0) hsv.h = color.h
        Object.assign(color, hsv)
        render()
    }

    window.bezalelColor = {
        get: () => ({ ...getRgb(), hex: toHex(getRgb()) }),
        set: setRgb,
        parse: parseAnyColor,
        toHex,
        rgbToHsl,
        hslToRgb
    }

    /* =========================================================
       Code couleur tapé à la main (double-clic)
       ========================================================= */

    codeLabel.title = 'Double-click to type a color (HEX, RGB or HSL)'
    codeLabel.addEventListener('dblclick', () => {
        editInline(codeLabel, codeLabel.textContent ?? '', (text) => {
            const rgb = parseAnyColor(text)
            if (!rgb) return false // invalide dans les 3 formats : on annule
            setRgb(rgb)
        }, (accepted) => {
            codeLabel.textContent = formatCode(getRgb())
            if (!accepted) {
                codeLabel.classList.add('is-invalid')
                setTimeout(() => codeLabel.classList.remove('is-invalid'), 400)
            }
        })
    })

    /* =========================================================
       Carré de saturation et barre de teinte
       ========================================================= */

    const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

    // Glisser dans une zone : la position du pointeur règle la couleur
    const dragArea = (element: HTMLElement, onMove: (x: number, y: number) => void) => {
        const update = (event: PointerEvent) => {
            const rect = element.getBoundingClientRect()
            onMove(clamp01((event.clientX - rect.left) / rect.width), clamp01((event.clientY - rect.top) / rect.height))
            render()
        }
        element.addEventListener('pointerdown', (event) => {
            if (event.button !== 0) return
            element.setPointerCapture(event.pointerId)
            update(event)
            const stop = () => {
                element.removeEventListener('pointermove', update)
                element.removeEventListener('pointerup', stop)
                element.removeEventListener('pointercancel', stop)
            }
            element.addEventListener('pointermove', update)
            element.addEventListener('pointerup', stop)
            element.addEventListener('pointercancel', stop)
        })
    }

    dragArea(satBox, (x, y) => {
        color.s = x
        color.v = 1 - y
    })
    dragArea(hueSlider, (_x, y) => {
        color.h = Math.min(y * 360, 359.9)
    })

    modeButtons.forEach((button) => {
        button.addEventListener('click', () => {
            mode = button.textContent?.trim() ?? 'HEX'
            modeButtons.forEach((b) => {
                b.classList.toggle('active', b === button)
                b.setAttribute('aria-pressed', String(b === button))
            })
            render()
        })
    })

    /* =========================================================
       Palettes
       - globales : enregistrées dans les données de l'app, communes à tous les onglets
       - d'onglet : propres à l'onglet actif, enregistrées dans son fichier .bzl
       ========================================================= */

    const LEGACY_STORAGE_KEY = 'bezalel.palettes' // ancienne version (avant les palettes globales)
    const DEFAULT_PALETTES: Palette[] = [
        { name: 'Skin Tones', colors: ['#FFD8B5', '#F1C27D', '#E0AC69', '#C68642', '#8D5524', '#5C3818'] }
    ]

    const cleanPalettes = (list: unknown): Palette[] => (Array.isArray(list) ? list : [])
        .filter((p): p is Palette => typeof p?.name === 'string' && Array.isArray(p.colors))
        .map((p) => ({ name: p.name, colors: p.colors.filter((c) => typeof c === 'string' && parseHex(c)).map((c) => c.toUpperCase()) }))

    type Scope = 'global' | 'tab'
    let globalPalettes: Palette[] = []
    let workspace: Workspace | null = window.bezalelApp?.activeWorkspace ?? null
    const tabPalettes = () => (workspace && !workspace.isHome ? workspace.palettes : null)

    const saveGlobal = () => window.appPalettes?.save(globalPalettes).catch(() => {})
    const tabChanged = () => emit('palettes:tab-changed', undefined)
    const saveScope = (scope: Scope) => (scope === 'global' ? saveGlobal() : tabChanged())

    const loadGlobalPalettes = async () => {
        let saved: unknown = null
        try { saved = await window.appPalettes?.load() } catch {}
        if (Array.isArray(saved)) return cleanPalettes(saved)

        // Premier lancement : reprend les palettes de l'ancienne version si elles existent
        let legacy: unknown = null
        try { legacy = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) ?? 'null') } catch {}
        const initial = Array.isArray(legacy) ? cleanPalettes(legacy) : structuredClone(DEFAULT_PALETTES)
        globalPalettes = initial
        await saveGlobal()
        return initial
    }

    // Palettes affichées : globales puis celles de l'onglet, chacune avec sa liste d'origine
    let entries: { palette: Palette; scope: Scope; list: Palette[] }[] = []

    const renderPalettes = () => {
        const tab = tabPalettes()
        entries = [
            ...globalPalettes.map((palette) => ({ palette, scope: 'global' as Scope, list: globalPalettes })),
            ...(tab ?? []).map((palette) => ({ palette, scope: 'tab' as Scope, list: tab! }))
        ]

        paletteList.replaceChildren(...entries.map((entry, index) => {
            const { palette, scope, list } = entry
            const group = cloneTemplate('#palette-template')
            const title = $('.palette-title', group)
            const grid = $('.palette-grid', group)
            const globalToggle = $<HTMLButtonElement>('.palette-global-toggle', group)
            group.classList.toggle('is-global', scope === 'global')
            title.textContent = palette.name

            const isGlobal = scope === 'global'
            globalToggle.setAttribute('aria-pressed', String(isGlobal))
            globalToggle.title = isGlobal
                ? 'Global palette (shared by all tabs) — click to keep it in this tab only'
                : 'Tab palette (saved with this tab) — click to make it global'
            globalToggle.setAttribute('aria-label', isGlobal ? 'Make tab palette' : 'Make global palette')
            // Pas d'onglet ouvert (accueil) : une palette globale ne peut pas devenir une palette d'onglet
            globalToggle.disabled = isGlobal && !tabPalettes()

            globalToggle.addEventListener('click', () => {
                const target = isGlobal ? tabPalettes() : globalPalettes
                if (!target) return
                list.splice(list.indexOf(palette), 1)
                target.push(palette)
                saveGlobal()
                tabChanged()
                renderPalettes()
            })

            title.addEventListener('dblclick', () => renamePalette(index))
            $('.palette-add-color', group).addEventListener('click', () => {
                palette.colors.push(toHex(getRgb()))
                saveScope(scope)
                renderPalettes()
            })
            $('.palette-delete', group).addEventListener('click', async () => {
                if (palette.colors.length) {
                    const ok = await bezalelDialog.confirm({
                        title: 'Delete palette?',
                        message: `"${palette.name}" and its ${palette.colors.length} color${palette.colors.length > 1 ? 's' : ''} will be deleted.`,
                        confirmLabel: 'Delete',
                        danger: true
                    })
                    if (!ok || !list.includes(palette)) return
                }
                list.splice(list.indexOf(palette), 1)
                saveScope(scope)
                renderPalettes()
            })

            palette.colors.forEach((hex, colorIndex) => {
                const button = document.createElement('button')
                button.type = 'button'
                button.className = 'palette-color'
                button.style.backgroundColor = hex
                button.title = `${hex} — right-click to remove`
                button.setAttribute('aria-label', hex)
                button.addEventListener('click', () => {
                    const rgb = parseHex(hex)
                    if (rgb) setRgb(rgb)
                })
                button.addEventListener('contextmenu', (event) => {
                    event.preventDefault()
                    palette.colors.splice(colorIndex, 1)
                    saveScope(scope)
                    renderPalettes()
                })
                grid.append(button)
            })
            return group
        }))
        newPaletteButton.disabled = !tabPalettes()
    }

    const renamePalette = (index: number) => {
        const entry = entries[index]
        const title = $$('.palette-title', paletteList)[index]
        if (!entry || !title) return
        editInline(title, entry.palette.name, (text) => {
            const name = text.trim()
            if (!name) return false
            entry.palette.name = name.slice(0, 40)
            saveScope(entry.scope)
        }, () => renderPalettes())
    }

    // Une nouvelle palette appartient à l'onglet actif (le bouton globe la rend globale)
    newPaletteButton.addEventListener('click', () => {
        const list = tabPalettes()
        if (!list) return
        list.push({ name: `Palette ${globalPalettes.length + list.length + 1}`, colors: [] })
        tabChanged()
        renderPalettes()
        renamePalette(entries.length - 1)
    })

    document.addEventListener('workspace:activated', (event) => {
        workspace = event.detail
        renderPalettes()
    })

    renderPalettes()
    render()
    loadGlobalPalettes().then((loaded) => {
        globalPalettes = loaded
        renderPalettes()
    })
})()
