// Fenêtre principale : menus, onglets (un skin par onglet), panneau des calques, fichiers (.png / .bzl),
// accueil, aide et confirmation avant de fermer la fenêtre.

// La CSP bloque les attributs style="" inline : on applique les couleurs via le DOM.
$$('[data-color]').forEach((el) => {
    el.style.backgroundColor = el.dataset.color ?? ''
})

/* =========================================================
   Boutons de la fenêtre sans cadre
   ========================================================= */

const controls = window.windowControls
if (controls) {
    const maximizeBtn = $('.window-control-btn.maximize')

    $('.window-control-btn.minimize').addEventListener('click', () => controls.minimize())
    maximizeBtn.addEventListener('click', () => controls.toggleMaximize())
    $('.window-control-btn.close').addEventListener('click', () => controls.close())

    controls.onMaximizedChange((isMaximized) => {
        document.body.classList.toggle('is-maximized', isMaximized)
        maximizeBtn.setAttribute('aria-label', isMaximized ? 'Restaurer' : 'Agrandir')
    })
}

/* =========================================================
   Menus déroulants (File, ...)
   ========================================================= */

let openMenuButton: HTMLElement | null = null

const menuOf = (button: HTMLElement) => button.nextElementSibling as HTMLElement

function closeMenu (): void {
    if (!openMenuButton) return
    openMenuButton.setAttribute('aria-expanded', 'false')
    menuOf(openMenuButton).hidden = true
    openMenuButton = null
}

function openMenu (button: HTMLElement): void {
    closeMenu()
    button.setAttribute('aria-expanded', 'true')
    menuOf(button).hidden = false
    openMenuButton = button
}

$$('.menu-button[aria-haspopup]').forEach((button) => {
    button.addEventListener('click', (event) => {
        event.stopPropagation()
        openMenuButton === button ? closeMenu() : openMenu(button)
    })
    // Survol d'un autre menu pendant qu'un menu est ouvert = bascule dessus
    button.addEventListener('mouseenter', () => {
        if (openMenuButton && openMenuButton !== button) openMenu(button)
    })
})

const targetIsInside = (event: Event, selector: string) =>
    event.target instanceof Element && Boolean(event.target.closest(selector))

document.addEventListener('click', (event) => {
    if (!targetIsInside(event, '.submenu')) closeMenu()
})
// Un clic de dessin sur les vues ferme aussi un menu ouvert (le pointerdown peut capturer le clic)
document.addEventListener('pointerdown', (event) => {
    if (openMenuButton && !targetIsInside(event, '.submenu, [aria-haspopup]')) closeMenu()
}, true)

/* =========================================================
   Éléments de l'interface
   ========================================================= */

const tabsList = $('.tabs-list')
const layerList = $('.layer-list')
const layerListEmpty = $('.layer-list-empty')
const layerActionButtons = $$<HTMLButtonElement>('[data-layer-action]')
const view2dCanvas = $<HTMLCanvasElement>('.view-2d .skin-canvas')
const view2dCtx = context2d(view2dCanvas)
const documentTitle = $('.document-title')
const documentSaveDot = $('.document-title-container .save-status-dot')
const homeView = $('.home-view')
const recentList = $('.recent-list')
const recentEmpty = $('.recent-empty')

/* =========================================================
   Onglets : chaque onglet est un espace de travail indépendant avec son skin
   ========================================================= */

const workspaces: Workspace[] = []
let activeWorkspace: Workspace = null as unknown as Workspace // défini au démarrage (accueil)
let nextWorkspaceId = 1

// Le skin de l'onglet actif (null sur l'accueil et dans un onglet vide)
const currentSkin = () => activeWorkspace?.skin ?? null

// Face avant de la tête (8x8) + couche du chapeau par-dessus, dans un canvas 8x8
const drawHead = (canvas: HTMLCanvasElement, skin: SkinDoc | null) => {
    const ctx = context2d(canvas)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (!skin) return
    const scale = skin.width / 64
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(skin.texture, 8 * scale, 8 * scale, 8 * scale, 8 * scale, 0, 0, 8, 8)
    ctx.drawImage(skin.texture, 40 * scale, 8 * scale, 8 * scale, 8 * scale, 0, 0, 8, 8)
}

// L'icône de l'onglet montre la tête de son skin
const updateTabIcon = (workspace: Workspace) => {
    if (workspace.isHome) return
    const icon = $<HTMLCanvasElement>('.tab-icon', workspace.tabElement)
    drawHead(icon, workspace.skin)
    icon.classList.toggle('is-empty', !workspace.skin)
}

// Rond "non enregistré" sur l'onglet + titre et rond dans la barre de titre pour l'onglet actif
const updateTabState = (workspace: Workspace) => {
    const { tabElement } = workspace
    tabElement.classList.toggle('is-dirty', workspace.dirty)
    $('.tab-title', tabElement).textContent = workspace.title
    if (!workspace.isHome) {
        $('.tab-button', tabElement).title = workspace.filePath ?? `${workspace.title} (not saved)`
        $('.tab-dirty-dot', tabElement).title = workspace.dirty ? 'Unsaved changes' : ''
    }

    if (workspace === activeWorkspace) {
        documentTitle.textContent = workspace.isHome ? 'Bezalel' : workspace.title
        documentSaveDot.hidden = !workspace.dirty
        document.title = workspace.isHome ? 'Bezalel' : `${workspace.dirty ? '• ' : ''}${workspace.title} — Bezalel`
    }
}

