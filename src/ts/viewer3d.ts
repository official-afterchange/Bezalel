// Vue 3D : affiche le skin de l'onglet actif sur un modèle de joueur Minecraft (Steve ou Alex)
// et permet d'y dessiner / sélectionner. Écoute "skin:selected" envoyé par renderer.ts.
import * as THREE from 'three'

const canvas = $<HTMLCanvasElement>('.view-3d .skin-canvas')
const container = canvas.parentElement!

type FaceName = 'top' | 'bottom' | 'right' | 'front' | 'left' | 'back'
type FaceRect = [x: number, y: number, w: number, h: number]
type PartName = 'head' | 'body' | 'rightArm' | 'leftArm' | 'rightLeg' | 'leftLeg'

/* =========================================================
   Scène, caméra, lumières
   ========================================================= */

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
renderer.setPixelRatio(window.devicePixelRatio)
renderer.outputColorSpace = THREE.SRGBColorSpace

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(35, 1, 1, 1000)

scene.add(new THREE.AmbientLight(0xffffff, 2.2))
const keyLight = new THREE.DirectionalLight(0xffffff, 1.4)
keyLight.position.set(30, 50, 60)
scene.add(keyLight)

/* =========================================================
   Caméra orbitale : glisser = tourner, clic droit / milieu = déplacer,
   molette = zoom, double-clic = recentrer
   ========================================================= */

const DEFAULT_VIEW = { azimuth: Math.PI / 6, polar: Math.PI / 2.15, distance: 70, target: new THREE.Vector3(0, 16, 0) }
const view = { ...DEFAULT_VIEW, target: DEFAULT_VIEW.target.clone() }

const updateCamera = () => {
    const sinPolar = Math.sin(view.polar)
    camera.position.set(
        view.target.x + view.distance * sinPolar * Math.sin(view.azimuth),
        view.target.y + view.distance * Math.cos(view.polar),
        view.target.z + view.distance * sinPolar * Math.cos(view.azimuth)
    )
    camera.lookAt(view.target)
    requestRender()
}

/* =========================================================
   Dessin sur le modèle : rayon depuis le pointeur → face touchée → pixel de texture
   ========================================================= */

const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()

interface FaceHit { object: THREE.Mesh; face: THREE.Face; faceIndex: number; uv: THREE.Vector2 }
interface Texel { x: number; y: number; bounds: Rect; hit: FaceHit }

// Point du plan d'une face déjà touchée, même en dehors de la face : sert à la sélection
// rectangle, qui suit le pointeur sans sauter sur une autre face.
const tri = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3() }
const triUv = { a: new THREE.Vector2(), b: new THREE.Vector2(), c: new THREE.Vector2() }
const facePlane = new THREE.Plane()
const hitOnFacePlane = ({ object, face, faceIndex }: FaceHit): FaceHit | null => {
    const pos = object.geometry.attributes.position as THREE.BufferAttribute
    const uv = object.geometry.attributes.uv as THREE.BufferAttribute
    for (const key of ['a', 'b', 'c'] as const) {
        tri[key].fromBufferAttribute(pos, face[key]).applyMatrix4(object.matrixWorld)
        triUv[key].fromBufferAttribute(uv, face[key])
    }
    facePlane.setFromCoplanarPoints(tri.a, tri.b, tri.c)
    const point = raycaster.ray.intersectPlane(facePlane, new THREE.Vector3())
    if (!point) return null
    // Les UV varient linéairement sur la face : on les prolonge au-delà du triangle
    const uvAt = THREE.Triangle.getInterpolation(point, tri.a, tri.b, tri.c, triUv.a, triUv.b, triUv.c, new THREE.Vector2())
    return uvAt && { object, face, faceIndex, uv: uvAt }
}

