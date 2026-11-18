// Plan d'une texture de skin Minecraft : où se trouve chaque face de chaque partie du corps.
// Module partagé : chargé par l'app (window.BezalelSkinLayout) et par les tests (require).
;(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory()
    else root.BezalelSkinLayout = factory()
})(typeof self !== 'undefined' ? self : this, function () {
    // Formats acceptés : 64x64, ancien 64x32, et leurs versions HD (128x128, 256x128, ...)
    const isValidSkinSize = (width, height) =>
        Number.isInteger(width) && Number.isInteger(height) &&
        width >= 64 && width % 64 === 0 && (height === width || height === width / 2)

    // Pavés du modèle, en unités 64x64 : [nom, u, v, largeur, hauteur, profondeur]
    // (bras larges ; les bras fins "Alex" utilisent une largeur de 3)
    const BOXES = [
        ['head', 0, 0, 8, 8, 8],
        ['body', 16, 16, 8, 12, 4],
        ['rightArm', 40, 16, 4, 12, 4],
        ['rightLeg', 0, 16, 4, 12, 4],
        // Couches extérieures et membres gauches : absents des skins 64x32
        ['hat', 32, 0, 8, 8, 8],
        ['jacket', 16, 32, 8, 12, 4],
        ['rightSleeve', 40, 32, 4, 12, 4],
        ['rightPants', 0, 32, 4, 12, 4],
        ['leftArm', 32, 48, 4, 12, 4],
        ['leftSleeve', 48, 48, 4, 12, 4],
        ['leftLeg', 16, 48, 4, 12, 4],
        ['leftPants', 0, 48, 4, 12, 4]
    ]
    const LEGACY_BOXES = 4 // les 4 premiers pavés existent aussi dans le format 64x32

    // Faces dépliées d'un pavé : [dessus][dessous] puis [droite][devant][gauche][arrière]
    const boxFaces = (u, v, w, h, d) => ({
        top:    [u + d, v, w, d],
        bottom: [u + d + w, v, w, d],
        right:  [u, v + d, d, h],
        front:  [u + d, v + d, w, h],
        left:   [u + d + w, v + d, d, h],
        back:   [u + d + w + d, v + d, w, h]
    })

    // Toutes les faces d'un skin, en pixels réels : [{ part, face, x, y, w, h }]
    const faceRects = (width, height) => {
        if (!isValidSkinSize(width, height)) return []
        const scale = width / 64
        const boxes = height === width ? BOXES : BOXES.slice(0, LEGACY_BOXES)
        const rects = []
        for (const [part, u, v, w, h, d] of boxes) {
            for (const [face, [x, y, fw, fh]] of Object.entries(boxFaces(u, v, w, h, d))) {
                rects.push({ part, face, x: x * scale, y: y * scale, w: fw * scale, h: fh * scale })
            }
        }
        return rects
    }

    // Face qui contient le pixel (x, y), ou null pour les zones inutilisées de la texture
    const faceRectAt = (x, y, width, height) =>
        faceRects(width, height).find((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h) ?? null

    return { isValidSkinSize, boxFaces, faceRects, faceRectAt }
})
