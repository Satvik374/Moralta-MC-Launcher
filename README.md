<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/banner-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/banner-light.svg">
  <img alt="Moralta — Minecraft: Java Edition launcher" src="./assets/banner-dark.svg" width="100%">
</picture>

<p align="center"><strong>A desktop launcher that keeps instances, content and crash logs in one window.</strong></p>

<p align="center">
  <a href="#what-it-is">What it is</a> &bull;
  <a href="#features">Features</a> &bull;
  <a href="#install">Install</a> &bull;
  <a href="#first-run">First run</a> &bull;
  <a href="#architecture">Architecture</a> &bull;
  <a href="#optional-integrations">Keys</a> &bull;
  <a href="#data-on-disk">Data</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/divider-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/divider-light.svg">
  <img alt="" src="./assets/divider-dark.svg" width="100%">
</picture>

## What it is

<table>
<tr>
<td width="62%" valign="top">

Moralta is an Electron launcher for **Minecraft: Java Edition**. It resolves Mojang version manifests itself, installs loader profiles, resolves a matching Java runtime, builds a classpath and starts the game — no external launcher involved.

Around that core it keeps the parts that usually live in browser tabs: a Modrinth browser with dependency-aware installs, a skin catalogue, world backups, a server list that pings, and a crash analyser that names the mod that broke your game.

