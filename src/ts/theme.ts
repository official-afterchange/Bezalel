// Thème de l'interface : "neutral" (gris, sans couleur) ou "blossom" (couleurs du skin de référence).
// Chargé sans "defer" dans le <head> : le thème enregistré est appliqué avant le premier affichage.
;(() => {
    const STORAGE_KEY = 'bezalel.theme'
    const THEMES = ['neutral', 'blossom']

    const read = () => {
        try {
            const saved = localStorage.getItem(STORAGE_KEY)
            return saved && THEMES.includes(saved) ? saved : 'neutral'
        } catch {
            return 'neutral'
        }
    }

    const apply = (theme: string) => {
        document.documentElement.dataset.theme = theme
        document.querySelectorAll<HTMLElement>('[data-theme-choice]').forEach((item) => {
            const checked = item.dataset.themeChoice === theme
            item.classList.toggle('is-checked', checked)
            item.setAttribute('aria-checked', String(checked))
        })
    }

    const set = (theme: string) => {
        if (!THEMES.includes(theme)) return
        try { localStorage.setItem(STORAGE_KEY, theme) } catch {}
        apply(theme)
        document.dispatchEvent(new CustomEvent('theme:changed', { detail: { theme } }))
    }

    apply(read())

    document.addEventListener('DOMContentLoaded', () => {
        apply(read())
        document.querySelectorAll<HTMLElement>('[data-theme-choice]').forEach((item) => {
            item.addEventListener('click', () => {
                if (typeof closeMenu === 'function') closeMenu() // défini dans renderer.ts
                set(item.dataset.themeChoice ?? '')
            })
        })
    })

    window.bezalelTheme = {
        get current () { return document.documentElement.dataset.theme },
        set,
        toggle: () => set(read() === 'neutral' ? 'blossom' : 'neutral')
    }
})()