// Pixel de texture sous le pointeur, avec le rectangle de la face touchée.
// lockedHit : reste sur le plan de cette face (sélection rectangle en cours)
const pickTexel = (event: PointerEvent, lockedHit: FaceHit | null = null): Texel | null => {
    if (!player || !currentSkin) return null
    const rect = canvas.getBoundingClientRect()
    pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
    )
    raycaster.setFromCamera(pointer, camera)

    let hit: FaceHit | null = null
    if (lockedHit) {
        hit = hitOnFacePlane(lockedHit)
    } else {
        // Seulement les parties visibles : avec la couche extérieure affichée, on dessine dessus
        const meshes: THREE.Object3D[] = []
        player.traverseVisible((obj) => { if ((obj as THREE.Mesh).isMesh && !obj.userData.isLayer) meshes.push(obj) })
        const found = raycaster.intersectObjects(meshes, false)[0]
        if (found?.uv && found.face && found.faceIndex != null) {
            hit = { object: found.object as THREE.Mesh, face: found.face, faceIndex: found.faceIndex, uv: found.uv }
        }
    }
    if (!hit) return null

    // BoxGeometry : 2 triangles par face, faces dans l'ordre +x, -x, +y, -y, +z, -z
    const [fx, fy, fw, fh] = (hit.object.userData.faceRects as FaceRect[])[Math.floor(hit.faceIndex / 2)]
    const scale = currentSkin.width / 64
    const bounds = { x: fx * scale, y: fy * scale, w: fw * scale, h: fh * scale }
    // Ramène le pixel dans la face pour éviter tout décalage sur les arêtes
    const clamp = (n: number, min: number, size: number) => Math.min(Math.max(n, min), min + size - 1)
    return {
        x: clamp(Math.floor(hit.uv.x * currentSkin.width), bounds.x, bounds.w),
        y: clamp(Math.floor((1 - hit.uv.y) * currentSkin.height), bounds.y, bounds.h),
        bounds,
        hit
    }
}

type Drag =
    | { mode: 'paint'; lockedHit: FaceHit | null }
    | { mode: 'rotate' | 'pan'; x: number; y: number; startX: number; startY: number }
let drag: Drag | null = null

canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId)
    // Clic gauche sur le modèle avec un outil (dessin ou sélection) = l'utiliser ; ailleurs = tourner
    if (event.button === 0 && window.bezalelEditor) {
        const texel = pickTexel(event)
        const mode = window.bezalelTools?.selectionModeFor(event)
        if (texel && window.bezalelEditor.pointerDown(texel.x, texel.y, { bounds: texel.bounds, source: '3d', mode })) {
            // Sélection rectangle : le rectangle reste sur la face de départ
            const lockedHit = window.bezalelTools?.current === 'select-rect' ? texel.hit : null
            drag = { mode: 'paint', lockedHit }
            return
        }
    }
    drag = {
        mode: event.button === 0 ? 'rotate' : 'pan',
        x: event.clientX, y: event.clientY,
        startX: event.clientX, startY: event.clientY
    }
})

canvas.addEventListener('pointermove', (event) => {
    if (!drag) return
    if (drag.mode === 'paint') {
        const texel = pickTexel(event, drag.lockedHit)
        window.bezalelEditor.pointerMove(texel?.x ?? null, texel?.y ?? null, { bounds: texel?.bounds })
        return
    }
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    drag.x = event.clientX
    drag.y = event.clientY

    if (drag.mode === 'rotate') {
        view.azimuth -= dx * 0.01
        view.polar = THREE.MathUtils.clamp(view.polar - dy * 0.01, 0.05, Math.PI - 0.05)
    } else {
        // Déplacement dans le plan de l'écran, proportionnel à la distance
        const scale = view.distance / canvas.clientHeight
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0)
        const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1)
        view.target.addScaledVector(right, -dx * scale).addScaledVector(up, dy * scale)
    }
    updateCamera()
})

