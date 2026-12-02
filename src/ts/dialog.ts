// Boîtes de dialogue de l'app, à la place de alert() / confirm() natifs (même style que l'interface).
//   await bezalelDialog.alert({ title, message })
//   const ok = await bezalelDialog.confirm({ title, message, confirmLabel, cancelLabel, danger })
//   const text = await bezalelDialog.prompt({ title, message, value, placeholder, confirmLabel }) // null si annulé
// Une seule boîte à la fois : les suivantes attendent leur tour.
;(() => {
    const dialog = $<HTMLDialogElement>('.app-dialog')
    const titleEl = $('.app-dialog-title', dialog)
    const messageEl = $('.app-dialog-message', dialog)
    const input = $<HTMLInputElement>('.app-dialog-input', dialog)
    const cancelButton = $<HTMLButtonElement>('.app-dialog-button[value="cancel"]', dialog)
    const confirmButton = $<HTMLButtonElement>('.app-dialog-button[value="confirm"]', dialog)

    interface OpenOptions extends DialogOptions { withCancel: boolean; withInput?: boolean }

    let queue: Promise<unknown> = Promise.resolve()

    const open = ({
        title, message, confirmLabel = 'OK', cancelLabel = 'Cancel', danger = false,
        withCancel, withInput = false, value = '', placeholder = ''
    }: OpenOptions) =>
        new Promise<boolean | string | null>((resolve) => {
            titleEl.textContent = title ?? ''
            titleEl.hidden = !title
            messageEl.textContent = message ?? ''
            messageEl.hidden = !message
            input.hidden = !withInput
            input.value = value
            input.placeholder = placeholder
            confirmButton.textContent = confirmLabel
            confirmButton.classList.toggle('is-danger', danger)
            cancelButton.textContent = cancelLabel
            cancelButton.hidden = !withCancel
            dialog.returnValue = ''

            dialog.addEventListener('close', () => {
                const confirmed = dialog.returnValue === 'confirm'
                resolve(withInput ? (confirmed ? input.value : null) : confirmed)
            }, { once: true })
            dialog.showModal()
            if (withInput) {
                input.focus()
                input.select()
            } else {
                // Action destructive : le focus va sur "Annuler" pour éviter une validation par erreur
                ;(danger && withCancel ? cancelButton : confirmButton).focus()
            }
        })

    // Entrée dans le champ = valider (sinon le formulaire utiliserait le 1er bouton, "Annuler")
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault()
            dialog.close('confirm')
        }
    })

    // Enchaîne les boîtes : chacune s'ouvre quand la précédente est fermée
    const enqueue = (options: OpenOptions) => {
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
        confirm: (options) => enqueue({ ...options, withCancel: true }) as Promise<boolean>,
        prompt: (options) => enqueue({ ...options, withCancel: true, withInput: true }) as Promise<string | null>,
        get isOpen () { return dialog.open }
    }
})()
