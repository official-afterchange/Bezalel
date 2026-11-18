// La CSP bloque les attributs style="" inline : on applique les couleurs via le DOM.
document.querySelectorAll('[data-color]').forEach((el) => {
    el.style.backgroundColor = el.dataset.color
})

/* =========================================================
   Boutons de la fenêtre sans cadre
   ========================================================= */

const controls = window.windowControls
if (controls) {
    const maximizeBtn = document.querySelector('.window-control-btn.maximize')

    document.querySelector('.window-control-btn.minimize').addEventListener('click', controls.minimize)
    maximizeBtn.addEventListener('click', controls.toggleMaximize)
    document.querySelector('.window-control-btn.close').addEventListener('click', controls.close)

    controls.onMaximizedChange((isMaximized) => {
        document.body.classList.toggle('is-maximized', isMaximized)
        maximizeBtn.setAttribute('aria-label', isMaximized ? 'Restaurer' : 'Agrandir')
    })
}

/* =========================================================
   Menus déroulants (File, ...)
   ========================================================= */

let openMenuButton = null

const closeMenu = () => {
    if (!openMenuButton) return
    openMenuButton.setAttribute('aria-expanded', 'false')
    openMenuButton.nextElementSibling.hidden = true
    openMenuButton = null
}

const openMenu = (button) => {
    closeMenu()
    button.setAttribute('aria-expanded', 'true')
    button.nextElementSibling.hidden = false
    openMenuButton = button
}

document.querySelectorAll('.menu-button[aria-haspopup]').forEach((button) => {
    button.addEventListener('click', (event) => {
        event.stopPropagation()
        openMenuButton === button ? closeMenu() : openMenu(button)
    })
    // Survol d'un autre menu pendant qu'un menu est ouvert = bascule dessus
    button.addEventListener('mouseenter', () => {
        if (openMenuButton && openMenuButton !== button) openMenu(button)
    })
})

document.addEventListener('click', (event) => {
    if (!event.target.closest('.submenu')) closeMenu()
})
// Un clic de dessin sur les vues ferme aussi un menu ouvert (le pointerdown peut capturer le clic)
document.addEventListener('pointerdown', (event) => {
    if (openMenuButton && !event.target.closest('.submenu, [aria-haspopup]')) closeMenu()
}, true)

/* =========================================================
   Éléments de l'interface
   ========================================================= */

const tabsList = document.querySelector('.tabs-list')
const tabItemTemplate = document.querySelector('#tab-item-template')
const skinList = document.querySelector('.skin-list')
const skinListEmpty = document.querySelector('.skin-list-empty')
const skinItemTemplate = document.querySelector('#skin-item-template')
const view2dCanvas = document.querySelector('.view-2d .skin-canvas')
const view2dCtx = view2dCanvas.getContext('2d')

/* =========================================================
   Onglets : chaque onglet est un espace de travail indépendant
   avec sa propre liste de skins et son skin sélectionné
   ========================================================= */

const workspaces = []
let activeWorkspace = null
let nextWorkspaceId = 1
let nextSkinId = 1

const getSelectedSkin = (workspace) =>
    workspace?.skins.find((s) => s.id === workspace.selectedSkinId) ?? null

// Face avant de la tête (8x8) + couche du chapeau par-dessus, dans un canvas 8x8
const drawHead = (canvas, skin) => {
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (!skin) return
    const scale = skin.width / 64
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(skin.texture, 8 * scale, 8 * scale, 8 * scale, 8 * scale, 0, 0, 8, 8)
    ctx.drawImage(skin.texture, 40 * scale, 8 * scale, 8 * scale, 8 * scale, 0, 0, 8, 8)
}

// L'icône de l'onglet montre la tête du skin sélectionné dans cet onglet
const updateTabIcon = (workspace) => {
    if (workspace.isHome) return
    const icon = workspace.tabElement.querySelector('.tab-icon')
    const skin = getSelectedSkin(workspace)
    drawHead(icon, skin)
    icon.classList.toggle('is-empty', !skin)
}

const documentTitle = document.querySelector('.document-title')
const documentSaveDot = document.querySelector('.document-title-container .save-status-dot')

