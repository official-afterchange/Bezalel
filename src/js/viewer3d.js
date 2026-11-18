// Vue 3D : affiche le skin sélectionné sur un modèle de joueur Minecraft.
// Écoute l'événement "skin:selected" envoyé par renderer.js.
import * as THREE from '../../node_modules/three/build/three.module.js'

const canvas = document.querySelector('.view-3d .skin-canvas')
const container = canvas.parentElement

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

// Renvoie { x, y, bounds } (pixel de texture + rectangle de la face touchée) ou null
const pickTexel = (event) => {
    if (!player || !currentSkin) return null
    const rect = canvas.getBoundingClientRect()
    pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
    )
    raycaster.setFromCamera(pointer, camera)

    // Seulement les parties visibles : avec la couche extérieure affichée, on dessine dessus
    const meshes = []
    player.traverseVisible((obj) => { if (obj.isMesh && !obj.userData.isGrid) meshes.push(obj) })
    const hit = raycaster.intersectObjects(meshes, false)[0]
    if (!hit?.uv) return null

    // BoxGeometry : 2 triangles par face, faces dans l'ordre +x, -x, +y, -y, +z, -z
    const [fx, fy, fw, fh] = hit.object.userData.faceRects[Math.floor(hit.faceIndex / 2)]
    const scale = currentSkin.width / 64
    const bounds = { x: fx * scale, y: fy * scale, w: fw * scale, h: fh * scale }
    // Ramène le pixel dans la face pour éviter tout décalage sur les arêtes
    const clamp = (n, min, size) => Math.min(Math.max(n, min), min + size - 1)
    return {
        x: clamp(Math.floor(hit.uv.x * currentSkin.width), bounds.x, bounds.w),
        y: clamp(Math.floor((1 - hit.uv.y) * currentSkin.height), bounds.y, bounds.h),
        bounds
    }
}

let drag = null

canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId)
    // Clic gauche sur le modèle avec un outil de dessin = dessiner ; ailleurs = tourner
    if (event.button === 0 && window.bezalelEditor) {
        const texel = pickTexel(event)
        if (texel && window.bezalelEditor.pointerDown(texel.x, texel.y, { bounds: texel.bounds, source: '3d' })) {
            drag = { mode: 'paint' }
            return
        }
    }
    drag = { mode: event.button === 0 ? 'rotate' : 'pan', x: event.clientX, y: event.clientY }
})