const markDirty = (workspace: Workspace) => {
    workspace.revision++
    workspace.dirty = true
    updateTabState(workspace)
}

// Un onglet a du travail à perdre s'il contient un skin modifié depuis le dernier enregistrement
const hasUnsavedWork = (workspace: Workspace) => !workspace.isHome && workspace.dirty && Boolean(workspace.skin)

interface WorkspaceOptions {
    title?: string
    skin?: SkinDoc | null
    palettes?: Palette[]
    filePath?: string | null
    dirty?: boolean
}

// Onglet vide par défaut
const createWorkspace = (options: WorkspaceOptions = {}) => {
    const id = nextWorkspaceId++
    const tabElement = cloneTemplate('#tab-item-template')
    const workspace: Workspace = {
        id,
        title: options.title ?? (id === 1 ? 'Minecraft Skin' : `Minecraft Skin ${id}`),
        skin: options.skin ?? null,
        // Palettes propres à cet onglet (enregistrées dans son .bzl)
        palettes: options.palettes ?? [],
        filePath: options.filePath ?? null,
        // Un nouvel onglet n'est pas encore enregistré
        dirty: options.dirty ?? true,
        // Compteur de modifications : sert à savoir si l'onglet a changé pendant un enregistrement
        revision: 0,
        tabElement
    }

    tabElement.dataset.workspaceId = String(id)
    $('.tab-button', tabElement).addEventListener('click', () => activateWorkspace(workspace))
    $('.tab-close', tabElement).addEventListener('click', () => closeWorkspace(workspace))
    // Clic molette sur un onglet = le fermer
    tabElement.addEventListener('auxclick', (event) => {
        if (event.button === 1) closeWorkspace(workspace)
    })

    workspaces.push(workspace)
    tabsList.append(tabElement)
    activateWorkspace(workspace)
    tabElement.scrollIntoView({ inline: 'nearest' })
    return workspace
}

function activateWorkspace (workspace: Workspace): void {
    activeWorkspace = workspace
    workspaces.forEach((ws) => {
        const isActive = ws === workspace
        ws.tabElement.classList.toggle('active', isActive)
        $('.tab-button', ws.tabElement).setAttribute('aria-selected', String(isActive))
    })
    document.body.classList.toggle('is-home', Boolean(workspace.isHome))
    homeView.hidden = !workspace.isHome
    updateTabState(workspace)
    showWorkspaceSkin()
    if (workspace.isHome) renderHome()
    // Prévient les palettes (et autres) que l'onglet affiché a changé
    emit('workspace:activated', workspace)
}

async function closeWorkspace (workspace: Workspace): Promise<void> {
    if (!workspaces.includes(workspace) || workspace.isHome) return // l'accueil ne se ferme pas
    // Évite de perdre un skin non enregistré par un clic malheureux
    if (hasUnsavedWork(workspace)) {
        const ok = await bezalelDialog.confirm({
            title: 'Close without saving?',
            message: `"${workspace.title}" has unsaved changes. They will be lost if you close it.`,
            confirmLabel: 'Close tab',
            danger: true
        })
        if (!ok) return
    }

    // Position relevée après la confirmation (un autre onglet a pu être fermé entre-temps)
    const index = workspaces.indexOf(workspace)
    if (index === -1) return
    workspaces.splice(index, 1)
    workspace.tabElement.remove()

    // Onglet voisin, ou l'accueil (toujours en 1re position) quand il n'en reste plus
    if (workspace === activeWorkspace) {
        activateWorkspace(workspaces[index] ?? workspaces[index - 1])
    }
}

/* =========================================================
   Accueil : premier onglet, impossible à fermer, avec les projets récents
   ========================================================= */

const createHome = () => {
    const tabElement = cloneTemplate('#tab-item-template')
    const home: Workspace = {
        id: 0, isHome: true, title: 'Home', skin: null,
        palettes: [], filePath: null, dirty: false, revision: 0, tabElement
    }
    tabElement.classList.add('tab-home')
    tabElement.dataset.workspaceId = '0'
    // Pas de croix ni de rond "non enregistré" ; icône maison
    $('.tab-close', tabElement).remove()
    $('.tab-dirty-dot', tabElement).remove()
    const icon = document.createElement('span')
    icon.className = 'tab-home-icon'
    icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 11.5h3V21h5.5v-6h3v6H19v-9.5h3L12 3z"/></svg>'
    $('.tab-icon', tabElement).replaceWith(icon)
    $('.tab-button', tabElement).title = 'Home'
    $('.tab-button', tabElement).addEventListener('click', () => activateWorkspace(home))

    workspaces.unshift(home)
    tabsList.prepend(tabElement)
    return home
}

