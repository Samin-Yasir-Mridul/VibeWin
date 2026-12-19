# Changelog

All notable changes to VibeWin are recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Project housekeeping: `CHANGELOG.md`, `SECURITY.md`, `CONTRIBUTING.md`, issue and pull-request templates, Dependabot.
- Linting (ESLint) and formatting config (Prettier, EditorConfig).
- Headless-browser UI tests for the play queue (`npm run test:ui`).
- Sleep timer (15 min to 90 min, or end of the current track, with a 4-second fade-out) and an audio output device picker, in a new moon-icon popover next to the full-screen button.
- Package metadata (`author`, `repository`, `homepage`, `bugs`, `engines`).

### Changed
- CI now also lints, runs the UI tests, checks that the app packages, and reports `npm audit` for production dependencies.

### Fixed
- README: corrected the Node.js requirement (22 LTS or newer).

## [0.2.0] - 2026-12-19

### Added
- Drag-and-drop reordering in the play queue: drag any song in *Up Next* to any position. Other rows flow out of the way, `Esc` cancels, and long queues auto-scroll.
- Fluid list motion for queue changes (adding, removing, advancing), with respect for the system "reduce motion" setting.
- GitHub Actions: CI (tests on every push and pull request) and a release workflow that builds the portable exe when a `v*` tag is pushed.

### Changed
- The queue's up/down buttons were replaced by drag-and-drop; removing a song now animates.
- `npm test` uses Node's built-in test runner, so one failing file no longer hides the others.
- The Windows app ID changed to `io.github.samin-yasir-mridul.vibewin`. If you pinned v0.1.0 to the taskbar, pin it again.

### Fixed
- README clone command and unclosed code block.

## [0.1.0] - 2026-12-18

### Added
- First public release: stereo L/R waveform scrubber, full-screen now-playing mode with adaptive colors, local library with playlists, albums, artists and folders, play queue, Windows media-key and system media controls, tray support, and session restore.

[Unreleased]: https://github.com/Samin-Yasir-Mridul/VibeWin/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/Samin-Yasir-Mridul/VibeWin/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Samin-Yasir-Mridul/VibeWin/releases/tag/v0.1.0
