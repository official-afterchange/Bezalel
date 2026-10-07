## 1. Context and Objectives

### 1.1 Context

The **Bezalel** project is developed as part of a course curriculum. It aims to build a modern, smooth Minecraft skin editor, focusing on hands-on experience with web/desktop technologies and software architecture design.
### 1.2 Objectives

* Develop a cross-platform desktop application (**Windows**, **macOS**, **Linux**).

* Provide a hybrid editing experience combining a **2D interactive canvas** and a **dynamic 3D preview / rendering engine**.

* Enable advanced skin customization using a layer-based pipeline and a complete suite of editing tools.
### 1.3 Target Audience

* **Minecraft** players and skin creators looking for a simple, efficient editor without sign-in requirements.

---
## 2. Functional Specifications

### 2.1 Interface & Workspace Layout

The UI is divided into four main functional zones:

1. **Top Bar:**

   * **Tab System:** Allows users to open, edit, and switch between multiple skins simultaneously.

   * **Main Toolbar:** Houses all drawing, selection, and editing tools.

1. **Left Panel — 2D View & Layer Management:**

   * **2D Canvas:** Flat texture representation allowing pixel-by-pixel editing.

   * **Layer Manager:** Located directly below the 2D view.

     * Layer Types: `Default` (base color layer) and `Color`.

     * Layer Features: Add, delete, reorder, and toggle visibility.

1. **Center Panel — 3D Viewport:**

   * 3D rendering of the Minecraft character with full camera control (360° rotation, panning, zooming).

   * **Layer Visibility Toggle:** Ability to show/hide outer layers (*jacket/hat*) to draw directly on the base model (*inner layer*) or edit overlays.

1. **Right Panel — Color & Palette Management:**

   * **Color Picker:** Precise color selection (RGB/HEX/HSL).

   * **Palette Manager:** Create, save, and select custom color palettes for quick access to specific shades.

### 2.2 Editing Tools

The top toolbar includes the following tools:

* **Pencil / Brush Tool:** Paints pixels with the selected color.

* **Eraser:** Clears pixels on the active layer.

* **Color Picker Tool (Eyedropper):** Samples colors directly from the canvas.

* **Gradient Tool:** Generates smooth color transitions across a target area.

* **Selection Tools:**

  * *Marquee Selection (Rectangular)*

  * *Magic Wand:* Selects pixels based on color tolerance.

  * *Same Color Selection:* Selects all matching pixels across the active layer.

* **Clipboard Operations:** Copy, cut, and paste selected regions (enabling direct or indirect element relocation).

### 2.3 Authentication

* **No Account Required:** 100% local functionality without mandatory user registration or online login.

---
## 3. Technical Specifications & Constraints

### 3.1 Tech Stack

* **Runtime Environment:** Node.js

* **Desktop Framework:** Electron.js

* **Language:** TypeScript (strict typing recommended for pixel data structures)

* **3D Engine:** Web-based graphics engine (e.g., Three.js or custom WebGL pipeline) for the 3D Minecraft model preview

### 3.2 Design & Branding

* **UI/UX Design:** To be defined (design phase pending).

### 3.3 Regulatory & Compliance Constraints

* **Learning Objective:** Academic project; no strict compliance constraints beyond respecting Minecraft / Mojang Studios skin format specifications.

---
## 4. Expected Deliverables

1. **Source Code:** Structured Git repository with clean, documented TypeScript code.

2. **Executables (OS Builds):**

   * Installation package / binary for **Windows** (`.exe` / `.msi`).

   * Installation package / binary for **macOS** (`.dmg` / `.app`).

   * Installation package / binary for **Linux** (`.AppImage` / `.deb`).

3. **Documentation:**

   * User and installation guide.

   * Technical documentation detailing software architecture.

1. **Design Assets:** Final UI graphics, application icons, and brand assets.