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

The interface and the main process are written in TypeScript. `npm start` compiles them, then launches the app:

```bash
npm start
```

## Running the tests

```bash
npm test             # type check + unit tests + smoke test
npm run test:unit    # unit tests only (fast, no Electron)
npm run test:smoke   # launches the real app and checks its main features
```

On Linux without a screen, run the smoke test with `xvfb-run -a npm run test:smoke`.

## Building the app

To generate the installers for your platform (the TypeScript is compiled automatically first):

```bash
npm run make
```

| Platform | Output |
| -------- | ------ |
| Windows  | Squirrel installer (`.exe`) |
| macOS    | `.zip` containing the `.app` |
| Linux    | `.deb` and `.rpm` packages |

The generated files are placed in the `out/make/` folder. The CI builds all three platforms on every push (see the "Actions" tab of the repository).
