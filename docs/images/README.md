# Recording contract — README images

This folder holds the images that `README.md` and `README.de.md` embed. This file is the **contract**: which images exist, what each must show, which class it belongs to, and how to record them again reproducibly. `readme_lint.py` (workspace tool, run as `npm run shots:check`) compares contract ↔ files ↔ README embeds.

The plugin has no view of its own: the hero clip and two images show Obsidian's file explorer, one image shows the settings tab. The images come from the fixture vault, the clip from the listing vault (§ Store listing). Since Obsidian 1.13 the settings tab is a window of its own; the recipe captures it through a second CDP connection.

## Status

**2026-09-30: the images recorded** in a second Obsidian instance (own profile `/tmp/obs-test-shadow-tree`, port 9350, Obsidian 1.14.3, English interface, dark theme following the system) against the fixture vault in `../../fixtures/vault/` (the same fixture the GUI smoke uses; one fixture, one truth). Every image is looked at after recording.

## Images

| Datei | Klasse | referenziert von | muss zeigen |
| --- | --- | --- | --- |
| `hero-clip.webp` | hero-video | `README.md`, `README.de.md` | The README clip from clipwerk (`plugins/shadow-tree`, built with `bin/plugin-stueck shadow-tree`) from the recording `verstecken` (§ Store listing; recording commit `4e48dba`, Shadow Tree 0.6.2, Obsidian 1.16.2): all folders visible, click on the eye, empty and ignored folders disappear, right-click on `Archive`, **Shadow Tree: always hide**, `Archive` disappears. Each action is announced before it happens. 1280 px wide, animated WebP. Not recorded by `npm run shots`. |
| `revealed.png` | feature | README § Features | The same explorer after the toggle: `repo-empty` (with `src`), `repo-notes/node_modules` and `repo-notes/dist` are drawn again; the ribbon shows the open eye. The claim: one click brings everything back. |
| `settings.png` | feature | README § Features | The settings window, top part: the **Help** row, the **Rules** group (Hide empty folders on, Relevant file types `md, canvas, base`, Ignore patterns with the defaults) and, scrolled into view, **Currently hidden** with the three folders and their reasons (`empty`, `pattern node_modules`, `pattern dist`). |
| `context-menu.png` | feature | README § Features | The folder context menu opened on `repo-notes/docs` in the explorer, with the two entries **Shadow Tree: always show** and **Shadow Tree: always hide** visible among Obsidian's own entries. |

## Fixture and recipe

- Fixture: `fixtures/vault/notes/` (three example repositories, generic English content) and `fixtures/vault/obsidian/` (only this plugin enabled; the theme follows the system, the images were taken in dark mode).
- The plugin's own data is the **delivery state**: no pins, default patterns. The recipe toggles the reveal switch for `revealed.png` and switches it back.
- `context-menu.png`: on macOS Obsidian draws context menus as **native** menus, which no screenshot can capture. The recipe listens to `file-menu`, sets `useNativeMenu = false` for that one menu and opens it through the explorer's own method; the entries and their order are the real ones, only drawn as HTML.

```bash
npm run build && npm run shots -- --setup        # build the vault from the fixture
# start the second instance with that vault and English interface (obsidian.json "language": "en" AND
# localStorage["language"] = "en"), own --user-data-dir, own debug port 9350
npm run shots -- --port 9350 [--only revealed|settings|context-menu]
npm run shots:check                              # must report no findings
```

The recipe sets the main window to 1200×760 and aborts with a message if the interface language is not English.

## Store listing

The pictures for the Obsidian store and the README clip are composed in clipwerk from recordings of this repo, made by `scripts/listing.ts` (`npm run listing`). It never touches the images above. The output (`out/listing/`) is not tracked; next to each picture lies a JSON file with its size, the font size of the main spot, commit, versions and date.

State: default theme in dark. Desktop: a window 800 × 408 with the ribbon and the file explorer (300 px) as the recorded column, the vault name **Home** at the bottom, **Native menus** switched off, three image pixels per CSS pixel. Phone: Obsidian's mobile emulation, 440 × 956, four image pixels per CSS pixel. The emulation is not the device, and hiding has not been checked on a phone; no picture claims a gesture.

The vault is its own throwaway vault, built from `fixture/listing/` (notes plus `beilagen.mjs`, which adds two photos, a PDF and the empty folder `Recipes`). The driver adds the ignore pattern `*backup*`, sets and removes the pin on `Trips/Archive`, and restores the delivery settings at the end. Every state is checked before it is recorded (which rows the tree draws, the pin, the reasons in the list, unchanged files on disk); a run that does not reach it fails and leaves no picture. Every name, reason and control must also end at least 8 px inside the right edge of its picture, uncut and uncovered; `gruende` is checked in the finished image as well. The settings window is recorded at Obsidian's own minimum width of 600 px.

| Recording | Must show |
|---|---|
| `verstecken/` | Sequence: all folders visible, click on the eye, right-click on `Trips/Archive`, **Shadow Tree: always hide**. |
| `gruende` | Settings, **Currently hidden**: five folders with the reasons empty, pattern `*backup*` and pinned. |
| `ergebnis` | The tree with rules and pin: Household, Trips and three notes. |
| `vorher`, `nachher` | The upper rows with all folders visible and with the rules applied (no pin). |
| `bedienung` | The folder menu on `Trips/Archive` with both Shadow Tree entries. |
| `<name>-mobil` | The tree on the phone, whole screen; folders collapsed for `vorher` and `nachher`. |
| `pins-mobil` | Settings on the phone: only the pin row (`Trips/Archive`, **Always hide**). |
| `regeln-mobil` | Settings on the phone: the rules with the **Ignore patterns** field (`*backup*`, `Templates`, `Exports` for this picture only). |
| `gruende-mobil` | The **Currently hidden** list on the phone. |

```bash
export VAULT=Home                                   # messlauf.sh opens $STAGING_VAULTS_DIR/$VAULT
npm run build && npm run shots -- --setup           # builds the listing vault while VAULT=Home
npm run listing -- --port <port>                    # everything; --only verstecken,gruende for a selection
```