// Rond "non enregistré" sur l'onglet + titre et rond dans la barre de titre pour l'onglet actif
const updateTabState = (workspace) => {
    const { tabElement } = workspace
    tabElement.classList.toggle('is-dirty', workspace.dirty)
    tabElement.querySelector('.tab-title').textContent = workspace.title
    if (!workspace.isHome) {
        tabElement.querySelector('.tab-button').title = workspace.filePath ?? `${workspace.title} (not saved)`
        tabElement.querySelector('.tab-dirty-dot').title = workspace.dirty ? 'Unsaved changes' : ''
    }

    if (workspace === activeWorkspace) {
        documentTitle.textContent = workspace.isHome ? 'Bezalel' : workspace.title
        documentSaveDot.hidden = !workspace.dirty
        document.title = workspace.isHome ? 'Bezalel' : `${workspace.dirty ? '• ' : ''}${workspace.title} — Bezalel`
    }
}

const markDirty = (workspace) => {
    workspace.revision++
    workspace.dirty = true
    updateTabState(workspace)
}

// options : { title, skins, selectedSkinId, palettes, filePath, dirty } (onglet vide par défaut)
const createWorkspace = (options = {}) => {
    const id = nextWorkspaceId++
    const tabElement = tabItemTemplate.content.firstElementChild.cloneNode(true)
    const workspace = {
        id,
        title: options.title ?? (id === 1 ? 'Minecraft Skin' : `Minecraft Skin ${id}`),
        skins: options.skins ?? [],
        selectedSkinId: options.selectedSkinId ?? null,
        // Palettes propres à cet onglet (enregistrées dans son .bzl)
        palettes: options.palettes ?? [],
        filePath: options.filePath ?? null,
        // Un nouvel onglet n'est pas encore enregistré
        dirty: options.dirty ?? true,
        // Compteur de modifications : sert à savoir si l'onglet a changé pendant un enregistrement
        revision: 0,
        tabElement
    }

    tabElement.dataset.workspaceId = id
    tabElement.querySelector('.tab-button').addEventListener('click', () => activateWorkspace(workspace))
    tabElement.querySelector('.tab-close').addEventListener('click', () => closeWorkspace(workspace))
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

const activateWorkspace = (workspace) => {
    activeWorkspace = workspace
    workspaces.forEach((ws) => {
        const isActive = ws === workspace
        ws.tabElement.classList.toggle('active', isActive)
        ws.tabElement.querySelector('.tab-button').setAttribute('aria-selected', String(isActive))
    })
    document.body.classList.toggle('is-home', Boolean(workspace.isHome))
    homeView.hidden = !workspace.isHome
    updateTabState(workspace)
    renderSkinList()
    showSelectedSkin()
    if (workspace.isHome) renderHome()
    // Prévient les palettes (et autres) que l'onglet affiché a changé
    document.dispatchEvent(new CustomEvent('workspace:activated', { detail: workspace }))
}

const closeWorkspace = async (workspace) => {
    if (!workspaces.includes(workspace) || workspace.isHome) return // l'accueil ne se ferme pas
    // Évite de perdre des skins non enregistrés par un clic malheureux
    if (workspace.dirty && workspace.skins.length > 0) {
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

const homeView = document.querySelector('.home-view')
const recentList = document.querySelector('.recent-list')
const recentEmpty = document.querySelector('.recent-empty')
const recentItemTemplate = document.querySelector('#recent-item-template')

const createHome = () => {
    const tabElement = tabItemTemplate.content.firstElementChild.cloneNode(true)
    const home = {
        id: 0, isHome: true, title: 'Home', skins: [], selectedSkinId: null,
        palettes: [], filePath: null, dirty: false, revision: 0, tabElement
    }
    tabElement.classList.add('tab-home')
    tabElement.dataset.workspaceId = 0
    // Pas de croix ni de rond "non enregistré" ; icône maison
    tabElement.querySelector('.tab-close').remove()
    tabElement.querySelector('.tab-dirty-dot').remove()
    const icon = document.createElement('span')
    icon.className = 'tab-home-icon'
    icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 11.5h3V21h5.5v-6h3v6H19v-9.5h3L12 3z"/></svg>'
    tabElement.querySelector('.tab-icon').replaceWith(icon)
    tabElement.querySelector('.tab-button').title = 'Home'
    tabElement.querySelector('.tab-button').addEventListener('click', () => activateWorkspace(home))

    workspaces.unshift(home)
    tabsList.prepend(tabElement)
    return home
}

// Dessine la miniature (tête 8x8 en PNG base64) d'un projet récent
const drawRecentThumb = async (canvas, base64) => {
    if (!base64) return
    try {
        const bitmap = await createImageBitmap(new Blob([base64ToBytes(base64)], { type: 'image/png' }))
        const ctx = canvas.getContext('2d')
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(bitmap, 0, 0, 8, 8)
        bitmap.close()
    } catch {}
}

const formatDate = (iso) => {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return ''
    const today = new Date()
    const sameDay = date.toDateString() === today.toDateString()
    return sameDay
        ? `Today, ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        : date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })
}

let homeRenderId = 0
async function renderHome () {
    if (!window.recentProjects) return
    const renderId = ++homeRenderId
    const recents = await window.recentProjects.list()
    if (renderId !== homeRenderId) return // un rendu plus récent a été lancé entre-temps

    recentList.replaceChildren(...recents.map((recent) => {
        const item = recentItemTemplate.content.firstElementChild.cloneNode(true)
        item.classList.toggle('is-missing', !recent.exists)
        item.querySelector('.recent-name').textContent = recent.name
        item.querySelector('.recent-path').textContent = recent.exists ? recent.filePath : `File not found — ${recent.filePath}`
        item.querySelector('.recent-date').textContent = formatDate(recent.lastOpened)
        item.querySelector('.recent-open').title = recent.filePath
        drawRecentThumb(item.querySelector('.recent-thumb'), recent.thumbnail)
        item.querySelector('.recent-open').addEventListener('click', () => openRecent(recent))
        item.querySelector('.recent-remove').addEventListener('click', async () => {
            await window.recentProjects.remove(recent.filePath)
            renderHome()
        })
        return item
    }))
    recentEmpty.hidden = recents.length > 0
}

const openRecent = async (recent) => {
    if (!recent.exists) {
        bezalelDialog.alert({ title: 'Project not found', message: `"${recent.name}" can't be found anymore:\n${recent.filePath}` })
        return
    }
    try {
        await openProject(await window.recentProjects.open(recent.filePath))
    } catch (error) {
        bezalelDialog.alert({ title: 'Could not open the project', message: `"${recent.name}" could not be opened.\n\n${error.message}` })
    }
}

// Miniature d'un onglet pour la liste des récents : tête du skin sélectionné, PNG 8x8 en base64
const workspaceThumbnail = async (workspace) => {
    const skin = getSelectedSkin(workspace) ?? workspace.skins[0]
    if (!skin) return null
    const canvas = document.createElement('canvas')
    canvas.width = 8
    canvas.height = 8
    drawHead(canvas, skin)
    return canvasToBase64(canvas)
}

const rememberRecent = async (workspace) => {
    if (!window.recentProjects || !workspace.filePath) return
    await window.recentProjects.add({
        filePath: workspace.filePath,
        name: workspace.title,
        thumbnail: await workspaceThumbnail(workspace)
    })
    if (activeWorkspace?.isHome) renderHome()
}

/* =========================================================
   Liste des skins + vue 2D (pour l'onglet actif)
   ========================================================= */

// Formats acceptés : 64x64, ancien 64x32, et leurs versions HD (128x128, 256x128, ...)
const isValidSkinSize = (width, height) =>
    width >= 64 && width % 64 === 0 && (height === width || height === width / 2)

const renderView2d = (skin) => {
    if (!skin) {
        view2dCanvas.width = 64
        view2dCanvas.height = 64
        view2dCanvas.classList.remove('has-skin')
        return
    }
    view2dCanvas.width = skin.width
    view2dCanvas.height = skin.height
    view2dCtx.imageSmoothingEnabled = false
    view2dCtx.drawImage(skin.texture, 0, 0)
    view2dCanvas.classList.add('has-skin')
}

// Met à jour la ligne active, la vue 2D, la vue 3D et l'icône de l'onglet actif
const showSelectedSkin = () => {
    const skin = getSelectedSkin(activeWorkspace)
    skinList.querySelectorAll('.skin-item').forEach((item) => {
        item.classList.toggle('active', Number(item.dataset.skinId) === skin?.id)
    })
    renderView2d(skin)
    updateTabIcon(activeWorkspace)
    // Prévient les autres vues (vue 3D) du skin à afficher
    document.dispatchEvent(new CustomEvent('skin:selected', { detail: skin }))
}

const selectSkin = (id) => {
    activeWorkspace.selectedSkinId = id
    showSelectedSkin()
}

const createSkinItem = (skin) => {
    const item = skinItemTemplate.content.firstElementChild.cloneNode(true)
    item.dataset.skinId = skin.id
    item.querySelector('.skin-name').textContent = skin.name
    item.querySelector('.skin-dimensions').textContent = `${skin.width}x${skin.height}`
    drawHead(item.querySelector('.skin-thumb-canvas'), skin)
    item.querySelector('.skin-row-btn').addEventListener('click', () => selectSkin(skin.id))
    return item
}

const renderSkinList = () => {
    skinList.replaceChildren(...activeWorkspace.skins.map(createSkinItem))
    skinListEmpty.hidden = activeWorkspace.skins.length > 0
}

// Retire un skin de l'onglet actif ; si c'était le skin affiché, sélectionne son voisin
const removeSkin = (id) => {
    const { skins } = activeWorkspace
    const index = skins.findIndex((s) => s.id === id)
    if (index === -1) return

    skins.splice(index, 1)
    skinList.querySelector(`.skin-item[data-skin-id="${id}"]`)?.remove()
    skinListEmpty.hidden = skins.length > 0
    markDirty(activeWorkspace)

    if (activeWorkspace.selectedSkinId === id) {
        const neighbour = skins[index] ?? skins[index - 1] ?? null
        selectSkin(neighbour ? neighbour.id : null)
    }
}

// Mémorise si le dernier clic a eu lieu sur un skin de la liste (cible de la touche Suppr)
let lastClickedSkinId = null
document.addEventListener('pointerdown', (event) => {
    const item = event.target.closest('.skin-item')
    lastClickedSkinId = item ? Number(item.dataset.skinId) : null
}, true)

// Décode un PNG sans passer par une URL (la CSP bloque data: et blob: pour les images)
const loadSkin = async ({ name, data }) => {
    const bitmap = await createImageBitmap(new Blob([data], { type: 'image/png' }))
    const { width, height } = bitmap
    if (!isValidSkinSize(width, height)) {
        bitmap.close()
        throw new Error(`${name}: ${width}x${height} is not a Minecraft skin size (64x64 or 64x32)`)
    }

    const texture = document.createElement('canvas')
    texture.width = bitmap.width
    texture.height = bitmap.height
    // willReadFrequently : la texture sera lue pixel par pixel (vue 3D, futurs outils)
    texture.getContext('2d', { willReadFrequently: true }).drawImage(bitmap, 0, 0)
    bitmap.close()

    return { id: nextSkinId++, name, width: texture.width, height: texture.height, texture }
}

/* =========================================================
   Projets Bezalel (.bzl) : un onglet complet enregistré en JSON
   { format, version, title, selectedSkin, skins: [{ name, width, height, png (base64) }] }
   ========================================================= */

const PROJECT_FORMAT = 'bezalel'
// v2 : ajoute les palettes propres à l'onglet (les fichiers v1 s'ouvrent toujours)
const PROJECT_VERSION = 2

const canvasToBase64 = async (canvas) => {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    }
    return btoa(binary)
}

const base64ToBytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))

