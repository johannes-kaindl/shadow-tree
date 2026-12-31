# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (without a `v` prefix).

## [Unreleased]

## [0.6.5] — 2026-12-31

### Fixed

- Rare losses in the settings file (`data.json`): a change on a new device no longer overwrites a damaged file that arrives from another device (a notice offers to put it aside and save); a version from another device that cannot be read yet is looked at again before the next save; and a file cut off by a full disk is written again instead of being taken for one from another device.
- A command line action that changes a setting answers `failed` if the setting did not reach `data.json`, instead of reporting success.

### Changed

- Shared components updated to obsidian-kit 0.175.0.

## [0.6.4] — 2026-12-26

### Changed

- If the settings file (`data.json`) cannot be read, Shadow Tree does not start and leaves the file as it is. A notice names the file, and as soon as it can be read again, Shadow Tree starts by itself. If there is no good version, “Start over with default settings” keeps the damaged file under another name.
- A notice tells you when a setting could not be saved.

### Fixed

- Folders that Shadow Tree has excluded from Obsidian Sync stay excluded when its settings file is missing or empty and when you start over with default settings. Before, Shadow Tree took them off Sync's list, because the switch and your pins were gone. The same holds on your other devices when they get the new settings. To sync such a folder again, remove it in the settings of Obsidian Sync.
- Update Shadow Tree on every device that uses the same vault. A device with an older version can still take such folders off Sync's list.

## [0.6.3] — 2026-12-25

### Changed

- README and guides say what the Sync switch does: it reads and changes Sync's list of excluded folders, that list is kept per device, and the switch travels with your plugin settings. They also say that a folder you just created disappears until it holds a note.

### Fixed

- If the plugin's settings file is there but cannot be read when Obsidian starts, the folders you keep out of Obsidian Sync stay out. Before, Shadow Tree worked with its default settings and took its entries off Sync's list of excluded folders.
- On phones, the row for pinning a folder in the settings wraps, so that “Always show” is no longer cut off.
- A pattern with many `*` no longer freezes the window.
- On the iPhone, folders are now really hidden. With Obsidian 1.16.2 they stayed visible in the file explorer although the plugin counted them as hidden.
- A file explorer in a pop-out window hides the same folders as the one in the main window. It used to show all of them.
- A new folder stays in the file explorer while you name it. It used to disappear after a quarter of a second together with the name field, and kept the name “Untitled”.

## [0.6.2] — 2026-12-23

### Changed

- Requires Obsidian 1.16.2 or later.

### Fixed

- Docs: the security policy no longer names an outdated supported version and mentions the device-local Sync bookkeeping.

## [0.6.1] — 2026-12-22

### Documentation

- README documents the sync-apply and sync-exclude CLI actions.

### Changed

- The plugin is built with obsidian-kit 0.161.0 and code-kit 0.131.0.

## [0.6.0] — 2026-12-17

### Added

- CLI actions `sync-apply` (dry run by default, applies with `overwrite=true`) and `sync-exclude` (`state=on|off`).

## [0.5.0] — 2026-12-11

### Added

- `shadow-tree:unpin id=<path>` removes pins of folders that no longer exist.
- A “Request a feature” button in the help row of the settings.

### Changed

- The list of folders excluded from Obsidian Sync is now kept per device (existing entries are taken over). Before going back to 0.4.x, turn the Sync switch off — the old version does not know exclusions set later and never removes them.

## [0.4.0] — 2026-12-06

### Changed

- The settings page is now an overview with sections (Rules, Pinned folders, Currently hidden, Obsidian Sync) and a help line on top. Exclusion patterns are a list of rows with a hint per row. Stored values keep working; no keys change.

## [0.3.0] — 2026-12-05

### Added

- Commands for Obsidian's command line interface: `shadow-tree:status`, `shadow-tree:hidden` (list the hidden folders with the reason), `shadow-tree:reveal` (show all folders or hide them again), `shadow-tree:pin` and `shadow-tree:unpin` (per folder). The writing commands take `dry-run`. The Sync exclusion switch stays in the settings.

### Fixed

- Settings page: the blocks for pins, hidden folders and Sync status get the inner spacing of the neighbouring rows (shared library stylesheet).

### Changed

- Shared library updated to `obsidian-kit` 0.126.0 and `code-kit` 0.105.0. An error answer at the command line always follows the answer contract (a command that only changes plugin state says so, and no change is claimed without a path).

## [0.2.0] — 2026-12-02

### Changed

- Shadow Tree now needs Obsidian 1.15.1 or newer. The settings page is drawn by Obsidian itself from the setting definitions.
- Internal rebuild: all of the plugin's code now lives in the shared library `obsidian-kit` (0.116.0, `src/apps/shadow-tree/`) and is vendored into the plugin; the plugin itself only starts it. The behaviour is meant to stay as before.

- Kit pins move to obsidian-kit 0.115.0 and code-kit 0.96.0. Vault changes now reach the folder view through the shared `watchFolder` (from layout ready on, debounced as before), the Sync write waits through code-kit `debounced`, settings load through code-kit `validateSettings`, the language through `initPluginLanguage`; nothing visible changes. The local lint scanner moves to eslint-plugin-obsidianmd 0.6.0 (0.4.2 crashed on `no-unsupported-api`).

## [0.1.3] — 2026-10-27

### Fixed

- Sync exclusion no longer misses `node_modules`, `__pycache__`, `dist` and the like that lie below a folder hidden only because it is empty. With “Hide empty folders” on, such a parent (a `scripts` folder without notes, say) swallowed every pattern folder below it, so in a real vault with 1,784 hidden folders only 98 of the 1,456 pattern folders reached Obsidian Sync's list. The empty parent itself still stays out of the list, because it may hold attachments.

### Added

- A how-to guide, “Keep Sync small”, for a full Obsidian Sync storage: how to find the weight, when to switch off a file type in Sync and when to exclude output folders with the plugin, and what neither lever removes from the remote vault.

## [0.1.2] — 2026-10-23

### Fixed

- The Sync status line no longer reports folders as excluded that Obsidian Sync did not keep: after each write the plugin reads Sync's exclusion list back, counts only what arrived and warns when Sync kept fewer.
- A folder that lies below an already excluded folder is no longer written to Sync's exclusion list; Sync skips everything below an excluded folder anyway, so the list gets much shorter and Sync checks every file against fewer entries.
- When Obsidian throws an error while saving the exclusion list, the plugin writes the same list once more on the next run instead of reporting the old state as fine.

### Changed

- The Sync status line also shows how many entries Sync's exclusion list holds in total, so the number can be compared with the one in Settings → Sync.

## [0.1.1] — 2026-10-03

### Changed

- The troubleshooting guide ends with a “Getting help” section that links to the issue tracker.

## [0.1.0] — 2026-09-30

### Added

- Hide folders that hold no relevant file (default `md`, `canvas`, `base`) anywhere below them; the path to a deep note stays visible.
- Ignore patterns in `.gitignore` style for folders (`node_modules`, anchored paths, `*`, `**`, `?`, `!` negation, comments); defaults `node_modules`, `dist`, `build`, `coverage`, `__pycache__`.
- Pins per folder from the file-explorer context menu: "always show" (also protects the parents) and "always hide".
- Ribbon toggle and command **Toggle hidden folders**; icon and tooltip name the current state (session switch, not persisted).
- Settings tab with help row, rules, pinned folders, a "Currently hidden" list with reasons, and an opt-in switch that writes the folders hidden by a pattern or pin into Obsidian Sync's excluded folders (per device; merely empty folders and user entries are never touched).
- English and German interface.
