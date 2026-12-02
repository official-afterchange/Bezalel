// Plan d'une texture de skin Minecraft : où se trouve chaque face de chaque partie du corps.
// Module partagé : utilisé par l'app (window.BezalelSkinLayout, voir lib/expose.ts) et par les tests.

export type FaceName = 'top' | 'bottom' | 'right' | 'front' | 'left' | 'back'
export type SkinModel = 'classic' | 'slim' // Steve (bras de 4 px) ou Alex (bras de 3 px)

export interface FaceRect { part: string; face: FaceName; x: number; y: number; w: number; h: number }

// Formats acceptés : 64x64, ancien 64x32, et leurs versions HD (128x128, 256x128, ...)
export const isValidSkinSize = (width: number, height: number): boolean =>
    Number.isInteger(width) && Number.isInteger(height) &&
    width >= 64 && width % 64 === 0 && (height === width || height === width / 2)

// Pavés du modèle, en unités 64x64 : [nom, u, v, largeur, hauteur, profondeur]
// (bras larges ; les bras fins "Alex" utilisent une largeur de 3)
type Box = [part: string, u: number, v: number, w: number, h: number, d: number]
const BOXES: Box[] = [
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
const ARM_PARTS = new Set(['rightArm', 'leftArm', 'rightSleeve', 'leftSleeve'])
// Couches de base (les autres sont les couches extérieures)
export const BASE_PARTS = new Set(['head', 'body', 'rightArm', 'rightLeg', 'leftArm', 'leftLeg'])

// Faces dépliées d'un pavé : [dessus][dessous] puis [droite][devant][gauche][arrière]
export const boxFaces = (u: number, v: number, w: number, h: number, d: number): Record<FaceName, [number, number, number, number]> => ({
    top:    [u + d, v, w, d],
    bottom: [u + d + w, v, w, d],
    right:  [u, v + d, d, h],
    front:  [u + d, v + d, w, h],
    left:   [u + d + w, v + d, d, h],
    back:   [u + d + w + d, v + d, w, h]
})

// Toutes les faces d'un skin, en pixels réels : [{ part, face, x, y, w, h }]
export const faceRects = (width: number, height: number, model: SkinModel = 'classic'): FaceRect[] => {
    if (!isValidSkinSize(width, height)) return []
    const scale = width / 64
    const boxes = height === width ? BOXES : BOXES.slice(0, LEGACY_BOXES)
    const rects: FaceRect[] = []
    for (const [part, u, v, w, h, d] of boxes) {
        const boxWidth = model === 'slim' && ARM_PARTS.has(part) ? 3 : w
        const faces = boxFaces(u, v, boxWidth, h, d)
        for (const face of Object.keys(faces) as FaceName[]) {
            const [x, y, fw, fh] = faces[face]
            rects.push({ part, face, x: x * scale, y: y * scale, w: fw * scale, h: fh * scale })
        }
    }
    return rects
}

// Face qui contient le pixel (x, y), ou null pour les zones inutilisées de la texture
export const faceRectAt = (x: number, y: number, width: number, height: number, model: SkinModel = 'classic'): FaceRect | null =>
    faceRects(width, height, model).find((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h) ?? null

/* ---------- Dessin en miroir ----------
   Le joueur est symétrique gauche / droite : un pixel d'un bras a son jumeau sur l'autre bras,
   un pixel de la tête ou du torse a son jumeau de l'autre côté de la même face.
   Sur toutes les faces, le miroir inverse la colonne dans la face ; les faces gauche et droite s'échangent. */

const MIRROR_PART: Record<string, string> = {
    head: 'head', body: 'body', hat: 'hat', jacket: 'jacket',
    rightArm: 'leftArm', leftArm: 'rightArm', rightSleeve: 'leftSleeve', leftSleeve: 'rightSleeve',
    rightLeg: 'leftLeg', leftLeg: 'rightLeg', rightPants: 'leftPants', leftPants: 'rightPants'
}
const MIRROR_FACE: Record<FaceName, FaceName> = {
    top: 'top', bottom: 'bottom', front: 'front', back: 'back', left: 'right', right: 'left'
}

// Pixel symétrique de (x, y), ou null (zone inutilisée, ou membre absent d'un ancien skin 64x32)
export const mirrorTexel = (x: number, y: number, width: number, height: number, model: SkinModel = 'classic'): { x: number; y: number } | null => {
    const rects = faceRects(width, height, model)
    const from = rects.find((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h)
    if (!from) return null
    const to = rects.find((r) => r.part === MIRROR_PART[from.part] && r.face === MIRROR_FACE[from.face])
    if (!to) return null
    return { x: to.x + (from.w - 1 - (x - from.x)), y: to.y + (y - from.y) }
}

/* ---------- Bras fins ----------
   Dans un skin "Alex", les colonnes 54-55 (lignes 20-31) du bras droit sont vides */
export const detectModel = (data: Uint8ClampedArray, width: number, height: number): SkinModel => {
    if (height !== width) return 'classic'
    const scale = width / 64
    for (let y = 20 * scale; y < 32 * scale; y++) {
        for (let x = 54 * scale; x < 56 * scale; x++) {
            if (data[(y * width + x) * 4 + 3] !== 0) return 'classic'
        }
    }
    return 'slim'
}

/* ---------- Skin vierge ----------
   Pixels d'un mannequin uni : faces de la couche de base remplies (gris clair, côtés un peu plus foncés
   pour qu'on distingue les volumes), couche extérieure transparente */
export const blankSkinPixels = (width = 64, height = 64, model: SkinModel = 'classic'): Uint8ClampedArray => {
    const data = new Uint8ClampedArray(width * height * 4)
    const shade: Record<FaceName, number> = { top: 196, front: 186, back: 176, right: 166, left: 166, bottom: 150 }
    for (const r of faceRects(width, height, model)) {
        if (!BASE_PARTS.has(r.part)) continue
        const v = shade[r.face]
        for (let y = r.y; y < r.y + r.h; y++) {
            for (let x = r.x; x < r.x + r.w; x++) data.set([v, v, v, 255], (y * width + x) * 4)
        }
    }
    return data
}
