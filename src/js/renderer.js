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
    const icon = workspace.tabElement.querySelector('.tab-icon')
    const skin = getSelectedSkin(workspace)
    drawHead(icon, skin)
    icon.classList.toggle('is-empty', !skin)
}

const createWorkspace = () => {
    const id = nextWorkspaceId++
    const tabElement = tabItemTemplate.content.firstElementChild.cloneNode(true)
    const workspace = {
        id,
        title: id === 1 ? 'Minecraft Skin' : `Minecraft Skin ${id}`,
        skins: [],
        selectedSkinId: null,
        tabElement
    }

    tabElement.dataset.workspaceId = id
    tabElement.querySelector('.tab-title').textContent = workspace.title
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
    renderSkinList()
    showSelectedSkin()
}

const closeWorkspace = (workspace) => {
    const index = workspaces.indexOf(workspace)
    if (index === -1) return

    workspaces.splice(index, 1)
    workspace.tabElement.remove()

    // Il reste toujours au moins un onglet
    if (workspaces.length === 0) {
        createWorkspace()
    } else if (workspace === activeWorkspace) {
        activateWorkspace(workspaces[index] ?? workspaces[index - 1])
    }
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

const importSkins = async () => {
    closeMenu()
    if (!window.skinFiles) return

    // Les skins vont dans l'onglet actif au moment de l'import, même si on change d'onglet entre-temps
    const workspace = activeWorkspace
    const files = await window.skinFiles.import()
    const errors = []
    let lastImported = null

    for (const file of files) {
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
        if (workspace === activeWorkspace) {
            renderSkinList()
            showSelectedSkin()
        } else {
            updateTabIcon(workspace)
        }
    }
    if (errors.length) alert(`Some files could not be imported:\n\n${errors.join('\n')}`)
}

/* =========================================================
   Actions des menus et raccourcis clavier
   ========================================================= */

const actions = {
    'import-skin': importSkins,
    'new-tab': createWorkspace
}

document.querySelectorAll('.submenu-button[data-action]').forEach((button) => {
    button.addEventListener('click', () => actions[button.dataset.action]?.())
})
document.querySelector('.tab-add').addEventListener('click', createWorkspace)

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMenu()
    if (event.key === 'Delete' && lastClickedSkinId !== null && !event.target.closest('input, textarea, [contenteditable]')) {
        event.preventDefault()
        removeSkin(lastClickedSkinId)
        // Pas de suppression en chaîne : il faut recliquer sur un skin
        lastClickedSkinId = null
    }
    if (event.ctrlKey && !event.shiftKey && !event.altKey) {
        const key = event.key.toLowerCase()
        if (key === 'o') {
            event.preventDefault()
            importSkins()
        } else if (key === 't') {
            event.preventDefault()
            createWorkspace()
        }
    }
})

/* =========================================================
   Démarrage : un premier onglet vide
   ========================================================= */

createWorkspace()
