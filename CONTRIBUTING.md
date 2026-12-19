# Contributing to VibeWin

Thanks for helping out! This is a small project, so the process is light.

## Setup

Requires [Node.js](https://nodejs.org) 22 LTS or newer.

```bash
git clone https://github.com/Samin-Yasir-Mridul/VibeWin.git
cd VibeWin
npm ci
npm start
```

## Before you open a pull request

```bash
npm run lint       # ESLint
npm test           # fast unit tests (no browser needed)
npm run test:ui    # headless-browser UI tests (needs: npx playwright install chromium)
```

CI runs the same checks on Windows and Linux.

## Project layout

- `src/main.js`, `src/preload.js`: Electron main process and the small bridge exposed to the UI.
- `src/renderer.js`: the UI and audio engine.
- `src/*.js` (everything else): small pure modules (playback state, library, persistence, peaks, reorder geometry...). Keep logic here when you can, and give it a unit test in `test/`.
- `test/*.test.js`: unit tests. `test/ui/`: browser tests that run the real UI with a stubbed Electron bridge.

## Guidelines

- Keep changes focused; one idea per pull request.
- Add or update a test when behavior changes.
- Add a line under **Unreleased** in `CHANGELOG.md`.
- Don't add network access or remote content without discussing it first. The app is intentionally local-only.

## Releasing (maintainer)

1. Move the **Unreleased** entries in `CHANGELOG.md` under a new version heading.
2. `npm version minor` (or `patch`), then `git push origin main --follow-tags`.
3. The **Release** workflow builds the portable exe and attaches it to the GitHub release.
