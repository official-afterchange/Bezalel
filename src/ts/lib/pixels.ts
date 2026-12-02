// Opérations sur les pixels et les sélections, sans DOM : sélections combinées, taille du pinceau,
// copier / coller, déplacement. Module partagé : utilisé par l'app (window.BezalelPixels) et par les tests.
//
// Une sélection est un masque : un octet par pixel du skin (1 = sélectionné).

export type SelectionMode = 'replace' | 'add' | 'subtract'

export interface Rect { x: number; y: number; w: number; h: number }

// Morceau de calque copié : pixels de son rectangle englobant, transparents hors de la sélection
export interface PixelClip extends Rect { data: Uint8ClampedArray }

/* ---------- Sélections ---------- */

// Combine la zone choisie avec la sélection d'avant le geste (base) ; null = rien de sélectionné
export const combineMasks = (base: Uint8Array | null, area: Uint8Array, mode: SelectionMode): Uint8Array | null => {
    let result: Uint8Array
    if (mode === 'replace' || !base) {
        if (mode === 'subtract') return base ? new Uint8Array(base) : null
        result = area
    } else {
        result = new Uint8Array(base)
        for (let i = 0; i < result.length; i++) {
            if (area[i]) result[i] = mode === 'add' ? 1 : 0
        }
    }
    return result.some((v) => v) ? result : null
}

export const rectMask = (width: number, height: number, x0: number, y0: number, x1: number, y1: number): Uint8Array => {
    const mask = new Uint8Array(width * height)
    const [left, right] = [Math.max(0, Math.min(x0, x1)), Math.min(width - 1, Math.max(x0, x1))]
    const [top, bottom] = [Math.max(0, Math.min(y0, y1)), Math.min(height - 1, Math.max(y0, y1))]
    for (let y = top; y <= bottom; y++) mask.fill(1, y * width + left, y * width + right + 1)
    return mask
}

// Rectangle englobant des pixels du masque, ou null s'il est vide
export const maskBounds = (mask: Uint8Array, width: number): Rect | null => {
    let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1
    for (let i = 0; i < mask.length; i++) {
        if (!mask[i]) continue
        const x = i % width, y = Math.floor(i / width)
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
    }
    return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

/* ---------- Pinceau ---------- */

// Pixels couverts par un pinceau carré de "size" pixels centré sur (x, y)
export const brushPixels = (x: number, y: number, size: number): [number, number][] => {
    const n = Math.max(1, Math.round(size))
    const start = -Math.floor((n - 1) / 2)
    const pixels: [number, number][] = []
    for (let dy = 0; dy < n; dy++) {
        for (let dx = 0; dx < n; dx++) pixels.push([x + start + dx, y + start + dy])
    }
    return pixels
}

/* ---------- Copier / coller ---------- */

// Copie les pixels sélectionnés (ou tout le calque sans sélection), réduits à leur rectangle englobant.
// Renvoie null s'il n'y a rien de visible à copier.
export const extractClip = (data: Uint8ClampedArray, width: number, height: number, mask: Uint8Array | null): PixelClip | null => {
    const area = mask ?? new Uint8Array(width * height).map((_, i) => (data[i * 4 + 3] ? 1 : 0))
    const bounds = maskBounds(area, width)
    if (!bounds) return null
    const clip = new Uint8ClampedArray(bounds.w * bounds.h * 4)
    for (let y = 0; y < bounds.h; y++) {
        for (let x = 0; x < bounds.w; x++) {
            const src = (bounds.y + y) * width + bounds.x + x
            if (!area[src]) continue
            clip.set(data.subarray(src * 4, src * 4 + 4), (y * bounds.w + x) * 4)
        }
    }
    return { ...bounds, data: clip }
}

// Pose un morceau copié en (x, y) dans une image (pixels hors de l'image ignorés).
// Renvoie le masque des pixels posés (non transparents), pour les sélectionner après un collage.
export const stampClip = (data: Uint8ClampedArray, width: number, height: number, clip: PixelClip, x = clip.x, y = clip.y): Uint8Array => {
    const placed = new Uint8Array(width * height)
    for (let cy = 0; cy < clip.h; cy++) {
        for (let cx = 0; cx < clip.w; cx++) {
            const tx = x + cx, ty = y + cy
            if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue
            const src = (cy * clip.w + cx) * 4
            if (!clip.data[src + 3]) continue
            const dst = ty * width + tx
            data.set(clip.data.subarray(src, src + 4), dst * 4)
            placed[dst] = 1
        }
    }
    return placed
}

// Position où coller : celle d'origine, ramenée dans l'image si le morceau dépasse
export const pastePosition = (clip: Rect, width: number, height: number): { x: number; y: number } => ({
    x: Math.max(0, Math.min(clip.x, width - clip.w)),
    y: Math.max(0, Math.min(clip.y, height - clip.h))
})

/* ---------- Déplacement ---------- */

// Déplace les pixels du masque de (dx, dy) : ils quittent leur place (devenue transparente)
// et recouvrent ce qui se trouve à l'arrivée. Renvoie la nouvelle image et le masque déplacé.
export const moveMasked = (
    data: Uint8ClampedArray, width: number, height: number, mask: Uint8Array, dx: number, dy: number
): { data: Uint8ClampedArray; mask: Uint8Array } => {
    const out = new Uint8ClampedArray(data)
    const moved = new Uint8Array(width * height)
    for (let i = 0; i < mask.length; i++) if (mask[i]) out.fill(0, i * 4, i * 4 + 4)
    for (let i = 0; i < mask.length; i++) {
        if (!mask[i]) continue
        const x = (i % width) + dx, y = Math.floor(i / width) + dy
        if (x < 0 || y < 0 || x >= width || y >= height) continue
        const dst = y * width + x
        out.set(data.subarray(i * 4, i * 4 + 4), dst * 4)
        moved[dst] = 1
    }
    return { data: out, mask: moved }
}
