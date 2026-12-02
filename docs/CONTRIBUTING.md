# Contributing to Bezalel

Thanks for your interest in contributing to **Bezalel**! Whether you're fixing a typo, reporting a bug, or proposing a new feature, your help is welcome.

This guide explains how to get involved. If anything is unclear, feel free to open an issue and ask.

## Table of contents

- [Code of conduct](#code-of-conduct)
- [Ways to contribute](#ways-to-contribute)
- [Reporting bugs](#reporting-bugs)
- [Suggesting features](#suggesting-features)
- [Setting up your development environment](#setting-up-your-development-environment)
- [Making changes](#making-changes)
- [Commit messages](#commit-messages)
- [Submitting a pull request](#submitting-a-pull-request)
- [Review process](#review-process)

## Code of conduct

Be respectful and constructive. Harassment, discrimination, and personal attacks are not tolerated. By participating in this project, you agree to keep interactions welcoming for everyone.

## Ways to contribute

- **Report a bug** you ran into
- **Suggest an improvement** or a new feature
- **Improve the documentation** (typos, clarity, missing steps)
- **Fix an issue** or implement a feature
- **Review pull requests** from other contributors

If you're new to the project, look for issues labeled `good first issue`.

## Reporting bugs

Before opening a new issue, please search the [existing issues](https://github.com/official-afterchange/Bezalel/issues) to avoid duplicates.

A good bug report includes:

- A clear, descriptive title
- Steps to reproduce the problem
- What you expected to happen and what actually happened
- Your environment: OS and version, Node.js version (`node --version`), and Bezalel version or commit
- Screenshots, logs, or error messages if relevant

## Suggesting features

Open an issue describing:

- The problem you're trying to solve
- Your proposed solution
- Any alternatives you considered

For larger changes, please discuss them in an issue **before** writing code, so we can agree on the approach and save you time.

## Setting up your development environment

Follow the [Getting Started guide](./getting-started.md) to install the prerequisites, clone the repository, and install the dependencies.

In short:

1. Fork the repository and clone your fork:

   ```bash
   git clone https://github.com/<your-username>/Bezalel.git
   cd Bezalel
   ```

2. Add the original repository as `upstream`:

   ```bash
   git remote add upstream https://github.com/official-afterchange/Bezalel.git
   ```

3. Install the dependencies and set up your environment:

   ```bash
   npm install
   cp .env.example .env
   ```

4. Start the app (compiles the TypeScript, then launches Electron):

   ```bash
   npm start
   ```

## Making changes

1. Sync your fork with the latest changes:

   ```bash
   git fetch upstream
   git checkout main
   git merge upstream/main
   ```

2. Create a branch from `main` with a descriptive name:

   ```bash
   git checkout -b feat/short-description
   ```

   Suggested prefixes: `feat/`, `fix/`, `docs/`, `refactor/`, `chore/`.

3. Make your changes, keeping each pull request focused on **one** topic.

4. Make sure the types check and the tests pass before submitting:

   ```bash
   npm test            # type check + unit tests + smoke test (launches the real app)
   ```

   Faster while working: `npm run typecheck` and `npm run test:unit`.

   If you change the `<script type="importmap">` block in `src/index.html`, update the
   `sha256-...` hash in its Content-Security-Policy too (otherwise the 3D view won't load):

   ```bash
   node -e "const s=require('fs').readFileSync('src/index.html','utf8');console.log(require('crypto').createHash('sha256').update(s.match(/<script type=\"importmap\">([\s\S]*?)<\/script>/)[1]).digest('base64'))"
   ```

5. Update the documentation if your change affects how Bezalel is installed, configured, or used.

### Code style

- Follow the conventions already used in the codebase.
- Keep functions small and names explicit.
- Add comments only where the intent isn't obvious from the code.
- Don't commit secrets: `.env` must never be pushed. Add new variables to `.env.example` instead.

## Commit messages

We follow the [Conventional Commits](https://www.conventionalcommits.org/) format:

```
<type>(<optional scope>): <short summary>
```

Common types:

| Type       | Use for                                    |
| ---------- | ------------------------------------------ |
| `feat`     | A new feature                              |
| `fix`      | A bug fix                                  |
| `docs`     | Documentation changes only                 |
| `refactor` | Code changes that neither fix nor add      |
| `chore`    | Tooling, dependencies, maintenance         |

Examples:

```
feat(build): add Linux AppImage target
fix(config): handle missing .env file
docs: clarify Node.js version requirement
```

## Submitting a pull request

1. Push your branch to your fork:

   ```bash
   git push origin feat/short-description
   ```

2. Open a pull request against the `main` branch of `official-afterchange/Bezalel`.

3. In the description, explain:
   - **What** the change does and **why**
   - How you tested it
   - Any related issue (e.g. `Closes #123`)
   - Screenshots for UI changes

4. Make sure your PR:
   - Is focused and reasonably small
   - Builds and runs without errors
   - Includes documentation updates if needed

## Review process

- A maintainer will review your pull request as soon as possible.
- You may be asked to make changes: this is a normal part of the process, not a rejection.
- Push new commits to the same branch to update your PR.
- Once approved, a maintainer will merge it.

Thank you for helping make Bezalel better!