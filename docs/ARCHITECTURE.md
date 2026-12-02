# Architecture

This document gives a high-level overview of how **Bezalel** is structured, so that new contributors can find their way around the codebase quickly.

## Overview

Bezalel is a desktop **Minecraft skin editor** with 2D and 3D editing.

- **Type:** desktop application
- **Framework:** [Electron](https://www.electronjs.org/)
- **Language:** TypeScript (strict mode), compiled with `tsc`, no bundler
- **3D engine:** [Three.js](https://threejs.org/)
- **Runtime:** Node.js 26+
- **Package manager:** npm
- **Packaging:** [Electron Forge](https://www.electronforge.io/)
- **Supported platforms:** Windows, macOS, Linux

## Repository layout

```text
Bezalel/
├── src/
│   ├── main/               # Electron main process + preloads (TypeScript → build/src/main/)
│   ├── ts/                 # User interface (TypeScript → src/js/, git-ignored)
│   │   ├── lib/            # Pure logic shared with the unit tests (no DOM)
│   │   └── types/          # Global types shared by the interface scripts
│   ├── css/                # Styles (variables / layout / components)
│   ├── index.html          # Main window
│   └── eyedropper.html     # Full-screen screen color picker windows
├── test/
│   ├── unit/               # Unit tests of src/ts/lib (run directly by Node)
│   ├── smoke/              # Launches the real app and checks its main features
│   └── fixtures/           # Test files (a sample skin)
├── docs/                   # Project documentation
├── build/                  # Compiled main process and smoke test, git-ignored
├── out/                    # Packaged app and installers (Electron Forge), git-ignored
├── forge.config.js         # Packaging configuration (compiles the TypeScript first)
└── tsconfig.*.json         # One TypeScript project per target (see below)
```

## Application model

As an Electron application, Bezalel follows Electron's multi-process model:

| Process      | Code                                    | Role                                                                 |
| ------------ | --------------------------------------- | -------------------------------------------------------------------- |
| **Main**     | `src/main/index.ts`                     | App lifecycle, window, file access, app data, screen eyedropper      |
| **Preload**  | `src/main/preload.ts`                   | Exposes a small, typed API to the interface (`window.skinFiles`, ...) |
| **Renderer** | `src/ts/*.ts`, `src/index.html`         | The editor interface (2D and 3D views, tools, layers, palettes)      |

The interface never touches the file system directly: it asks the main process through the preload API, and the main process only reads `.png` / `.bzl` files and only writes to paths the user picked.

## The interface (`src/ts`)

The interface scripts are loaded by `src/index.html` in a fixed order. Most are classic scripts that share the page's global scope (typed by `src/ts/types/globals.d.ts`); `lib/*.ts` and `viewer3d.ts` are ES modules.

| File                 | Role |
| -------------------- | ---- |
| `lib/color.ts`       | Color conversions (HSV / HSL / RGB / HEX) and parsing of typed codes |
| `lib/skin-layout.ts` | Map of the Minecraft skin texture: faces, Steve / Alex arms, mirror drawing, blank skin |
| `lib/layers.ts`      | Merges the layers of a skin (normal and "color" layers) |
| `lib/pixels.ts`      | Selections (new / add / subtract), brush size, copy / paste, moving pixels |
| `lib/expose.ts`      | Makes the `lib` modules available to the classic scripts |
| `dom.ts`             | Small DOM helpers (`$`, `$$`, `emit`, `editInline`...) |
| `document.ts`        | The skin model: a stack of layers, merged into one texture, with undo / redo |
| `renderer.ts`        | Menus, tabs, layer panel, opening / saving / exporting, home tab, Help, close warning |
| `editor.ts`          | Drawing and selection tools, clipboard, Move tool (shared by the 2D and 3D views) |
| `tools.ts`           | Active tool, toolbar, brush size, mirror drawing, selection mode, shortcuts |
| `view2d.ts`          | Zoom and pan of the 2D view |
| `viewer3d.ts`        | 3D player model (Three.js): camera, painting on the model, animations, Steve / Alex |
| `color-picker.ts`    | Color picker and palettes (global and per tab) |
| `file-picker.ts`     | In-app file picker (open / save) |
| `dialog.ts`, `tooltips.ts`, `theme.ts`, `resizer.ts` | Dialogs, tooltips, themes, resizable side panels |

### Skins and layers

Each tab holds one skin (`SkinDoc`): a stack of layers of the same size, from bottom to top. Tools always edit the **active layer**. After every change the visible layers are merged (`lib/layers.ts`) into the skin's texture, which is what the 2D view, the 3D view and the PNG export show.

- **Default** layers are drawn normally, on top of the layers below.
- **Color** layers recolor the layers below them (hue and saturation of the layer, brightness of what is below) and never add pixels where there is nothing.

The undo history stores whole snapshots of the layer stack, so pixel edits and layer operations (add, delete, reorder, rename, change type) are undone the same way. Hiding a layer is not an undo step.

### Events

Scripts communicate through `document` events (typed in `globals.d.ts`):

| Event               | Sent when |
| ------------------- | --------- |
| `skin:selected`     | The tab shown changes (detail: the skin, or `null`) |
| `skin:edited`       | Pixels or layers of a skin changed: views, thumbnails and the unsaved dot update |
| `layers:changed`    | The layer list must be redrawn |
| `selection:changed` | The selection changed (the 3D view draws its outline) |
| `tool:changed`, `color:changed`, `theme:changed`, `workspace:activated` | Self-explanatory |

## File format (`.bzl`)

A Bezalel project is a JSON file holding one tab:

```json
{
  "format": "bezalel",
  "version": 3,
  "title": "My skin",
  "width": 64, "height": 64,
  "model": "classic",
  "activeLayer": 0,
  "layers": [{ "name": "Base", "type": "default", "visible": true, "png": "<base64>" }],
  "palettes": [{ "name": "Palette 1", "colors": ["#FFAA00"] }]
}
```

Older files still open: in versions 1 and 2 a tab held several separate skins; each one becomes a layer and only the skin that was selected stays visible.

## Data storage

User data is stored in the operating system's application data folder (`AppData/Roaming/bezalel` on Windows): recent projects and global palettes. Interface preferences (theme, panel widths, last folders) are kept in the window's local storage.

## Development workflow

| Command              | What it does |
| -------------------- | ------------ |
| `npm start`          | Compiles the TypeScript and starts the app |
| `npm run build`      | Compiles the TypeScript only (`src/js/` and `build/`) |
| `npm run typecheck`  | Checks the types of the three TypeScript projects |
| `npm test`           | Type check, unit tests, then smoke test |
| `npm run test:unit`  | Unit tests of `src/ts/lib` (Node runs the TypeScript directly) |
| `npm run test:smoke` | Builds, launches the real app and checks its main features |
| `npm run make`       | Builds the installers for the current platform into `out/make/` |

There are three TypeScript projects because the code runs in three different places:

| Config                   | Code                         | Output |
| ------------------------ | ---------------------------- | ------ |
| `tsconfig.renderer.json` | `src/ts` (browser)           | `src/js/` |
| `tsconfig.main.json`     | `src/main`, `test/smoke` (Node / Electron) | `build/` |
| `tsconfig.test.json`     | `test/unit`, `src/ts/lib`    | none (type check only) |

Continuous integration (`.github/workflows/ci.yml`) runs the type check and the tests on Windows, macOS and Linux, then builds the installers for the three platforms.

## Key design decisions

### Why Electron?

Electron is the most complete framework for building cross-platform desktop applications. It bundles Chromium, which gives a consistent rendering engine on every platform, and it makes it practical to ship the same app on Windows, macOS, and Linux from a single codebase.

### Why no bundler?

The interface is small enough to be loaded as plain scripts, in a fixed order. Compiling with `tsc` alone keeps the build simple and the compiled code readable. Three.js is loaded as an ES module through an import map; the page's Content-Security-Policy allows that one inline block by its hash.

### Why keep pure logic in `src/ts/lib`?

Everything that does not need the DOM (color math, the skin texture map, layer merging, selections) lives in `lib/`, so it can be unit-tested quickly with Node, without starting Electron.

## Conventions

- Contribution rules and commit format: see [CONTRIBUTING.md](./CONTRIBUTING.md).
- Setup instructions: see [Getting Started](./Getting%20Started.md).
