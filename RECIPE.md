# Herdr Mod Atlas

A native, theme-aware catalog for installed Herdr mods, with explicit initial-load diagnostics, clipboard reports, English/Chinese UI and a compact detail view.

![Herdr Mod Atlas](preview.png)

## What you see

A 920 × 660 dialog using the current Herdr theme. A compact compass icon and product title anchor the header; a language toggle, refresh and close sit on the right. Below are a search field and five count-bearing filters: All, Custom, Built-in, Unknown and Issues. The wide view has a roughly 310-pixel list on the left and a scrollable detail column on the right. List rows show title, ID, available version and check state. Details show provenance, description, version, package when declared, entry files, path, shortcuts, metadata problems, copy actions and a load-check section. The footer reports the filtered count, refresh behavior and keyboard hints.

At widths below 720 logical pixels, show the list or the selected detail instead of squeezing both columns. Details include a back-to-list action, and filters wrap. Colors use semantic theme tokens, not a fixed light/dark palette.

## How it behaves

Ctrl+Shift+M or the command-palette entry opens the panel. Language defaults to Simplified Chinese and can be switched to English; language, scope and selection use mod-scoped persistent storage. Search combines space-separated terms over names, descriptions, IDs, versions, package names and paths. Unknown is a provenance filter; Issues concerns metadata problems, not security or all failed load checks.

Click a row to select it and open its compact detail. With the list focused, arrow keys and Home/End move selection; input submit transfers focus. Ctrl/Cmd+F focuses search and F5 refreshes. Escape or Close dismisses an overlay. Refresh rereads metadata and clears stale check results. Checks run one selected mod at a time and disable conflicting refresh actions. Success/failure stays visible with a timestamp and bounded output; a native spinner appears while a check runs. No polling is needed.

Copy path and Copy report write only when activated, with brief feedback. Clipboard reports include the selected mod, bindings and available check output, plus a statement that a pass covers initial loading only.

## Built from

The mod is mods/mod-atlas/, with a View default export in main.js. GPUI div/svg and gpui-base flex containers, InputState, Input and ScrollHandle provide native UI. catalog.js implements metadata-only scanning, schema/provenance checks, bounded concurrent reads, filters, shortcuts, plain check output and reports. i18n.js contains interface strings; preferences.js validates saved preferences. atlas.svg is the compass header icon, box.svg identifies rows.

Herdr APIs used include appHome, theme, keys, checking, props, closeOverlay, nextCommand and exec. The manifest sets place:none, dialog geometry, focusability and a discoverable palette entry. Explicit load checks execute herdr-app with argv [check, directory] and a 30,000-ms timeout. Clipboard output uses native Context.write_to_clipboard; feedback uses a one-shot native timer. There is no DOM, webview, Node API or network request in browsing.

## Watch out

Never import another mod while cataloging it. Directory/manifest/registry problems must not hide healthy neighbors or mislabel unknown provenance as custom. Declare missing versions honestly. Native fs metadata differs from Node Dirent: do not promise a filesystem security boundary.

checking() must prevent storage access, scans, tasks, focus changes and recursive checks. A check invokes target initialization and can have side effects; it is not a security audit or full behavior test. Native checking renders the initial state only, so loaded, compact and async-result states require separate testing. Fill-height and min-height constraints matter for scrollable native columns. Do not retain an event callback's context across async work; use the context supplied to a spawn or timer. After close, pending work must not notify or use released inputs.

The installer owns only its marked current/legacy mod directories. It preserves other settings and keys, refuses shortcut conflicts by default, backs up before replacement, and uses hashes to protect local runtime edits. Host-generated jsconfig.json and type declarations are excluded from distribution/hashes. Optimistic key checks and exception rollback cannot guarantee recovery from a process kill or power failure; a stale lock or staged directory then needs manual inspection.

## Done when

Metadata, filter, output-cleaning, preferences, UI lifecycle and installer migration/rollback tests pass. package.json and mod.json versions agree. Native herdr-app check passes. In an isolated Herdr window, loaded rows, languages, filters, compact details and an explicit check result render correctly without runtime errors. Public screenshots contain synthetic metadata and no private terminal content. Installed runtime hashes match the release, unrelated settings remain intact, and publication includes MIT license, documentation and an accurately described validation record.
