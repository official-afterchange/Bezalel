// Tests de src/ts/lib/skin-layout.ts — lancer avec : npm run test:unit
import test from 'node:test'
import assert from 'node:assert/strict'
import * as layout from '../../src/ts/lib/skin-layout.ts'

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
    assert.equal(layout.faceRectAt(9, 2, 64, 64)?.face, 'top')
    assert.equal(layout.faceRectAt(22, 25, 64, 64)?.part, 'body')
    assert.equal(layout.faceRectAt(45, 40, 64, 64)?.part, 'rightSleeve')
})

test('faceRectAt renvoie null pour les zones inutilisées', () => {
    assert.equal(layout.faceRectAt(0, 0, 64, 64), null)  // coin haut gauche, inutilisé
    assert.equal(layout.faceRectAt(60, 2, 64, 64), null) // à droite du chapeau
})

test('les skins HD suivent le même plan, agrandi', () => {
    assert.deepEqual(layout.faceRectAt(20, 20, 128, 128), { part: 'head', face: 'front', x: 16, y: 16, w: 16, h: 16 })
})

/* ---------- Bras fins (Alex) ---------- */

test('les bras fins font 3 pixels de large', () => {
    const front = (model: 'classic' | 'slim') => layout.faceRects(64, 64, model).find((r) => r.part === 'rightArm' && r.face === 'front')
    assert.equal(front('classic')?.w, 4)
    assert.equal(front('slim')?.w, 3)
})

test('detectModel reconnaît un skin Alex à ses colonnes vides', () => {
    const data = new Uint8ClampedArray(64 * 64 * 4).fill(255)
    assert.equal(layout.detectModel(data, 64, 64), 'classic')
    for (let y = 20; y < 32; y++) for (let x = 54; x < 56; x++) data[(y * 64 + x) * 4 + 3] = 0
    assert.equal(layout.detectModel(data, 64, 64), 'slim')
    assert.equal(layout.detectModel(new Uint8ClampedArray(64 * 32 * 4), 64, 32), 'classic') // ancien format : toujours Steve
})

/* ---------- Miroir ---------- */

test('le miroir envoie le devant du bras droit sur le devant du bras gauche, colonne inversée', () => {
    // Bras droit, devant : x 44..47, y 20..31 → bras gauche, devant : x 36..39, y 52..63
    assert.deepEqual(layout.mirrorTexel(44, 25, 64, 64), { x: 39, y: 57 })
    assert.deepEqual(layout.mirrorTexel(47, 20, 64, 64), { x: 36, y: 52 })
})

test('le miroir reste sur la même face pour la tête et le torse', () => {
    // Devant de la tête : x 8..15 → symétrique autour du centre
    assert.deepEqual(layout.mirrorTexel(8, 10, 64, 64), { x: 15, y: 10 })
    // Côté droit de la tête (x 0..7) ↔ côté gauche (x 16..23)
    assert.equal(layout.faceRectAt(layout.mirrorTexel(2, 10, 64, 64)!.x, 10, 64, 64)?.face, 'left')
})

test('le miroir appliqué deux fois revient au même pixel (toutes les faces, Steve et Alex)', () => {
    for (const model of ['classic', 'slim'] as const) {
        for (const r of layout.faceRects(64, 64, model)) {
            for (let y = r.y; y < r.y + r.h; y++) {
                for (let x = r.x; x < r.x + r.w; x++) {
                    const twin = layout.mirrorTexel(x, y, 64, 64, model)
                    assert.ok(twin, `${r.part}.${r.face} ${x},${y} sans jumeau`)
                    assert.deepEqual(layout.mirrorTexel(twin.x, twin.y, 64, 64, model), { x, y })
                }
            }
        }
    }
})

test('le miroir ignore les zones inutilisées et les membres absents des skins 64x32', () => {
    assert.equal(layout.mirrorTexel(0, 0, 64, 64), null)
    assert.equal(layout.mirrorTexel(44, 25, 64, 32), null) // bras droit d'un ancien skin : pas de bras gauche
    assert.deepEqual(layout.mirrorTexel(8, 10, 64, 32), { x: 15, y: 10 })
})

/* ---------- Skin vierge ---------- */

test('le skin vierge remplit la couche de base et laisse la couche extérieure vide', () => {
    const data = layout.blankSkinPixels()
    const alpha = (x: number, y: number) => data[(y * 64 + x) * 4 + 3]
    assert.equal(alpha(8, 8), 255)   // devant de la tête
    assert.equal(alpha(20, 20), 255) // torse
    assert.equal(alpha(40, 8), 0)    // chapeau
    assert.equal(alpha(20, 36), 0)   // veste
    assert.equal(alpha(0, 0), 0)     // zone inutilisée
})
