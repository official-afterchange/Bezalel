// Tests des sélections, du pinceau, du copier / coller et du déplacement (src/ts/lib/pixels.ts)
import test from 'node:test'
import assert from 'node:assert/strict'
import * as px from '../../src/ts/lib/pixels.ts'

const W = 4, H = 4
const mask = (...indexes: number[]) => {
    const m = new Uint8Array(W * H)
    for (const i of indexes) m[i] = 1
    return m
}
const on = (m: Uint8Array | null) => (m ? [...m].flatMap((v, i) => (v ? [i] : [])) : [])

test('rectMask sélectionne le rectangle, dans les deux sens de glisser', () => {
    assert.deepEqual(on(px.rectMask(W, H, 1, 1, 2, 2)), [5, 6, 9, 10])
    assert.deepEqual(on(px.rectMask(W, H, 2, 2, 1, 1)), [5, 6, 9, 10])
    assert.deepEqual(on(px.rectMask(W, H, 3, 0, 9, 0)), [3]) // limité à l'image
})

test('combineMasks : nouvelle sélection, ajout, retrait', () => {
    const base = mask(0, 1)
    assert.deepEqual(on(px.combineMasks(base, mask(5), 'replace')), [5])
    assert.deepEqual(on(px.combineMasks(base, mask(5), 'add')), [0, 1, 5])
    assert.deepEqual(on(px.combineMasks(base, mask(1), 'subtract')), [0])
    assert.equal(px.combineMasks(base, mask(0, 1), 'subtract'), null) // tout retiré : plus de sélection
    assert.equal(px.combineMasks(null, mask(3), 'subtract'), null)
    assert.deepEqual(on(px.combineMasks(null, mask(3), 'add')), [3])
})

test('maskBounds donne le rectangle englobant', () => {
    assert.deepEqual(px.maskBounds(mask(5, 14), W), { x: 1, y: 1, w: 2, h: 3 })
    assert.equal(px.maskBounds(mask(), W), null)
})

test('brushPixels : carré centré sur le pixel', () => {
    assert.deepEqual(px.brushPixels(5, 5, 1), [[5, 5]])
    assert.equal(px.brushPixels(5, 5, 3).length, 9)
    assert.deepEqual(px.brushPixels(5, 5, 3)[0], [4, 4])
    assert.deepEqual(px.brushPixels(5, 5, 2), [[5, 5], [6, 5], [5, 6], [6, 6]])
})

// Image 4x4 avec un pixel rouge en (1, 1) et un vert en (2, 1)
const image = () => {
    const data = new Uint8ClampedArray(W * H * 4)
    data.set([255, 0, 0, 255], 5 * 4)
    data.set([0, 255, 0, 255], 6 * 4)
    return data
}

test('extractClip copie la sélection réduite à son rectangle', () => {
    const clip = px.extractClip(image(), W, H, mask(5))!
    assert.deepEqual({ x: clip.x, y: clip.y, w: clip.w, h: clip.h }, { x: 1, y: 1, w: 1, h: 1 })
    assert.deepEqual([...clip.data], [255, 0, 0, 255])
})

test('extractClip sans sélection copie tous les pixels visibles du calque', () => {
    const clip = px.extractClip(image(), W, H, null)!
    assert.deepEqual({ x: clip.x, y: clip.y, w: clip.w, h: clip.h }, { x: 1, y: 1, w: 2, h: 1 })
    assert.equal(px.extractClip(new Uint8ClampedArray(W * H * 4), W, H, null), null) // calque vide
})

test('stampClip colle à la position voulue et renvoie les pixels posés', () => {
    const clip = px.extractClip(image(), W, H, null)!
    const target = new Uint8ClampedArray(W * H * 4)
    const placed = px.stampClip(target, W, H, clip, 2, 3)
    assert.deepEqual(on(placed), [14, 15])
    assert.deepEqual([...target.slice(14 * 4, 14 * 4 + 4)], [255, 0, 0, 255])
    // Ce qui dépasse de l'image est ignoré
    assert.deepEqual(on(px.stampClip(new Uint8ClampedArray(W * H * 4), W, H, clip, 3, 0)), [3])
})

test('pastePosition ramène dans l\'image un morceau qui dépasse', () => {
    assert.deepEqual(px.pastePosition({ x: 3, y: 3, w: 2, h: 2 }, W, H), { x: 2, y: 2 })
    assert.deepEqual(px.pastePosition({ x: 1, y: 0, w: 2, h: 2 }, W, H), { x: 1, y: 0 })
})

test('moveMasked déplace les pixels sélectionnés et leur sélection', () => {
    const { data, mask: moved } = px.moveMasked(image(), W, H, mask(5), 0, 2)
    assert.equal(data[5 * 4 + 3], 0, 'la place de départ est vidée')
    assert.deepEqual([...data.slice(13 * 4, 13 * 4 + 4)], [255, 0, 0, 255])
    assert.deepEqual([...data.slice(6 * 4, 6 * 4 + 4)], [0, 255, 0, 255], 'le reste ne bouge pas')
    assert.deepEqual(on(moved), [13])
})

test('moveMasked : les pixels sortis de l\'image disparaissent', () => {
    const { data, mask: moved } = px.moveMasked(image(), W, H, mask(5, 6), 3, 0)
    assert.equal(on(moved).length, 0)
    assert.equal(data.reduce((sum, v) => sum + v, 0), 0)
})