There is also a **bot viewer**: point it at a server and it runs a headless [mineflayer](https://github.com/PrismarineJS/mineflayer) bot, streaming what that bot sees through [prismarine-viewer](https://github.com/PrismarineJS/prismarine-viewer) — world, position, health, players and chat — inside the launcher window instead of a separate browser tab.

The interface is built to stay quiet: warm charcoal surfaces, copper accents, hairline rules, Bahnschrift headings. No glass, no glow, no gradient soup.

</td>
<td width="38%" valign="top">

**AT A GLANCE**

- Electron 33 &middot; React 18 &middot; TypeScript
- Context-isolated main / preload / renderer
- All network calls in the main process
- Secrets encrypted with `safeStorage`
- Local JSON store, no account server
- NSIS installer, Windows target

</td>
</tr>
</table>

## Features

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/features-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/features-light.svg">
  <img alt="Features: instances, mods and modpacks, shaders, skins, worlds and servers, diagnostics" src="./assets/features-dark.svg" width="100%">
</picture>

<details>
<summary><strong>How do I get around without the mouse?</strong></summary>

Press <kbd>Ctrl</kbd>+<kbd>K</kbd> anywhere and type: pages (`browse`, `logs`),
instances (`play fabric`) and commands (`light theme`, `data folder`) are one
list, ranked by substring match. <kbd>↑</kbd>/<kbd>↓</kbd> move, <kbd>Enter</kbd>
runs, <kbd>Esc</kbd> closes. The same shortcut is printed in the title bar on
first run.

Inside an instance, the Screenshots tab shows captures from the game's
`screenshots/` folder at full resolution in the lightbox, and the Logs tab filters
lines live, with a toggle that keeps only warnings, errors and stack traces.

</details>

<details>
<summary><strong>How does importing from another launcher work?</strong></summary>

On first launch Moralta looks for the Minecraft Launcher (`.minecraft`), Prism, PolyMC, MultiMC, ATLauncher, SKLauncher, GDLauncher, the Modrinth App, CurseForge and Technic, and lists what it finds with the version and loader of each instance. Launchers that wrap their game folder keep it beside their metadata, so each profile folder is searched one level down for a `minecraft`, `instance` or `.minecraft` directory. Importing copies each instance's `mods`, `resourcepacks`, `shaderpacks`, `config`, `options.txt` and `servers.dat` into a new Moralta instance; worlds, screenshots and the original files are left alone. Version and loader come from the launcher's own metadata (`mmc-pack.json`, `minecraftinstance.json`, `profile.json`), falling back to the first jar's loader markers — if nothing is found, the newest release is assumed and the summary says so. See `src/main/lib/imports.ts`.

</details>

<details>
<summary><strong>Which loaders are supported, exactly?</strong></summary>

`vanilla`, `fabric`, `quilt`, `forge`, `neoforge` and `optifine`, each with its own loader version list pulled per Minecraft version from `src/main/lib/installer.ts`. Forge and NeoForge get their profile JSON rewritten into the launcher's own version chain so arguments and libraries match what the game expects.

</details>

<details>
<summary><strong>What happens when a shader has no build for my instance?</strong></summary>

The picker is filtered by the instance's Minecraft version and loader before it renders, so you only ever see builds that will actually load. If no build matches, the panel says so instead of offering a broken download.

</details>

<details>
<summary><strong>How does crash analysis work?</strong></summary>

`src/main/lib/crash.ts` parses `latest.log` and the crash report, then scores causes by confidence — missing dependency, loader mismatch, driver and GL errors, out-of-memory, duplicate mods. Each cause carries an ordered fix list, and the fixes that can be automated appear as buttons that jump to the right screen.

</details>

## Install

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/install-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/install-light.svg">
  <img alt="bun install, bun run dev, bun run dist" src="./assets/install-dark.svg" width="100%">
</picture>

<!-- Step: install -->

**Or from the npm registry** — `npm i -g moralta-launcher`, then run `moralta`. The published package ships the compiled app (`out/`) plus a small launcher shim and pulls Electron as a dependency; it is about 220 kB unpacked from npm, with Electron fetched during install. If you want Start-menu entries and an uninstaller, build the MSI installer with `bun run dist` instead.

<details>
<summary><strong>Requirements</strong></summary>

- **Bun** — the project ships a `bun.lock`; npm and yarn work too but are not what the lockfile is written for.
- **Node 18 or newer** — only for tooling; the app runs on Electron's bundled Node.
- **Windows** — the packaged target is an MSI installer. `bun run dev` runs anywhere Electron does.
- **A Minecraft account** — Microsoft sign-in, or an offline profile if you are playing singleplayer or on a server that allows it.

</details>

## First run

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/steps-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/steps-light.svg">
  <img alt="Four steps: account, instance, content, launch" src="./assets/steps-dark.svg" width="100%">
</picture>

1. **Account** — Sign in with Microsoft (device-code flow, no password ever touches the app) or add an offline profile.
2. **Instance** — Pick a Minecraft version, a loader, and a RAM range. Each instance is a self-contained folder with its own `mods`, `shaders`, `saves` and options.
3. **Content** — Search Modrinth from the Browse tab, install shaders and resource packs into the active instance, or import a `.mrpack`.
4. **Launch** — Preflight checks Java, the account and the build before the game starts; anything missing is listed with a fix rather than thrown at you as a stack trace.

## Architecture

<table>
<tr>
<td width="33%" valign="top">

**Main**

`src/main`

Every privileged operation: manifests, downloads, filesystem, process spawn, token refresh, log parsing. Exposes typed IPC handlers through `src/main/ipc.ts`.

</td>
<td width="33%" valign="top">

**Preload**

`src/main/preload.ts`

One `contextBridge` surface. `nodeIntegration` is off and `contextIsolation` is on; the renderer only sees method calls, never `require`.

</td>
<td width="33%" valign="top">

**Renderer**

`src/renderer`

React + Zustand. Pages per feature, a shared `api` wrapper over the bridge, one stylesheet of design tokens in `global.css`.

</td>
</tr>
</table>

```text
src/
├─ main/
│  ├─ index.ts          window, single-instance lock, lifecycle
│  ├─ ipc.ts            every IPC handler, one place
│  ├─ preload.ts        the only bridge to the renderer
│  └─ lib/
│     ├─ mojang.ts         version manifest + library resolution
│     ├─ installer.ts      loader profiles, asset index, natives
│     ├─ java.ts           runtime detection, Mojang JRE download
│     ├─ launch-service.ts preflight, classpath, process, crash hook
│     ├─ auth.ts           device-code sign-in, token refresh
│     ├─ mods.ts           Modrinth/CurseForge search and installs
│     ├─ modpacks.ts       .mrpack and CurseForge pack import/export
│     ├─ worlds.ts         backups, restore, export, screenshots
│     ├─ servers.ts        status ping, MOTD, LAN discovery, servers.dat
│     ├─ skins.ts          skin catalogue, account and local apply
│     ├─ crash.ts          log parsing, cause scoring, diagnostics zip
│     ├─ performance.ts    packing profiles and their mod sets
│     ├─ ai.ts             assistant prompts and tool calls over OpenAI-compatible APIs
│     └─ store.ts          JSON database, encrypted secrets
├─ renderer/
│  ├─ pages/            Dashboard, Instances, Browse, Skins, Worlds, …
│  ├─ components/       Lightbox, VersionPicker, Splash, Monitor, …
│  ├─ store/app.ts      Zustand store and launch state
│  └─ styles/global.css design tokens and layout
└─ shared/
   ├─ types.ts          domain types shared by both sides
   └─ defaults.ts       default settings
```

## Scripts

| Command | What it does |
| --- | --- |
| `bun run dev` | Verify/repair the Electron binary, then `electron-vite dev` — main-process reload, renderer HMR |
| `bun run setup` | Verify/repair the Electron binary download only |
| `bun run build` | Compile main, preload and renderer into `out/` |
| `bun run start` | Preview the current build |
| `bun run typecheck` | `tsc --noEmit` for both node and web projects |
| `bun run dist` | Build, then package the NSIS installer into `release/` |

## Optional integrations

None of these are required to launch vanilla Minecraft. All three are set in **Settings → Integrations** and live only on your machine.

| Setting | Needed for |
| --- | --- |
| `microsoftClientId` | Microsoft sign-in — bring your own Azure application ID (device-code public client, no secret) |
| `curseforgeKey` | CurseForge search and installs; without a key the app falls back to Modrinth and says so |
| `aiKey`, `aiBaseUrl`, `aiModel` | The built-in assistant; any OpenAI-compatible endpoint works, including local models. With tool calling it can search Modrinth and install mods, shaders and resource packs into the instance you select |

## Data on disk

Everything lives in Electron's `userData` directory — `%APPDATA%\Moralta` on Windows:

```text
instances/     one folder per instance (mods, shaders, saves, logs)
versions/      resolved version chains and libraries
assets/        game asset objects, shared across instances
java/          downloaded runtimes
backups/       world, mod and instance archives
skins/         imported and applied skins
diagnostics/   exported diagnostic bundles
logs/          launcher logs
```

Account tokens and API keys are encrypted with Electron's `safeStorage` before they are written, and are never sent to the renderer — `accounts:list` strips both tokens, and API keys are read only inside the main process. There is no analytics, no telemetry and no account server; deleting the folder resets the launcher.

## Troubleshooting

**`Error: Electron uninstall`** when starting the dev server — `npm install` finished but Electron's binary download (its postinstall step) didn't: an interrupted install, antivirus, a slow network, or `--ignore-scripts` can all cause it. `npm run dev` now self-heals by re-running Electron's installer when the binary is missing. To repair manually:

```powershell
npm rebuild electron
# or, if that doesn't take:
Remove-Item -Recurse -Force node_modules\electron
npm install
```

Still failing? Check antivirus/firewall (it may block the download or quarantine `electron.exe`), or use a mirror on slow/blocked networks: `$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"; npm install`.

## Limitations

- The packaged target is Windows only. The code is platform-neutral but no macOS or Linux artifact is produced.
- Builds are unsigned, so Windows SmartScreen will warn on first run.
- CurseForge requires your own API key; Modrinth needs none.
- The AI assistant spends your own API credits, with no server-side proxy. A plain question is one request; a message that installs something takes a few more, up to four tool rounds plus a closing summary.
- The bot viewer connects in offline mode, so it only joins servers that allow unauthenticated logins (LAN, local test servers, `online-mode=false`).
- The viewer binds its local port on all interfaces, as prismarine-viewer's server does; it is not exposed past your machine unless your firewall allows it.

## License

MIT. See [LICENSE](LICENSE) — the same terms are declared in `package.json`.

<p align="center"><sub>Moralta is not affiliated with Mojang or Microsoft. Minecraft is a trademark of Mojang Synergies AB.</sub></p>
