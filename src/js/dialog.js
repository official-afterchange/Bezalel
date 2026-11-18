// Boîtes de dialogue de l'app, à la place de alert() / confirm() natifs (même style que l'interface).
//   await bezalelDialog.alert({ title, message })
//   const ok = await bezalelDialog.confirm({ title, message, confirmLabel, cancelLabel, danger })
// Une seule boîte à la fois : les suivantes attendent leur tour.
;(() => {
    const dialog = document.querySelector('.app-dialog')
    const titleEl = dialog.querySelector('.app-dialog-title')
    const messageEl = dialog.querySelector('.app-dialog-message')
    const cancelButton = dialog.querySelector('.app-dialog-button[value="cancel"]')
    const confirmButton = dialog.querySelector('.app-dialog-button[value="confirm"]')

    let queue = Promise.resolve()

    const open = ({ title, message, confirmLabel = 'OK', cancelLabel = 'Cancel', danger = false, withCancel }) =>
        new Promise((resolve) => {
            titleEl.textContent = title ?? ''
            titleEl.hidden = !title
            messageEl.textContent = message ?? ''
            confirmButton.textContent = confirmLabel
            confirmButton.classList.toggle('is-danger', danger)
            cancelButton.textContent = cancelLabel
            cancelButton.hidden = !withCancel
            dialog.returnValue = ''

            dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true })
            dialog.showModal()
            // Action destructive : le focus va sur "Annuler" pour éviter une validation par erreur
            ;(danger && withCancel ? cancelButton : confirmButton).focus()
        })

    // Enchaîne les boîtes : chacune s'ouvre quand la précédente est fermée
    const enqueue = (options) => {
        const result = queue.then(() => open(options))
        queue = result.catch(() => {})
        return result
    }

    // Clic sur le fond assombri = annuler
    dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close('cancel')
    })

    // Les raccourcis de l'app (Suppr, Ctrl+S, outils...) ne doivent pas réagir pendant qu'une boîte est ouverte
    dialog.addEventListener('keydown', (event) => event.stopPropagation())

    window.bezalelDialog = {
        alert: (options) => enqueue({ ...options, withCancel: false }).then(() => {}),
        confirm: (options) => enqueue({ ...options, withCancel: true }),
        get isOpen () { return dialog.open }
    }
})()
