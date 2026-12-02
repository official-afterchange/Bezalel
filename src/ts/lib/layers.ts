// Fusion des calques d'un skin en une seule texture (ce que montrent les vues 2D / 3D et l'export PNG).
// Module partagé : utilisé par l'app (window.BezalelLayers, voir lib/expose.ts) et par les tests.
//
// Types de calques :
//  - "default" : pixels normaux, posés par-dessus les calques du dessous (transparence comprise)
//  - "color"   : recolore les calques du dessous (garde leur luminosité, prend la teinte et la
//                saturation du calque, comme le mode "Couleur" des logiciels de dessin). Il n'agit
//                que là où il y a déjà des pixels : il ne crée jamais de pixel sur une zone vide.

export type LayerType = 'default' | 'color'

export interface LayerPixels {
    data: Uint8ClampedArray // RGBA, même taille pour tous les calques
    visible: boolean
    type: LayerType
}

/* ---------- Mode "couleur" (formules W3C Compositing : SetLum / ClipColor) ---------- */

type Rgb01 = [number, number, number]

const lum = ([r, g, b]: Rgb01) => 0.3 * r + 0.59 * g + 0.11 * b

const clipColor = (c: Rgb01): Rgb01 => {
    const l = lum(c)
    const n = Math.min(...c)
    const x = Math.max(...c)
    let out = c
    if (n < 0) out = out.map((v) => l + ((v - l) * l) / (l - n)) as Rgb01
    if (x > 1) out = out.map((v) => l + ((v - l) * (1 - l)) / (x - l)) as Rgb01
    return out
}

const setLum = (c: Rgb01, l: number): Rgb01 => {
    const d = l - lum(c)
    return clipColor([c[0] + d, c[1] + d, c[2] + d])
}

// Couleur du calque (source) avec la luminosité du dessous (backdrop)
export const blendColor = (source: Rgb01, backdrop: Rgb01): Rgb01 => setLum(source, lum(backdrop))

/* ---------- Fusion ---------- */

// Fusionne les calques visibles, du premier (en bas) au dernier (en haut)
export const compositeLayers = (layers: LayerPixels[], pixelCount: number): Uint8ClampedArray => {
    const out = new Uint8ClampedArray(pixelCount * 4)
    // Calcul en nombres flottants pour ne pas accumuler d'arrondis d'un calque à l'autre
    const acc = new Float32Array(pixelCount * 4)

    for (const layer of layers) {
        if (!layer.visible) continue
        const src = layer.data
        for (let i = 0; i < pixelCount * 4; i += 4) {
            const sa = src[i + 3] / 255
            if (sa === 0) continue
            const da = acc[i + 3]

            if (layer.type === 'color') {
                if (da === 0) continue
                const s: Rgb01 = [src[i] / 255, src[i + 1] / 255, src[i + 2] / 255]
                const d: Rgb01 = [acc[i], acc[i + 1], acc[i + 2]]
                const blended = blendColor(s, d)
                for (let c = 0; c < 3; c++) acc[i + c] = d[c] + (blended[c] - d[c]) * sa
                continue // la transparence du dessous ne change pas
            }

            // Pose normale ("source-over"), couleurs non prémultipliées
            const oa = sa + da * (1 - sa)
            for (let c = 0; c < 3; c++) {
                acc[i + c] = (src[i + c] / 255 * sa + acc[i + c] * da * (1 - sa)) / oa
            }
            acc[i + 3] = oa
        }
    }

    for (let i = 0; i < acc.length; i++) out[i] = Math.round(acc[i] * 255)
    return out
}
