---
plugin: shadow-tree
bereich: how-to
summary: "Each entry names the symptom, the cause and what to do."
---

# Troubleshooting

Each entry names the symptom, the cause and what to do. The first stop is always **Settings → Shadow Tree → Currently hidden**: it lists every hidden folder with its reason (**empty**, **pattern …**, **pinned**).

## A folder is hidden but should be visible

### The reason says "empty"

**Cause:** no file with a relevant extension exists anywhere below the folder. The default relevant types are `md`, `canvas` and `base`; a folder that holds only images, PDFs or code counts as empty. **What to do:** add the extension under **Relevant file types** (for example `pdf`), or pin the folder **Always show** (right-click after revealing everything, or the **Add** row under **Pinned folders**).

### A folder I just created is gone

**Cause:** a new folder has no notes yet, so it counts as empty and leaves the file explorer as soon as you have named it. It exists on disk. **What to do:** click the eye icon in the ribbon before you create folders, put the first note into the folder, or add it under **Pinned folders** as **Always show**.

### The reason says "pattern …"

**Cause:** the named ignore pattern matches the folder or one of its parents. A pattern without slash matches a folder **name** at any depth, so `build` also hides `repo-a/docs/build`. **What to do:** narrow the pattern (anchor it: `repo-a/build`), add an exception line after it (`!repo-a/docs/build`), or pin the folder **Always show**. See [Ignore patterns](ignore-patterns.md).

### The reason says "pinned"

**Cause:** the folder carries an **Always hide** pin. **What to do:** remove it under **Pinned folders**, or right-click the folder after revealing everything and choose **Shadow Tree: remove pin**.

### The folder is not in the list at all, yet it is not shown

**Cause:** a parent folder is hidden; only the topmost hidden folder of a branch is listed. **What to do:** look for the parent in the list and treat that one.

## A folder is visible but should be hidden

### It has notes deep inside

**Cause:** the empty rule counts any relevant file anywhere below the folder. **What to do:** add an ignore pattern for the folder, or pin it **Always hide**.

### A child of it is pinned "Always show"

**Cause:** a show pin keeps every parent visible too. **What to do:** remove that pin under **Pinned folders**.

### Everything is visible right now

**Cause:** the session switch is on; the ribbon icon shows an open eye and the tooltip reads **all folders visible**. **What to do:** click the icon or run **Shadow Tree: Toggle hidden folders**.

## Shadow Tree does not start

> Shadow Tree has not started, because its settings file cannot be read (…).

**Cause:** the plugin's `data.json` is damaged, only half synced or held by another program. Until it can be read, all folders are visible, and the ribbon icon, the settings and the commands are missing. The file stays as it is, and so do the folders that Shadow Tree has excluded from Obsidian Sync. If you closed the notice, **Shadow Tree: Check settings file** in the command palette shows it again. **What to do:** if a sync is still running or another program is using the file, let it finish. Otherwise restore the file from a backup or from the version history of Obsidian Sync. Shadow Tree then starts by itself.

If there is no good version, press **Start over with default settings** in the notice. Your pinned folders are stored in the same file and are gone after that. Folders that Shadow Tree has excluded from Obsidian Sync stay excluded until you remove them under **Settings → Sync → Selective sync → Excluded folders**. Your synced devices get the new settings too. The damaged file stays in the plugin folder as `data-unreadable-….json`; delete it when you no longer need it.

> Shadow Tree: The damaged settings file could not be renamed, so nothing was changed (…).

**What to do:** check whether the file is write-protected or in use by another program, then run **Shadow Tree: Check settings file** and try again.

## On the iPhone nothing is hidden

**Cause:** in Shadow Tree 0.6.2 and older the folders were counted as hidden but stayed in the file explorer, because Obsidian 1.16.2 draws the sidebars of the phone in documents of their own. **What to do:** update the plugin. Pins and patterns stay as they are.

## The settings tab says the stylesheet cannot be applied

**Cause:** the app version has no Constructable Stylesheets (iOS older than 16.4). The plugin then does nothing visible. **What to do:** update the device; there is no fallback because the alternative (`<style>` elements) is disallowed for community plugins.

## My Obsidian Sync storage is full

**Cause:** Sync uploads every image, audio, video and PDF file in non-excluded folders, which can be gigabytes of renders and exports in a vault that also holds project folders. **What to do:** follow [Keep Sync small](keep-sync-small.md): first switch off the file type that weighs most under **Settings → Sync → Selective sync**, or add the bulky folder names to **Ignore patterns** and turn on the Sync switch.

## The Sync switch is disabled

The status line under the switch names the reason:

- **Obsidian Sync is not enabled in this vault.** Turn the Sync core plugin on under **Settings → Core plugins**, or ignore the switch.
- **Obsidian Sync is enabled, but this vault is not connected to a remote vault.** Connect the vault in **Settings → Sync** first; without a remote vault there is nothing to exclude.
- **Obsidian Sync is enabled, but its exclusion list could not be reached in this version.** Obsidian changed the internal shape the plugin relies on. Please report the Obsidian version as an issue; the plugin keeps working without the Sync feature.
- **Sync status has not been checked yet.** The plugin checks a few seconds after each change; reopen the tab.

## The status line says Sync kept fewer folders than the plugin wrote

**Cause:** after every write the plugin reads Sync's exclusion list back and counts only the folders that are really in it. A warning such as "Obsidian Sync kept only 1200 of 1446 folders" means Sync did not take the rest, or threw an error while saving. **What to do:** change anything in the vault or the settings; the plugin writes the missing folders again a few seconds later. If the warning stays, report the Obsidian version and the numbers as an issue. A folder that lies below another excluded folder is not written at all, because Sync already skips everything below an excluded folder; so the number in the status line can be lower than the number of hidden folders.

## Sync still lists folders after I disabled the plugin

**Cause:** the plugin removes its own entries only while it runs and the switch is turned off; disabling the plugin with the switch on leaves them in Sync's excluded folders. Only folders hidden by a pattern or an "always hide" pin are ever written there. **What to do:** remove them under **Settings → Sync → Selective sync → Excluded folders**, or re-enable the plugin, turn the switch off, then disable it.

## Sync still lists folders after the settings were lost

**Cause:** if the settings file was missing, empty or started over, Shadow Tree no longer knows which entries in Sync's list you wanted, so it leaves all of them there. **What to do:** remove the ones you do not want under **Settings → Sync → Selective sync → Excluded folders**.

## Notes in hidden folders still appear in search

**Cause:** the plugin only hides folders in the file explorer; search, quick switcher and graph are not filtered. **What to do:** use Obsidian's own **Settings → Files and links → Excluded files**.

## Getting help

If none of the above fits, open an issue at https://github.com/johannes-kaindl/shadow-tree/issues and include your Obsidian version and what you see.
