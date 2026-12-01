import { describe, expect, it } from "vitest";
import { TFile, TFolder } from "./vendor/kit/obsidian-mock";
import ShadowTreePlugin from "../src/main";
import type { FolderHideHandle } from "../src/vendor/kit-obsidian/folder-hide";

function folder(path: string, ...children: (TFolder | TFile)[]): TFolder {
  const f = new TFolder(path);
  f.children = children;
  return f;
}

function setup(sync?: unknown) {
  const root = folder("/", new TFile("Welcome.md"), folder("repo-notes", new TFile("repo-notes/README.md"), folder("repo-notes/node_modules", new TFile("repo-notes/node_modules/README.md"))), folder("repo-empty", new TFile("repo-empty/x.ts", "ts")));
  const events: string[] = [];
  const app = {
    vault: { getRoot: () => root, on: (name: string) => { events.push(name); return {}; } },
    workspace: { onLayoutReady: (cb: () => void) => cb(), rootSplit: { doc: {} }, on: (name: string) => { events.push(name); return {}; } },
    internalPlugins: sync === undefined ? undefined : { plugins: { sync } },
  };
  const plugin = new ShadowTreePlugin(app as never, { id: "shadow-tree", name: "Shadow Tree", version: "0.0.0" } as never);
  // Die Plugin-Attrappe des Kits (obsidian-kit 0.115.0) kennt `register` nicht, `watchFolder` ruft es (Component hat es); Lücke dem Kit gemeldet.
  (plugin as unknown as { register: (cb: () => unknown) => void }).register = () => {};
  const updates: string[][] = [];
  let removed = 0;
  const asList = (p: string | readonly string[]): string[] => (typeof p === "string" ? [p] : [...p]);
  plugin.installSheet = (_doc, paths) => {
    updates.push(asList(paths));
    const h: FolderHideHandle = { supported: true, update: (p, hide) => { updates.push(hide ? asList(p) : []); }, remove: () => { removed++; } };
    return h;
  };
  const pending: (() => void)[] = [];
  plugin.timers = { set: (cb) => { pending.push(cb); return pending.length; }, clear: () => {} };
  return { plugin, updates, events, pending, removedRef: () => removed, app, root };
}

