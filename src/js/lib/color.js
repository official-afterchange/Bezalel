// Calculs de couleur : conversions HSV / HSL / RGB / HEX et lecture d'un code tapé à la main.
// Module partagé : chargé par l'app (window.BezalelColorLib) et par les tests (require).
;(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory()
    else root.BezalelColorLib = factory()
})(typeof self !== 'undefined' ? self : this, function () {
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

    /* ---------- Lecture d'un code tapé à la main, quel que soit le format ----------
       #RGB, #RRGGBB (avec ou sans #), rgb(r, g, b) / "r, g, b", hsl(h, s%, l%) */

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
        const t = String(text).trim()
        return parseHex(t) ?? parseHsl(t) ?? parseRgb(t)
    }

    return { hsvToRgb, rgbToHsv, rgbToHsl, hslToRgb, toHex, parseHex, parseRgb, parseHsl, parseAnyColor }
})
