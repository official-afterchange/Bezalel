// Modèle d'un skin : une pile de calques fusionnés dans une texture, et son historique (Ctrl+Z / Ctrl+Y).
// Partagé par renderer.ts (onglets, fichiers, panneau des calques) et editor.ts (outils).
//
// Après une modification :
//  - des pixels  → skinPixelsChanged(skin)   : refusionne et envoie "skin:edited"
//  - des calques → skinLayersChanged(skin)   : idem + "layers:changed" (liste des calques à redessiner)

const HISTORY_LIMIT = 50 // étapes d'annulation gardées par skin

let nextLayerId = 1

const layerContext = (layer: Layer) => context2d(layer.canvas, { willReadFrequently: true })
const readLayer = (layer: Layer) => layerContext(layer).getImageData(0, 0, layer.canvas.width, layer.canvas.height)
const writeLayer = (layer: Layer, image: ImageData) => layerContext(layer).putImageData(image, 0, 0)

const createLayer = (
    width: number, height: number,
    { name, type = 'default', visible = true, pixels }: { name: string; type?: LayerType; visible?: boolean; pixels?: Uint8ClampedArray }
): Layer => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const layer: Layer = { id: nextLayerId++, name, type, visible, canvas }
    if (pixels) writeLayer(layer, new ImageData(new Uint8ClampedArray(pixels), width, height))
    return layer
}

const createSkinDoc = (
    { name, width, height, layers, model = 'classic', activeLayerId }:
    { name: string; width: number; height: number; layers: Layer[]; model?: SkinModel; activeLayerId?: number }
): SkinDoc => {
    const texture = document.createElement('canvas')
    texture.width = width
    texture.height = height
    const skin: SkinDoc = {
        name, width, height, texture, layers, model,
        activeLayerId: activeLayerId ?? layers[layers.length - 1].id,
        history: { undo: [], redo: [] }
    }
    compositeSkin(skin)
    return skin
}

const activeLayer = (skin: SkinDoc): Layer =>
    skin.layers.find((l) => l.id === skin.activeLayerId) ?? skin.layers[skin.layers.length - 1]

// Refusionne les calques visibles dans la texture du skin
const compositeSkin = (skin: SkinDoc) => {
    const merged = window.BezalelLayers.compositeLayers(
        skin.layers.map((layer) => ({ data: readLayer(layer).data, visible: layer.visible, type: layer.type })),
        skin.width * skin.height
    )
    context2d(skin.texture, { willReadFrequently: true })
        .putImageData(new ImageData(merged as Uint8ClampedArray<ArrayBuffer>, skin.width, skin.height), 0, 0)
}

const skinPixelsChanged = (skin: SkinDoc) => {
    compositeSkin(skin)
    emit('skin:edited', { skin })
}

const skinLayersChanged = (skin: SkinDoc) => {
    compositeSkin(skin)
    emit('layers:changed', { skin })
    emit('skin:edited', { skin })
}

/* =========================================================
   Historique : chaque étape garde tous les calques (pixels, ordre, noms, types)
   ========================================================= */

const snapshotSkin = (skin: SkinDoc): DocSnapshot => ({
    activeLayerId: skin.activeLayerId,
    layers: skin.layers.map((l) => ({ id: l.id, name: l.name, type: l.type, visible: l.visible, pixels: readLayer(l) }))
})

// À appeler juste AVANT une modification
const pushHistory = (skin: SkinDoc) => {
    skin.history.undo.push(snapshotSkin(skin))
    if (skin.history.undo.length > HISTORY_LIMIT) skin.history.undo.shift()
    skin.history.redo.length = 0
}

const restoreSnapshot = (skin: SkinDoc, snapshot: DocSnapshot) => {
    // La visibilité n'est pas une modification du skin : on garde celle d'aujourd'hui
    const visibleNow = new Map(skin.layers.map((l) => [l.id, l.visible]))
    skin.layers = snapshot.layers.map((s) => {
        const layer = createLayer(skin.width, skin.height, { name: s.name, type: s.type, visible: visibleNow.get(s.id) ?? s.visible })
        layer.id = s.id
        writeLayer(layer, s.pixels)
        return layer
    })
    skin.activeLayerId = snapshot.activeLayerId
}

// from / to : 'undo' → 'redo' pour annuler, 'redo' → 'undo' pour rétablir
const stepHistory = (skin: SkinDoc, from: 'undo' | 'redo', to: 'undo' | 'redo'): boolean => {
    const snapshot = skin.history[from].pop()
    if (!snapshot) return false
    skin.history[to].push(snapshotSkin(skin))
    restoreSnapshot(skin, snapshot)
    skinLayersChanged(skin)
    return true
}
