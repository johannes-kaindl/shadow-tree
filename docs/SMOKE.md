---
plugin: shadow-tree
bereich: internal
summary: "Runs with npm run smoke:gui -- --port 9350 against a second Obsidian instance with its own profile (recipe in the header of scripts/gui-smoke.ts; Dach-AGENTS.md § Staging-Vaults)."
---

# GUI smoke checklist (maintainer material)

Runs with `npm run smoke:gui -- --port 9350` against a second Obsidian instance with its own profile (recipe in the header of `scripts/gui-smoke.ts`; Dach-AGENTS.md § Staging-Vaults). The fixture vault is `fixtures/vault/` and is rebuilt by `npm run smoke:gui -- --setup`.

## Check points

| # | What is measured | How |
|---|---|---|
| 0 | Plugin loaded, restricted mode of a fresh profile lifted | `app.plugins.plugins["shadow-tree"]` exists after `setEnable(true)` |
| A | `repo-empty` (only `src/index.ts` plus a `node_modules/tiny-dep/README.md` that must not count) is hidden | `getComputedStyle(.nav-folder-title[data-path="repo-empty"]).display === "none"` |
| B | `repo-notes/node_modules` is hidden although it contains a README; `repo-notes` and `repo-notes/docs` stay visible | folder expanded, display values compared |
| B2 | `repo-notes/dist` is hidden by the default pattern `dist` | display none |
| C | `repo-deep` down to `a/b/c` (one note three levels down) stays visible | display of `repo-deep` and `repo-deep/a/b/c` |
| D | pin "always show" on `repo-empty` reveals it, removing the pin hides it again | `plugin.setPin(...)`, display polled |
| E | toggle command reveals everything, ribbon tooltip names the state, `aria-pressed` flips, second toggle hides again | `executeCommandById("shadow-tree:toggle-hidden-folders")` |
| F | creating a note in `repo-empty` reveals it, trashing the note hides it again | `vault.create` / `fileManager.trashFile`, display polled up to 5 s |
| H | occlusion probe: the `repo-notes` title row is hit at its own centre (the name keeps `elementFromPoint`); measured with the bridge building block `messeErreichbarkeit` (`tools/obsidian-cdp/pflichtpunkte.ts`) with `scrollen: false` and an explicit `ohneUeberlauf` reason (file explorer: no growing output area) | run before G so no settings window covers it |
| G | settings tab: help row first, "Currently hidden" names 3 folders, the Sync status line shows one of its states | settings window attached via CDP |
| G2 | Sync write path (`setIgnoreFolders`) | **not measured** in the fixture vault (no Sync account); accepted by the maintainer on 2026-10-03 in a vault with an active Sync account (exclusion list correct in both directions) |
| Settings file 1 to 8 | `data.json` readable, half written, empty, started over with the button (half-written and empty file), renaming fails, missing, only `{}`. With an unreadable file the plugin does not start and leaves the file alone; folders it has excluded from Obsidian Sync stay excluded in every case | shared check `pruefeEinstellungsdatei` (`tools/obsidian-cdp/einstellungsdatei.ts`), Obsidian Sync replaced by a stand-in; it measures what Shadow Tree asks Sync to do, not what Sync does |
| Second device 1 to 4 | Another device has started over with default settings, and only its file arrives here. A folder pinned on this device stays excluded from Obsidian Sync, with the switch off, on again, and when the file arrives while the plugin is off; a pin removed in the usual way still takes the folder off the list | the file is written from outside through the file system; Obsidian Sync replaced by the same stand-in |

The counter-probe disables the empty-folder rule in the vendored `src/vendor/kit-app/shadow-tree/core/evaluate.ts` (`if (false && rules.hideEmpty …)`, restore by re-vendoring), redeploys and restarts the second instance. Expected red: A, D, E (count 2 instead of 3), F, G; expected green: 0, B, B2, C, H.

## Runs

| Date | Obsidian | Result | Counter-probe | Notes |
|---|---|---|---|---|
| 2026-09-30 | 1.14.3 (second instance, profile `/tmp/obs-test-shadow-tree`, port 9350) | 10 green · 0 red · 0 skipped · 1 not measured (G2), denominator 11 | red at A, D, E, F, G; green at 0, B, B2, C, H — as expected | First run had 3 driver errors (UI language was German, H ran with the settings window open): fixed in the driver, not the plugin. The counter-probe showed that B2 measures the `dist` pattern, not emptiness; the label was corrected. |
| 2026-09-30 (after review fixes) | 1.14.3 (second instance, fresh process, English interface) | 10 green · 0 red · 0 skipped · 1 not measured (G2), denominator 11 | not repeated (counter-probe of the same morning holds; the evaluator change tightened A: `repo-empty` now carries a README inside `node_modules` and stays hidden) | Kit 0.46.0 vendored (`installFolderHide` with a list), text fields commit on blur, Sync exclusion only for pattern/pin reasons, live Sync status (G now shows "not connected to a remote vault" instead of the cached initial state). |
| 2026-10-25 | 1.14.5 (second instance, fresh process, English interface, port 9568) | 10 green · 0 red · 1 skipped (G2, no Sync account) · 0 not measured, denominator 11 | local mutation, not committed: the selector of H changed to the hidden `repo-empty` title (no area) turns H red with „(keine Flaeche)“ (9 green · 1 red · 1 skipped · 0 not measured); reverted | H now runs through `messeErreichbarkeit` instead of a local `elementFromPoint` call (reporting point `TREIBER-PFLICHT` of `tools/treiber_check.py` closed); the point name and the denominator are unchanged |
