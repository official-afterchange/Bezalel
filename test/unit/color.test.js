// Tests des calculs de couleur (src/js/lib/color.js) — lancer avec : npm run test:unit
const test = require('node:test')
const assert = require('node:assert/strict')
const color = require('../../src/js/lib/color.js')

test('toHex écrit les codes en majuscules sur 6 chiffres', () => {
    assert.equal(color.toHex({ r: 0, g: 0, b: 0 }), '#000000')
    assert.equal(color.toHex({ r: 255, g: 128, b: 10 }), '#FF800A')
})

test('HSV ↔ RGB : couleurs de référence', () => {
    assert.deepEqual(color.hsvToRgb({ h: 0, s: 0, v: 1 }), { r: 255, g: 255, b: 255 })
    assert.deepEqual(color.hsvToRgb({ h: 0, s: 1, v: 1 }), { r: 255, g: 0, b: 0 })
    assert.deepEqual(color.hsvToRgb({ h: 120, s: 1, v: 1 }), { r: 0, g: 255, b: 0 })
    assert.deepEqual(color.hsvToRgb({ h: 240, s: 1, v: 0.5 }), { r: 0, g: 0, b: 128 })
})

test('HSV → RGB → HSV revient à la même couleur', () => {
    for (const rgb of [{ r: 198, g: 134, b: 66 }, { r: 10, g: 20, b: 30 }, { r: 206, g: 67, b: 95 }]) {
        assert.deepEqual(color.hsvToRgb(color.rgbToHsv(rgb)), rgb)
    }
})

test('RGB → HSL (valeurs arrondies comme dans l\'interface)', () => {
    assert.deepEqual(color.rgbToHsl({ r: 198, g: 134, b: 66 }), { h: 31, s: 54, l: 52 })
    assert.deepEqual(color.rgbToHsl({ r: 255, g: 255, b: 255 }), { h: 0, s: 0, l: 100 })
})

test('HSL → RGB', () => {
    assert.deepEqual(color.hslToRgb({ h: 120, s: 100, l: 50 }), { r: 0, g: 255, b: 0 })
    assert.deepEqual(color.hslToRgb({ h: 0, s: 0, l: 0 }), { r: 0, g: 0, b: 0 })
})

test('parseAnyColor accepte HEX, RGB et HSL, avec ou sans préfixe', () => {
    const cases = {
        '#abc': { r: 170, g: 187, b: 204 },
        'AABBCC': { r: 170, g: 187, b: 204 },
        '#FF8000': { r: 255, g: 128, b: 0 },
        'rgb(10, 20, 30)': { r: 10, g: 20, b: 30 },
        'rgba(10, 20, 30, 0.5)': { r: 10, g: 20, b: 30 },
        '255 128 0': { r: 255, g: 128, b: 0 },
        '255, 128, 0': { r: 255, g: 128, b: 0 },
        'hsl(120, 100%, 50%)': { r: 0, g: 255, b: 0 },
        '120 100% 50%': { r: 0, g: 255, b: 0 },
        '  #00ff00  ': { r: 0, g: 255, b: 0 }
    }
    for (const [text, expected] of Object.entries(cases)) {
        assert.deepEqual(color.parseAnyColor(text), expected, text)
    }
})

test('parseAnyColor refuse les codes invalides dans les 3 formats', () => {
    for (const text of ['banana', '', '#12', '#GGGGGG', 'rgb(300, 0, 0)', 'rgb(1, 2)', 'hsl(400, 50%, 50%)', 'hsl(10, 150%, 50%)']) {
        assert.equal(color.parseAnyColor(text), null, text)
    }
})
