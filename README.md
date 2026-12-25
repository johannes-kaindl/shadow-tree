# Shadow Tree

> 🇬🇧 English · [🇩🇪 Deutsch](https://github.com/johannes-kaindl/shadow-tree/blob/main/README.de.md)

**Hides empty and irrelevant folders from the file explorer without deleting them: ignore patterns, per-folder pins, optional Sync exclusion.**

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE) [![Docs: CC BY-SA 4.0](https://img.shields.io/badge/docs-CC%20BY--SA%204.0-lightgrey.svg)](LICENSE-DOCS) [![Release](https://img.shields.io/github/v/release/johannes-kaindl/shadow-tree?label=release)](https://github.com/johannes-kaindl/shadow-tree/releases) ![Platform](https://img.shields.io/badge/platform-Obsidian%201.16.2%2B%20%C2%B7%20desktop%20%26%20mobile-7c3aed)

Open a folder full of code repositories as a vault and the file explorer fills up with `node_modules`, build output and folders that never held a note. Shadow Tree filters that view. A folder disappears from the file explorer when nothing below it counts as content (by default Markdown, Canvas and Base files) or when an ignore pattern in `.gitignore` style matches it. Notes inside a folder that a pattern hides do not count for its parents, so a repository whose only Markdown sits in `node_modules` disappears as a whole. Nothing is deleted, moved or renamed: the folders are still there, they are just not drawn. One click on the ribbon icon shows everything again.

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/shadow-tree/main/docs/images/hero-clip.webp" width="800" alt="In the file explorer the eye icon is clicked, and the folders Attachments, Manuals, Old backup and Recipes disappear. Then the folder Archive is right-clicked, “Shadow Tree: always hide” is chosen, and Archive disappears too."></p>

<p align="center">Click the eye, and empty folders and folders matching an ignore pattern leave the file explorer. Right-click a folder and choose <b>always hide</b> to hide it as well. Nothing is deleted.</p>

## Features

- **Empty folders vanish** — a folder is empty when no file of a relevant type exists anywhere below it. Which types are relevant is a setting (`md, canvas, base` by default), so a folder that only holds images or code disappears. A folder you have just created is empty too and disappears as soon as you have named it: click the eye first, or pin it **always show** in the settings.
- **Ignore patterns like a `.gitignore`** — one rule per line: `node_modules` matches at any depth, `repo-a/dist` is anchored at the vault root, `*` stays inside a folder name, `**` crosses folders, `!` undoes an earlier rule. Matching folders are hidden even if they contain notes. Defaults: `node_modules`, `dist`, `build`, `coverage`, `__pycache__`.
- **Pins per folder** — right-click any folder and choose **Shadow Tree: always show** or **always hide**. "Always show" also keeps the folder's parents visible; pins beat every rule.
- **One switch to see everything** — the ribbon icon (or the command **Toggle hidden folders**) reveals all hidden folders for this session. The icon and its tooltip name the current state.
- **You can see why** — the settings tab lists what is hidden right now and why: empty, which pattern, or pinned.
- **Optional: exclude from Obsidian Sync** — an opt-in switch writes the folders hidden by a pattern or an "always hide" pin into Obsidian Sync's excluded folders and removes them again when they reappear. Folders that are merely empty are not excluded, and folders you excluded yourself are never touched.

<img src="https://raw.githubusercontent.com/johannes-kaindl/shadow-tree/main/docs/images/revealed.png" width="820" alt="The same vault after the toggle: repo-empty, node_modules and dist are drawn again and the ribbon shows the eye icon">

<img src="https://raw.githubusercontent.com/johannes-kaindl/shadow-tree/main/docs/images/settings.png" width="820" alt="The Shadow Tree settings tab: the Help row, the Rules group with Hide empty folders, Relevant file types and Ignore patterns, and the Currently hidden list with three folders and their reasons">

<img src="https://raw.githubusercontent.com/johannes-kaindl/shadow-tree/main/docs/images/context-menu.png" width="820" alt="The folder context menu in the file explorer with the two entries Shadow Tree: always show and Shadow Tree: always hide">

## Requirements

- **Obsidian 1.16.2+**, desktop and mobile. On iOS older than 16.4 the stylesheet cannot be applied and folders stay visible; the settings tab says so.
- Nothing else. The plugin makes no network requests. It reads your vault's folder tree (folder names and file types, never file contents). With the Sync switch on, it also reads and changes the list of excluded folders of Obsidian Sync on this device.

## Install

### Plugin catalog (recommended)

Install [AnySource Sideloader](https://git.jkaindl.de/jkaindl/anysource-sideloader), add the catalog `https://git.jkaindl.de/jkaindl/obsidian-catalog/raw/branch/main/catalog.json`, then install **Shadow Tree** from it and enable it under **Settings → Community plugins**.

### Manual

Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/johannes-kaindl/shadow-tree/releases), put them into `<vault>/.obsidian/plugins/shadow-tree/`, then enable **Shadow Tree** under **Settings → Community plugins**.

### From source

```bash
git clone https://github.com/johannes-kaindl/shadow-tree
cd shadow-tree && npm install && npm run build
# copy main.js, manifest.json and styles.css into <vault>/.obsidian/plugins/shadow-tree/
```

## Usage

1. Enable the plugin. Folders without notes and folders matching the default patterns disappear from the file explorer right away.
2. Click the **eye** icon in the ribbon (or run **Shadow Tree: Toggle hidden folders**) to see everything; click again to hide. This is a session switch: after a restart the folders are hidden again.
3. Right-click a folder and pick **Shadow Tree: always show** or **Shadow Tree: always hide**. The same menu removes the pin later. Hidden folders cannot be right-clicked, so reveal them first or add the pin in the settings.
4. Open **Settings → Shadow Tree** to change the relevant file types, edit the ignore patterns, manage pins, and read **Currently hidden** when you wonder where a folder went.

### Configuration

| Setting | Effect | Default |
|---|---|---|
| Hide empty folders | Hides folders with no relevant file anywhere below them. | on |
| Relevant file types | Extensions that count as content, separated by commas or spaces. | `md, canvas, base` |
| Ignore patterns | One rule per line in `.gitignore` style; matching folders are hidden even with notes inside. See [Ignore patterns](https://github.com/johannes-kaindl/shadow-tree/blob/main/docs/ignore-patterns.md). | `node_modules`, `dist`, `build`, `coverage`, `__pycache__` |
| Pinned folders | Per-folder overrides: **Always show** or **Always hide**. Added from the folder context menu or here. | none |
| Also exclude hidden folders from Obsidian Sync | Writes the folders hidden by a pattern or an "always hide" pin into Sync's excluded folders (that list is kept per device) and removes them again later; folders hidden only because they are empty are left alone. Disabled when Sync is off or not connected to a remote vault. Turn it off before disabling the plugin. | off |

## Command line

The plugin adds commands to Obsidian's command line interface. It has to be switched on in Obsidian's general settings and exists since Obsidian 1.12.2 (this plugin needs 1.16.2 anyway). Call a command as `obsidian <command>`; it works against the running desktop app and answers in English. In a vault that is not the default one, put `vault=<name>` **in front of** the command, otherwise the answer is `Error: Command … not found`. The exit code of `obsidian` is 0 even when a command fails: read `ok` with `format=json`, or the `Error: …` line in the text form.

| Command | Parameters | What it does |
|---|---|---|
| `shadow-tree:status` | | Lists the commands and the state: counts of hidden folders per reason, pins, switches, state of the Sync exclusion |
| `shadow-tree:hidden` | `limit=` (default 50) | Reads: the hidden folders with the reason (`empty`, `pattern`, `pinned`) |
| `shadow-tree:reveal` | `state=show` or `state=hide`; without it the switch is flipped; `dry-run` | The session switch of the ribbon icon: show every folder, or hide the listed ones again |
| `shadow-tree:pin` | `folder=` and `state=show` or `state=hide`; `dry-run` | Pins one folder; says whether it ends up hidden |
| `shadow-tree:unpin` | `folder=` or `id=`; `dry-run` | Removes the pin of one folder |
| `shadow-tree:sync-apply` | `overwrite` (required to write), `limit=`, `dry-run` | Brings Obsidian Sync's excluded folders on this device up to date now; without `overwrite` it only lists what would change |
| `shadow-tree:sync-exclude` | `state=on` or `state=off`; `dry-run` | Sets the switch **Also exclude hidden folders from Obsidian Sync** |

`folder=` is the path of one folder from the vault root (not the root itself). The pin sits on that folder; it sets no pins on subfolders. `dry-run` writes nothing and says what the call would do.

```text
$ obsidian shadow-tree:hidden
3 folders on the hide list of Shadow Tree (folders below a listed one are not listed).
drafts/dist (pattern dist)
garden/node_modules (pattern node_modules)
shed (empty)

$ obsidian shadow-tree:reveal format=json
{"contract":1,"ok":true,"command":"shadow-tree:reveal","effect":"changed","paths":[],"state_only":true,"data":{"revealed":true,"was_revealed":false,"hidden_folders":3,"stylesheet_supported":true}}

$ obsidian shadow-tree:pin folder=shed state=show dry-run
(dry run, nothing written) Would pin shed to show. shed would not be on the hide list.

$ obsidian shadow-tree:pin folder=garden state=hide format=json
{"ok":true,"effect":"changed","paths":[],"state_only":true,"data":{"folder":"garden","pin":"hide","previous_pin":"none","folder_hidden":true,"hidden_by":"garden","reason":"pinned","hidden_folders":3,"sync_follows":false}, …}

$ obsidian shadow-tree:unpin folder=nowhere
Error: no folder at "nowhere" (not-found) folder= takes the path of a folder from the vault root.
```

- **What gets written.** No note or attachment is created, changed or deleted, so `paths` is always empty. `reveal` writes nothing to disk and lasts until the plugin is reloaded. `pin` and `unpin` save the plugin's settings (`data.json`) and recompute the view.
- **Obsidian Sync.** While **Also exclude hidden folders from Obsidian Sync** is on and Sync is available, a change of a pin is followed a few seconds later by an update of Sync's excluded folders on this device; the answer then says `"sync_follows":true`. `sync-apply` does that update at once and replaces the whole list in Sync (your own entries stay in it), which is why it asks for `overwrite`; `sync-exclude` sets the switch and is refused when switching on while Sync cannot be reached.
- **Pins of folders that no longer exist** are removed with `shadow-tree:unpin id=<path>` (the folder path the pin names) or in the settings. `unpin` takes `folder=` or `id=`, not both.

## How it works

The plugin never touches the DOM of the file explorer. It reads the vault's folder tree through the Obsidian API, computes the topmost hidden folders, and installs one stylesheet (a Constructable Stylesheet on the main window, on every pop-out window with a file explorer and, on the phone, on each sidebar, which is a document of its own there) with one rule per hidden folder, keyed on the folder's `data-path` attribute. The tree is recomputed a quarter second after the last create, delete or rename. Because the plugin only hides, the worst case of an Obsidian update that changes the explorer's markup is that folders reappear; nothing is lost. The code layout is described in [`AGENTS.md`](https://github.com/johannes-kaindl/shadow-tree/blob/main/AGENTS.md).

## Limits

- **Search, quick switcher and graph** still see notes inside hidden folders. Use Obsidian's own **Files and links → Excluded files** for that.
- **Dot folders** such as `.obsidian` are never shown by Obsidian's file explorer; the plugin cannot reveal them.
- **Only folders** are hidden, never single files.
- **Sync exclusion is per device.** Obsidian Sync keeps its excluded folders on each device; the plugin writes the list of the device it runs on. The exclusion list is an internal part of the Sync core plugin without a public API; if a future Obsidian version changes it, the switch is disabled and the status line says why, but entries already written stay in Sync's list until you remove them there. The same holds when you disable the plugin without turning the switch off first.
- **iPad and Android are not measured.** Hiding is measured on a Mac and an iPhone with Obsidian 1.16.2. The plugin does the same on iPad and Android, but nobody has checked it there yet.
- **Patterns and pins are case-sensitive**, matching Obsidian's own paths.

## Documentation

- [Documentation index](https://github.com/johannes-kaindl/shadow-tree/blob/main/docs/README.md)
- [Getting started](https://github.com/johannes-kaindl/shadow-tree/blob/main/docs/getting-started.md) — from installation to your first pin
- [Keep Sync small](https://github.com/johannes-kaindl/shadow-tree/blob/main/docs/keep-sync-small.md) — your Obsidian Sync storage is full
- [Ignore patterns](https://github.com/johannes-kaindl/shadow-tree/blob/main/docs/ignore-patterns.md) — the syntax, with examples
- [Troubleshooting](https://github.com/johannes-kaindl/shadow-tree/blob/main/docs/troubleshooting.md) — a folder is visible or hidden when it should not be

## Contributing

Issues and pull requests on [GitHub](https://github.com/johannes-kaindl/shadow-tree/issues). Test-driven (`npm run gate`); see [`AGENTS.md`](https://github.com/johannes-kaindl/shadow-tree/blob/main/AGENTS.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

- **Code:** AGPL-3.0-or-later ([`LICENSE`](LICENSE)).
- **Docs/Text:** CC BY-SA 4.0 ([`LICENSE-DOCS`](LICENSE-DOCS)).

Copyright © 2026 Johannes Kaindl.