let lastGestureWasPaint = false
const endDrag = (event: PointerEvent) => {
    if (drag?.mode === 'paint') window.bezalelEditor.pointerUp()
    // Simple clic à côté du modèle avec un sélecteur (sans tourner la vue, mode "nouvelle") : désélectionne
    if (drag?.mode === 'rotate' && event.type === 'pointerup' && window.bezalelTools?.isSelection() &&
        window.bezalelTools.selectionModeFor(event) === 'replace' &&
        Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4) {
        window.bezalelEditor?.clearSelection()
    }
    lastGestureWasPaint = drag?.mode === 'paint'
    drag = null
}
canvas.addEventListener('pointerup', endDrag)
canvas.addEventListener('pointercancel', endDrag)
canvas.addEventListener('contextmenu', (event) => event.preventDefault())

canvas.addEventListener('wheel', (event) => {
    event.preventDefault()
    view.distance = THREE.MathUtils.clamp(view.distance * Math.exp(event.deltaY * 0.001), 20, 200)
    updateCamera()
}, { passive: false })

canvas.addEventListener('dblclick', () => {
    if (lastGestureWasPaint) return // double-clic en dessinant : on ne recentre pas
    Object.assign(view, DEFAULT_VIEW, { target: DEFAULT_VIEW.target.clone() })
    updateCamera()
})

/* =========================================================
   Modèle du joueur
   ========================================================= */

// Format de skin Minecraft : chaque partie est un pavé dont la texture est dépliée
// à partir du coin (u, v) : [dessus][dessous] sur la 1re ligne,
// puis [droite][devant][gauche][arrière] sur la 2e.
const createPart = (
    size: [number, number, number], uv: [number, number], inflate: number,
    material: THREE.Material, texSize: { w: number; h: number }
) => {
    const [w, h, d] = size
    const geometry = new THREE.BoxGeometry(w + inflate * 2, h + inflate * 2, d + inflate * 2)
    const [u, v] = uv
    const faces: Record<FaceName, FaceRect> = {
        top:    [u + d, v, w, d],
        bottom: [u + d + w, v, w, d],
        right:  [u, v + d, d, h],
        front:  [u + d, v + d, w, h],
        left:   [u + d + w, v + d, d, h],
        back:   [u + d + w + d, v + d, w, h]
    }
    // Ordre des faces de BoxGeometry : +x, -x, +y, -y, +z, -z (4 sommets chacune).
    // Le personnage regarde vers +z, donc son côté droit est en -x.
    const faceOrder: FaceName[] = ['left', 'right', 'top', 'bottom', 'front', 'back']
    const { width: W, height: H, depth: D } = geometry.parameters
    const pos = geometry.attributes.position
    const uvAttr = geometry.attributes.uv

    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
        const face = faceOrder[Math.floor(i / 4)]
        let s = 0, t = 0 // s : gauche → droite, t : haut → bas, vus depuis l'extérieur
        switch (face) {
            case 'front':  s = x / W + 0.5;  t = 0.5 - y / H; break
            case 'back':   s = 0.5 - x / W;  t = 0.5 - y / H; break
            case 'right':  s = z / D + 0.5;  t = 0.5 - y / H; break
            case 'left':   s = 0.5 - z / D;  t = 0.5 - y / H; break
            case 'top':    s = x / W + 0.5;  t = z / D + 0.5; break
            // Comme dans Minecraft, le dessous suit le même sens que le dessus :
            // le bas de sa zone de texture touche le devant du pavé
            case 'bottom': s = x / W + 0.5;  t = z / D + 0.5; break
        }
        const [fx, fy, fw, fh] = faces[face]
        uvAttr.setXY(i, (fx + s * fw) / texSize.w, 1 - (fy + t * fh) / texSize.h)
    }
    const mesh = new THREE.Mesh(geometry, material)
    // Rectangle de texture de chaque face, dans l'ordre de BoxGeometry (sert au dessin en 3D)
    mesh.userData.faceRects = faceOrder.map((face) => faces[face])
    return mesh
}

