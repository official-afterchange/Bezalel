// Types partagés par les scripts de l'interface (scripts classiques qui partagent la portée globale,
// sauf viewer3d.ts et lib/*.ts qui sont des modules) et API exposées par les preloads.

type ColorLib = typeof import('../lib/color.ts')
type LayersLib = typeof import('../lib/layers.ts')
type PixelsLib = typeof import('../lib/pixels.ts')
type SkinLayoutLib = typeof import('../lib/skin-layout.ts')

type Rgb = import('../lib/color.ts').Rgb
type Hsl = import('../lib/color.ts').Hsl
type LayerType = import('../lib/layers.ts').LayerType
type SkinModel = import('../lib/skin-layout.ts').SkinModel
type SelectMode = import('../lib/pixels.ts').SelectionMode
type PixelClip = import('../lib/pixels.ts').PixelClip
type Rect = import('../lib/pixels.ts').Rect

/* ---------- Documents : un skin fait de calques ---------- */

interface Layer {
    id: number
    name: string
    type: LayerType
    visible: boolean
    canvas: HTMLCanvasElement // pixels du calque, à la taille du skin
}

interface LayerSnapshot { id: number; name: string; type: LayerType; visible: boolean; pixels: ImageData }
interface DocSnapshot { layers: LayerSnapshot[]; activeLayerId: number }

interface SkinDoc {
    name: string
    width: number
    height: number
    texture: HTMLCanvasElement // fusion des calques visibles : ce que montrent les vues et l'export
    layers: Layer[]            // du bas vers le haut
    activeLayerId: number      // calque modifié par les outils
    model: SkinModel           // bras larges (Steve) ou fins (Alex)
    history: { undo: DocSnapshot[]; redo: DocSnapshot[] }
}

interface Palette { name: string; colors: string[] }

interface Workspace {
    id: number
    isHome?: boolean
    title: string
    skin: SkinDoc | null // null : onglet vide (rien d'importé ni créé)
    palettes: Palette[]
    filePath: string | null
    dirty: boolean
    revision: number
    tabElement: HTMLElement
}

/* ---------- API entre les scripts de l'interface ---------- */

type ToolName = 'brush' | 'fill' | 'eraser' | 'eyedropper' | 'gradient' | 'move' | 'select-rect' | 'select-wand' | 'select-color'

interface BezalelTools {
    readonly current: ToolName
    set (tool: string): void
    isSelection (tool?: string): boolean
    readonly selectionMode: SelectMode
    setSelectionMode (mode: SelectMode): void
    selectionModeFor (event?: { shiftKey: boolean; altKey: boolean }): SelectMode
    readonly brushSize: number
    setBrushSize (size: number): void
    readonly mirror: boolean
    setMirror (on: boolean): void
}

interface PointerOptions {
    bounds?: Rect
    source?: '2d' | '3d'
    mode?: SelectMode
}

interface BezalelEditor {
    pointerDown (x: number, y: number, options?: PointerOptions): boolean
    pointerMove (x: number | null, y: number | null, options?: { bounds?: Rect }): void
    pointerUp (): void
    undo (): void
    redo (): void
    clearSelection (): void
    deleteSelection (): boolean
    copy (): Promise<boolean>
    cut (): Promise<boolean>
    paste (): Promise<boolean>
    nudge (dx: number, dy: number): void
    readonly hasSelection: boolean
}

interface DialogOptions {
    title?: string
    message?: string
    confirmLabel?: string
    cancelLabel?: string
    danger?: boolean
    value?: string
    placeholder?: string
}

interface BezalelDialog {
    alert (options: DialogOptions): Promise<void>
    confirm (options: DialogOptions): Promise<boolean>
    prompt (options: DialogOptions): Promise<string | null>
    readonly isOpen: boolean
}

interface FileFilter { name: string; extensions: string[] }

interface FilePickerOptions {
    mode?: 'open' | 'save'
    title?: string
    confirmLabel?: string
    filters?: FileFilter[]
    multiple?: boolean
    defaultName?: string
    defaultDir?: string
    rememberKey?: string
}

interface BezalelFilePicker {
    open (options: FilePickerOptions & { mode: 'save' }): Promise<string | null>
    open (options: FilePickerOptions): Promise<string[] | null>
}

interface BezalelColor {
    get (): Rgb & { hex: string }
    set (rgb: Rgb): void
    parse (text: string): Rgb | null
    toHex (rgb: Rgb): string
    rgbToHsl (rgb: Rgb): Hsl
    hslToRgb (hsl: Hsl): Rgb
}