// Dessine la miniature (tête 8x8 en PNG base64) d'un projet récent
const drawRecentThumb = async (canvas: HTMLCanvasElement, base64: string | null) => {
    if (!base64) return
    try {
        const bitmap = await createImageBitmap(new Blob([base64ToBytes(base64)], { type: 'image/png' }))
        const ctx = context2d(canvas)
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(bitmap, 0, 0, 8, 8)
        bitmap.close()
    } catch {}
}

const formatDate = (iso: string) => {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return ''
    const today = new Date()
    const sameDay = date.toDateString() === today.toDateString()
    return sameDay
        ? `Today, ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        : date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })
}

let homeRenderId = 0
async function renderHome (): Promise<void> {
    const recentApi = window.recentProjects
    if (!recentApi) return
    const renderId = ++homeRenderId
    const recents = await recentApi.list()
    if (renderId !== homeRenderId) return // un rendu plus récent a été lancé entre-temps

    recentList.replaceChildren(...recents.map((recent) => {
        const item = cloneTemplate('#recent-item-template')
        item.classList.toggle('is-missing', !recent.exists)
        $('.recent-name', item).textContent = recent.name
        $('.recent-path', item).textContent = recent.exists ? recent.filePath : `File not found — ${recent.filePath}`
        $('.recent-date', item).textContent = formatDate(recent.lastOpened)
        $('.recent-open', item).title = recent.filePath
        drawRecentThumb($<HTMLCanvasElement>('.recent-thumb', item), recent.thumbnail)
        $('.recent-open', item).addEventListener('click', () => openRecent(recent))
        $('.recent-remove', item).addEventListener('click', async () => {
            await recentApi.remove(recent.filePath)
            renderHome()
        })
        return item
    }))
    recentEmpty.hidden = recents.length > 0
}

const openRecent = async (recent: RecentProject) => {
    if (!recent.exists) {
        bezalelDialog.alert({ title: 'Project not found', message: `"${recent.name}" can't be found anymore:\n${recent.filePath}` })
        return
    }
    try {
        await openProject(await window.recentProjects!.open(recent.filePath))
    } catch (error) {
        bezalelDialog.alert({ title: 'Could not open the project', message: `"${recent.name}" could not be opened.\n\n${errorMessage(error)}` })
    }
}

// Miniature d'un onglet pour la liste des récents : tête du skin, PNG 8x8 en base64
const workspaceThumbnail = async (workspace: Workspace) => {
    if (!workspace.skin) return null
    const canvas = document.createElement('canvas')
    canvas.width = 8
    canvas.height = 8
    drawHead(canvas, workspace.skin)
    return canvasToBase64(canvas)
}

const rememberRecent = async (workspace: Workspace) => {
    if (!window.recentProjects || !workspace.filePath) return
    await window.recentProjects.add({
        filePath: workspace.filePath,
        name: workspace.title,
        thumbnail: await workspaceThumbnail(workspace)
    })
    if (activeWorkspace?.isHome) renderHome()
}

/* =========================================================
   Vue 2D + panneau des calques (pour l'onglet actif)
   ========================================================= */

const renderView2d = (skin: SkinDoc | null) => {
    if (!skin) {
        view2dCanvas.width = 64
        view2dCanvas.height = 64
        view2dCanvas.classList.remove('has-skin')
        return
    }
    if (view2dCanvas.width !== skin.width || view2dCanvas.height !== skin.height) {
        view2dCanvas.width = skin.width
        view2dCanvas.height = skin.height
    }
    view2dCtx.clearRect(0, 0, skin.width, skin.height)
    view2dCtx.imageSmoothingEnabled = false
    view2dCtx.drawImage(skin.texture, 0, 0)
    view2dCanvas.classList.add('has-skin')
}

// Affiche le skin de l'onglet actif dans la vue 2D, la liste des calques, la vue 3D et l'icône de l'onglet
const showWorkspaceSkin = () => {
    const skin = currentSkin()
    renderView2d(skin)
    renderLayers()
    updateTabIcon(activeWorkspace)
    emit('skin:selected', skin)
}

const drawLayerThumb = (canvas: HTMLCanvasElement, skin: SkinDoc, layer: Layer) => {
    const ctx = context2d(canvas)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingEnabled = false
    const height = canvas.width * (skin.height / skin.width) // garde les proportions (anciens skins 64x32)
    ctx.drawImage(layer.canvas, 0, (canvas.height - height) / 2, canvas.width, height)
}

