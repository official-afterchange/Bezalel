# Project *Bezalel* — Devlog & Work Log

---
## Week 1: Project Setup, Architecture & Initial Documentation

**Date :** 20.09.2026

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

## Week 3: UI Wireframing

**Date :** 14.10.2026
**Status:** Completed

### 1. Summary of Objectives for Week 3

Focus shifted to defining the application's user interface and user experience (UI/UX) by creating the primary app layout and main visual mockup.

### 2. Work Completed

#### A. Application Mockup & Wireframing

* **Main Interface Mockup:** Designed and implemented the core application layout template.

* **Layout Structure:** Established the main visual layout divided into four main functional sections:

  * Top bar for tab management and editing tools.

  * Left sidebar dedicated to the 2D pixel grid and layer stack UI.

  * Center viewport container for the upcoming 3D preview engine.

  * Right panel designated for color pickers and custom color palettes.
