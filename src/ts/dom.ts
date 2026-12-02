// Petits utilitaires DOM partagés par tous les scripts de l'interface (chargé en premier).

// Élément obligatoire de la page : une erreur claire s'il manque, plutôt qu'un "null" plus loin
function $<T extends Element = HTMLElement> (selector: string, root: ParentNode = document): T {
    const element = root.querySelector<T>(selector)
    if (!element) throw new Error(`Missing element: ${selector}`)
    return element
}

function $$<T extends Element = HTMLElement> (selector: string, root: ParentNode = document): T[] {
    return [...root.querySelectorAll<T>(selector)]
}

// Copie du premier élément d'un <template>
function cloneTemplate<T extends HTMLElement = HTMLElement> (selector: string): T {
    return $<HTMLTemplateElement>(selector).content.firstElementChild!.cloneNode(true) as T
}

// Contexte 2D d'un canvas (toujours disponible pour un canvas créé par l'app)
function context2d (canvas: HTMLCanvasElement, options?: CanvasRenderingContext2DSettings): CanvasRenderingContext2D {
    const ctx = canvas.getContext('2d', options)
    if (!ctx) throw new Error('Canvas 2D unavailable')
    return ctx
}

function emit<K extends keyof DocumentEventMap> (
    type: K, detail: DocumentEventMap[K] extends CustomEvent<infer D> ? D : never
): void {
    document.dispatchEvent(new CustomEvent(type, { detail }))
}

// Message lisible d'une erreur (y compris celles renvoyées par le processus principal)
function errorMessage (error: unknown): string {
    const text = error instanceof Error ? error.message : String(error)
    return text.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

// Édition sur place d'un texte (code couleur, nom de palette, nom de calque).
// Entrée / clic ailleurs = valider, Échap = annuler. onCommit(texte) renvoie false si la valeur est refusée.
function editInline (
    element: HTMLElement, initialValue: string,
    onCommit: (text: string) => boolean | void, onDone?: (accepted: boolean) => void
): void {
    if (element.querySelector('input')) return
    const input = document.createElement('input')
    input.className = 'inline-edit-input'
    input.value = initialValue
    input.spellcheck = false
    element.replaceChildren(input)
    input.focus()
    input.select()

    let finished = false
    const finish = (commit: boolean) => {
        if (finished) return
        finished = true
        const accepted = commit ? onCommit(input.value) !== false : false
        input.remove()
        onDone?.(accepted)
    }
    input.addEventListener('keydown', (event) => {
        event.stopPropagation() // pas de raccourcis de l'app pendant la saisie
        if (event.key === 'Enter') finish(true)
        if (event.key === 'Escape') finish(false)
    })
    input.addEventListener('blur', () => finish(true))
}

// La cible d'un événement clavier est-elle un champ de saisie ?
function isTyping (event: Event): boolean {
    return event.target instanceof Element && Boolean(event.target.closest('input, textarea, select, [contenteditable]'))
}
