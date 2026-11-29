# Changelog

All notable changes to Moralta are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.2.0] - 2026-11-29

### Added

- **Import from another launcher** — the first launch offers to bring existing
  Minecraft data over. Moralta detects the Minecraft Launcher, Prism, PolyMC,
  MultiMC, ATLauncher, GDLauncher, the Modrinth App, CurseForge, Technic and
  SKLauncher, and shows each instance with its Minecraft version, loader and mod
  count.
  - Profiles whose game folder sits inside the instance folder (SKLauncher,
    GDLauncher) are resolved, and a version is read from the profile name when a
    launcher stores no metadata for it.
  Importing creates a Moralta instance per profile and copies its settings
  (`options.txt`, `optionsof.txt`, `optionsshaders.txt`, `servers.dat`), mods,
  resource packs, shader packs and mod configs. Worlds, screenshots and the
  source installation are never touched.
- `import:detect` and `import:run` IPC channels, and an `importOffered` setting so
  the prompt appears once.

### Changed

- **App icon** — a dark rounded tile with an amber M replaces the default Electron
  logo in the window, the taskbar, the installer and the executable
  (`build/icon.png`, `build/icon.ico`, generated from `build/icon.svg`).
- **Windows installer** — `npm run dist` now builds an MSI
  (`release/Moralta 1.2.0.msi`) with a per-user install and desktop plus
  Start-menu shortcuts, so the launcher installs like a normal Windows program
  instead of being started from npm.

### Notes

- `electron` is listed under `optionalDependencies` instead of `dependencies`:
  electron-builder refuses to package a project that declares it as a production
  dependency, while npm still installs it for the `moralta` CLI. It is excluded
  from the asar with `!**/node_modules/electron`.
- The installed app is roughly 1 GB, mostly `minecraft-data` and
  `prismarine-viewer`, which the bot viewer needs at runtime.

## [1.1.0] - 2026-11-29

### Added

- **Bot viewer** — connect a headless bot to a server and watch its world inside
  the launcher (`src/main/lib/bot-viewer.ts`, `src/renderer/pages/Viewer.tsx`).
  - [prismarine-viewer](https://github.com/PrismarineJS/prismarine-viewer) renders
    the bot's view in an iframe, first-person or bird's-eye, with a configurable
    view distance.
  - Live readouts for position, dimension, health, food, players and entity count,
    alongside the bot's chat, join and death events.
  - Server address (`host` or `host:port`), bot username and an optional Minecraft
    version; when the version is left blank it is detected from the server.
  - The bot connects in offline mode and respawns automatically after dying.
  - Connection settings persist between sessions.
- `bot:start`, `bot:stop` and `bot:status` IPC channels plus a `bot:status` event.
- Dependencies: `mineflayer` 4.39 and `prismarine-viewer` 1.33.

### Fixed

- The viewer canvas stayed black while the launcher window was occluded. Chromium
  pauses `requestAnimationFrame` for throttled windows, so the main window now
  sets `backgroundThrottling: false` and the render loop keeps running.
- The position readout in the viewer HUD clipped long coordinates; that cell now
  gets a wider column.

### Notes

- `prismarine-viewer` requires the native `canvas` module at import time for a
  label path only its browser renderer uses, and does not declare it as a
  dependency. The main process stubs that single export before the first
  `require`, so no Electron/Cairo rebuild is needed.

## [1.0.1] - 2026-11-29

### Added

- MIT `LICENSE` file.

### Changed

- The README licence section now links to the file instead of noting its absence.

## [1.0.0] - 2026-11-29

### Added

- First release: instance management, Java runtime handling, Modrinth browsing,
  mod and modpack installs, skins, world backups, server pings, crash analysis and
  the AI assistant.
