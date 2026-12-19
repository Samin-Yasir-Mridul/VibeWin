# Security Policy

## Supported versions

Only the [latest release](https://github.com/Samin-Yasir-Mridul/VibeWin/releases/latest) receives fixes.

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Use GitHub's private reporting instead: open the repository's **Security** tab and choose **Report a vulnerability**. Include what you found, how to reproduce it, and the VibeWin version.

You can expect an acknowledgement within a few days. VibeWin is a hobby project maintained by one person, so fix times vary, but security reports are looked at first.

## Scope notes

VibeWin plays local audio files and makes no network requests of its own. The renderer runs with `contextIsolation` on and `nodeIntegration` off, behind a strict Content-Security-Policy. Reports about those boundaries, about how file paths reach the main process, or about malformed audio files are especially welcome.