// Liste des calques, du haut (premier plan) vers le bas
function renderLayers (): void {
    const skin = currentSkin()
    layerListEmpty.hidden = Boolean(skin) || Boolean(activeWorkspace?.isHome)
    if (!skin) {
        layerList.replaceChildren()
        updateLayerActions()
        return
    }
    layerList.replaceChildren(...[...skin.layers].reverse().map((layer) => {
        const item = cloneTemplate('#layer-item-template')
        const isActive = layer.id === skin.activeLayerId
        item.dataset.layerId = String(layer.id)
        item.classList.toggle('active', isActive)
        item.classList.toggle('is-hidden', !layer.visible)
        item.setAttribute('aria-selected', String(isActive))
        $('.layer-name', item).textContent = layer.name
        $('.layer-type', item).textContent = layer.type === 'color' ? 'Color layer' : ''
        drawLayerThumb($<HTMLCanvasElement>('.layer-thumb-canvas', item), skin, layer)

        const row = $('.layer-row-btn', item)
        row.addEventListener('click', () => setActiveLayer(layer.id))
        row.addEventListener('dblclick', () => renameLayer(layer, item))

        const eye = $('.visibility-toggle', item)
        eye.setAttribute('aria-pressed', String(layer.visible))
        eye.setAttribute('aria-label', layer.visible ? 'Hide layer' : 'Show layer')
        eye.title = layer.visible ? 'Hide layer' : 'Show layer'
        eye.addEventListener('click', () => setLayerVisible(layer, !layer.visible))
        return item
    }))
    updateLayerActions()
}

const updateLayerActions = () => {
    const skin = currentSkin()
    const layer = skin ? activeLayer(skin) : null
    const index = skin && layer ? skin.layers.indexOf(layer) : -1
    const disabled: Record<string, boolean> = {
        'add': !skin,
        'add-color': !skin,
        'duplicate': !skin,
        'up': !skin || index === skin.layers.length - 1,
        'down': !skin || index <= 0,
        'toggle-type': !skin,
        'delete': !skin || skin.layers.length <= 1
    }
    layerActionButtons.forEach((button) => {
        const action = button.dataset.layerAction ?? ''
        button.disabled = disabled[action] ?? false
        if (action === 'toggle-type') button.setAttribute('aria-pressed', String(layer?.type === 'color'))
    })
}

const setActiveLayer = (id: number) => {
    const skin = currentSkin()
    if (!skin || skin.activeLayerId === id) return
    skin.activeLayerId = id
    renderLayers()
}

// La visibilité ne fait pas partie de l'historique (comme dans les logiciels de dessin)
const setLayerVisible = (layer: Layer, visible: boolean) => {
    const skin = currentSkin()
    if (!skin) return
    layer.visible = visible
    skinLayersChanged(skin)
}

const renameLayer = (layer: Layer, item: HTMLElement) => {
    const skin = currentSkin()
    if (!skin) return
    editInline($('.layer-name', item), layer.name, (text) => {
        const name = text.trim().slice(0, 40)
        if (!name) return false
        if (name === layer.name) return
        pushHistory(skin)
        layer.name = name
    }, () => skinLayersChanged(skin))
}

// Numéro libre pour un nom de calque ("Layer 3", "Color 2"...)
const nextLayerName = (skin: SkinDoc, prefix: string) => {
    let n = 1
    while (skin.layers.some((l) => l.name === `${prefix} ${n}`)) n++
    return `${prefix} ${n}`
}

const layerActions: Record<string, (skin: SkinDoc) => void> = {
    'add': (skin) => insertLayer(skin, createLayer(skin.width, skin.height, { name: nextLayerName(skin, 'Layer') })),
    'add-color': (skin) => insertLayer(skin, createLayer(skin.width, skin.height, { name: nextLayerName(skin, 'Color'), type: 'color' })),
    'duplicate': (skin) => {
        const source = activeLayer(skin)
        insertLayer(skin, createLayer(skin.width, skin.height, {
            name: `${source.name} copy`, type: source.type, visible: source.visible, pixels: readLayer(source).data
        }))
    },
    'up': (skin) => moveLayer(skin, 1),
    'down': (skin) => moveLayer(skin, -1),
    'toggle-type': (skin) => {
        pushHistory(skin)
        const layer = activeLayer(skin)
        layer.type = layer.type === 'color' ? 'default' : 'color'
        skinLayersChanged(skin)
    },
    'delete': async (skin) => {
        if (skin.layers.length <= 1) return
        const layer = activeLayer(skin)
        pushHistory(skin)
        const index = skin.layers.indexOf(layer)
        skin.layers.splice(index, 1)
        skin.activeLayerId = (skin.layers[index] ?? skin.layers[index - 1]).id
        skinLayersChanged(skin)
    }
}

// Nouveau calque juste au-dessus du calque actif, qui devient actif
const insertLayer = (skin: SkinDoc, layer: Layer) => {
    pushHistory(skin)
    skin.layers.splice(skin.layers.indexOf(activeLayer(skin)) + 1, 0, layer)
    skin.activeLayerId = layer.id
    skinLayersChanged(skin)
}

// direction : +1 = vers le haut (premier plan), -1 = vers le bas
const moveLayer = (skin: SkinDoc, direction: 1 | -1) => {
    const index = skin.layers.indexOf(activeLayer(skin))
    const target = index + direction
    if (target < 0 || target >= skin.layers.length) return
    pushHistory(skin)
    ;[skin.layers[index], skin.layers[target]] = [skin.layers[target], skin.layers[index]]
    skinLayersChanged(skin)
}

layerActionButtons.forEach((button) => {
    button.addEventListener('click', () => {
        const skin = currentSkin()
        if (skin) layerActions[button.dataset.layerAction ?? '']?.(skin)
    })
})