// Articulation de chaque partie, par rapport à son centre (cou, épaules un peu sous le haut, hanches)
const PIVOTS: Record<PartName, THREE.Vector3> = {
    head:     new THREE.Vector3(0, -4, 0),
    body:     new THREE.Vector3(0, -6, 0),
    rightArm: new THREE.Vector3(0, 4, 0),
    leftArm:  new THREE.Vector3(0, 4, 0),
    rightLeg: new THREE.Vector3(0, 6, 0),
    leftLeg:  new THREE.Vector3(0, 6, 0)
}

// Décalage (en pixels de skin) de chaque partie quand les membres sont espacés
const SPREAD_OFFSETS: Record<PartName, THREE.Vector3> = {
    head:     new THREE.Vector3(0, 3, 0),
    body:     new THREE.Vector3(0, 0, 0),
    rightArm: new THREE.Vector3(-3, 0, 0),
    leftArm:  new THREE.Vector3(3, 0, 0),
    rightLeg: new THREE.Vector3(-1.5, -3, 0),
    leftLeg:  new THREE.Vector3(1.5, -3, 0)
}

// Texture de grille : un trait sur chaque bord de pixel, transparente ailleurs
const createGridTexture = (width: number, height: number) => {
    // Le modèle utilise des UV en unités 64x64 / 64x32 : la grille suit les vrais pixels du skin
    const cell = Math.max(8, Math.floor(1024 / width))
    const gridCanvas = document.createElement('canvas')
    gridCanvas.width = width * cell
    gridCanvas.height = height * cell
    const ctx = context2d(gridCanvas)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
    const line = Math.max(1, Math.round(cell / 10))
    for (let x = 0; x <= width; x++) ctx.fillRect(x * cell - line / 2, 0, line, gridCanvas.height)
    for (let y = 0; y <= height; y++) ctx.fillRect(0, y * cell - line / 2, gridCanvas.width, line)
    const texture = new THREE.CanvasTexture(gridCanvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
    return texture
}

interface PlayerData {
    texture: THREE.CanvasTexture
    selectionCanvas: HTMLCanvasElement
    selectionTexture: THREE.CanvasTexture
    dispose: () => void
}

const buildPlayer = (skin: SkinDoc) => {
    const texture = new THREE.CanvasTexture(skin.texture)
    texture.magFilter = THREE.NearestFilter
    texture.minFilter = THREE.NearestFilter
    texture.generateMipmaps = false
    texture.colorSpace = THREE.SRGBColorSpace

    const baseMaterial = new THREE.MeshLambertMaterial({ map: texture })
    const overlayMaterial = new THREE.MeshLambertMaterial({
        map: texture, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide
    })

    // Les coordonnées de texture sont exprimées pour un skin 64x64 / 64x32
    const texSize = { w: 64, h: skin.height === skin.width ? 64 : 32 }
    const legacy = texSize.h === 32
    const armW = skin.model === 'slim' && !legacy ? 3 : 4

    // [nom, taille, position, uv base, uv couche extérieure]
    type PartSpec = [PartName, [number, number, number], [number, number, number], [number, number], [number, number] | null]
    const parts: PartSpec[] = [
        ['head',     [8, 8, 8],     [0, 28, 0],                [0, 0],   [32, 0]],
        ['body',     [8, 12, 4],    [0, 18, 0],                [16, 16], legacy ? null : [16, 32]],
        ['rightArm', [armW, 12, 4], [-(4 + armW / 2), 18, 0],  [40, 16], legacy ? null : [40, 32]],
        ['leftArm',  [armW, 12, 4], [4 + armW / 2, 18, 0],     legacy ? [40, 16] : [32, 48], legacy ? null : [48, 48]],
        ['rightLeg', [4, 12, 4],    [-2, 6, 0],                [0, 16],  legacy ? null : [0, 32]],
        ['leftLeg',  [4, 12, 4],    [2, 6, 0],                 legacy ? [0, 16] : [16, 48], legacy ? null : [0, 48]]
    ]

    // Calque de grille posé sur chaque face (suit la visibilité de la couche qu'il recouvre)
    const gridTexture = createGridTexture(skin.width, skin.height)
    const gridMaterial = new THREE.MeshBasicMaterial({
        map: gridTexture, transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    })
    // Couche extérieure : grille plus discrète (elle couvre aussi les zones transparentes)
    const overlayGridMaterial = gridMaterial.clone()
    overlayGridMaterial.opacity = 0.35

    // Calque de sélection : contour en pointillés des pixels sélectionnés
    const selectionCanvas = document.createElement('canvas')
    const selectionCell = Math.max(8, Math.floor(1024 / skin.width))
    selectionCanvas.width = skin.width * selectionCell
    selectionCanvas.height = skin.height * selectionCell
    const selectionTexture = new THREE.CanvasTexture(selectionCanvas)
    selectionTexture.colorSpace = THREE.SRGBColorSpace
    selectionTexture.anisotropy = 8
    const selectionMaterial = new THREE.MeshBasicMaterial({
        map: selectionTexture, transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    })

    // Calques d'affichage (grille + sélection) posés sur une partie, sans être touchés par les outils
    const addLayers = (mesh: THREE.Mesh, gridMat: THREE.Material = gridMaterial) => {
        const grid = new THREE.Mesh(mesh.geometry, gridMat)
        grid.userData.isGrid = true
        grid.userData.isLayer = true
        grid.visible = showGrid
        grid.renderOrder = 1
        mesh.add(grid)

        const selected = new THREE.Mesh(mesh.geometry, selectionMaterial)
        selected.userData.isSelectionLayer = true
        selected.userData.isLayer = true
        selected.visible = false
        selected.renderOrder = 2
        mesh.add(selected)
    }

    const group = new THREE.Group()
    for (const [name, size, position, baseUv, overlayUv] of parts) {
        // Le groupe est placé sur l'articulation (épaule, hanche, cou) : les animations le font pivoter
        const pivot = PIVOTS[name]
        const part = new THREE.Group()
        part.name = name
        part.userData.basePosition = new THREE.Vector3(...position).add(pivot)
        part.userData.spreadOffset = SPREAD_OFFSETS[name]
        part.position.copy(part.userData.basePosition).addScaledVector(part.userData.spreadOffset, spreadAmount)
        part.visible = partVisibility[name]

        const base = createPart(size, baseUv, 0, baseMaterial, texSize)
        base.position.copy(pivot).negate()
        addLayers(base)
        part.add(base)
        if (overlayUv) {
            const overlay = createPart(size, overlayUv, name === 'head' ? 0.5 : 0.25, overlayMaterial, texSize)
            overlay.name = `${name}Overlay`
            overlay.userData.isOverlay = true
            overlay.visible = showOuterLayer
            overlay.position.copy(pivot).negate()
            addLayers(overlay, overlayGridMaterial)
            part.add(overlay)
        }
        group.add(part)
    }

    const data: PlayerData = {
        texture,
        selectionCanvas,
        selectionTexture,
        dispose: () => {
            group.traverse((obj) => { if (!obj.userData.isLayer) (obj as THREE.Mesh).geometry?.dispose() })
            for (const material of [baseMaterial, overlayMaterial, gridMaterial, overlayGridMaterial, selectionMaterial]) material.dispose()
            for (const tex of [gridTexture, selectionTexture, texture]) tex.dispose()
        }
    }
    group.userData = data as unknown as Record<string, unknown>
    return group
}

const playerData = (group: THREE.Group) => group.userData as unknown as PlayerData

let player: THREE.Group | null = null
let currentSkin: SkinDoc | null = null
let selectionMask: Uint8Array | null = null // pixels sélectionnés du skin affiché

// Dessine la sélection dans la texture du calque de sélection
const drawSelection3d = () => {
    if (!player || !currentSkin) return
    const mask = selectionMask
    player.traverse((obj) => { if (obj.userData.isSelectionLayer) obj.visible = Boolean(mask) })
    if (mask) {
        const w = currentSkin.width, h = currentSkin.height
        const { selectionCanvas: target, selectionTexture } = playerData(player)
        const cell = target.width / w
        const ctx = context2d(target)
        ctx.clearRect(0, 0, target.width, target.height)
        const selected = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1

        // Contour seul (pas de remplissage, pour voir les couleurs en dessinant) : un trait fin
        // en pointillés blanc / noir sur chaque bord entre un pixel sélectionné et un non sélectionné
        const edge = Math.max(1, Math.round(cell / 10))
        const half = cell / 2
        const dash = (x: number, y: number, horizontal: boolean) => {
            const [dw, dh] = horizontal ? [half, edge] : [edge, half]
            const [ox, oy] = horizontal ? [half, 0] : [0, half]
            ctx.fillStyle = '#ffffff'
            ctx.fillRect(x, y, dw, dh)
            ctx.fillStyle = '#000000'
            ctx.fillRect(x + ox, y + oy, dw, dh)
        }
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                if (!selected(x, y)) continue
                if (!selected(x, y - 1)) dash(x * cell, y * cell, true)
                if (!selected(x, y + 1)) dash(x * cell, (y + 1) * cell - edge, true)
                if (!selected(x - 1, y)) dash(x * cell, y * cell, false)
                if (!selected(x + 1, y)) dash((x + 1) * cell - edge, y * cell, false)
            }
        }
        selectionTexture.needsUpdate = true
    }
    requestRender()
}

