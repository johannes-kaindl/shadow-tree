// vendored from obsidian-kit@0.126.0, src/obsidian/watch-folder.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Watches a vault folder and calls back once per burst of changes: a file created, modified, deleted or moved inside it. The same few
 *  lines stood in eight plugins, each with its own answer to which events count, whether a move out counts, how a folder is compared
 *  and whether a burst is debounced (Divergenz-Lauf 2026-11-25, Weg A; best exemplar vault-crews `src/main.ts:766`).
 *
 *  Contract of {@link watchFolder}:
 *  - Events: `create`, `modify`, `delete`, `rename` of `app.vault` by default; `events` picks others, and `"changed"` is
 *    `metadataCache.on("changed")` (fires after the cache has the new front matter: for a list that reads front matter, it is the
 *    right signal instead of `modify`, as protocol-droid and koda-agent chose).
 *  - A path counts when it lies in the folder by code-kit `isInFolder` (`folder-scope`), never by `startsWith`: the folder is read per
 *    event (a setting can change), `recursive` (default `true`), the folder itself counts (a delete or a rename of the folder changes
 *    what is in it), an empty folder holds nothing unless `root: true` (then it is the whole vault; `"/"` too). `rename` counts when the
 *    new path **or** the old path lies in the folder: a move out changes the list as much as a move in.
 *  - `folder` may be a list: a path counts when it lies in any of them, the folders are read per event (epub-exporter: the selected folder and its work
 *    copy, none when nothing is selected). `ignoreCase` (default off) makes the comparison case-blind (koda-agent's skills folder).
 *  - `extensions` (lower case, without dot) limits the paths that count; a folder has no extension, so with `extensions` only files
 *    count (slide-deck: only `.css`).
 *  - Debounce: the callback runs `delayMs` (default 300) after the last counted event, once, with every change of the burst in order.
 *    The quiet time comes from code-kit `debounced` (`debounce`, since Welle 39): a new event cancels the waiting timer and starts a
 *    new one, `flush` runs a waiting callback now, `stop` disposes it. The timer is injectable (`timer`) for tests and is handed to
 *    `debounced` as its `DebounceTimers`; the burst itself (the changes in order) is collected here, `debounced` only times it.
 *  - Before `onLayoutReady` nothing is registered: Obsidian fires `create` for every file while it loads the vault, and a plugin
 *    that refreshes on each would rebuild its list a thousand times at start. Who needs the start state reads it in its own
 *    `onLayoutReady`.
 *  - Unregistering: every event through `owner.registerEvent`, the pending timer through `owner.register`; an owner unloaded before
 *    layout ready registers nothing. `stop()` ends the watch early, `flush()` runs a pending callback now.
 *
 *  Boundaries on purpose (Welle 40, kw40b Teil D): a host that also reacts to something that is not a folder keeps that one registration itself (epub-exporter: the
 *  note the sidebar shows, whatever its folder; koda-agent: its own routing of a change to Arbeiten or Skills, done on the changes the callback receives, both paths of a rename in `oldPath`).
 *
 *  Carriers (read, not converted): vault-crews `src/main.ts:766-792`, local-image-generator `src/main.ts:360-377` (own `inFolder`, root
 *  `/`), slide-deck `src/main.ts:83-88` (only `.css`, only files, no `modify`), protocol-droid `src/main.ts:306-312` (`changed` instead of
 *  `modify`, empty folder is the root), epub-exporter `src/obsidian/hub-view.ts:94-97` (no `modify`, old path counts), koda-agent
 *  `src/main.ts:828` (delete, rename, changed), shadow-tree `src/main.ts:67` (whole vault, debounced), 3d-codeblocks `src/main.ts:472`
 *  (whole vault, create, delete, rename). */

import type { App, Component, EventRef, TAbstractFile } from "obsidian";
import { debounced } from "../kit/debounce";
import { isInFolder } from "../kit/folder-scope";

export type WatchEvent = "create" | "modify" | "delete" | "rename" | "changed";

export interface FolderChange {
  event: WatchEvent;
  path: string;
  /** Only for `rename`. */
  oldPath?: string;
}

export interface WatchTimer {
  set(cb: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface WatchFolderOptions {
  /** The folder, a list of folders (a path counts when it lies in ANY of them: epub-exporter watches the selected folder and its work copy), or a
   *  function that reads either per event (a setting, a selection). An empty list holds nothing. */
  folder: string | readonly string[] | (() => string | readonly string[]);
  /** Default `false`: names compare as typed, as the vault does. `true`: upper and lower case are the same (koda-agent compares its skills folder so;
   *  code-kit `isInFolder`). A watch is allowed to be the wider one: a host that routes the changes itself can watch with `true` and decide exactly. */
  ignoreCase?: boolean;
  /** Default `true`: all depths. `false`: direct children only. */
  recursive?: boolean;
  /** Default `false`: an empty folder holds nothing. `true`: an empty folder (and `/`) is the whole vault. */
  root?: boolean;
  /** Extensions that count, lower case without dot. Absent: every file and folder. */
  extensions?: readonly string[];
  /** Default `["create", "modify", "delete", "rename"]`. */
  events?: readonly WatchEvent[];
  /** Quiet time before the callback, default 300 ms. */
  delayMs?: number;
  /** Default `window.setTimeout` / `window.clearTimeout`. */
  timer?: WatchTimer;
}

export interface FolderWatch {
  /** Runs a pending callback now. */
  flush(): void;
  /** Ends the watch: no further callback, a pending one is dropped. */
  stop(): void;
}

export const WATCH_FOLDER_DEFAULT_EVENTS: readonly WatchEvent[] = ["create", "modify", "delete", "rename"];
export const WATCH_FOLDER_DELAY_MS = 300;

const windowTimer: WatchTimer = {
  set: (cb, ms) => window.setTimeout(cb, ms),
  clear: (handle) => { window.clearTimeout(handle as number); },
};

function extensionOf(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** Watches `options.folder` for `owner` and calls `onChange` once per burst; see the module comment. */
export function watchFolder(app: App, owner: Component, options: WatchFolderOptions, onChange: (changes: FolderChange[]) => void): FolderWatch {
  const timer = options.timer ?? windowTimer;
  const delay = options.delayMs ?? WATCH_FOLDER_DELAY_MS;
  const events = options.events ?? WATCH_FOLDER_DEFAULT_EVENTS;
  let pending: FolderChange[] = [];
  let stopped = false;

  const foldersNow = (): readonly string[] => {
    const f = typeof options.folder === "function" ? options.folder() : options.folder;
    return typeof f === "string" ? [f] : f;
  };
  const inside = (path: string): boolean => {
    const scope = { recursive: options.recursive ?? true, self: true, root: options.root ?? false, ignoreCase: options.ignoreCase ?? false };
    if (!foldersNow().some((folder) => isInFolder(path, folder, scope))) return false;
    return options.extensions === undefined || options.extensions.includes(extensionOf(path));
  };

  const fire = (): void => {
    const changes = pending;
    pending = [];
    if (!stopped && changes.length > 0) onChange(changes);
  };
  const burst = debounced(fire, delay, {
    setTimeout: (cb: () => void, ms: number): unknown => timer.set(cb, ms),
    clearTimeout: (handle: unknown): void => { timer.clear(handle); },
  });
  const note = (change: FolderChange): void => {
    if (stopped) return;
    if (!inside(change.path) && !(change.oldPath !== undefined && inside(change.oldPath))) return;
    pending.push(change);
    burst.schedule();
  };
  const cancel = (): void => {
    burst.dispose();
    pending = [];
  };

  owner.register(() => { stopped = true; cancel(); });
  app.workspace.onLayoutReady(() => {
    if (stopped) return;
    const refs: EventRef[] = [];
    for (const event of events) {
      if (event === "changed") refs.push(app.metadataCache.on("changed", (file) => { note({ event, path: file.path }); }));
      else if (event === "rename") refs.push(app.vault.on("rename", (file: TAbstractFile, oldPath: string) => { note({ event, path: file.path, oldPath }); }));
      else if (event === "create") refs.push(app.vault.on("create", (file: TAbstractFile) => { note({ event, path: file.path }); }));
      else if (event === "modify") refs.push(app.vault.on("modify", (file: TAbstractFile) => { note({ event, path: file.path }); }));
      else refs.push(app.vault.on("delete", (file: TAbstractFile) => { note({ event, path: file.path }); }));
    }
    for (const ref of refs) owner.registerEvent(ref);
  });

  return {
    flush() { burst.flush(); },
    stop() { stopped = true; cancel(); },
  };
}
