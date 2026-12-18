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