document.addEventListener('selection:changed', ({ detail }) => {
    selectionMask = detail.skin === currentSkin ? detail.mask : null
    drawSelection3d()
})

// Texture modifiée (2D, 3D ou calques) : la vue 3D se met à jour immédiatement
document.addEventListener('skin:edited', ({ detail: { skin } }) => {
    if (!player || skin !== currentSkin) return
    playerData(player).texture.needsUpdate = true
    requestRender()
})

/* =========================================================
   Couche extérieure (chapeau, veste, manches, pantalon)
   ========================================================= */

// Gardé d'un skin à l'autre
let showOuterLayer = true
const overlayToggle = $('.view-3d .overlay-toggle')

const setOuterLayerVisible = (visible: boolean) => {
    showOuterLayer = visible
    overlayToggle.setAttribute('aria-pressed', String(visible))
    player?.traverse((obj) => {
        if (obj.userData.isOverlay) obj.visible = visible
    })
    requestRender()
}

overlayToggle.addEventListener('click', () => setOuterLayerVisible(!showOuterLayer))

/* =========================================================
   Bras de Steve (4 px) ou d'Alex (3 px) : propre à chaque skin, enregistré dans son .bzl
   ========================================================= */

const modelToggle = $<HTMLButtonElement>('.view-3d .model-toggle')