const serializeWorkspace = async (workspace) => JSON.stringify({
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    title: workspace.title,
    selectedSkin: workspace.skins.findIndex((s) => s.id === workspace.selectedSkinId),
    // Palettes propres à l'onglet (les palettes globales sont dans les données de l'app)
    palettes: workspace.palettes.map((p) => ({ name: p.name, colors: [...p.colors] })),
    skins: await Promise.all(workspace.skins.map(async (skin) => ({
        name: skin.name,
        width: skin.width,
        height: skin.height,
        png: await canvasToBase64(skin.texture)
    })))
}, null, 2)

// Dossier d'un chemin (C:\Skins\a.bzl → C:\Skins ; C:\a.bzl → C:\)
const dirnameOf = (filePath) => {
    const dir = filePath.replace(/[\\/][^\\/]*$/, '')
    return /^[a-z]:$/i.test(dir) ? `${dir}\\` : (dir || '/')
}

const cleanIpcError = (error) => String(error?.message ?? error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

// Ctrl+S : réécrit le fichier de l'onglet ; sélecteur de fichiers la 1re fois ou pour "Enregistrer sous"
const saveWorkspace = async ({ saveAs = false } = {}) => {
    closeMenu()
    if (!window.projectFiles) return
    const workspace = activeWorkspace
    if (workspace.isHome) return // rien à enregistrer sur l'accueil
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
        if (!filePath) return
    }

    let result
    try {
        result = await window.projectFiles.save({ filePath, content: await serializeWorkspace(workspace) })
    } catch (error) {
        bezalelDialog.alert({ title: 'Could not save the tab', message: cleanIpcError(error) })
        return
    }
    if (!workspaces.includes(workspace)) return

    workspace.filePath = result.filePath
    workspace.title = result.name
    // Si l'onglet a été modifié pendant l'écriture, le fichier n'est déjà plus à jour
    workspace.dirty = workspace.revision !== savedRevision
    updateTabState(workspace)
    rememberRecent(workspace)
}

