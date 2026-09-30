# Architecture

This document gives a high-level overview of how **Bezalel** is structured, so that new contributors can find their way around the codebase quickly.

> Bezalel is at the very beginning of its development. This document describes the current state and the intended direction. Items listed under [Open questions](#open-questions) are not decided yet and will be documented here once they are.

## Overview

Bezalel is a desktop **Minecraft skin editor** with 2D and 3D editing.

- **Type:** desktop application
- **Framework:** [Electron](https://www.electronjs.org/)
- **Language:** TypeScript
- **Runtime:** Node.js 26+
- **Package manager:** npm
- **Supported platforms:** Windows, macOS, Linux

## Repository layout

```text
Bezalel/
├── docs/               # Project documentation
├── src/                # Application source code (entry point: src/index.js)
├── dist/               # Build output (executables and installers), git-ignored
├── .env.example        # Template for environment variables
└── package.json        # Dependencies and npm scripts
```

There is no application code yet, so the internal structure of `src/` will be documented as it takes shape.

## Application model

As an Electron application, Bezalel follows Electron's multi-process model:

| Process      | Role                                                                 |
| ------------ | -------------------------------------------------------------------- |
| **Main**     | Node.js process that manages the app lifecycle, windows, and file access |
| **Preload**  | Script that safely exposes a limited API from the main process to the UI |
| **Renderer** | Chromium process that displays the editor interface (2D and 3D views)    |

The exact split of the code between these processes will be defined as development progresses.

## Data storage

User data is stored in the operating system's application data folder (`AppData` on Windows).

## Configuration

Configuration is done through environment variables, loaded from a `.env` file (see `.env.example`).

| Variable   | Description                          | Default       |
| ---------- | ------------------------------------ | ------------- |
| `NODE_ENV` | Runtime environment (`development`…) | `development` |

## Development workflow

| Command               | What it does                                  |
| --------------------- | --------------------------------------------- |
| `npm run dev`         | Starts the app in development with hot reload |
| `npm start`           | Runs the local build (preview / production)   |
| `npm run build`       | Builds for all platforms                      |
| `npm run build:win`   | Builds for Windows                            |
| `npm run build:mac`   | Builds for macOS                              |
| `npm run build:linux` | Builds for Linux                              |

Build output (`.exe`, `.dmg`, `.AppImage`) is placed in the `dist/` folder. Continuous integration is set up on the repository.

## Key design decisions

### Why Electron?

Electron is the most complete framework for building cross-platform desktop applications. It bundles Chromium, which gives a consistent rendering engine on every platform, and it makes it practical to ship the same app on Windows, macOS, and Linux from a single codebase.

## Open questions

These points are not defined yet:

- How the 2D and 3D views are implemented (rendering approach and libraries)
- Which external services or APIs, if any, Bezalel will use
- Additional environment variables beyond `NODE_ENV`
- The tool used to package executables and its configuration
- Testing and linting tools
- The internal structure of `src/`

## Conventions

- Contribution rules and commit format: see [CONTRIBUTING.md](./CONTRIBUTING.md).
- Setup instructions: see [getting-started.md](./getting-started.md).