const renderModelToggle = () => {
    const skin = currentSkin
    const slim = skin?.model === 'slim'
    modelToggle.textContent = slim ? 'Alex' : 'Steve'
    modelToggle.setAttribute('aria-pressed', String(slim))
    // Les anciens skins 64x32 n'ont que des bras larges
    modelToggle.disabled = !skin || skin.height !== skin.width
    modelToggle.removeAttribute('title') // sinon l'infobulle reprendrait le texte de départ (tooltips.ts)
    modelToggle.dataset.tooltip = slim
        ? 'Arm model: Alex (3 px wide) — click for Steve (4 px wide)'
        : 'Arm model: Steve (4 px wide) — click for Alex (3 px wide)'
}

modelToggle.addEventListener('click', () => {
    const skin = currentSkin
    if (!skin || skin.height !== skin.width) return
    skin.model = skin.model === 'slim' ? 'classic' : 'slim'
    showSkin(skin) // reconstruit le modèle avec la nouvelle largeur de bras
    emit('model:changed', { skin })
    emit('skin:edited', { skin }) // l'onglet doit être réenregistré
})

/* =========================================================
   Membres espacés : écarte chaque partie du corps pour mieux voir
   les faces cachées (dessous des bras, intérieur des jambes...)
   ========================================================= */