canvas.addEventListener('pointermove', (event) => {
    if (!drag) return
    if (drag.mode === 'paint') {
        const texel = pickTexel(event)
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
const endDrag = () => {
    if (drag?.mode === 'paint') window.bezalelEditor.pointerUp()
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
const createPart = (size, uv, inflate, material, texSize) => {
    const [w, h, d] = size
    const geometry = new THREE.BoxGeometry(w + inflate * 2, h + inflate * 2, d + inflate * 2)
    const [u, v] = uv
    const faces = {
        top:    [u + d, v, w, d],
        bottom: [u + d + w, v, w, d],
        right:  [u, v + d, d, h],
        front:  [u + d, v + d, w, h],
        left:   [u + d + w, v + d, d, h],
        back:   [u + d + w + d, v + d, w, h]
    }
    // Ordre des faces de BoxGeometry : +x, -x, +y, -y, +z, -z (4 sommets chacune).
    // Le personnage regarde vers +z, donc son côté droit est en -x.
    const faceOrder = ['left', 'right', 'top', 'bottom', 'front', 'back']
    const { width: W, height: H, depth: D } = geometry.parameters
    const pos = geometry.attributes.position
    const uvAttr = geometry.attributes.uv

    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
        const face = faceOrder[Math.floor(i / 4)]
        let s, t // s : gauche → droite, t : haut → bas, vus depuis l'extérieur
        switch (face) {
            case 'front':  s = x / W + 0.5;  t = 0.5 - y / H; break
            case 'back':   s = 0.5 - x / W;  t = 0.5 - y / H; break
            case 'right':  s = z / D + 0.5;  t = 0.5 - y / H; break
            case 'left':   s = 0.5 - z / D;  t = 0.5 - y / H; break
            case 'top':    s = x / W + 0.5;  t = z / D + 0.5; break
            case 'bottom': s = x / W + 0.5;  t = 0.5 - z / D; break
        }
        const [fx, fy, fw, fh] = faces[face]
        uvAttr.setXY(i, (fx + s * fw) / texSize.w, 1 - (fy + t * fh) / texSize.h)
    }
    const mesh = new THREE.Mesh(geometry, material)
    // Rectangle de texture de chaque face, dans l'ordre de BoxGeometry (sert au dessin en 3D)
    mesh.userData.faceRects = faceOrder.map((face) => faces[face])
    return mesh
}

// Bras fins (modèle "Alex") : les colonnes 54-55 du bras droit sont vides
const isSlimSkin = (texture) => {
    if (texture.height !== texture.width) return false
    const scale = texture.width / 64
    const data = texture.getContext('2d').getImageData(54 * scale, 20 * scale, 2 * scale, 12 * scale).data
    for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) return false
    return true
}

const buildPlayer = (skin) => {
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
    const armW = isSlimSkin(skin.texture) ? 3 : 4

    // [nom, taille, position, uv base, uv couche extérieure]
    const parts = [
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
    const addGrid = (mesh, material = gridMaterial) => {
        const grid = new THREE.Mesh(mesh.geometry, material)
        grid.userData.isGrid = true
        grid.visible = showGrid
        grid.renderOrder = 1
        mesh.add(grid)
    }

    const player = new THREE.Group()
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
        addGrid(base)
        part.add(base)
        if (overlayUv) {
            const overlay = createPart(size, overlayUv, name === 'head' ? 0.5 : 0.25, overlayMaterial, texSize)
            overlay.name = `${name}Overlay`
            overlay.userData.isOverlay = true
            overlay.visible = showOuterLayer
            overlay.position.copy(pivot).negate()
            addGrid(overlay, overlayGridMaterial)
            part.add(overlay)
        }
        player.add(part)
    }
    player.userData.texture = texture
    player.userData.dispose = () => {
        player.traverse((obj) => { if (!obj.userData.isGrid) obj.geometry?.dispose() })
        baseMaterial.dispose()
        overlayMaterial.dispose()
        gridMaterial.dispose()
        overlayGridMaterial.dispose()
        gridTexture.dispose()
        texture.dispose()
    }
    return player
}

// Articulation de chaque partie, par rapport à son centre (cou, épaules un peu sous le haut, hanches)
const PIVOTS = {
    head:     new THREE.Vector3(0, -4, 0),
    body:     new THREE.Vector3(0, -6, 0),
    rightArm: new THREE.Vector3(0, 4, 0),
    leftArm:  new THREE.Vector3(0, 4, 0),
    rightLeg: new THREE.Vector3(0, 6, 0),
    leftLeg:  new THREE.Vector3(0, 6, 0)
}

// Texture de grille : un trait sur chaque bord de pixel, transparente ailleurs
function createGridTexture (width, height) {
    // Le modèle utilise des UV en unités 64x64 / 64x32 : la grille suit les vrais pixels du skin
    const cell = Math.max(8, Math.floor(1024 / width))
    const canvas = document.createElement('canvas')
    canvas.width = width * cell
    canvas.height = height * cell
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
    const line = Math.max(1, Math.round(cell / 10))
    for (let x = 0; x <= width; x++) ctx.fillRect(x * cell - line / 2, 0, line, canvas.height)
    for (let y = 0; y <= height; y++) ctx.fillRect(0, y * cell - line / 2, canvas.width, line)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
    return texture
}

let player = null
let currentSkin = null

// Texture modifiée (2D ou 3D) : la vue 3D se met à jour immédiatement
document.addEventListener('skin:edited', ({ detail: { skin } }) => {
    if (!player || skin !== currentSkin) return
    player.userData.texture.needsUpdate = true
    requestRender()
})

/* =========================================================
   Couche extérieure (chapeau, veste, manches, pantalon)
   ========================================================= */

// Gardé d'un skin à l'autre
let showOuterLayer = true
const overlayToggle = document.querySelector('.view-3d .overlay-toggle')

const setOuterLayerVisible = (visible) => {
    showOuterLayer = visible
    overlayToggle.setAttribute('aria-pressed', String(visible))
    player?.traverse((obj) => {
        if (obj.userData.isOverlay) obj.visible = visible
    })
    requestRender()
}

overlayToggle.addEventListener('click', () => setOuterLayerVisible(!showOuterLayer))

/* =========================================================
   Membres espacés : écarte chaque partie du corps pour mieux voir
   les faces cachées (dessous des bras, intérieur des jambes...)
   ========================================================= */

// Décalage (en pixels de skin) de chaque partie quand le mode est actif
const SPREAD_OFFSETS = {
    head:     new THREE.Vector3(0, 3, 0),
    body:     new THREE.Vector3(0, 0, 0),
    rightArm: new THREE.Vector3(-3, 0, 0),
    leftArm:  new THREE.Vector3(3, 0, 0),
    rightLeg: new THREE.Vector3(-1.5, -3, 0),
    leftLeg:  new THREE.Vector3(1.5, -3, 0)
}

const spreadToggle = document.querySelector('.view-3d .spread-toggle')
let spreadTarget = 0 // 0 = collé, 1 = espacé (gardé d'un skin à l'autre)
let spreadAmount = 0 // valeur animée

const applySpread = () => {
    player?.children.forEach((part) => {
        part.position.copy(part.userData.basePosition).addScaledVector(part.userData.spreadOffset, spreadAmount)
    })
    requestRender()
}

// Transition douce (~200 ms)
let spreadAnimation = null
const animateSpread = () => {
    cancelAnimationFrame(spreadAnimation)
    const start = spreadAmount
    const startTime = performance.now()
    const step = (now) => {
        const t = Math.min((now - startTime) / 200, 1)
        const eased = 1 - (1 - t) ** 3
        spreadAmount = start + (spreadTarget - start) * eased
        applySpread()
        if (t < 1) spreadAnimation = requestAnimationFrame(step)
    }
    spreadAnimation = requestAnimationFrame(step)
}

/* =========================================================
   Parties du corps masquables (silhouette en bas à droite).
   Une partie masquée n'est plus dessinée ni touchée par les outils en 3D.
   ========================================================= */

const partVisibility = { head: true, body: true, rightArm: true, leftArm: true, rightLeg: true, leftLeg: true }

/* =========================================================
   Grille de pixels en 3D (sur la couche de base comme sur la couche extérieure)
   ========================================================= */

let showGrid = false
const gridToggle3d = document.querySelector('.grid-toggle-3d')
gridToggle3d.addEventListener('click', () => {
    showGrid = !showGrid
    gridToggle3d.setAttribute('aria-pressed', String(showGrid))
    player?.traverse((obj) => { if (obj.userData.isGrid) obj.visible = showGrid })
    requestRender()
})

/* =========================================================
   Animations : chaque partie pivote autour de son articulation
   ========================================================= */

const ANIMATIONS = {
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

const animationToggle = document.querySelector('.animation-toggle')
const animationItems = document.querySelectorAll('.animation-menu [data-animation]')
let currentAnimation = 'none'
// Temps de l'animation (THREE.Timer remplace THREE.Clock, déprécié) ; recréé à chaque démarrage
let timer = null

const resetPose = () => {
    if (!player) return
    player.position.y = 0
    player.children.forEach((part) => part.rotation.set(0, 0, 0))
}

// Appelée à chaque image par la boucle de rendu, avec l'horodatage de l'image
const animationFrame = (time) => {
    timer?.update(time)
    if (!player) return
    const parts = Object.fromEntries(player.children.map((part) => [part.name, part]))
    resetPose()
    ANIMATIONS[currentAnimation]?.(timer?.getElapsed() ?? 0, parts, player)
    renderer.render(scene, camera)
}

const setAnimation = (name) => {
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
        setAnimation(item.dataset.animation)
    })
})

document.querySelectorAll('.view-3d .body-part-toggle').forEach((button) => {
    button.addEventListener('click', () => {
        const name = button.dataset.part
        partVisibility[name] = !partVisibility[name]
        button.setAttribute('aria-pressed', String(partVisibility[name]))
        const part = player?.getObjectByName(name)
        if (part) part.visible = partVisibility[name]
        requestRender()
    })
})

spreadToggle.addEventListener('click', () => {
    spreadTarget = spreadTarget ? 0 : 1
    spreadToggle.setAttribute('aria-pressed', String(Boolean(spreadTarget)))
    animateSpread()
})

const showSkin = (skin) => {
    currentSkin = skin
    if (player) {
        scene.remove(player)
        player.userData.dispose()
        player = null
    }
    if (skin) {
        player = buildPlayer(skin)
        scene.add(player)
    }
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
setAnimation('none') // à la fin : tout le module (rendu compris) est initialisé
