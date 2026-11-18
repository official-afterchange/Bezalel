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
   Skins importés : liste + vue 2D
   ========================================================= */

const skinList = document.querySelector('.skin-list')
const skinListEmpty = document.querySelector('.skin-list-empty')
const skinItemTemplate = document.querySelector('#skin-item-template')
const view2dCanvas = document.querySelector('.view-2d .skin-canvas')
const view2dCtx = view2dCanvas.getContext('2d')

// Chaque skin garde sa texture dans son propre canvas (base pour l'édition future)
const skins = []
let selectedSkinId = null
let nextSkinId = 1

// Formats acceptés : 64x64, ancien 64x32, et leurs versions HD (128x128, 256x128, ...)
const isValidSkinSize = (width, height) =>
    width >= 64 && width % 64 === 0 && (height === width || height === width / 2)

const renderView2d = () => {
    const skin = skins.find((s) => s.id === selectedSkinId)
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

const selectSkin = (id) => {
    selectedSkinId = id
    skinList.querySelectorAll('.skin-item').forEach((item) => {
        item.classList.toggle('active', Number(item.dataset.skinId) === id)
    })
    renderView2d()
    // Prévient les autres vues (vue 3D) du skin à afficher
    const skin = skins.find((s) => s.id === id) ?? null
    document.dispatchEvent(new CustomEvent('skin:selected', { detail: skin }))
}

// Miniature : face avant de la tête (8x8) + couche du chapeau par-dessus
const drawThumbnail = (canvas, skin) => {
    const ctx = canvas.getContext('2d')
    const scale = skin.width / 64
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(skin.texture, 8 * scale, 8 * scale, 8 * scale, 8 * scale, 0, 0, 8, 8)
    ctx.drawImage(skin.texture, 40 * scale, 8 * scale, 8 * scale, 8 * scale, 0, 0, 8, 8)
}

const addSkinToList = (skin) => {
    const item = skinItemTemplate.content.firstElementChild.cloneNode(true)
    item.dataset.skinId = skin.id
    item.querySelector('.skin-name').textContent = skin.name
    item.querySelector('.skin-dimensions').textContent = `${skin.width}x${skin.height}`
    drawThumbnail(item.querySelector('.skin-thumb-canvas'), skin)
    item.querySelector('.skin-row-btn').addEventListener('click', () => selectSkin(skin.id))
    skinList.append(item)
    skinListEmpty.hidden = true
}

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
    texture.getContext('2d').drawImage(bitmap, 0, 0)
    bitmap.close()

    return { id: nextSkinId++, name, width: texture.width, height: texture.height, texture }
}

const importSkins = async () => {
    closeMenu()
    if (!window.skinFiles) return

    const files = await window.skinFiles.import()
    const errors = []
    let lastImported = null

    for (const file of files) {
        try {
            const skin = await loadSkin(file)
            skins.push(skin)
            addSkinToList(skin)
            lastImported = skin
        } catch (error) {
            errors.push(error.message.startsWith(file.name) ? error.message : `${file.name}: unreadable PNG file`)
        }
    }

    if (lastImported) selectSkin(lastImported.id)
    if (errors.length) alert(`Some files could not be imported:\n\n${errors.join('\n')}`)
}

/* =========================================================
   Actions des menus et raccourcis clavier
   ========================================================= */

const actions = {
    'import-skin': importSkins
}

document.querySelectorAll('.submenu-button[data-action]').forEach((button) => {
    button.addEventListener('click', () => actions[button.dataset.action]?.())
})

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMenu()
    if (event.ctrlKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'o') {
        event.preventDefault()
        importSkins()
    }
})