const spreadToggle = $('.view-3d .spread-toggle')
let spreadTarget = 0 // 0 = collé, 1 = espacé (gardé d'un skin à l'autre)
let spreadAmount = 0 // valeur animée

const applySpread = () => {
    player?.children.forEach((part) => {
        part.position.copy(part.userData.basePosition).addScaledVector(part.userData.spreadOffset, spreadAmount)
    })
    requestRender()
}

// Transition douce (~200 ms)
let spreadAnimation = 0
const animateSpread = () => {
    cancelAnimationFrame(spreadAnimation)
    const start = spreadAmount
    const startTime = performance.now()
    const step = (now: number) => {
        const t = Math.min((now - startTime) / 200, 1)
        const eased = 1 - (1 - t) ** 3
        spreadAmount = start + (spreadTarget - start) * eased
        applySpread()
        if (t < 1) spreadAnimation = requestAnimationFrame(step)
    }
    spreadAnimation = requestAnimationFrame(step)
}

spreadToggle.addEventListener('click', () => {
    spreadTarget = spreadTarget ? 0 : 1
    spreadToggle.setAttribute('aria-pressed', String(Boolean(spreadTarget)))
    animateSpread()
})

/* =========================================================
   Parties du corps masquables (silhouette en bas à droite).
   Une partie masquée n'est plus dessinée ni touchée par les outils en 3D.
   ========================================================= */

const partVisibility: Record<PartName, boolean> = { head: true, body: true, rightArm: true, leftArm: true, rightLeg: true, leftLeg: true }

$$('.view-3d .body-part-toggle').forEach((button) => {
    button.addEventListener('click', () => {
        const name = button.dataset.part as PartName
        partVisibility[name] = !partVisibility[name]
        button.setAttribute('aria-pressed', String(partVisibility[name]))
        const part = player?.getObjectByName(name)
        if (part) part.visible = partVisibility[name]
        requestRender()
    })
})

/* =========================================================
   Grille de pixels en 3D (sur la couche de base comme sur la couche extérieure)
   ========================================================= */

let showGrid = false
const gridToggle3d = $('.grid-toggle-3d')
gridToggle3d.addEventListener('click', () => {
    showGrid = !showGrid
    gridToggle3d.setAttribute('aria-pressed', String(showGrid))
    player?.traverse((obj) => { if (obj.userData.isGrid) obj.visible = showGrid })
    requestRender()
})

/* =========================================================
   Animations : chaque partie pivote autour de son articulation
   ========================================================= */

type Parts = Record<PartName, THREE.Object3D>
const ANIMATIONS: Record<string, (t: number, p: Parts, root: THREE.Object3D) => void> = {
    // Respiration et léger balancement
    idle: (t, p) => {
        p.rightArm.rotation.z = -0.05 - 0.04 * Math.sin(t * 1.6)
        p.leftArm.rotation.z = 0.05 + 0.04 * Math.sin(t * 1.6)
        p.head.rotation.y = 0.12 * Math.sin(t * 0.6)
        p.head.rotation.x = 0.04 * Math.sin(t * 1.6)
    },
    walk: (t, p) => {
        const swing = Math.sin(t * 5)
        p.rightArm.rotation.x = 0.6 * swing
        p.leftArm.rotation.x = -0.6 * swing
        p.rightLeg.rotation.x = -0.6 * swing
        p.leftLeg.rotation.x = 0.6 * swing
        p.head.rotation.y = 0.05 * swing
    },
    run: (t, p, root) => {
        const swing = Math.sin(t * 9)
        p.rightArm.rotation.x = 1.1 * swing
        p.leftArm.rotation.x = -1.1 * swing
        p.rightLeg.rotation.x = -1.0 * swing
        p.leftLeg.rotation.x = 1.0 * swing
        p.body.rotation.x = 0.12
        p.head.rotation.x = -0.1
        root.position.y = Math.abs(Math.cos(t * 9)) * 1.2
    },
    // Bras droit levé qui salue
    wave: (t, p) => {
        p.rightArm.rotation.z = -2.7 + 0.35 * Math.sin(t * 8)
        p.leftArm.rotation.z = 0.06
        p.head.rotation.z = 0.08 * Math.sin(t * 4)
    },
    dance: (t, p, root) => {
        const beat = Math.sin(t * 6)
        p.body.rotation.y = 0.25 * beat
        p.head.rotation.z = 0.15 * beat
        p.rightArm.rotation.z = -1.4 - 0.9 * beat
        p.leftArm.rotation.z = 1.4 - 0.9 * beat
        p.rightLeg.rotation.z = -0.15 * Math.max(0, beat)
        p.leftLeg.rotation.z = 0.15 * Math.max(0, -beat)
        root.position.y = Math.abs(Math.sin(t * 6)) * 0.8
    }
}

