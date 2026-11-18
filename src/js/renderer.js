// La CSP bloque les attributs style="" inline : on applique les couleurs via le DOM.
document.querySelectorAll('[data-color]').forEach((el) => {
    el.style.backgroundColor = el.dataset.color
})

// Boutons de la fenêtre sans cadre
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

const func = async () => {
    if (!window.versions) return
    const response = await window.versions.ping()
    console.log(response)
}

func()
