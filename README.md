# VibeWin

A minimal waveform music player for Windows, inspired by [Vibe](https://github.com/cmicali/vibe) (a macOS app).
This is a fresh implementation, not a port: it shares the idea, not the code.

## Run

Requires [Node.js](https://nodejs.org) 18+.

```
npm install
npm start
```



## Build a portable .exe

```
npm run dist
```

The result is `dist\VibeWin-<version>-portable.exe`: a single file you can copy anywhere and run without installing Node.js.

- The first launch of a portable exe is a little slower, because it unpacks itself to a temp folder.
- Windows SmartScreen may warn about an unsigned app. Click **More info → Run anyway**.
- Your playlist and volume are kept in your user profile, so they survive between runs.
- The exe file itself shows the default Electron icon (the window and taskbar use the VibeWin icon). Embedding the icon in the exe needs code-signing tools that require Windows Developer Mode, so it's turned off in `package.json` (`signAndEditExecutable`).
- Building needs Node.js 22 LTS. Node 26 breaks Electron's installer.

## Tray icon and media keys

VibeWin keeps running in the system tray when you close the window; use the tray menu to play/pause, skip, show the window or quit.
The keyboard media keys (play/pause, next, previous, stop) work even when VibeWin is not focused.

If you can't see the tray icon:
- **Windows 11 hides new tray icons.** Click the **^** arrow at the right of the taskbar and drag the VibeWin icon onto the taskbar, or go to *Settings → Personalization → Taskbar → Other system tray icons* and switch VibeWin on.

If the media keys don't respond:
- Only one app can own the media keys at a time. Close other music players (Spotify, browser tabs playing audio) and wait up to 20 seconds, or restart VibeWin.
- The tray menu shows **Media keys: active** or says which keys are unavailable. **Open diagnostics log** shows what happened (`media-debug.log` in your VibeWin app-data folder).
- Only one copy of VibeWin can run; starting it again just brings the existing window forward.

## Use

- Drop files or a folder on the window, or press **Ctrl+O**.
- Click or drag on the waveform to seek.
- Keys: **Space** play/pause, **←/→** seek 5 s, **↑/↓** volume, **N**/**P** next/previous.

## Tags and artwork

Title, artist, album and embedded cover art are read from MP3 (ID3), FLAC, M4A, Ogg and more.
Files without tags show their file name.

## Formats

MP3, FLAC, WAV, Ogg Vorbis, Opus, M4A/AAC (whatever Chromium's decoder supports).

## Remembers your session

Playlist, current track, position and volume are restored on the next launch (playback starts paused).
Missing files are skipped. Use **Clear** to empty the playlist.

## Not yet (vs. the original)

Bit-perfect/exclusive output, cached library browsing, DSD/WavPack/Monkey's Audio,
CUE sheets, BPM/key analysis, themes. Whole tracks are decoded into memory, so very long files use more RAM.

## Test

`npm test` checks the waveform math and tag/artwork reading (fixtures in `test/fixtures`).