const animationToggle = $('.animation-toggle')
const animationItems = $$('.animation-menu [data-animation]')
let currentAnimation = 'none'
// Temps de l'animation (THREE.Timer remplace THREE.Clock, déprécié) ; recréé à chaque démarrage
let timer: THREE.Timer | null = null

const resetPose = () => {
    if (!player) return
    player.position.y = 0
    player.children.forEach((part) => part.rotation.set(0, 0, 0))
}

// Appelée à chaque image par la boucle de rendu, avec l'horodatage de l'image
const animationFrame = (time: number) => {
    timer?.update(time)
    if (!player) return
    const parts = Object.fromEntries(player.children.map((part) => [part.name, part])) as Parts
    resetPose()
    ANIMATIONS[currentAnimation]?.(timer?.getElapsed() ?? 0, parts, player)
    renderer.render(scene, camera)
}

const setAnimation = (name: string) => {
    currentAnimation = ANIMATIONS[name] ? name : 'none'
    const playing = currentAnimation !== 'none'
    animationToggle.setAttribute('aria-pressed', String(playing))
    animationToggle.dataset.tooltip = playing
        ? `Animation: ${currentAnimation[0].toUpperCase()}${currentAnimation.slice(1)}`
        : 'Play an animation'
    animationItems.forEach((item) => {
        const checked = item.dataset.animation === currentAnimation
        item.classList.toggle('is-checked', checked)
        item.setAttribute('aria-checked', String(checked))
    })
    timer?.dispose()
    timer = null
    if (playing) {
        // Repart de 0 ; connect() évite un saut de temps quand la fenêtre redevient visible
        timer = new THREE.Timer()
        timer.connect(document)
        renderer.setAnimationLoop(animationFrame)
    } else {
        renderer.setAnimationLoop(null)
        resetPose()
        requestRender()
    }
}

animationToggle.addEventListener('click', (event) => {
    event.stopPropagation()
    openMenuButton === animationToggle ? closeMenu() : openMenu(animationToggle)
})
animationItems.forEach((item) => {
    item.addEventListener('click', () => {
        closeMenu()
        setAnimation(item.dataset.animation ?? 'none')
    })
})

/* =========================================================
   Skin affiché
   ========================================================= */

function showSkin (skin: SkinDoc | null) {
    if (skin !== currentSkin) selectionMask = null
    currentSkin = skin
    if (player) {
        scene.remove(player)
        playerData(player).dispose()
        player = null
    }
    if (skin) {
        player = buildPlayer(skin)
        scene.add(player)
    }
    renderModelToggle()
    drawSelection3d() // même skin ré-affiché : la sélection en cours reste visible
    requestRender()
}

/* =========================================================
   Rendu à la demande + redimensionnement
   ========================================================= */

let renderQueued = false
function requestRender () {
    if (renderQueued) return
    renderQueued = true
    requestAnimationFrame(() => {
        renderQueued = false
        renderer.render(scene, camera)
    })
}

new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = container
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    requestRender()
}).observe(container)

document.addEventListener('skin:selected', (event) => showSkin(event.detail))

updateCamera()
renderModelToggle()
setAnimation('none') // à la fin : tout le module (rendu compris) est initialisé