describe("ShadowTreePlugin", () => {
  it("registers command, listens to vault events and hides the computed folders", async () => {
    const { plugin, updates, events, removedRef } = setup();
    await plugin.onload();
    expect((plugin as unknown as { commands: { id: string }[] }).commands.map((c) => c.id)).toEqual(["toggle-hidden-folders"]);
    expect(events).toEqual(expect.arrayContaining(["create", "delete", "rename", "file-menu"]));
    expect(updates.at(-1)).toEqual(["repo-empty", "repo-notes/node_modules"]);
    expect(plugin.hidden.map((h) => h.reason.kind)).toEqual(["empty", "pattern"]);
    plugin.onunload();
    expect(removedRef()).toBe(1);
  });
  it("toggleReveal empties the sheet and restores it, saveSettings recomputes", async () => {
    const { plugin, updates } = setup();
    await plugin.onload();
    plugin.toggleReveal();
    expect(plugin.revealed).toBe(true);
    expect(updates.at(-1)).toEqual([]);
    plugin.toggleReveal();
    expect(updates.at(-1)).toEqual(["repo-empty", "repo-notes/node_modules"]);
    await plugin.setPin("repo-empty", "show");
    expect(updates.at(-1)).toEqual(["repo-notes/node_modules"]);
    expect(await plugin.loadData()).toMatchObject({ pins: { "repo-empty": "show" } });
  });
  it("writes the sync exclusion list only when opted in, and only its own entries", async () => {
    const calls: string[][] = [];
    const instance = { vaultId: "remote-1", filter: { ignoreFolders: ["user/own"] }, setIgnoreFolders(p: string[]) { calls.push(p); instance.filter.ignoreFolders = p; } };
    const { plugin, pending } = setup({ enabled: true, instance });
    await plugin.onload();
    expect(plugin.syncStatus()).toEqual({ kind: "pending" });
    pending.splice(0).forEach((cb) => cb());          // Sync-Entpreller feuern (Opt-in aus)
    expect(calls).toEqual([]);
    expect(plugin.syncStatus()).toEqual({ kind: "ok", managed: 0, total: 1 });
    plugin.settings.syncExclude = true;
    await plugin.saveSettings();
    pending.splice(0).forEach((cb) => cb());
    // repo-empty ist nur „leer“ und wandert deshalb NICHT in die Sync-Liste; node_modules (Muster) schon.
    expect(calls.at(-1)).toEqual(["user/own", "repo-notes/node_modules"]);
    expect(plugin.settings.syncManaged).toEqual(["repo-notes/node_modules"]);
    plugin.settings.syncExclude = false;
    await plugin.saveSettings();
    pending.splice(0).forEach((cb) => cb());
    expect(calls.at(-1)).toEqual(["user/own"]);
    expect(plugin.syncStatus()).toEqual({ kind: "ok", managed: 0, total: 1 });
  });
  it("excludes pattern folders that lie below a folder hidden as empty (hideEmpty on)", async () => {
    const instance = { vaultId: "remote-1", filter: { ignoreFolders: [] as string[] }, setIgnoreFolders(p: string[]) { instance.filter.ignoreFolders = p; } };
    const { plugin, pending, root } = setup({ enabled: true, instance });
    const empty = root.children.find((c) => c.path === "repo-empty") as TFolder;
    empty.children.push(folder("repo-empty/__pycache__", new TFile("repo-empty/__pycache__/x.pyc", "pyc")));
    await plugin.onload();
    plugin.settings.syncExclude = true;
    await plugin.saveSettings();
    pending.splice(0).forEach((cb) => cb());
    // repo-empty selbst bleibt draußen (Anhänge), sein __pycache__ gehört hinein.
    expect(instance.filter.ignoreFolders).toEqual(["repo-empty/__pycache__", "repo-notes/node_modules"]);
    expect(plugin.syncStatus()).toEqual({ kind: "ok", managed: 2, total: 2 });
  });
  it("reports the size of Sync's whole list next to its own share", async () => {
    const instance = { vaultId: "remote-1", filter: { ignoreFolders: ["u/1", "u/2"] }, setIgnoreFolders(p: string[]) { instance.filter.ignoreFolders = p; } };
    const { plugin, pending } = setup({ enabled: true, instance });
    await plugin.onload();
    plugin.settings.syncExclude = true;
    await plugin.saveSettings();
    pending.splice(0).forEach((cb) => cb());
    expect(plugin.syncStatus()).toEqual({ kind: "ok", managed: 1, total: 3 });
  });
  it("fills syncManaged only with what Sync kept after the write (read-back)", async () => {
    const instance = { vaultId: "remote-1", filter: { ignoreFolders: ["user/own"] }, setIgnoreFolders(p: string[]) { instance.filter.ignoreFolders = p.filter((x) => x !== "repo-empty"); } };
    const { plugin, pending } = setup({ enabled: true, instance });
    await plugin.onload();
    plugin.settings.syncExclude = true;
    plugin.settings.pins = { "repo-empty": "hide" };
    await plugin.saveSettings();
    pending.splice(0).forEach((cb) => cb());
    expect(instance.filter.ignoreFolders).toEqual(["user/own", "repo-notes/node_modules"]);
    expect(plugin.settings.syncManaged).toEqual(["repo-notes/node_modules"]);
    expect(plugin.syncStatus()).toEqual({ kind: "partial", arrived: 1, wanted: 2 });
  });
  it("reads back after a write that throws, because Sync changes its list in memory before it saves", async () => {
    const instance = { vaultId: "remote-1", filter: { ignoreFolders: [] as string[] }, setIgnoreFolders(p: string[]) { instance.filter.ignoreFolders = p; throw new RangeError("Maximum call stack size exceeded"); } };
    const { plugin, pending } = setup({ enabled: true, instance });
    await plugin.onload();
    plugin.settings.syncExclude = true;
    await plugin.saveSettings();
    pending.splice(0).forEach((cb) => cb());
    expect(plugin.syncStatus()).toEqual({ kind: "error", message: "Maximum call stack size exceeded" });
    expect(plugin.settings.syncManaged).toEqual(["repo-notes/node_modules"]);
  });
  it("writes the same list once more after a throw, so Sync gets the chance to save it", async () => {
    let throwNext = true;
    const calls: string[][] = [];
    const instance = { vaultId: "remote-1", filter: { ignoreFolders: [] as string[] }, setIgnoreFolders(p: string[]) { calls.push(p); instance.filter.ignoreFolders = p; if (throwNext) { throwNext = false; throw new RangeError("Maximum call stack size exceeded"); } } };
    const { plugin, pending } = setup({ enabled: true, instance });
    await plugin.onload();
    plugin.settings.syncExclude = true;
    await plugin.saveSettings();
    pending.splice(0).forEach((cb) => cb());
    expect(plugin.syncStatus().kind).toBe("error");
    // Der nächste Lauf (hier: nächstes Neuberechnen) schreibt dieselbe Liste noch einmal, obwohl der Plan „unverändert“ sagt.
    // Vorher kam der zweite Lauf aus einem veralteten Rückruf der Test-Zeitgeber (wirkungsloses `clear`); code-kit `debounced` verwirft ihn wie echtes clearTimeout.
    plugin.recompute();
    pending.splice(0).forEach((cb) => cb());
    expect(plugin.syncStatus()).toEqual({ kind: "ok", managed: 1, total: 1 });
    expect(calls).toEqual([["repo-notes/node_modules"], ["repo-notes/node_modules"]]);
  });
  it("does not write a folder that lies below a folder the user already excluded", async () => {
    const calls: string[][] = [];
    const instance = { vaultId: "remote-1", filter: { ignoreFolders: ["repo-notes"] }, setIgnoreFolders(p: string[]) { calls.push(p); instance.filter.ignoreFolders = p; } };
    const { plugin, pending } = setup({ enabled: true, instance });
    await plugin.onload();
    plugin.settings.syncExclude = true;
    await plugin.saveSettings();
    pending.splice(0).forEach((cb) => cb());
    expect(calls).toEqual([]);
    expect(plugin.settings.syncManaged).toEqual([]);
    expect(plugin.syncStatus()).toEqual({ kind: "ok", managed: 0, total: 1 });
  });
  it("reports sync as unavailable without the core plugin", async () => {
    const { plugin, pending } = setup();
    await plugin.onload();
    expect(plugin.syncStatus()).toEqual({ kind: "unavailable", reason: "no-plugin" });   // live gemessen, nicht gecacht
    pending.splice(0).forEach((cb) => cb());
    expect(plugin.syncStatus()).toEqual({ kind: "unavailable", reason: "no-plugin" });
  });
});
