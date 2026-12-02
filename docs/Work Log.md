# Project *Bezalel* — Devlog & Work Log

---
## Week 1: Project Setup, Architecture & Initial Documentation

**Date :** 30.09.2026

**Author / Developer:** Ziad Bessero  

**Project:** *Bezalel* — Cross-Platform Minecraft Skin Editor  

---
### 1. Summary of Objectives for Week 1

The primary focus of this initial week was laying down a solid foundation for the desktop application using modern web technologies and establishing proper project documentation to ensure scalable and maintainable development.

---
### 2. Work Completed

#### A. Environment & Framework Configuration

- **Node.js & Electron Setup:** Initialized the project repository using Node.js and configured Electron.js for multiplatform desktop execution.

- **TypeScript Integration:** Set up `tsconfig.json` to enforce strict typing across both the Electron main process and renderer process.

- **Build & Script Scripts:** Configured package management (`package.json`) with initial build scripts and development hot-reloading.

#### B. Core Documentation Setup

To guarantee clean code practices and clear developer onboarding, created and structured four core documentation files:

1. **`README.md`**: Project overview, vision, quick introduction to *Bezalel*, and feature roadmap.

2. **`GETTING_STARTED.md`**: Detailed instructions on prerequisites, installation steps, development commands (`npm run dev`), and local execution.

3. **`ARCHITECTURE.md`**: Technical breakdown outlining the process separation in Electron (Main process vs. Renderer process), directory structure, and state management strategy.

4. **`CONTRIBUTING.md`**: Guidelines covering Git branch strategy, commit message standards, code formatting (ESLint/Prettier), and code review workflow.

---
### 3. Key Technical Decisions & Progress

- **Architecture Pattern:** Decided on a strict separation between Electron's IPC (Inter-Process Communication) main process and the UI renderer process.

- **Documentation First Approach:** Prioritized defining specifications and contributor guides early to prevent tech debt in future development sprints.

---
### 4. Next Steps & Planned Objectives (Week 2)

- Set up the primary UI layout (Top bar, left/right side panels, center 3D viewport canvas).

- Implement initial 2D canvas drawing state logic.

- Integrate initial 3D viewport canvas (Three.js / WebGL context).

---
## Week 2: UI Wireframing & Core Application Layout

**Date :** 07.10.2026
**Status:** Completed

### 1. Summary of Objectives for Week 2

Focus shifted to defining the application's user interface and user experience (UI/UX) by creating the primary app layout and main visual mockup.

### 2. Work Completed

#### A. Application Mockup & Wireframing

* **Main Interface Mockup:** Designed and implemented the core application layout template.

* **Layout Structure:** Established the main visual layout divided into four main functional sections:

  * Top bar for tab management and editing tools.

  * Left sidebar dedicated to the 2D pixel grid and layer stack UI.

  * Center viewport container for the upcoming 3D preview engine.

  * Right panel designated for color pickers and custom color palettes.

### 3. Key Technical Decisions & Progress

* **UX Blueprint:** Validated the spatial distribution of workspace components before diving into pixel manipulation logic and WebGL rendering.

* **Design Foundation:** Set up a clean interface skeleton to make component integration straightforward in subsequent development cycles.

---

## Week 3: Main Interface in HTML / CSS & Frameless Window

**Date :** 14.10.2026
**Status:** Completed

### 1. Summary of Objectives for Week 3

Turn the validated mockup into the real application window, with a custom title bar instead of the operating system's one.

### 2. Work Completed

#### A. Main Interface

* **Layout:** Built the four zones of the mockup in HTML and CSS (top bar with menus, tabs and toolbar; left panel; central 3D viewport; right panel for colors and palettes) using a CSS grid.

* **Design System:** Centralized colors, spacing, radii and sizes in CSS variables (`variables.css`), split into `layout.css` (positions and sizes) and `components.css` (appearance).

#### B. Frameless Window

* **Custom Title Bar:** Removed the native window frame and added minimize, maximize / restore and close buttons, connected to the main process through IPC.

* **Security Baseline:** Enabled `contextIsolation`, disabled `nodeIntegration` and added a strict Content-Security-Policy to the page.

### 3. Key Technical Decisions & Progress

* **Preload Bridge:** The interface only talks to the main process through a small API exposed by the preload script, never through Node.js directly.

### 4. Next Steps & Planned Objectives (Week 4)

* Import a skin and display it in the 2D view.

* Render the skin on a 3D Minecraft player model.