interface BezalelTheme {
    readonly current: string | undefined
    set (theme: string): void
    toggle (): void
}

/* ---------- API des preloads (src/main/preload.ts) ---------- */

interface OpenedFile { name: string; path: string; data: Uint8Array }
interface FsEntry { name: string; path: string; isDir: boolean; size: number | null; mtime: number }
interface FsListing {
    path: string
    parent: string | null
    segments: { name: string; path: string }[]
    separator: string
    entries: FsEntry[]
    truncated: boolean
}
interface Place { name: string; path: string; kind: string }
interface RecentProject { filePath: string; name: string; thumbnail: string | null; lastOpened: string; exists: boolean }

interface Window {
    BezalelColorLib: ColorLib
    BezalelLayers: LayersLib
    BezalelPixels: PixelsLib
    BezalelSkinLayout: SkinLayoutLib

    bezalelColor: BezalelColor
    bezalelTools: BezalelTools
    bezalelEditor: BezalelEditor
    bezalelTheme: BezalelTheme
    bezalelDialog: BezalelDialog
    bezalelFilePicker: BezalelFilePicker
    bezalelApp: { readonly activeWorkspace: Workspace | null }

    versions?: { node (): string; chrome (): string; electron (): string }
    appInfo?: { get (): Promise<{ name: string; version: string }> }
    skinFiles?: {
        read (filePaths: string[]): Promise<OpenedFile[]>
        export (options: { filePath: string; data: Uint8Array }): Promise<string>
    }
    fileSystem: {
        places (): Promise<{ places: Place[]; drives: Place[] }>
        list (dirPath: string, options?: { extensions?: string[] }): Promise<FsListing>
        mkdir (parentDir: string, name: string): Promise<string>
        thumbnail (filePath: string): Promise<Uint8Array | null>
        systemDialog (options: { mode: string; title?: string; filters?: FileFilter[]; defaultPath?: string; multiple?: boolean }): Promise<string[]>
    }
    recentProjects?: {
        list (): Promise<RecentProject[]>
        add (entry: { filePath: string; name: string; thumbnail: string | null }): Promise<void>
        remove (filePath: string): Promise<void>
        open (filePath: string): Promise<OpenedFile>
    }
    screenPicker?: { pick (): Promise<{ hex: string | null } | { error: string }> }
    appPalettes?: { load (): Promise<unknown>; save (palettes: Palette[]): Promise<void> }
    projectFiles?: { save (options: { filePath: string; content: string }): Promise<{ filePath: string; name: string }> }
    appEvents?: { onOpenFiles (callback: (paths: string[]) => void): void }
    windowControls?: {
        minimize (): void
        toggleMaximize (): void
        close (): void
        onMaximizedChange (callback: (isMaximized: boolean) => void): void
        // La fenêtre va se fermer : l'interface vérifie les onglets non enregistrés puis confirme
        onCloseRequested (callback: () => void): void
        confirmClose (): void
    }

    // Fenêtres de la pipette d'écran (src/main/eyedropper-preload.ts)
    eyedropperOverlay: {
        onInit (callback: (data: { png: Uint8Array; scaleX: number; scaleY: number; cursor: { x: number; y: number } | null }) => void): void
        ready (): void
        pick (hex: string | null): void
        cancel (): void
    }
}

// Pipette de Chromium (pas encore dans les types du DOM)
declare class EyeDropper {
    open (): Promise<{ sRGBHex: string }>
}

// Scripts globaux (dialog.ts, file-picker.ts) : accessibles sans "window."
declare const bezalelDialog: BezalelDialog
declare const bezalelFilePicker: BezalelFilePicker

// Événements propres à l'app
interface DocumentEventMap {
    'skin:selected': CustomEvent<SkinDoc | null>
    'skin:edited': CustomEvent<{ skin: SkinDoc }>
    'layers:changed': CustomEvent<{ skin: SkinDoc }>
    'selection:changed': CustomEvent<{ hasSelection: boolean; mask: Uint8Array | null; skin: SkinDoc | null }>
    'tool:changed': CustomEvent<{ tool: ToolName }>
    'color:changed': CustomEvent<{ hex: string; rgb: Rgb; hsl: Hsl }>
    'workspace:activated': CustomEvent<Workspace>
    'theme:changed': CustomEvent<{ theme: string }>
    'model:changed': CustomEvent<{ skin: SkinDoc }>
    'palettes:tab-changed': CustomEvent<void>
}
