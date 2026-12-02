# Bezalel

A desktop **Minecraft skin editor** with 2D and 3D editing.

Built with [Electron](https://www.electronjs.org/) and TypeScript, for Windows, macOS, and Linux.

> **Status:** Bezalel is at the very beginning of its development. There is no usable release yet, and things will change quickly.

## Features

- 2D and 3D editing: paint directly on the 3D model, or on the flat texture (with zoom)
- Layers: add, duplicate, reorder, hide, and "color" layers that recolor what is below them
- Tools: brush (adjustable size), eraser, fill, gradient, screen eyedropper, move
- Mirror drawing: paint one arm, the other one follows
- Selections in 2D and 3D (rectangle, magic wand, same color), with add / subtract modes
- Cut, copy and paste (pasted pixels land in a new layer, ready to be moved)
- Steve (wide arms) and Alex (slim arms) models
- New blank skin, PNG import and export, `.bzl` projects that keep the layers
- Color picker, global and per-tab palettes, two themes

## Tech stack

- [Electron](https://www.electronjs.org/): cross-platform desktop application framework
- [TypeScript](https://www.typescriptlang.org/)
- [Node.js](https://nodejs.org/) 26+ and npm

## Getting started

Requirements: Node.js 26 or higher, npm, and Git.

```bash
git clone https://github.com/official-afterchange/Bezalel.git
cd Bezalel
npm install
cp .env.example .env
npm start
```

For the full setup guide, including how to build the app for your platform, see [Getting Started](./docs/Getting%20Started.md).

## Documentation

- [Getting Started](./docs/Getting%20Started.md): installation, configuration, running, and building
- [Architecture](./docs/ARCHITECTURE.md): how the project is structured
- [Contributing](./docs/CONTRIBUTING.md): how to report bugs, suggest features, and submit changes
- [Code of Conduct](./CODE_OF_CONDUCT.md): the standards we expect from everyone in the community

## Contributing

Contributions are welcome! Please read the [contribution guidelines](./docs/CONTRIBUTING.md) before opening an issue or a pull request.

## License

Bezalel is licensed under the **PolyForm Noncommercial License**. You are free to use, modify, and share it for noncommercial purposes. Commercial use is not permitted. See the [LICENSE](./LICENSE) file for the full terms.

## Disclaimer

Bezalel is an unofficial tool and is not affiliated with, endorsed by, or associated with Mojang Studios or Microsoft. Minecraft is a trademark of Mojang Studios.