// Sélecteur de couleur du panneau de droite.
// La couleur courante est stockée en HSV (teinte, saturation, valeur), comme le carré + la barre de teinte.
// Chaque changement envoie l'événement "color:changed" ({ hex, rgb, hsl }) pour les futurs outils.
;(() => {
    const swatch = document.querySelector('.color-swatch')
    const codeLabel = document.querySelector('.color-hex-code')
    const satBox = document.querySelector('.color-saturation-box')
    const satHandle = satBox.querySelector('.color-picker-handle')
    const hueSlider = document.querySelector('.color-hue-slider')
    const hueHandle = hueSlider.querySelector('.hue-slider-handle')
    const modeButtons = document.querySelectorAll('.color-mode-button')

    const color = { h: 0, s: 0, v: 1 } // blanc
    let mode = 'HEX'

    /* ---------- Conversions ---------- */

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
        r /= 255; g /= 255; b /= 255
        const max = Math.max(r, g, b)
        const min = Math.min(r, g, b)
        const l = (max + min) / 2
        const d = max - min
        const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
        return { h: Math.round(rgbToHsv({ r: r * 255, g: g * 255, b: b * 255 }).h), s: Math.round(s * 100), l: Math.round(l * 100) }
    }

    const toHex = ({ r, g, b }) => '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase()

    const parseHex = (hex) => {
        const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
        if (!m) return null
        const n = parseInt(m[1], 16)
        return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
    }

    /* ---------- Affichage ---------- */

    const formatCode = (rgb) => {
        if (mode === 'RGB') return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`
        if (mode === 'HSL') {
            const { h, s, l } = rgbToHsl(rgb)
            return `hsl(${h}, ${s}%, ${l}%)`
        }
        return toHex(rgb)
    }

    const render = () => {
        const rgb = hsvToRgb(color)
        const hex = toHex(rgb)

        swatch.style.backgroundColor = hex
        codeLabel.textContent = formatCode(rgb)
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

    /* ---------- Interactions ---------- */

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

    // Un clic sur une couleur de la palette la sélectionne
    document.querySelectorAll('.palette-color[data-color]').forEach((button) => {
        button.addEventListener('click', () => {
            const rgb = parseHex(button.dataset.color)
            if (!rgb) return
            Object.assign(color, rgbToHsv(rgb))
            render()
        })
    })

    render()
})()