// Ouvre un .bzl dans un nouvel onglet (ou réutilise l'onglet actif s'il est vide et jamais enregistré)
const openProject = async (file) => {
    const already = workspaces.find((ws) => ws.filePath === file.path)
    if (already) {
        activateWorkspace(already)
        return
    }

    let project
    try {
        project = JSON.parse(new TextDecoder().decode(file.data))
    } catch {
        throw new Error(`${file.name}: not a valid Bezalel project`)
    }
    if (project?.format !== PROJECT_FORMAT || !Array.isArray(project.skins)) {
        throw new Error(`${file.name}: not a valid Bezalel project`)
    }
    if (project.version > PROJECT_VERSION) {
        throw new Error(`${file.name}: made with a newer version of Bezalel`)
    }

    const skins = []
    for (const entry of project.skins) {
        skins.push(await loadSkin({ name: entry.name, data: base64ToBytes(entry.png) }))
    }
    // Version 1 : pas de palettes d'onglet
    const palettes = (Array.isArray(project.palettes) ? project.palettes : [])
        .filter((p) => typeof p?.name === 'string' && Array.isArray(p.colors))
        .map((p) => ({ name: p.name.slice(0, 40), colors: p.colors.filter((c) => /^#[0-9a-f]{6}$/i.test(c)) }))

    const emptyTab = activeWorkspace && !activeWorkspace.isHome &&
        activeWorkspace.skins.length === 0 && !activeWorkspace.filePath
        ? activeWorkspace
        : null

    const workspace = createWorkspace({
        title: file.name.replace(/\.bzl$/i, ''),
        skins,
        selectedSkinId: skins[project.selectedSkin]?.id ?? skins[0]?.id ?? null,
        palettes,
        filePath: file.path,
        dirty: false
    })
    // Fermé après la création du nouvel onglet, pour ne pas basculer sur l'accueil entre-temps
    if (emptyTab) closeWorkspace(emptyTab)
    rememberRecent(workspace)
}

const isProjectFile = (file) => /\.bzl$/i.test(file.name)

const importSkins = async () => {
    closeMenu()
    if (!window.skinFiles) return

    // Les skins vont dans l'onglet actif au moment de l'import, même si on change d'onglet entre-temps
    let workspace = activeWorkspace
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

// Importe des fichiers par leur chemin : skins dans l'onglet donné, projets .bzl dans leur propre onglet.
// Sert à l'import (Ctrl+O) et aux fichiers ouverts depuis le système (double-clic).
const importPaths = async (paths, workspace = activeWorkspace) => {
    let files
    try {
        files = await window.skinFiles.read(paths)
    } catch (error) {
        bezalelDialog.alert({ title: 'Could not read the files', message: cleanIpcError(error) })
        return
    }
    const errors = []
    let lastImported = null

    const skinFiles = files.filter((f) => !isProjectFile(f))
    // Depuis l'accueil, les skins importés vont dans un nouvel onglet
    if (workspace.isHome && skinFiles.length) workspace = createWorkspace()

    for (const file of skinFiles) {
        try {
            const skin = await loadSkin(file)
            workspace.skins.push(skin)
            lastImported = skin
        } catch (error) {
            errors.push(error.message.startsWith(file.name) ? error.message : `${file.name}: unreadable PNG file`)
        }
    }

    if (lastImported && workspaces.includes(workspace)) {
        workspace.selectedSkinId = lastImported.id
        markDirty(workspace)
        if (workspace === activeWorkspace) {
            renderSkinList()
            showSelectedSkin()
        } else {
            updateTabIcon(workspace)
        }
    }

    // Les projets s'ouvrent chacun dans leur onglet, après les skins
    for (const file of files.filter(isProjectFile)) {
        try {
            await openProject(file)
        } catch (error) {
            errors.push(error.message.startsWith(file.name) ? error.message : `${file.name}: could not be opened`)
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
   Actions des menus et raccourcis clavier
   ========================================================= */

/* =========================================================
   Modifications de texture (pinceau, gomme, remplissage...)
   ========================================================= */

document.addEventListener('skin:edited', ({ detail: { skin } }) => {
    const workspace = workspaces.find((ws) => ws.skins.includes(skin))
    if (!workspace) return
    markDirty(workspace)
    if (workspace === activeWorkspace) {
        if (workspace.selectedSkinId === skin.id) renderView2d(skin)
        const thumb = skinList.querySelector(`.skin-item[data-skin-id="${skin.id}"] .skin-thumb-canvas`)
        if (thumb) drawHead(thumb, skin)
    }
    updateTabIcon(workspace)
})

/* =========================================================
   Export du skin sélectionné en PNG
   ========================================================= */

const exportSkin = async () => {
    closeMenu()
    const skin = getSelectedSkin(activeWorkspace)
    if (!skin) {
        bezalelDialog.alert({ title: 'Nothing to export', message: 'Select a skin in the list first.' })
        return
    }
    if (!window.skinFiles?.export) return
    const filePath = await bezalelFilePicker.open({
        mode: 'save',
        title: 'Export skin as PNG',
        confirmLabel: 'Export',
        filters: [{ name: 'PNG image', extensions: ['png'] }],
        defaultName: /\.png$/i.test(skin.name) ? skin.name : `${skin.name}.png`,
        rememberKey: 'export'
    })
    if (!filePath) return
    const blob = await new Promise((resolve) => skin.texture.toBlob(resolve, 'image/png'))
    try {
        await window.skinFiles.export({ filePath, data: new Uint8Array(await blob.arrayBuffer()) })
    } catch (error) {
        bezalelDialog.alert({ title: 'Could not export the skin', message: cleanIpcError(error) })
    }
}

const actions = {
    'import-skin': importSkins,
    'new-tab': () => createWorkspace(),
    'save': () => saveWorkspace(),
    'save-as': () => saveWorkspace({ saveAs: true }),
    'export-png': exportSkin,
    'undo': () => window.bezalelEditor?.undo(),
    'redo': () => window.bezalelEditor?.redo(),
    'delete-selection': () => window.bezalelEditor?.deleteSelection(),
    'deselect': () => window.bezalelEditor?.clearSelection()
}

// Une palette propre à l'onglet a changé : l'onglet doit être réenregistré
document.addEventListener('palettes:tab-changed', () => {
    if (!activeWorkspace.isHome) markDirty(activeWorkspace)
})

document.querySelectorAll('.submenu-button[data-action], .home-action[data-action]').forEach((button) => {
    button.addEventListener('click', () => {
        closeMenu()
        actions[button.dataset.action]?.()
    })
})
document.querySelector('.tab-add').addEventListener('click', () => createWorkspace())

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMenu()
    if (event.key === 'Delete' && !event.target.closest('input, textarea, [contenteditable]')) {
        if (lastClickedSkinId !== null) {
            event.preventDefault()
            removeSkin(lastClickedSkinId)
            // Pas de suppression en chaîne : il faut recliquer sur un skin
            lastClickedSkinId = null
        } else if (window.bezalelEditor?.hasSelection) {
            // Sinon, Suppr efface les pixels sélectionnés
            event.preventDefault()
            window.bezalelEditor.deleteSelection()
        }
    }
    if (event.ctrlKey && event.shiftKey && !event.altKey && event.key.toLowerCase() === 's') {
        event.preventDefault()
        saveWorkspace({ saveAs: true })
    }
    if (event.ctrlKey && !event.shiftKey && !event.altKey) {
        const key = event.key.toLowerCase()
        if (key === 's') {
            event.preventDefault()
            saveWorkspace()
        } else if (key === 'o') {
            event.preventDefault()
            importSkins()
        } else if (key === 't') {
            event.preventDefault()
            createWorkspace()
        } else if (key === 'e') {
            event.preventDefault()
            exportSkin()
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