---

## Week 4: Skin Import, 2D View & 3D Player Model

**Date :** 28.10.2026
**Status:** Completed

### 1. Summary of Objectives for Week 4

Display a real skin: import a PNG, show it flat in the 2D view and on a 3D player model. (No session on 21.10: autumn break.)

### 2. Work Completed

#### A. Import and 2D View

* **File › Import:** Skins are read by the main process and decoded in the interface. Only valid Minecraft sizes are accepted (64x64, legacy 64x32 and their HD versions).

* **2D View:** The texture is displayed pixel-perfect (no smoothing) with a checkerboard behind transparent pixels.

#### B. 3D View (Three.js)

* **Player Model:** Head, body, arms and legs are built from boxes whose texture coordinates follow the Minecraft skin layout (top, bottom, right, front, left, back faces).

* **Outer Layer:** Hat, jacket, sleeves and pants are slightly larger boxes, with a button to show or hide them.

* **Orbit Camera:** Drag to rotate, right-click to pan, wheel to zoom, double-click to reset. The scene is only redrawn when something changes.

### 3. Key Technical Decisions & Progress

* **Three.js** was chosen over a custom WebGL pipeline: it handles the camera, lighting and texture filtering, and keeps the model code short.

### 4. Next Steps & Planned Objectives (Week 5)

* Several skins open at the same time (tabs).

* Save and reopen work.

---

## Week 5: Tabs, Projects (.bzl) & Color Picker

**Date :** 04.11.2026
**Status:** Completed

### 1. Summary of Objectives for Week 5

Let the user work on several skins at once and keep their work between sessions.

### 2. Work Completed

* **Tabs:** Each tab is an independent workspace. Closing a tab with unsaved changes asks for confirmation; middle-click closes a tab.

* **Bezalel Projects (`.bzl`):** A tab is saved as a JSON file (skins encoded as PNG). Ctrl+S saves, Ctrl+Shift+S saves as. An "unsaved" dot is shown on the tab and in the title bar.

* **Spread Body Parts:** A 3D view button moves the limbs apart (with a short animation) to reach hidden faces such as the inside of the arms.

* **Color Picker:** Saturation / value square, hue bar, and HEX / RGB / HSL display. A color code can be typed in any of the three formats.

### 3. Key Technical Decisions & Progress

* **Shared Color Module:** Color conversions and parsing were moved into a module without DOM access, so they can be unit-tested.

### 4. Next Steps & Planned Objectives (Week 6)

* Drawing tools in the 2D and 3D views.

---

## Week 6: Drawing Tools, Palettes & Home Tab

**Date :** 11.11.2026
**Status:** Completed

### 1. Summary of Objectives for Week 6

Make Bezalel an actual editor: drawing tools that work on both views, palettes, and a home screen.

### 2. Work Completed

#### A. Tools

* **Brush, Eraser, Fill, Gradient:** One editing engine is shared by the 2D and 3D views; each view only converts the pointer position into a texture pixel. In 3D, a stroke never leaks onto the neighbouring face.

* **Selections:** Rectangle, magic wand (color tolerance) and same-color selection. Tools only modify selected pixels.

* **Undo / Redo:** Ctrl+Z / Ctrl+Y, 50 steps per skin.

* **PNG Export:** File › Export skin as PNG (Ctrl+E).

#### B. Palettes and Home Tab

* **Palettes:** Global palettes (shared by all tabs, stored in the app data) and tab palettes (saved in the `.bzl` file).

* **Home Tab:** First tab, which cannot be closed, listing recent projects with a thumbnail of the skin's head.

### 3. Key Technical Decisions & Progress

* **Skin Layout Module:** The position of every face in the texture is described once (`skin-layout`), and reused by the gradient tool and the tests.

### 4. Next Steps & Planned Objectives (Week 7)

* Screen eyedropper, file picker and dialogs in the app's style.

* Automatic tests and builds.

---

## Week 7: Eyedropper, In-App Dialogs, Themes & Continuous Integration

**Date :** 18.11.2026
**Status:** Completed

### 1. Summary of Objectives for Week 7

Polish the user experience and set up automatic tests and builds.

### 2. Work Completed

* **Screen Eyedropper:** Picks a color anywhere on the screen, with a magnifier, on every connected display.

* **Body Part Toggles:** A small silhouette in the 3D view hides or shows each body part.

* **In-App Dialogs, Tooltips and File Picker:** Replace the native popups so the whole app has a consistent look.

