# Contributing

Bug reports and focused pull requests are welcome. For issues, include the Herdr App version, operating system, steps to reproduce, and relevant diagnostic output with private paths or secrets removed.

## Local checks

Use Node.js 20+ and Python 3.10+; no dependency installation is needed.

    npm test
    python3 -m unittest discover -s tests -p 'test_*.py' -v

With Herdr App available:

    herdr-app check mods/mod-atlas

Inspect the local Herdr-generated AGENTS.md, herdr.d.ts and gpui-kit.d.ts before changing native APIs. Do not add DOM, Node.js or browser assumptions to runtime code. Keep initial native checks free of file scans, storage writes, background tasks and nested checks.

Use temporary app directories for installer experiments. Do not restart or close a user's terminals to test a mod. Before updating screenshots, use an isolated test window with synthetic metadata and exclude private terminal contents.

## Scope

Keep browsing metadata-only. Checks must remain explicit and use an argument vector with a timeout. Preserve other mods, settings and shortcut bindings during install/update/uninstall. Installer failures need a targeted regression test that demonstrates restoration.

Changes to runtime behavior need matching English/Chinese strings where appropriate. Update RECIPE.md when the visible behavior changes and record native/manual validation limits accurately in VALIDATION.md.

## Releases

Keep package.json and mods/mod-atlas/mod.json versions equal. Run all tests and native checks, inspect the distribution for private data, and test installation plus uninstall in a temporary app home. Build an archive containing README files, LICENSE, RECIPE.md, preview.png, install.py, package.json, keys.json and mods/. Publish a version tag and attach that archive. GitHub Actions runs unit and installer tests; it does not include the native Herdr runtime.
