// Tests de la fusion des calques (src/ts/lib/layers.ts) — lancer avec : npm run test:unit
import test from 'node:test'
import assert from 'node:assert/strict'
import { compositeLayers, blendColor, type LayerPixels } from '../../src/ts/lib/layers.ts'

// Calque d'un seul pixel
const pixel = (rgba: number[], type: LayerPixels['type'] = 'default', visible = true): LayerPixels =>
    ({ data: new Uint8ClampedArray(rgba), type, visible })

const merge = (...layers: LayerPixels[]) => [...compositeLayers(layers, 1)]

test('un calque opaque recouvre celui du dessous', () => {
    assert.deepEqual(merge(pixel([255, 0, 0, 255]), pixel([0, 0, 255, 255])), [0, 0, 255, 255])
})

test('un pixel transparent laisse voir le dessous', () => {
    assert.deepEqual(merge(pixel([255, 0, 0, 255]), pixel([0, 0, 255, 0])), [255, 0, 0, 255])
})

test('un calque masqué est ignoré', () => {
    assert.deepEqual(merge(pixel([255, 0, 0, 255]), pixel([0, 0, 255, 255], 'default', false)), [255, 0, 0, 255])
})

test('la semi-transparence mélange les couleurs', () => {
    const [r, , b, a] = merge(pixel([255, 0, 0, 255]), pixel([0, 0, 255, 128]))
    assert.equal(a, 255)
    assert.ok(Math.abs(r - 127) <= 1 && Math.abs(b - 128) <= 1, `${r} ${b}`)
})

test('sans calque visible, le skin est transparent', () => {
    assert.deepEqual(merge(), [0, 0, 0, 0])
})

test('un calque de couleur recolore le dessous en gardant sa luminosité', () => {
    const grey = [128, 128, 128, 255]
    const [r, g, b, a] = merge(pixel(grey), pixel([0, 0, 255, 255], 'color'))
    assert.equal(a, 255)
    assert.ok(b > r && b > g, 'la couleur devient bleue')
    const lum = (c: number[]) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]
    assert.ok(Math.abs(lum([r, g, b]) - lum(grey)) <= 2, 'même luminosité')
})

test('un calque de couleur ne crée pas de pixel sur une zone vide', () => {
    assert.deepEqual(merge(pixel([0, 0, 0, 0]), pixel([0, 0, 255, 255], 'color')), [0, 0, 0, 0])
})

test('blendColor garde les couleurs dans les limites', () => {
    for (const c of blendColor([1, 0, 0], [1, 1, 1])) assert.ok(c >= 0 && c <= 1)
    for (const c of blendColor([0, 0, 1], [0, 0, 0])) assert.ok(c >= 0 && c <= 1)
})