* **Themes:** "Neutral" and "Blossom" themes (View menu).

* **Pixel Grid:** In the 2D view and on the 3D model.

* **3D Animations:** Idle, walk, run, wave and dance.

* **File Association:** Double-clicking a `.bzl` file opens it in Bezalel (Windows, macOS, Linux).

* **Continuous Integration:** GitHub Actions runs the unit tests and a smoke test (which launches the real app) on Windows, macOS and Linux, then builds the installers.

### 3. Key Technical Decisions & Progress

* **Electron Forge** handles packaging for the three platforms (Squirrel on Windows, zip on macOS, deb / rpm on Linux).

### 4. Next Steps & Planned Objectives (Week 8)

* Selections in the 3D view.

---

## Week 8: Selections in 3D & Resizable Panels

**Date :** 25.11.2026
**Status:** Completed

### 1. Summary of Objectives for Week 8

Make selections work on the 3D model, and give the user more control over the layout.

### 2. Work Completed

* **Selections in 3D:** All three selection tools work on the model. A rectangle selection stays on the face where it started, even when the pointer leaves it. A click next to the model deselects.

* **Selection Display in 3D:** First a blue fill, then replaced by a thin dashed outline only, because the fill made it hard to see the colors while drawing.

* **Selection Modes:** New, add (Shift) and subtract (Alt), with buttons shown next to the tools when a selection tool is active.

* **Resizable Side Panels:** Both separators can be dragged (double-click resets); widths are remembered.

* **Fix:** The bottom face of each body part was mapped upside down compared to Minecraft.

### 3. Key Technical Decisions & Progress

* **Face Locking:** During a rectangle selection, the pointer is projected onto the plane of the starting face, so the rectangle follows the mouse smoothly.

### 4. Next Steps & Planned Objectives (Week 9)

* Review the project against the requirements specification: layers, clipboard and TypeScript are still missing.

---

## Week 9: TypeScript Migration, Layers, Clipboard & Editing Comfort

**Date :** 02.12.2026
**Status:** Completed

### 1. Summary of Objectives for Week 9

Close the gaps with the requirements specification (layers, clipboard operations, TypeScript) and add the comfort features expected from a skin editor.

### 2. Work Completed

#### A. TypeScript Migration

* The whole code base (interface, main process, preloads, tests) is now TypeScript in strict mode, compiled with `tsc` (three projects: interface, main process, tests).

* The logic without DOM access (colors, skin layout, layer merging, selections) lives in `src/ts/lib` and is unit-tested directly by Node.

#### B. Layers

* Each tab now holds one skin made of layers. The left panel lists them: add, duplicate, reorder, rename (double-click), delete, and hide with the eye icon.

* **Default** layers paint normally; **Color** layers recolor the layers below them without adding pixels.

* Undo / redo covers layer operations too. Projects are saved in a new `.bzl` format (version 3); older projects still open (each old skin becomes a layer).

#### C. Clipboard and Move Tool

* **Cut / Copy / Paste** (Ctrl+X / C / V): pasted pixels land in a new layer at the same position, selected, with the new **Move** tool active (drag, or arrow keys).

#### D. Editing Comfort

* **Brush Size** (1 to 8 px, `[` and `]`) and **Mirror Drawing** (Shift+X): painting one arm also paints the other one.

* **Steve / Alex** button in the 3D view (wide or slim arms), saved with the project.

* **New Blank Skin** (Ctrl+N): a grey mannequin to start from scratch.

* **2D Zoom:** mouse wheel to zoom toward the pointer, right-click drag to move, "Fit" button to reset.

* **Close Warning:** closing the window with unsaved tabs now asks for confirmation.

* **Help Menu:** keyboard shortcuts and "About Bezalel" (version, Electron / Chromium / Node.js versions, license).

#### E. Tests

* 39 unit tests (colors, skin layout, mirror, layer merging, selections, clipboard, moving pixels) and 38 smoke-test checks covering every feature above in the real app.

### 3. Key Technical Decisions & Progress

* **No Bundler:** The interface stays a set of scripts loaded in order; Three.js is loaded through an import map allowed by its hash in the Content-Security-Policy.

* **Layer Model:** The undo history stores snapshots of the whole layer stack, which keeps undo simple and reliable for both pixels and layer operations.

### 4. Next Steps & Planned Objectives (Week 10)

* Application icon and installer branding.

* macOS `.dmg` installer (required by the specification).

* Test the installers on macOS and Linux.

---
