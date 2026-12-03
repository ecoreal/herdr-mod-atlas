# Validation — 0.2.0 (2026-12-03)

## Automated checks

- Node.js 24.14.1: 30 tests pass, covering metadata failures, provenance, search/filtering/counts, shortcut parsing, bounded/sanitized check output, reports, check-mode isolation, preference validation, UI lifecycle and compact layout branches.
- Python 3.13.16: 30 installer tests pass, using temporary directories and mocked native validation. Coverage includes migration, shortcut conflicts, local edits, concurrent key changes, rollback, symbolic-link refusal, generated-file exclusion and source/target overlap.
- Native Herdr App 0.1.18 checks pass for both the source mod and the installed mod on Linux.
- Package and manifest versions, product name, palette target, shortcut and MIT license agree in an automated metadata test.
- A Python 3.10 cloud run exposed a test-mocking difference: pathlib caches its OS accessor in that version. The directory-failure test now patches Path.replace directly so the same rollback is exercised on every supported Python.

## Local installation verification

- Migrated an owned 0.1.0 Mod Inspector installation to Mod Atlas 0.2.0 with an installer backup.
- Verified seven installed runtime files against source SHA256 hashes and the new install marker.
- Verified the old owned mod folder was removed and Ctrl+Shift+M now opens mod-atlas.
- Compared the entire key map: only the old opening target changed. Eleven protected files (settings, layouts and the separate Agent resume installation) kept their previous hashes.
- No live user window, terminal, core service or agent session was restarted or closed for these checks.

## Native visual smoke test

- Started a disposable Herdr 0.1.18 window in Xvfb with its own HOME, app directory, runtime and core. No user session was used.
- Loaded the final mod against synthetic metadata: Mod Atlas, Quick Notes and Workspace Tools, alongside 21 shipped components.
- The custom filter displayed three rows, and the selected Mod Atlas native check completed successfully. The isolated app reported no runtime errors.
- Captured and visually inspected preview.png, a genuine 920 × 660 crop of the plugin. It contains synthetic temporary paths and no private terminal content. Detail contents below the fold use the native scroll area.
- The release ZIP was unpacked into a temporary directory and installed, updated and uninstalled using real native validation. Unrelated keys and settings survived, and generated editor files were absent from the archive.

## Limits

Native herdr-app check validates initial rendering, not all asynchronous behavior. UI unit tests use a native-element adapter, so they do not establish pixel-perfect layout or native clipboard integration. A pass from the plugin's own check action has the same initial-load limit and is not a security audit.

Installer rollback covers handled exceptions and optimistic checks for external key edits. A process kill or power failure can leave an install lock or staged directory requiring manual recovery. Metadata provenance reflects the local Herdr registry and does not prove origin or integrity.

GitHub Actions uses Node.js 20/24 and Python 3.10/3.13; it does not install the Herdr native runtime. Its run result is separate from the local checks recorded above.
