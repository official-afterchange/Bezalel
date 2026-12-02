// Sélecteur de fichiers de l'app (même style que l'interface), à la place de l'explorateur natif.
//   const paths = await bezalelFilePicker.open({ mode: 'open', title, filters, multiple })  // tableau ou null
//   const path  = await bezalelFilePicker.open({ mode: 'save', title, filters, defaultName }) // chemin ou null
// filters : [{ name: 'PNG image', extensions: ['png'] }, ...]
// Le bouton "System explorer…" ouvre l'explorateur du système pour les cas particuliers.
;(() => {
    const dialog = $<HTMLDialogElement>('.file-picker')
    const titleEl = $('.file-picker-title', dialog)
    const breadcrumb = $('.file-picker-breadcrumb', dialog)
    const upButton = $<HTMLButtonElement>('.file-picker-up', dialog)
    const newFolderButton = $<HTMLButtonElement>('.file-picker-new-folder', dialog)
    const placesList = $('.file-picker-places', dialog)
    const drivesList = $('.file-picker-drives', dialog)
    const list = $('.file-picker-list', dialog)
    const message = $('.file-picker-message', dialog)
    const nameInput = $<HTMLInputElement>('.file-picker-name', dialog)
    const nameLabel = $('.file-picker-label', dialog)
    const filterSelect = $<HTMLSelectElement>('.file-picker-filter', dialog)
    const systemButton = $<HTMLButtonElement>('.file-picker-system', dialog)
    const cancelButton = $<HTMLButtonElement>('.file-picker-cancel', dialog)
    const confirmButton = $<HTMLButtonElement>('.file-picker-confirm', dialog)
    const closeButton = $<HTMLButtonElement>('.file-picker-close', dialog)

    const ICONS: Record<string, string> = {
        folder: '<svg viewBox="0 0 24 24"><path d="M3 5a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5z"/></svg>',
        project: '<svg viewBox="0 0 24 24"><path d="M12 2 3 7v10l9 5 9-5V7l-9-5zm0 2.3L18.5 8 12 11.6 5.5 8 12 4.3zM5 9.7l6 3.3v6.6l-6-3.3V9.7zm8 9.9V13l6-3.3v6.6l-6 3.3z"/></svg>',
        image: '<svg viewBox="0 0 24 24"><path d="M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm1 2v10.6l4-4 3 3 4-5 3 3.7V6H5zm4 1.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/></svg>',
        desktop: '<svg viewBox="0 0 24 24"><path d="M3 4h18v12H3V4zm2 2v8h14V6H5zm3 12h8v2H8v-2z"/></svg>',
        documents: '<svg viewBox="0 0 24 24"><path d="M6 2h8l6 6v14H6V2zm7 1.5V9h5.5L13 3.5zM9 12v2h8v-2H9zm0 4v2h8v-2H9z"/></svg>',
        downloads: '<svg viewBox="0 0 24 24"><path d="M11 3h2v9.2l3.6-3.6L18 10l-6 6-6-6 1.4-1.4 3.6 3.6V3zM4 19h16v2H4v-2z"/></svg>',
        pictures: '<svg viewBox="0 0 24 24"><path d="M3 5h18v14H3V5zm2 2v8.6l3.5-3.5 2.5 2.5 3.5-4.1L19 15V7H5z"/></svg>',
        home: '<svg viewBox="0 0 24 24"><path d="M12 3 2 11.5h3V21h5.5v-6h3v6H19v-9.5h3L12 3z"/></svg>',
        drive: '<svg viewBox="0 0 24 24"><path d="M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zm1 2v8h14V8H5zm11 3h2v2h-2v-2z"/></svg>'
    }

    type Options = Required<Pick<FilePickerOptions, 'mode' | 'filters' | 'multiple'>> & FilePickerOptions
    type Result = string | string[] | null

    let options: Options = { mode: 'open', filters: [], multiple: false }
    let resolveCurrent: ((value: Result) => void) | null = null
    let listing: FsListing | null = null
    let selected: string[] = []  // chemins sélectionnés (dans l'ordre d'affichage)
    let anchorIndex = -1         // point de départ des sélections avec Maj
    let navigationId = 0
    let places: { places: Place[]; drives: Place[] } | null = null
    let lastFileName = ''        // enregistrement : dernier nom de fichier tapé (pas un chemin)

    const looksLikePath = (text: string) => /^([a-z]:[\\/]|[\\/])/i.test(text)

    const storageKey = () => `bezalel.lastDir.${options.rememberKey ?? options.mode}`
    const currentFilter = (): FileFilter => options.filters[Number(filterSelect.value) || 0] ?? { name: '', extensions: [] }
    const defaultExtension = () => currentFilter().extensions[0]
    const entryOf = (filePath: string) => listing?.entries.find((e) => e.path === filePath)

    /* =========================================================
       Mise en forme
       ========================================================= */

    const formatSize = (bytes: number | null) => {
        if (bytes == null) return ''
        if (bytes < 1024) return `${bytes} B`
        if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
        return `${(bytes / 1024 / 1024).toFixed(1)} MB`
    }

    const formatDate = (ms: number) => new Date(ms).toLocaleString([], {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    })

    const joinPath = (dir: string, name: string) => (/[\\/]$/.test(dir) ? dir + name : dir + (listing?.separator ?? '\\') + name)
    const hasExtension = (name: string, ext: string) => name.toLowerCase().endsWith(`.${ext}`)

    /* =========================================================
       Aperçu des PNG : tête du skin (ou l'image entière si ce n'est pas un skin)
       ========================================================= */

    const thumbnails = new IntersectionObserver((records) => {
        for (const record of records) {
            if (!record.isIntersecting) continue
            thumbnails.unobserve(record.target)
            loadThumbnail(record.target as HTMLCanvasElement)
        }
    }, { root: list })

    const loadThumbnail = async (canvas: HTMLCanvasElement) => {
        try {
            const bytes = await window.fileSystem.thumbnail(canvas.dataset.path ?? '')
            if (!bytes || !canvas.isConnected) return
            const bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/png' }))
            const ctx = context2d(canvas)
            ctx.imageSmoothingEnabled = false
            const { width: w, height: h } = bitmap
            if (window.BezalelSkinLayout.isValidSkinSize(w, h)) {
                const s = w / 64
                ctx.drawImage(bitmap, 8 * s, 8 * s, 8 * s, 8 * s, 0, 0, canvas.width, canvas.height)
                ctx.drawImage(bitmap, 40 * s, 8 * s, 8 * s, 8 * s, 0, 0, canvas.width, canvas.height)
            } else {
                const scale = Math.min(canvas.width / w, canvas.height / h)
                ctx.drawImage(bitmap, (canvas.width - w * scale) / 2, (canvas.height - h * scale) / 2, w * scale, h * scale)
            }
            bitmap.close()
            canvas.parentElement?.classList.add('has-thumbnail')
        } catch {}
    }

    /* =========================================================
       Affichage du dossier
       ========================================================= */

    const showMessage = (text: string) => {
        message.textContent = text
        message.hidden = !text
    }

    const renderSidebar = () => {
        if (!places) return
        const render = (target: HTMLElement, items: Place[]) => target.replaceChildren(...items.map((place) => {
            const li = document.createElement('li')
            const button = document.createElement('button')
            button.type = 'button'
            button.className = 'file-picker-place'
            button.classList.toggle('active', listing?.path === place.path)
            button.title = place.path
            const icon = document.createElement('span')
            icon.className = 'file-picker-place-icon'
            icon.innerHTML = ICONS[place.kind] ?? ICONS.folder
            const label = document.createElement('span')
            label.textContent = place.name
            button.append(icon, label)
            button.addEventListener('click', () => navigate(place.path))
            li.append(button)
            return li
        }))
        render(placesList, places.places)
        render(drivesList, places.drives)
    }

    const renderBreadcrumb = (current: FsListing) => {
        breadcrumb.replaceChildren(...current.segments.flatMap((segment, index) => {
            const button = document.createElement('button')
            button.type = 'button'
            button.className = 'file-picker-crumb'
            button.textContent = segment.name
            button.title = segment.path
            button.addEventListener('click', () => navigate(segment.path))
            if (index === current.segments.length - 1) button.setAttribute('aria-current', 'location')
            if (index === 0) return [button]
            const separator = document.createElement('span')
            separator.className = 'file-picker-crumb-separator'
            separator.textContent = '›'
            return [separator, button]
        }))
        breadcrumb.scrollLeft = breadcrumb.scrollWidth
        upButton.disabled = !current.parent
    }

    const renderList = (current: FsListing) => {
        list.replaceChildren(...current.entries.map((entry, index) => {
            const item = cloneTemplate('#file-picker-item-template')
            item.dataset.index = String(index)
            item.classList.toggle('is-folder', entry.isDir)
            $('.file-picker-item-name', item).textContent = entry.name
            $('.file-picker-item-date', item).textContent = formatDate(entry.mtime)
            $('.file-picker-item-size', item).textContent = formatSize(entry.size)
            item.title = entry.path

            const icon = $('.file-picker-item-icon', item)
            const ext = entry.name.split('.').pop()?.toLowerCase()
            if (entry.isDir) {
                icon.innerHTML = ICONS.folder
            } else if (ext === 'png') {
                icon.innerHTML = ICONS.image
                const canvas = document.createElement('canvas')
                canvas.width = 32
                canvas.height = 32
                canvas.className = 'file-picker-thumb'
                canvas.dataset.path = entry.path
                icon.append(canvas)
                thumbnails.observe(canvas)
            } else {
                icon.innerHTML = ICONS.project
            }

            item.addEventListener('click', (event) => onItemClick(index, event))
            item.addEventListener('dblclick', () => activate(entry))
            return item
        }))
        renderSelection()
        showMessage(current.entries.length ? (current.truncated ? 'Only the first 2000 items are shown.' : '')
            : 'This folder is empty.')
    }

    const renderSelection = () => {
        $$('.file-picker-item', list).forEach((item) => {
            const entry = listing?.entries[Number(item.dataset.index)]
            const isSelected = Boolean(entry && selected.includes(entry.path))
            item.classList.toggle('is-selected', isSelected)
            item.setAttribute('aria-selected', String(isSelected))
        })
        updateConfirmState()
    }

    const updateConfirmState = () => {
        const hasName = nameInput.value.trim().length > 0
        confirmButton.disabled = options.mode === 'save' ? !hasName : !(selected.length || hasName)
    }

    const navigate = async (dirPath: string): Promise<boolean> => {
        const id = ++navigationId
        showMessage('Loading…')
        try {
            const result = await window.fileSystem.list(dirPath, { extensions: currentFilter().extensions })
            if (id !== navigationId) return false
            listing = result
            selected = []
            anchorIndex = -1
            if (options.mode === 'open') nameInput.value = ''
            renderBreadcrumb(result)
            renderSidebar()
            renderList(result)
            list.scrollTop = 0
            return true
        } catch (error) {
            if (id !== navigationId) return false
            showMessage(`This folder can't be opened (${errorMessage(error)}).`)
            if (!listing) list.replaceChildren()
            return false
        }
    }

    /* =========================================================
       Sélection et validation
       ========================================================= */

    const selectedFiles = () => selected.filter((p) => !entryOf(p)?.isDir)

    const syncNameFromSelection = () => {
        if (options.mode === 'save') {
            const file = entryOf(selectedFiles()[0] ?? '')
            if (file) nameInput.value = lastFileName = file.name
        } else {
            const names = selected.map((p) => entryOf(p)?.name).filter((n): n is string => Boolean(n))
            nameInput.value = names.length > 1 ? names.map((n) => `"${n}"`).join(' ') : (names[0] ?? '')
        }
        updateConfirmState()
    }

    const onItemClick = (index: number, event: MouseEvent) => {
        if (!listing) return
        const entry = listing.entries[index]
        const multiple = options.mode === 'open' && options.multiple
        if (multiple && event.shiftKey && anchorIndex >= 0) {
            const [from, to] = [Math.min(anchorIndex, index), Math.max(anchorIndex, index)]
            selected = listing.entries.slice(from, to + 1).filter((e) => !e.isDir).map((e) => e.path)
        } else if (multiple && (event.ctrlKey || event.metaKey) && !entry.isDir) {
            selected = selected.includes(entry.path) ? selected.filter((p) => p !== entry.path) : [...selected, entry.path]
            anchorIndex = index
        } else {
            selected = [entry.path]
            anchorIndex = index
        }
        renderSelection()
        syncNameFromSelection()
        list.focus()
    }

    // Double-clic ou Entrée sur un élément : ouvre le dossier ou valide le fichier
    const activate = (entry: FsEntry) => {
        if (entry.isDir) navigate(entry.path)
        else {
            selected = [entry.path]
            syncNameFromSelection()
            confirm()
        }
    }

    const finish = (value: Result) => {
        if (!resolveCurrent) return
        if (value && listing) {
            try { localStorage.setItem(storageKey(), listing.path) } catch {}
        }
        const resolve = resolveCurrent
        resolveCurrent = null
        dialog.close()
        resolve(value)
    }

    const INVALID_NAME = /[<>:"/\\|?*\x00-\x1f]/

    async function confirm (): Promise<void> {
        if (!listing) return
        const current = listing
        const typed = nameInput.value.trim()

        if (options.mode === 'open') {
            const files = selectedFiles()
            const folder = current.entries.find((e) => e.isDir && e.path === selected[0])
            if (folder && !files.length) { await navigate(folder.path); return }
            if (files.length) return finish(files)
            // Nom tapé à la main : fichier du dossier courant, ou dossier où aller
            const match = current.entries.find((e) => e.name.toLowerCase() === typed.toLowerCase())
            if (match?.isDir) { await navigate(match.path); return }
            if (match) return finish([match.path])
            if (looksLikePath(typed)) { await navigate(typed); return }
            showMessage(`"${typed}" was not found in this folder.`)
            return
        }

        // Enregistrement
        if (!typed) return nameInput.focus()
        if (looksLikePath(typed)) {
            // Chemin tapé = aller dans ce dossier, puis remettre le nom de fichier
            const moved = await navigate(typed)
            if (moved) nameInput.value = lastFileName
            updateConfirmState()
            return
        }
        if (INVALID_NAME.test(typed) || typed === '.' || typed === '..') {
            await bezalelDialog.alert({ title: 'Invalid file name', message: 'A file name can\'t contain any of these characters:\n< > : " / \\ | ? *' })
            nameInput.focus()
            return
        }
        const folder = current.entries.find((e) => e.isDir && e.name.toLowerCase() === typed.toLowerCase())
        if (folder) { await navigate(folder.path); return }

        const ext = defaultExtension()
        const name = ext && !hasExtension(typed, ext) ? `${typed}.${ext}` : typed
        const existing = current.entries.find((e) => !e.isDir && e.name.toLowerCase() === name.toLowerCase())
        if (existing) {
            const ok = await bezalelDialog.confirm({
                title: 'Replace the existing file?',
                message: `"${existing.name}" already exists in this folder. Replacing it will overwrite its content.`,
                confirmLabel: 'Replace',
                danger: true
            })
            if (!ok) return nameInput.focus()
        }
        finish(joinPath(current.path, existing?.name ?? name))
    }

    /* =========================================================
       Événements
       ========================================================= */

    confirmButton.addEventListener('click', () => confirm())
    cancelButton.addEventListener('click', () => finish(null))
    closeButton.addEventListener('click', () => finish(null))
    upButton.addEventListener('click', () => { if (listing?.parent) navigate(listing.parent) })

    // Échap (événement "cancel" du <dialog>)
    dialog.addEventListener('cancel', (event) => {
        event.preventDefault()
        finish(null)
    })

    // Les raccourcis de l'app ne doivent pas réagir pendant que le sélecteur est ouvert
    dialog.addEventListener('keydown', (event) => event.stopPropagation())

    nameInput.addEventListener('input', () => {
        if (options.mode === 'save' && !looksLikePath(nameInput.value.trim())) lastFileName = nameInput.value
        if (options.mode === 'open') {
            selected = []
            renderSelection()
        }
        updateConfirmState()
    })
    nameInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault()
            confirm()
        }
    })

    list.addEventListener('keydown', (event) => {
        if (!listing) return
        if (!listing.entries.length && event.key !== 'Backspace') return
        const current = listing.entries.findIndex((e) => e.path === selected[selected.length - 1])
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const next = Math.min(listing.entries.length - 1, Math.max(0, current + (event.key === 'ArrowDown' ? 1 : -1)))
            selected = [listing.entries[next].path]
            anchorIndex = next
            renderSelection()
            syncNameFromSelection()
            list.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: 'nearest' })
        } else if (event.key === 'Enter' && current >= 0) {
            event.preventDefault()
            activate(listing.entries[current])
        } else if (event.key === 'Backspace' && listing.parent) {
            event.preventDefault()
            navigate(listing.parent)
        }
    })

    filterSelect.addEventListener('change', () => {
        // En enregistrement, l'extension du nom suit le type choisi
        if (options.mode === 'save') {
            const ext = defaultExtension()
            const base = nameInput.value.trim().replace(/\.[^.\\/]+$/, '')
            if (ext && base) nameInput.value = `${base}.${ext}`
        }
        if (listing) navigate(listing.path)
    })

    newFolderButton.addEventListener('click', async () => {
        if (!listing) return
        const name = await bezalelDialog.prompt({ title: 'New folder', value: 'New folder', confirmLabel: 'Create' })
        if (name === null || !name.trim() || !listing) return
        try {
            const created = await window.fileSystem.mkdir(listing.path, name.trim())
            await navigate(listing.path)
            selected = [created]
            renderSelection()
        } catch (error) {
            bezalelDialog.alert({ title: 'Could not create the folder', message: errorMessage(error) })
        }
    })

    // Secours : explorateur du système
    systemButton.addEventListener('click', async () => {
        const name = nameInput.value.trim()
        const paths = await window.fileSystem.systemDialog({
            mode: options.mode,
            title: options.title,
            filters: options.filters,
            multiple: options.multiple,
            defaultPath: listing ? (options.mode === 'save' && name ? joinPath(listing.path, name) : listing.path) : undefined
        })
        if (!paths.length) return
        if (options.mode === 'save') {
            const ext = defaultExtension()
            finish(ext && !hasExtension(paths[0], ext) ? `${paths[0]}.${ext}` : paths[0])
        } else {
            finish(paths)
        }
    })

    /* =========================================================
       Ouverture
       ========================================================= */

    const open = async (opts: FilePickerOptions): Promise<Result> => {
        if (resolveCurrent) return null // déjà ouvert
        options = { mode: 'open', filters: [], multiple: false, ...opts } as Options
        const isSave = options.mode === 'save'

        titleEl.textContent = options.title ?? (isSave ? 'Save' : 'Open')
        confirmButton.textContent = options.confirmLabel ?? (isSave ? 'Save' : 'Open')
        nameLabel.textContent = isSave ? 'File name' : 'File'
        nameInput.value = isSave ? (options.defaultName ?? '') : ''
        lastFileName = nameInput.value
        nameInput.placeholder = isSave ? '' : (options.multiple ? 'Select one or more files' : 'Select a file')
        filterSelect.replaceChildren(...options.filters.map((filter, index) => {
            const option = document.createElement('option')
            option.value = String(index)
            option.textContent = `${filter.name} (${filter.extensions.map((e) => `*.${e}`).join(', ')})`
            return option
        }))
        filterSelect.hidden = options.filters.length < 2
        dialog.classList.toggle('is-save', isSave)

        const result = new Promise<Result>((resolve) => { resolveCurrent = resolve })
        dialog.showModal()
        if (isSave) {
            nameInput.focus()
            // Sélectionne le nom sans l'extension, comme l'explorateur Windows
            const dot = nameInput.value.lastIndexOf('.')
            nameInput.setSelectionRange(0, dot > 0 ? dot : nameInput.value.length)
        } else {
            list.focus()
        }

        places ??= await window.fileSystem.places()
        let start = options.defaultDir ?? null
        if (!start) {
            try { start = localStorage.getItem(storageKey()) } catch {}
        }
        const documents = places.places.find((p) => p.kind === 'documents')?.path ?? places.places[0]?.path ?? places.drives[0]?.path
        start ||= documents ?? null
        // Dossier mémorisé disparu (supprimé, clé USB retirée...) : on repart des Documents
        if (start && !(await navigate(start)) && documents && start !== documents) await navigate(documents)
        updateConfirmState()
        return result
    }

    window.bezalelFilePicker = { open } as BezalelFilePicker
})()
