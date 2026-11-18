// Sélecteur de couleur et palettes du panneau de droite.
// La couleur courante est stockée en HSV (teinte, saturation, valeur), comme le carré + la barre de teinte.
// Chaque changement envoie l'événement "color:changed" ({ hex, rgb, hsl }).
// Les autres scripts lisent / changent la couleur via window.bezalelColor.
;(() => {
    const swatch = document.querySelector('.color-swatch')
    const codeLabel = document.querySelector('.color-hex-code')
    const satBox = document.querySelector('.color-saturation-box')
    const satHandle = satBox.querySelector('.color-picker-handle')
    const hueSlider = document.querySelector('.color-hue-slider')
    const hueHandle = hueSlider.querySelector('.hue-slider-handle')
    const modeButtons = document.querySelectorAll('.color-mode-button')
    const paletteList = document.querySelector('.palette-list')
    const newPaletteButton = document.querySelector('.palette-new')
    const paletteTemplate = document.querySelector('#palette-template')

    const color = { h: 0, s: 0, v: 1 } // blanc
    let mode = 'HEX'

    /* =========================================================
       Conversions
       ========================================================= */

    const hsvToRgb = ({ h, s, v }) => {
        const f = (n) => {
            const k = (n + h / 60) % 6
            return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255)
        }
        return { r: f(5), g: f(3), b: f(1) }
    }

    const rgbToHsv = ({ r, g, b }) => {
        r /= 255; g /= 255; b /= 255
        const max = Math.max(r, g, b)
        const d = max - Math.min(r, g, b)
        let h = 0
        if (d) {
            if (max === r) h = ((g - b) / d) % 6
            else if (max === g) h = (b - r) / d + 2
            else h = (r - g) / d + 4
            h = (h * 60 + 360) % 360
        }
        return { h, s: max ? d / max : 0, v: max }
    }

    const rgbToHsl = ({ r, g, b }) => {
        const { h } = rgbToHsv({ r, g, b })
        r /= 255; g /= 255; b /= 255
        const max = Math.max(r, g, b)
        const min = Math.min(r, g, b)
        const l = (max + min) / 2
        const d = max - min
        const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
        return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) }
    }

    const hslToRgb = ({ h, s, l }) => {
        s /= 100; l /= 100
        const a = s * Math.min(l, 1 - l)
        const f = (n) => {
            const k = (n + h / 30) % 12
            return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255)
        }
        return { r: f(0), g: f(8), b: f(4) }
    }

    const toHex = ({ r, g, b }) => '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase()

    /* =========================================================
       Lecture d'un code tapé à la main, quel que soit le format :
       #RGB, #RRGGBB (avec ou sans #), rgb(r, g, b) / "r, g, b", hsl(h, s%, l%)
       ========================================================= */

    const parseHex = (text) => {
        const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)
        if (!m) return null
        const hex = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
        const n = parseInt(hex, 16)
        return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
    }

    // 3 nombres séparés par des virgules ou des espaces, alpha optionnel ignoré
    const numberList = (text, prefix) => {
        const re = new RegExp(`^(?:${prefix}a?\\s*\\(\\s*)?(.*?)(?:\\s*\\))?$`, 'i')
        const inner = re.exec(text)?.[1]
        if (inner === undefined) return null
        const parts = inner.split(/\s*[,\s/]\s*/).filter(Boolean)
        if (parts.length !== 3 && parts.length !== 4) return null
        return parts.slice(0, 3)
    }

    const parseRgb = (text) => {
        const parts = numberList(text, 'rgb')
        if (!parts || !parts.every((p) => /^\d{1,3}$/.test(p))) return null
        const [r, g, b] = parts.map(Number)
        return [r, g, b].every((n) => n <= 255) ? { r, g, b } : null
    }

    const parseHsl = (text) => {
        if (!/^hsl/i.test(text) && !/%/.test(text)) return null // sans "hsl" ni %, c'est du RGB
        const parts = numberList(text, 'hsl')
        if (!parts) return null
        const [h, s, l] = parts.map((p) => p.replace(/(deg|%)$/i, ''))
        if (![h, s, l].every((p) => /^\d+(\.\d+)?$/.test(p))) return null
        const [hn, sn, ln] = [h, s, l].map(Number)
        return hn <= 360 && sn <= 100 && ln <= 100 ? hslToRgb({ h: hn % 360, s: sn, l: ln }) : null
    }

    const parseAnyColor = (text) => {
        const t = text.trim()
        return parseHex(t) ?? parseHsl(t) ?? parseRgb(t)
    }

    /* =========================================================
       Affichage
       ========================================================= */

    const formatCode = (rgb) => {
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

        document.dispatchEvent(new CustomEvent('color:changed', {
            detail: { hex, rgb, hsl: rgbToHsl(rgb) }
        }))
    }

    const setRgb = (rgb) => {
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
       Édition sur place (code couleur, nom de palette)
       Entrée / clic ailleurs = valider, Échap = annuler.
       onCommit(texte) renvoie false si la valeur est refusée.
       ========================================================= */

    const editInline = (element, initialValue, onCommit, onDone) => {
        if (element.querySelector('input')) return
        const input = document.createElement('input')
        input.className = 'inline-edit-input'
        input.value = initialValue
        input.spellcheck = false
        element.replaceChildren(input)
        input.focus()
        input.select()

        let finished = false
        const finish = (commit) => {
            if (finished) return
            finished = true
            const accepted = commit ? onCommit(input.value) !== false : false
            input.remove()
            onDone?.(accepted)
        }
        input.addEventListener('keydown', (event) => {
            event.stopPropagation() // pas de raccourcis de l'app pendant la saisie
            if (event.key === 'Enter') finish(true)
            if (event.key === 'Escape') finish(false)
        })
        input.addEventListener('blur', () => finish(true))
    }

    codeLabel.title = 'Double-click to type a color (HEX, RGB or HSL)'
    codeLabel.addEventListener('dblclick', () => {
        editInline(codeLabel, codeLabel.textContent, (text) => {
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

    const clamp01 = (n) => Math.min(1, Math.max(0, n))

    // Glisser dans une zone : la position du pointeur règle la couleur
    const dragArea = (element, onMove) => {
        const update = (event) => {
            const rect = element.getBoundingClientRect()
            onMove(clamp01((event.clientX - rect.left) / rect.width), clamp01((event.clientY - rect.top) / rect.height))
            render()
        }
        element.addEventListener('pointerdown', (event) => {
            if (event.button !== 0) return
            element.setPointerCapture(event.pointerId)
            update(event)
            const move = (e) => update(e)
            const stop = () => {
                element.removeEventListener('pointermove', move)
                element.removeEventListener('pointerup', stop)
                element.removeEventListener('pointercancel', stop)
            }
            element.addEventListener('pointermove', move)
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
            mode = button.textContent.trim()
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
    const DEFAULT_PALETTES = [
        { name: 'Skin Tones', colors: ['#FFD8B5', '#F1C27D', '#E0AC69', '#C68642', '#8D5524', '#5C3818'] }
    ]

    const cleanPalettes = (list) => (Array.isArray(list) ? list : [])
        .filter((p) => typeof p?.name === 'string' && Array.isArray(p.colors))
        .map((p) => ({ name: p.name, colors: p.colors.filter((c) => parseHex(c)).map((c) => c.toUpperCase()) }))

    let globalPalettes = []
    let workspace = window.bezalelApp?.activeWorkspace ?? null
    const tabPalettes = () => (workspace && !workspace.isHome ? workspace.palettes : null)

    const saveGlobal = () => window.appPalettes?.save(globalPalettes).catch(() => {})
    const tabChanged = () => document.dispatchEvent(new CustomEvent('palettes:tab-changed'))
    const saveScope = (scope) => (scope === 'global' ? saveGlobal() : tabChanged())

    const loadGlobalPalettes = async () => {
        let saved = null
        try { saved = await window.appPalettes?.load() } catch {}
        if (Array.isArray(saved)) return cleanPalettes(saved)

        // Premier lancement : reprend les palettes de l'ancienne version si elles existent
        let legacy = null
        try { legacy = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY)) } catch {}
        const initial = Array.isArray(legacy) ? cleanPalettes(legacy) : structuredClone(DEFAULT_PALETTES)
        globalPalettes = initial
        await saveGlobal()
        return initial
    }

    // Palettes affichées : globales puis celles de l'onglet, chacune avec sa liste d'origine
    let entries = []

    const renderPalettes = () => {
        entries = [
            ...globalPalettes.map((palette) => ({ palette, scope: 'global', list: globalPalettes })),
            ...(tabPalettes() ?? []).map((palette) => ({ palette, scope: 'tab', list: tabPalettes() }))
        ]

        paletteList.replaceChildren(...entries.map((entry, index) => {
            const { palette, scope, list } = entry
            const group = paletteTemplate.content.firstElementChild.cloneNode(true)
            const title = group.querySelector('.palette-title')
            const grid = group.querySelector('.palette-grid')
            const globalToggle = group.querySelector('.palette-global-toggle')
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
            group.querySelector('.palette-add-color').addEventListener('click', () => {
                palette.colors.push(toHex(getRgb()))
                saveScope(scope)
                renderPalettes()
            })
            group.querySelector('.palette-delete').addEventListener('click', async () => {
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
                button.addEventListener('click', () => setRgb(parseHex(hex)))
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

    const renamePalette = (index) => {
        const entry = entries[index]
        const title = paletteList.querySelectorAll('.palette-title')[index]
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
