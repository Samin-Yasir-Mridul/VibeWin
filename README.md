# VibeWin

A minimal stereo-waveform music player and local library manager for Windows, inspired by [Vibe](https://github.com/cmicali/vibe) (a macOS app).  
This is a fresh implementation, not a port: it shares the idea, not the code.

![VibeWin Main Interface](assets/main-player.png)

## Download

Grab the standalone Windows executable (`VibeWin-<version>-portable.exe`) from the **[Releases Page](https://github.com/Samin-Yasir-Mridul/VibeWin/releases/latest)**—no installation or Node.js required.

> **First-launch notes:**
> - **SmartScreen warning:** Because this is an unsigned indie build, Windows may show *"Windows protected your PC"*. Click **More info → Run anyway**.
> - **Startup time:** The portable `.exe` unpacks to a temp folder on first launch, so the initial open takes a few seconds.
> - **Executable icon:** The `.exe` file itself displays the default Electron icon (see [Build notes](#build-a-portable-exe)), while the taskbar and window use the VibeWin icon.

## Features

* **Stereo L/R Waveform Scrubber:** Real-time left/right channel waveform rendering with click-and-drag seeking and sample-rate/channel info (`2 ch · 48000 Hz`).
* **Full-Screen Now Playing Mode:** Distraction-free view with adaptive color theming extracted from the active track's album art.
* **Local Library & Playlists:** Browse by **All Songs**, **Liked Songs**, **Folders**, **Albums**, and **Artists**, or create custom playlists and filter with instant search.
* **Play Queue Management:** View upcoming tracks, **drag any song in Up Next to any position** (rows flow out of the way; `Esc` cancels a drag), remove songs, clear the queue, or queue individual songs (`+Queue` / `+PL`).
* **Sleep Timer & Output Device:** the moon button next to full screen sets a sleep timer (fades out, then pauses; or stops after the current track) and lets you pick which audio device VibeWin plays through.
* **Windows System Media Integration:** Native Windows 11 Quick Settings / lock-screen now-playing card, hardware media keys, Bluetooth headset controls, and system tray persistence.
* **Session Persistence:** Automatically restores your library, playlist, active track, playback position, and volume on restart.

<details>
<summary><strong>View Full-Screen Mode Screenshot</strong></summary>

![VibeWin Full-Screen Mode](assets/fullscreen-player.png)

</details>

## Keyboard Shortcuts

* **Space:** Play / Pause
* **← / →:** Seek backward / forward 5 seconds
* **↑ / ↓:** Volume up / down
* **N / P:** Next / Previous track
* **Ctrl + O:** Open files or folders (drag-and-drop is also supported)

## Supported Formats & Tags

* **Audio Formats:** MP3, FLAC, WAV, Ogg Vorbis, Opus, M4A/AAC (via Chromium's audio decoder).
* **Metadata:** Reads title, artist, album, and embedded cover art from MP3 (ID3), FLAC, M4A, and Ogg files (falls back to filename if untagged).

## Windows Media Controls & Tray Troubleshooting

Closing the window keeps VibeWin running in the **system tray**; use the tray menu to play/pause, skip, reopen the window, or quit.

* **Tray icon hidden on Windows 11:** Click the **^** arrow on the right side of the taskbar and drag the VibeWin icon onto the taskbar, or enable it under *Settings → Personalization → Taskbar → Other system tray icons*.
* **Media keys or now-playing card not responding:**
  * Start playing a track first (Windows only displays the card for active playback).
  * Another media app or browser tab playing audio may have claimed hardware media keys.
  * Open the tray menu, enable **Legacy media keys**, and restart VibeWin to fall back to global shortcuts (check **Open diagnostics log** / `media-debug.log` in your VibeWin app-data folder if keys conflict).

## Run from Source

Requires [Node.js](https://nodejs.org) 22 LTS or newer.

```bash
git clone https://github.com/Samin-Yasir-Mridul/VibeWin.git
cd VibeWin
npm install
npm start
```

## Tests

```bash
npm run lint       # ESLint
npm test           # fast unit tests
npm run test:ui    # real-UI tests in headless Chromium (first run: npx playwright install chromium)
```

`npm test` uses Node's built-in test runner. The UI tests start the real interface with a stubbed Electron bridge, drive it with a mouse, and cover the queue (drag-and-drop, removal, auto-scroll), the sleep timer and the output-device picker. All of this runs on every push via GitHub Actions.

## Build a portable exe

```bash
npm run dist
```

The portable executable is written to `dist/VibeWin-<version>-portable.exe`. `npm run pack` produces an unpacked build in `dist/win-unpacked` for quick checks.

> **Icon note:** the build sets `signAndEditExecutable: false`, so the `.exe` file keeps the default Electron icon (the window and taskbar still use the VibeWin icon). Embedding the icon needs electron-builder's signing tools, which on Windows usually requires Developer Mode (*Settings → System → For developers*) or an elevated shell.

## Releasing

1. Bump `version` in `package.json` and commit.
2. Tag and push: `git tag v0.1.1 && git push origin v0.1.1`.
3. The **Release** workflow builds the portable exe on GitHub and attaches it to the matching release.

## License

[MIT](LICENSE)
