# Security Policy

## Supported versions

Only the latest released version of the launcher receives security fixes. Older
versions are supported on a best-effort basis; upgrading is always recommended.

| Version | Supported          |
| ------- | ------------------ |
| 1.2.x   | :white_check_mark: |
| < 1.2   | :x:                |

## Reporting a vulnerability

Please do **not** open a public issue for a security problem.

Use GitHub's private vulnerability reporting on this repository:
<https://github.com/Satvik374/Moralta-MC-Launcher/security/advisories/new>

Include as much of the following as you can:

- the launcher version (shown in the app and in the MSI file name) and your OS,
- what the issue allows an attacker to do, and who has to be involved,
- exact steps to reproduce, or a proof-of-concept file/archive,
- any relevant logs from `%APPDATA%\Moralta\logs`.

You will get an acknowledgement within a few days. Once the report is confirmed
a fix is prepared, a GitHub Security Advisory is published, and credit is given
in the advisory and the changelog unless you ask to stay anonymous. There is no
bug bounty.

## Scope

In scope — issues in this repository's own code and packaging:

- the Electron main process, its IPC handlers and preload bridge, and the
  renderer's handling of untrusted data (mod metadata, pack manifests, skins),
- archive handling: mod jars, resource/shader packs, `.mrpack` and CurseForge
  modpack archives, world backups and imports,
- downloads: integrity of game files, libraries, assets and modpack files,
- how the launcher stores credentials and talks to Microsoft/Modrinth/CurseForge.

Out of scope:

- vulnerabilities in Minecraft itself, Mojang/Microsoft accounts and services, or
  in mods, modpacks and resource packs published by third parties,
- findings that require an attacker to already have code execution, local admin
  rights, or a modified build of the launcher,
- advisories that only affect development-only tooling and never ship in the
  installed application,
- missing hardening features (code signing, update signatures) reported without
  a concrete attack.

## Hardening notes

Installers are currently **not code-signed**, so Windows SmartScreen may warn on
first run. Only install an MSI obtained from this repository's releases page; do
not trust copies offered anywhere else. The in-app updater enforces this:
it only downloads this repository's own release asset (canonical GitHub URL,
redirects confined to GitHub asset hosts), checks the exact size, and verifies
the SHA-256 digest GitHub publishes for the asset (an asset with no digest
is refused, never installed on origin and size alone), before the
installer is ever run.

The renderer runs sandboxed with context isolation and no Node integration.
The window can only display the launcher's own page — web links open in the
system browser and other navigations are refused — and the preload bridge
exposes only the IPC channels listed in `src/shared/ipc-guard.ts`, with the
main process additionally refusing IPC calls whose sender is not the launcher
page. Microsoft account tokens are encrypted at rest with Electron's
`safeStorage` (OS keychain/DPAPI) when available.