/* =========================================================
   Création et lecture des skins
   ========================================================= */

const baseName = (fileName: string) => fileName.replace(/\.(png|bzl)$/i, '')

// Skin vierge : un mannequin gris (couche de base remplie) sur un calque "Base"
const createBlankSkin = (name: string, model: SkinModel = 'classic') => createSkinDoc({
    name, width: 64, height: 64, model,
    layers: [createLayer(64, 64, { name: 'Base', pixels: window.BezalelSkinLayout.blankSkinPixels(64, 64, model) })]
})

const newBlankSkin = () => {
    closeMenu()
    const title = `Minecraft Skin ${nextWorkspaceId}`
    createWorkspace({ title, skin: createBlankSkin(title) })
}

// Décode un PNG sans passer par une URL (la CSP bloque data: et blob: pour les images)
const decodePng = async ({ name, data }: { name: string; data: Uint8Array }) => {
    const bitmap = await createImageBitmap(new Blob([data as Uint8Array<ArrayBuffer>], { type: 'image/png' }))
    const { width, height } = bitmap
    if (!window.BezalelSkinLayout.isValidSkinSize(width, height)) {
        bitmap.close()
        throw new Error(`${name}: ${width}x${height} is not a Minecraft skin size (64x64 or 64x32)`)
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = context2d(canvas, { willReadFrequently: true })
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return { width, height, pixels: ctx.getImageData(0, 0, width, height).data }
}

const skinFromPng = async (file: { name: string; data: Uint8Array }) => {
    const { width, height, pixels } = await decodePng(file)
    const model = window.BezalelSkinLayout.detectModel(pixels, width, height)
    return createSkinDoc({ name: baseName(file.name), width, height, model, layers: [createLayer(width, height, { name: baseName(file.name), pixels })] })
}

/* =========================================================
   Projets Bezalel (.bzl) : un onglet complet enregistré en JSON
   v3 : { format, version, title, width, height, model, activeLayer, layers: [{ name, type, visible, png }], palettes }
   (v1 / v2 avaient une liste de skins : chaque skin devient un calque, seul le skin choisi reste visible)
   ========================================================= */

const PROJECT_FORMAT = 'bezalel'
const PROJECT_VERSION = 3

const canvasToBase64 = async (canvas: HTMLCanvasElement) => {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('Could not encode the image')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    }
    return btoa(binary)
}

const base64ToBytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))

const serializeWorkspace = async (workspace: Workspace) => {
    const skin = workspace.skin
    return JSON.stringify({
        format: PROJECT_FORMAT,
        version: PROJECT_VERSION,
        title: workspace.title,
        width: skin?.width ?? 64,
        height: skin?.height ?? 64,
        model: skin?.model ?? 'classic',
        activeLayer: skin ? skin.layers.indexOf(activeLayer(skin)) : -1,
        layers: skin ? await Promise.all(skin.layers.map(async (layer) => ({
            name: layer.name,
            type: layer.type,
            visible: layer.visible,
            png: await canvasToBase64(layer.canvas)
        }))) : [],
        // Palettes propres à l'onglet (les palettes globales sont dans les données de l'app)
        palettes: workspace.palettes.map((p) => ({ name: p.name, colors: [...p.colors] }))
    }, null, 2)
}

interface ProjectFile {
    format?: unknown
    version?: number
    model?: unknown
    activeLayer?: number
    layers?: { name?: unknown; type?: unknown; visible?: unknown; png?: unknown }[]
    skins?: { name?: unknown; png?: unknown }[]
    selectedSkin?: number
    palettes?: unknown
}

// Lit le skin d'un projet (toutes versions) ; null si le projet n'a aucun calque
const skinFromProject = async (project: ProjectFile, fileName: string): Promise<SkinDoc | null> => {
    const name = baseName(fileName)
    const entries = project.version && project.version >= 3
        ? (project.layers ?? []).map((l) => ({ name: l.name, type: l.type, visible: l.visible, png: l.png }))
        : (project.skins ?? []).map((s, i) => ({ name: s.name, type: 'default', visible: i === (project.selectedSkin ?? 0), png: s.png }))
    if (!entries.length) return null

    const decoded = []
    for (const entry of entries) {
        if (typeof entry.png !== 'string') throw new Error(`${fileName}: damaged layer`)
        decoded.push({ entry, image: await decodePng({ name: fileName, data: base64ToBytes(entry.png) }) })
    }
    const { width, height } = decoded[0].image
    if (decoded.some(({ image }) => image.width !== width || image.height !== height)) {
        throw new Error(`${fileName}: its skins don't have the same size and can't become layers of one skin`)
    }
    const layers = decoded.map(({ entry, image }, i) => createLayer(width, height, {
        name: typeof entry.name === 'string' ? baseName(entry.name).slice(0, 40) : `Layer ${i + 1}`,
        type: entry.type === 'color' ? 'color' : 'default',
        visible: entry.visible !== false,
        pixels: image.pixels
    }))
    const activeIndex = project.version && project.version >= 3 ? (project.activeLayer ?? 0) : (project.selectedSkin ?? 0)
    const active = layers[activeIndex] ?? layers[layers.length - 1]
    // Avant la v3, le modèle n'était pas enregistré : il est déduit des pixels du skin choisi
    const model: SkinModel = project.model === 'slim' || project.model === 'classic'
        ? project.model
        : window.BezalelSkinLayout.detectModel(readLayer(active).data, width, height)
    return createSkinDoc({ name, width, height, model, layers, activeLayerId: active.id })
}

