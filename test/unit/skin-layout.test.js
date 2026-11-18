// Tests du plan de skin (src/js/lib/skin-layout.js) — lancer avec : npm run test:unit
const test = require('node:test')
const assert = require('node:assert/strict')
const layout = require('../../src/js/lib/skin-layout.js')

test('tailles de skin acceptées et refusées', () => {
    for (const [w, h] of [[64, 64], [64, 32], [128, 128], [256, 128]]) assert.equal(layout.isValidSkinSize(w, h), true, `${w}x${h}`)
    for (const [w, h] of [[100, 100], [32, 32], [64, 48], [128, 32], [0, 0]]) assert.equal(layout.isValidSkinSize(w, h), false, `${w}x${h}`)
})

test('un skin 64x64 a 12 pavés de 6 faces', () => {
    assert.equal(layout.faceRects(64, 64).length, 72)
})

test('un ancien skin 64x32 n\'a que tête, torse, bras et jambe droits', () => {
    const parts = new Set(layout.faceRects(64, 32).map((r) => r.part))
    assert.deepEqual([...parts].sort(), ['body', 'head', 'rightArm', 'rightLeg'])
})

test('les faces ne se chevauchent pas et restent dans la texture', () => {
    for (const [w, h] of [[64, 64], [64, 32], [128, 128]]) {
        const owner = new Map()
        for (const r of layout.faceRects(w, h)) {
            assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h, `${r.part}.${r.face} hors texture`)
            for (let y = r.y; y < r.y + r.h; y++) {
                for (let x = r.x; x < r.x + r.w; x++) {
                    const key = y * w + x
                    assert.ok(!owner.has(key), `${r.part}.${r.face} chevauche ${owner.get(key)} en ${x},${y}`)
                    owner.set(key, `${r.part}.${r.face}`)
                }
            }
        }
    }
})

test('faceRectAt retrouve la bonne face', () => {
    assert.deepEqual(layout.faceRectAt(10, 10, 64, 64), { part: 'head', face: 'front', x: 8, y: 8, w: 8, h: 8 })
    assert.equal(layout.faceRectAt(9, 2, 64, 64).face, 'top')
    assert.equal(layout.faceRectAt(22, 25, 64, 64).part, 'body')
    assert.equal(layout.faceRectAt(45, 40, 64, 64).part, 'rightSleeve')
})

test('faceRectAt renvoie null pour les zones inutilisées', () => {
    assert.equal(layout.faceRectAt(0, 0, 64, 64), null)  // coin haut gauche, inutilisé
    assert.equal(layout.faceRectAt(60, 2, 64, 64), null) // à droite du chapeau
})

test('les skins HD suivent le même plan, agrandi', () => {
    assert.deepEqual(layout.faceRectAt(20, 20, 128, 128), { part: 'head', face: 'front', x: 16, y: 16, w: 16, h: 16 })
})
