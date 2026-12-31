# Knarstrap

A Roblox launcher window that combines Corestrap-style FastFlags and mods, Pirxcy skies and weather, custom caches, and a Spotify panel.

## Website and downloads

The website is in `docs/`. It is a static site with no external assets, ready for GitHub Pages.

- `docs/index.html` — full feature guide, system support table, setup steps and download buttons for Windows 10/11, macOS (Apple silicon and Intel) and Linux.
- `docs/downloads/` — locally built portable downloads and `SHA256SUMS.txt`. This folder is ignored by git, because the archives are larger than GitHub's file limit. On GitHub Pages the download buttons point to GitHub Releases instead.
- `.github/workflows/pages.yml` — publishes `docs/` to GitHub Pages when `main` changes.
- `.github/workflows/release.yml` — builds all four downloads on every `v*` tag and adds them to a GitHub Release.
- `PUBLISH.md` — the short steps to put the site and release online.

To look at the site on this PC:

```
python -m http.server 4173 --bind 127.0.0.1 --directory docs
```

Then open `http://127.0.0.1:4173/`.

Download files for version 1.0.0:

| System | File | Size |
| --- | --- | --- |
| Windows 10/11 x64 | `Knarstrap-1.0.0-Windows-x64.zip` | 113 MB |
| macOS Apple silicon | `Knarstrap-1.0.0-macOS-arm64.zip` | 98 MB |
| macOS Intel | `Knarstrap-1.0.0-macOS-x64.zip` | 102 MB |
| Linux x64 | `Knarstrap-1.0.0-Linux-x64.tar.gz` | 104 MB |

**System support:** the Windows build has the full Roblox feature set (launch, FastFlags, FPS Boost, Skies & Weather, Spotify on-PC controls and account tools). The macOS and Linux builds open the Knarstrap app window and the optional Spotify account tools. Roblox launch, FastFlags, FPS Boost and skies need Windows, Corestrap, rbxcache and Roblox Player.

## Run

```
npm install
npm start
```

## Build

To build the old Windows folder:

```
npm run package
```

This makes `dist/Knarstrap-win32-x64/`. Start the app with `dist/Knarstrap-win32-x64/Knarstrap.exe`. The folder is portable, so you can move it or make a desktop shortcut to it.

To build all four release archives (Windows, Linux, macOS Intel, macOS Apple silicon) into `docs/downloads/`:

```
npm run release
```

This needs Node.js 22 or newer and Python 3. It uses `@electron/packager` to make a portable app for each system, then packs each one and writes `docs/downloads/SHA256SUMS.txt`. Use `node scripts/build-releases.mjs --targets=win32-x64` to build only one target. Builds are not notarized or signed with a paid developer certificate. When the script runs on macOS, it ad-hoc signs `Knarstrap.app` with `codesign`; the GitHub macOS runner does this too.

## What each page does

- **Home**: Launch Roblox Player directly with your FastFlags already in place. Join a game by place ID or link (with optional private server code), save favorites, and see status and the FPS boost score.
- **FPS Boost**: One-click profiles (Max FPS, Potato, Balanced), an FPS cap picker (60, 120, 144, 240 or Uncapped), a texture quality picker (Game setting, Blurry, Low, Medium, High) and single switches: gray sky, blurry meshes, no shadows or lighting detail, no grass or terrain detail, low animation detail, no post-processing, no anti-aliasing, lowest graphics quality, exclusive fullscreen and the Direct3D 11 renderer. Blurry textures and Blurry meshes use the Fishstrap flag set, plus more. Every switch writes FastFlags to Corestrap's flag file. Knarstrap copies them into Roblox before each launch, so the settings apply without a Corestrap window.
- **Skies & Weather**: Apply animated skies from rbxcache. Also import `.pirxcy` skies and manage cache packs.
- **In-game weather** (on the Skies & Weather page): apply the Snow, Rain, Storm or Winter Night weather sky. It is client-side: Roblox's shader draws the weather in the game sky, and nothing is drawn over the screen. Some games use their own skybox and hide the sky shader.
- **FastFlags**: Presets and a full flag editor. Writes to Corestrap's `Modifications/ClientSettings/ClientAppSettings.json`. The next time Knarstrap starts Roblox, it copies these flags into the newest Roblox version folder.
- **Spotify**: Connect your Spotify account and search songs and playlists, then play them on the Spotify app on this PC. On Windows, also control the Spotify app through Windows media controls, with an optional mini overlay.

## Spotify setup (one time)

1. Open https://developer.spotify.com/dashboard and log in.
2. Create an app with any name.
3. In the app settings, add this Redirect URI exactly: `http://127.0.0.1:4381/callback`
4. Copy the Client ID into Knarstrap and click Connect.
5. Keep the Spotify app open on this PC. Playback control needs Spotify Premium. With a free account you can still search and open songs in the Spotify app.

## How it fits together

- **Launch and FastFlags**: Knarstrap reads FastFlags from Corestrap's `Modifications/ClientSettings/ClientAppSettings.json`. Before each launch it copies them into the newest Roblox version's `ClientSettings/ClientAppSettings.json` and starts `RobloxPlayerBeta.exe` directly. Roblox reads the flags on start and no Corestrap window opens. Joins also get the flags before the `roblox://` link opens. If Corestrap is not installed, FastFlags do not apply.
- **Skies, weather and cache packs**: rbxcache rewrites Roblox's shader pack and edits cached files on disk. Knarstrap runs rbxcache commands for you. Nothing is injected into Roblox.
- **Spotify**: OAuth PKCE with a loopback redirect and the Spotify Web API. The Client ID and tokens stay on this PC. On Windows, the on-PC controls use Windows media controls. The macOS and Linux builds only include the app window and Spotify account tools.
