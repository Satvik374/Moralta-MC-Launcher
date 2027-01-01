# Changelog

All notable changes to Moralta are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Security

- **Verified self-updates** — the updater now only downloads an installer
  that is provably this repository's own release asset: a plain `.msi` file
  name (no path traversal, no batch-file breakouts), the canonical GitHub
  download URL for that name, redirects that stay on GitHub's asset hosts,
  an exact size match, and a SHA-256 check against the digest GitHub
  publishes for the asset — an asset with no digest is refused outright,
  never installed on origin and size alone. The release-page link is
  likewise only opened when it points at this repository on github.com.
- **Safe archive extraction** — restoring a world or mods backup, and
  importing a world zip, now validate every archive entry first (no escaping
  or absolute paths, no symbolic links, sane entry-count/size caps) and
  extract into a staging folder. The existing world/mods are only replaced
  after the archive extracted cleanly, so a corrupt or hostile backup can no
  longer delete your current data and then fail.
- **Renderer trust boundary** — the launcher window now runs sandboxed, can
  only ever display the launcher's own page (web links open in the system
  browser; other navigations are refused), and the preload bridge only
  exposes an explicit allowlist of IPC channels, with the main process
  refusing calls from any other page. Convenience channels were tightened
  too: opening a path only opens existing folders (never launches files),
  creating folders is limited to the launcher data folder, and reading or
  analysing logs is limited to the launcher and instance folders.

### Added

- **Fabric API comes with the instance** — creating a Fabric instance now installs
  Fabric API (and anything it requires) into its `mods` folder before you ever
  press Play, so mods work on the first launch instead of crashing on a missing
  dependency. Instance creation still succeeds offline; the mod simply is not
  there until the next install.
- **Dependencies complete themselves** — installing a mod now walks the whole
  required-dependency tree, not just one level, so a mod whose dependency has its
  own dependency still arrives playable. Failures are reported as warnings
  instead of aborting the install.
- **Saved AI chats** — every conversation with the assistant is written to
  `chats/<id>.json` in the launcher data folder as you go, reopens on your next
  visit, and is listed in a sidebar with its message count and age. Each new chat
  is named by the model (a five-word title from what you asked), and chats can be
  deleted from the list.
- **Images in the AI assistant** — attach a screenshot or photo from the paperclip
  button, paste one with <kbd>Ctrl</kbd>+<kbd>V</kbd>, or drop a file on the chat.
  Up to four images per message, scaled down to a 1568 px long edge before they
  are sent, so a crash dialog's text stays readable without uploading a 4K
  capture. The chat shows what you attached, and the model answers from the
  picture — a Java error box, a mod list, an in-game settings screen.
- **Launcher updates inside the app** — Settings → About now has a Check for
  updates button, and the launcher looks for a newer release on start-up (the
  toggle next to it turns that off). The newest GitHub release is compared with
  the installed version, its `.msi` is downloaded in the background with a
  progress bar, and a pop-up offers Install and restart: Moralta closes, runs the
  installer, and reopens on the new version by itself. Installation is blocked
  while Minecraft is running, and the release notes are one click away.

## [1.3.0] - 2026-12-02

### Added

- **Command palette** — <kbd>Ctrl</kbd>+<kbd>K</kbd> (or the hint in the title
  bar) opens a fuzzy search over every page, every instance — play, open, open
  its folder — and a few app commands such as switching the theme or opening the
  data folder. Arrow keys move, Enter runs, Escape closes; it works from any
  screen, including while an instance is open.
- **Screenshot browser** — every instance now has a Screenshots tab: the JPEGs
  and PNGs the game saved to `screenshots/`, newest first, with resolution and
  file size, a click-to-zoom viewer, an open-folder button and a delete action
  that moves the file to the recycle bin. Thumbnails are downscaled in the main
  process, so a folder of 4K captures stays cheap to render.
- **Instance library controls** — search across names, versions and loaders,
  filter by loader, sort by recently played, name, playtime or creation date, and
  star instances as favourites, which stay pinned above the chosen sort. The bar
  says how many of the library is showing and offers to clear filters when
  nothing matches.
- **Update all mods** — when checked updates exist, the mods tab grows a single
  button that installs every available update, reports how many landed, and
  keeps the first failure for you instead of stopping silently.
- **Log filtering** — the instance log view has a line filter (mod id, exception,
  block name) and a warnings-and-errors toggle with a live count, so a 6,000-line
  `latest.log` becomes the part that matters.
- **The AI assistant can act on your instances.** It now gets tools to list
  instances, search Modrinth, install mods, shaders, resource packs and
  datapacks into the instance you choose, list and toggle installed mods, and
  install a modpack as a new instance. Each reply lists what it did, as
  success or failure chips, and the instance list refreshes afterwards. Endpoints
  that reject tool calling fall back to plain answers.
- **Formatted assistant replies** — answers render as Markdown: headings, lists,
  bold and italic text, inline code, fenced code blocks for logs and links that
  open in your browser. Nothing from the model is injected as HTML.
- `SECURITY.md` with private vulnerability reporting, plus a Dependabot config
  and a CodeQL workflow so dependency and static-analysis checks run on every
  push.

### Changed

- **Interface polish and accessibility** — dialogs now close with Escape, lock the
  page behind them, take focus on open (the first form field, not the close
  button) and hand it back to the trigger on close, and only dismiss on a
  backdrop click that starts and ends on the backdrop. Navigation marks the
  current page with `aria-current`, toasts announce themselves through a polite
  live region, scrollbars and text selection follow the warm palette instead of
  the old blue-grey, the content column reserves its scrollbar lane so pages no
  longer shift, cards lift on hover and buttons press in slightly, and the OS
  reduced-motion setting is now respected alongside the in-app toggle.
- **Larger project screenshots** — the gallery in the mod, shader and resource
  pack details shows two 16:9 screenshots side by side instead of three small
  thumbnails, and drops to a single full-width column when the window is narrow.

### Security

- **adm-zip 0.6.1** (was `^0.5.16`) clears the advisories behind the OpenSSF
  Scorecard vulnerability findings in mod, pack and world archive handling:
  decompression bombs, extraction through symlinks, kept SUID/SGID bits,
  duplicate entry names and unchecked declared sizes. `@types/adm-zip` is gone
  because 0.6 ships its own types. The mod, modpack, natives and world code paths
  were re-tested against the new version.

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