// Dossier d'un chemin (C:\Skins\a.bzl → C:\Skins ; C:\a.bzl → C:\)
const dirnameOf = (filePath: string) => {
    const dir = filePath.replace(/[\\/][^\\/]*$/, '')
    return /^[a-z]:$/i.test(dir) ? `${dir}\\` : (dir || '/')
}

// Ctrl+S : réécrit le fichier de l'onglet ; sélecteur de fichiers la 1re fois ou pour "Enregistrer sous"
const saveWorkspace = async ({ saveAs = false } = {}) => {
    closeMenu()
    if (!window.projectFiles) return false
    const workspace = activeWorkspace
    if (workspace.isHome) return false // rien à enregistrer sur l'accueil
    const savedRevision = workspace.revision

    let filePath = saveAs ? null : workspace.filePath
    if (!filePath) {
        filePath = await bezalelFilePicker.open({
            mode: 'save',
            title: saveAs ? 'Save tab as' : 'Save tab',
            confirmLabel: 'Save',
            filters: [{ name: 'Bezalel project', extensions: ['bzl'] }],
            defaultName: `${workspace.title}.bzl`,
            defaultDir: workspace.filePath ? dirnameOf(workspace.filePath) : undefined,
            rememberKey: 'project'
        })
        if (!filePath) return false
    }

    let result
    try {
        result = await window.projectFiles.save({ filePath, content: await serializeWorkspace(workspace) })
    } catch (error) {
        bezalelDialog.alert({ title: 'Could not save the tab', message: errorMessage(error) })
        return false
    }
    if (!workspaces.includes(workspace)) return false

    workspace.filePath = result.filePath
    workspace.title = result.name
    // Si l'onglet a été modifié pendant l'écriture, le fichier n'est déjà plus à jour
    workspace.dirty = workspace.revision !== savedRevision
    updateTabState(workspace)
    rememberRecent(workspace)
    return true
}

// L'onglet actif est-il vide et jamais enregistré (réutilisable pour un fichier ouvert) ?
const reusableTab = () =>
    activeWorkspace && !activeWorkspace.isHome && !activeWorkspace.skin && !activeWorkspace.filePath ? activeWorkspace : null

