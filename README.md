# Herdr Mod Atlas

A native mod catalog and load diagnostics panel for Herdr App.

[简体中文](README.zh-CN.md) · [Install](#install) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)

Find what is installed, understand where it came from, and check a selected mod without leaving Herdr. The interface supports English and Simplified Chinese and follows the current Herdr theme.

![Herdr Mod Atlas](preview.png)

## Features

- Search names, descriptions, versions, package names and installation paths.
- Filter all mods, custom mods, built-ins, unknown provenance, or metadata issues.
- Inspect versions, entry points, package metadata and keyboard shortcuts.
- Copy a selected mod's path or diagnostic report to the clipboard on demand.
- Run Herdr's native load check for a selected mod, with a 30-second timeout.
- Remember language, filter and selection between openings through Herdr storage.
- Use a two-column panel or a compact list/detail view at narrower widths.
- Install and update with backups, shortcut conflict detection and local-edit protection.

## Requirements

- Herdr App with native JavaScript mods. Development and native validation use Herdr App 0.1.18 on Linux.
- Python 3.10 or later for the installer; herdr-app must be available on PATH.
- Node.js 20 or later only for development tests. The mod itself does not need Node.js or npm packages.

Other Herdr versions and operating systems need their own native smoke test; compatible APIs are required.

## Install

    git clone https://github.com/ecoreal/herdr-mod-atlas.git
    cd herdr-mod-atlas
    python3 install.py

Open with Ctrl+Shift+M or search the command palette for “Herdr Mod Atlas” / “插件图鉴”. You can also open it with:

    herdr-app do mod.open '{"name":"mod-atlas"}'

The installer validates the mod first, copies only its own runtime files, and merges the shortcut into the current keys file. It backs up existing files under the chosen app home's backups/mod-atlas/ directory. It supports HERDR_APP_HOME or an explicit --app-home PATH.

If Ctrl+Shift+M is already assigned to something else, installation stops. To install without adding that shortcut:

    python3 install.py --no-shortcut

Update from an inspected checkout:

    git pull --ff-only
    python3 install.py

An owned installation of the earlier “Mod Inspector” is migrated to Mod Atlas, including its opening shortcut. Existing installations without file hashes are backed up before migration. Future updates compare recorded SHA256 hashes and refuse to overwrite local edits unless you explicitly use --force. Review or back up those edits first.

Uninstall:

    python3 install.py --uninstall

Uninstall removes this install's opening shortcuts, preserves unrelated mods/settings, and creates a backup. It also refuses to discard detected local edits without --force. Consult python3 install.py --help for all options.

Herdr-generated editor configuration and type declarations are excluded from runtime hashes. Concurrency checks are optimistic for external editors. Exception rollback is tested; forced termination or a power failure may require inspecting a leftover install lock or staging directory before retrying.

## How checks and reports work

Browsing reads mod metadata and does not import or run another mod's JavaScript. No network requests, background update service, npm dependencies or telemetry are included. Provenance describes the local Herdr registry; it does not establish the author or trustworthiness of a mod. If that registry is missing or malformed, entries are shown as unknown.

“Run check” explicitly launches herdr-app check for the selected directory. This can execute the target mod's initialization code. A successful result covers initial loading; it is not a security audit or proof that every asynchronous feature, hook or session restoration mechanism works. Refresh clears previous check results.

“Copy report” writes only the selected mod's metadata, shortcuts and available check result to your clipboard. The report can include your local installation path and error output: review it before sharing it publicly. Nothing is uploaded by the mod.

The panel catalogs local mods. It does not install marketplace mods, automatically update them, or restore coding-agent sessions.

## Development

    npm test
    python3 -m unittest discover -s tests -p 'test_*.py' -v
    herdr-app check mods/mod-atlas

Tests cover metadata failures, filtering, check-mode isolation, view lifecycle and installer migration/rollback using temporary directories. Native checking does not exercise later async UI states; verify those in an isolated Herdr window before declaring a new release fully smoke-tested. See [VALIDATION.md](VALIDATION.md).

Runtime source lives in mods/mod-atlas/. [RECIPE.md](RECIPE.md) describes the native UI and its behavior. The mod uses GPUI directly; there is no HTML, webview or Node runtime inside Herdr.

## License and attribution

MIT © 2026 ecoreal. This is an independent community project and is not affiliated with or endorsed by Herdr. Herdr and GPUI belong to their respective owners. Runtime source, the compass icon and the installer in this repository are provided under the project license.
