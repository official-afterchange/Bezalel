# Getting Started

This guide walks you through installing, configuring, running, and packaging **Bezalel** locally.

## Prerequisites

Before you begin, make sure you have the following installed:

- [Node.js](https://nodejs.org/) 26 or higher
- npm (bundled with Node.js)
- [Git](https://git-scm.com/)

You can check your versions with:

```bash
node --version
npm --version
git --version
```

## Installation

1. Clone the repository:

```bash
   git clone https://github.com/official-afterchange/Bezalel.git
   cd Bezalel
```

2. Install the dependencies:

```bash
   npm install
```

## Configuration

1. Copy the example configuration file:

```bash
   cp .env.example .env
```

   > On Windows (PowerShell): `Copy-Item .env.example .env`

2. Set your environment variables in `.env`:

```dotenv
   NODE_ENV=development
```

## Running the app

### Development mode

Starts the app with hot reload:

```bash
npm run dev
```

### Preview / production mode

Runs the local build:

```bash
npm start
```

## Building the app

To generate a standalone executable or installer (`.exe`, `.dmg`, `.AppImage`):

| Command               | Target        |
| --------------------- | ------------- |
| `npm run build`       | All platforms |
| `npm run build:win`   | Windows       |
| `npm run build:mac`   | macOS         |
| `npm run build:linux` | Linux         |

The generated files are placed in the `dist/` folder.