// Ouvre un .bzl dans un nouvel onglet (l'onglet actif est remplacé s'il est vide et jamais enregistré)
const openProject = async (file: OpenedFile) => {
    const already = workspaces.find((ws) => ws.filePath === file.path)
    if (already) {
        activateWorkspace(already)
        return
    }

    let project: ProjectFile
    try {
        project = JSON.parse(new TextDecoder().decode(file.data))
    } catch {
        throw new Error(`${file.name}: not a valid Bezalel project`)
    }
    if (project?.format !== PROJECT_FORMAT || !(Array.isArray(project.layers) || Array.isArray(project.skins))) {
        throw new Error(`${file.name}: not a valid Bezalel project`)
    }
    if ((project.version ?? 1) > PROJECT_VERSION) {
        throw new Error(`${file.name}: made with a newer version of Bezalel`)
    }

    const skin = await skinFromProject(project, file.name)
    // Version 1 : pas de palettes d'onglet
    const palettes = (Array.isArray(project.palettes) ? project.palettes : [])
        .filter((p): p is Palette => typeof p?.name === 'string' && Array.isArray(p.colors))
        .map((p) => ({ name: p.name.slice(0, 40), colors: p.colors.filter((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) }))

    const emptyTab = reusableTab()
    const workspace = createWorkspace({ title: baseName(file.name), skin, palettes, filePath: file.path, dirty: false })
    // Fermé après la création du nouvel onglet, pour ne pas basculer sur l'accueil entre-temps
    if (emptyTab) closeWorkspace(emptyTab)
    rememberRecent(workspace)
}

const isProjectFile = (file: { name: string }) => /\.bzl$/i.test(file.name)

const importSkins = async () => {
    closeMenu()
    if (!window.skinFiles) return

    // Les fichiers vont dans l'onglet actif au moment de l'import, même si on change d'onglet entre-temps
    const workspace = activeWorkspace
    const paths = await bezalelFilePicker.open({
        mode: 'open',
        title: 'Import skin or project',
        confirmLabel: 'Import',
        multiple: true,
        filters: [
            { name: 'Skins and Bezalel projects', extensions: ['png', 'bzl'] },
            { name: 'Minecraft skin', extensions: ['png'] },
            { name: 'Bezalel project', extensions: ['bzl'] }
        ],
        rememberKey: 'import'
    })
    if (!paths?.length) return
    await importPaths(paths, workspace)
}

// Importe des fichiers par leur chemin. Sert à l'import (Ctrl+O) et aux fichiers ouverts depuis le système.
//  - PNG dans un onglet qui a un skin de même taille : nouveau calque au-dessus du calque actif
//  - PNG dans un onglet vide : devient le skin de l'onglet
//  - PNG depuis l'accueil, ou de taille différente : nouvel onglet
//  - projet .bzl : son propre onglet
const importPaths = async (paths: string[], workspace: Workspace = activeWorkspace) => {
    let files: OpenedFile[]
    try {
        files = await window.skinFiles!.read(paths)
    } catch (error) {
        bezalelDialog.alert({ title: 'Could not read the files', message: errorMessage(error) })
        return
    }
    const errors: string[] = []
    const fileError = (file: OpenedFile, error: unknown, fallback: string) => {
        const message = errorMessage(error)
        errors.push(message.startsWith(file.name) ? message : `${file.name}: ${fallback}`)
    }

    for (const file of files.filter((f) => !isProjectFile(f))) {
        try {
            const { width, height, pixels } = await decodePng(file)
            const target = workspaces.includes(workspace) && !workspace.isHome ? workspace : null
            const skin = target?.skin
            if (target && skin && skin.width === width && skin.height === height) {
                insertLayer(skin, createLayer(width, height, { name: baseName(file.name).slice(0, 40), pixels }))
            } else {
                const model = window.BezalelSkinLayout.detectModel(pixels, width, height)
                const newSkin = createSkinDoc({ name: baseName(file.name), width, height, model, layers: [createLayer(width, height, { name: baseName(file.name).slice(0, 40), pixels })] })
                if (target && !target.skin) {
                    target.skin = newSkin
                    markDirty(target)
                    if (target === activeWorkspace) showWorkspaceSkin()
                    else updateTabIcon(target)
                } else {
                    workspace = createWorkspace({ title: baseName(file.name), skin: newSkin })
                }
            }
        } catch (error) {
            fileError(file, error, 'unreadable PNG file')
        }
    }

    // Les projets s'ouvrent chacun dans leur onglet, après les skins
    for (const file of files.filter(isProjectFile)) {
        try {
            await openProject(file)
        } catch (error) {
            fileError(file, error, 'could not be opened')
        }
    }

    if (errors.length) {
        bezalelDialog.alert({
            title: errors.length === 1 ? 'A file could not be imported' : `${errors.length} files could not be imported`,
            message: errors.join('\n')
        })
    }
}

/* =========================================================
   Modifications du skin (outils, calques, historique)
   ========================================================= */

document.addEventListener('skin:edited', ({ detail: { skin } }) => {
    const workspace = workspaces.find((ws) => ws.skin === skin)
    if (!workspace) return
    markDirty(workspace)
    if (workspace === activeWorkspace) {
        renderView2d(skin)
        // Miniatures des calques
        for (const layer of skin.layers) {
            const thumb = layerList.querySelector<HTMLCanvasElement>(`.layer-item[data-layer-id="${layer.id}"] .layer-thumb-canvas`)
            if (thumb) drawLayerThumb(thumb, skin, layer)
        }
    }
    updateTabIcon(workspace)
})

document.addEventListener('layers:changed', ({ detail: { skin } }) => {
    if (skin === currentSkin()) renderLayers()
})

/* =========================================================
   Export du skin en PNG (fusion des calques visibles)
   ========================================================= */

const exportSkin = async () => {
    closeMenu()
    const skin = currentSkin()
    if (!skin) {
        bezalelDialog.alert({ title: 'Nothing to export', message: 'This tab has no skin yet.' })
        return
    }
    if (!window.skinFiles?.export) return
    const filePath = await bezalelFilePicker.open({
        mode: 'save',
        title: 'Export skin as PNG',
        confirmLabel: 'Export',
        filters: [{ name: 'PNG image', extensions: ['png'] }],
        defaultName: `${activeWorkspace.title}.png`,
        rememberKey: 'export'
    })
    if (!filePath) return
    const blob = await new Promise<Blob | null>((resolve) => skin.texture.toBlob(resolve, 'image/png'))
    if (!blob) return
    try {
        await window.skinFiles.export({ filePath, data: new Uint8Array(await blob.arrayBuffer()) })
    } catch (error) {
        bezalelDialog.alert({ title: 'Could not export the skin', message: errorMessage(error) })
    }
}

/* =========================================================
   Aide : raccourcis clavier et "À propos"
   ========================================================= */

const SHORTCUTS = [
    'Ctrl+N  New blank skin   ·   Ctrl+T  New empty tab',
    'Ctrl+O  Import   ·   Ctrl+S  Save   ·   Ctrl+Shift+S  Save as   ·   Ctrl+E  Export PNG',
    'Ctrl+Z  Undo   ·   Ctrl+Y  Redo',
    'Ctrl+X / C / V  Cut, copy, paste as a new layer',
    'Ctrl+D or Esc  Deselect   ·   Delete  Erase the selection',
    '',
    'B  Brush   ·   E  Eraser   ·   G  Fill   ·   Shift+G  Gradient   ·   I  Eyedropper',
    'V  Move (arrow keys: 1 px, Shift: 8 px)',
    'M  Rectangle select   ·   W  Magic wand   ·   Shift+W  Same color',
    'Selections: hold Shift to add, Alt to subtract',
    '[ / ]  Brush size   ·   Shift+X  Mirror drawing',
    '',
    '2D view: wheel to zoom, right-click drag to move',
    '3D view: drag to rotate, right-click drag to move, wheel to zoom, double-click to reset'
].join('\n')

const showShortcuts = () => bezalelDialog.alert({ title: 'Keyboard shortcuts', message: SHORTCUTS })

const showAbout = async () => {
    const info = await window.appInfo?.get().catch(() => null)
    const versions = window.versions
    bezalelDialog.alert({
        title: `About ${info?.name ?? 'Bezalel'}`,
        message: [
            `Version ${info?.version ?? '—'}`,
            'Minecraft skin editor. 2D/3D. Nothing more, nothing less.',
            '',
            versions ? `Electron ${versions.electron()} · Chromium ${versions.chrome()} · Node.js ${versions.node()}` : '',
            'License: PolyForm Noncommercial 1.0.0',
            'github.com/official-afterchange/Bezalel'
        ].filter((line, i, lines) => line || lines[i - 1]).join('\n')
    })
}

/* =========================================================
   Fermeture de la fenêtre : avertit s'il reste des onglets non enregistrés
   ========================================================= */

let closing = false
controls?.onCloseRequested(async () => {
    if (closing) return
    const unsaved = workspaces.filter(hasUnsavedWork)
    if (unsaved.length) {
        closing = true
        const names = unsaved.map((ws) => `• ${ws.title}`).join('\n')
        const ok = await bezalelDialog.confirm({
            title: unsaved.length === 1 ? 'Quit without saving?' : `Quit without saving ${unsaved.length} tabs?`,
            message: `${unsaved.length === 1 ? 'This tab has' : 'These tabs have'} unsaved changes that will be lost:\n${names}`,
            confirmLabel: 'Quit without saving',
            cancelLabel: 'Cancel',
            danger: true
        })
        closing = false
        if (!ok) return
    }
    controls.confirmClose()
})

/* =========================================================
   Actions des menus et raccourcis clavier
   ========================================================= */

const actions: Record<string, () => unknown> = {
    'import-skin': importSkins,
    'new-skin': newBlankSkin,
    'new-tab': () => createWorkspace(),
    'save': () => saveWorkspace(),
    'save-as': () => saveWorkspace({ saveAs: true }),
    'export-png': exportSkin,
    'undo': () => window.bezalelEditor?.undo(),
    'redo': () => window.bezalelEditor?.redo(),
    'cut': () => window.bezalelEditor?.cut(),
    'copy': () => window.bezalelEditor?.copy(),
    'paste': () => window.bezalelEditor?.paste(),
    'delete-selection': () => window.bezalelEditor?.deleteSelection(),
    'deselect': () => window.bezalelEditor?.clearSelection(),
    'toggle-mirror': () => window.bezalelTools?.setMirror(!window.bezalelTools.mirror),
    'shortcuts': showShortcuts,
    'about': showAbout
}

// Une palette propre à l'onglet a changé : l'onglet doit être réenregistré
document.addEventListener('palettes:tab-changed', () => {
    if (!activeWorkspace.isHome) markDirty(activeWorkspace)
})

$$('.submenu-button[data-action], .home-action[data-action]').forEach((button) => {
    button.addEventListener('click', () => {
        closeMenu()
        actions[button.dataset.action ?? '']?.()
    })
})
$('.tab-add').addEventListener('click', () => createWorkspace())

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMenu()
    if (isTyping(event)) return
    if (event.key === 'Delete' && window.bezalelEditor?.hasSelection) {
        // Suppr efface les pixels sélectionnés
        event.preventDefault()
        window.bezalelEditor.deleteSelection()
    }
    if (event.ctrlKey && event.shiftKey && !event.altKey && event.key.toLowerCase() === 's') {
        event.preventDefault()
        saveWorkspace({ saveAs: true })
    }
    if (event.ctrlKey && !event.shiftKey && !event.altKey) {
        const shortcut: Record<string, () => unknown> = {
            s: () => saveWorkspace(), o: importSkins, t: () => createWorkspace(), e: exportSkin, n: newBlankSkin
        }
        const run = shortcut[event.key.toLowerCase()]
        if (run) {
            event.preventDefault()
            run()
        }
    }
})

/* =========================================================
   Démarrage : l'app s'ouvre sur l'accueil
   ========================================================= */

// Lecture de l'onglet actif pour les autres scripts (palettes...)
window.bezalelApp = {
    get activeWorkspace () { return activeWorkspace }
}

activateWorkspace(createHome())

// Double-clic sur un .bzl (ou un .png) dans l'explorateur : ouvert dans l'app
window.appEvents?.onOpenFiles((paths) => importPaths(paths))
