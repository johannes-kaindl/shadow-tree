import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findVendoredCss, missingKitCss } from "./vendor/kit/kit-css";
import { runCli } from "./vendor/kit/obsidian-mock";
import { installWindowTimers } from "./vendor/kit/window-timers";
import { validateCliStatus } from "../src/vendor/kit/cli-contract";
import ShadowTreePlugin from "../src/main";

// Der Startschutz des Kits (`external-settings`) wartet mit Zeitgebern des Fensters. Eine neue Installation ist es für ihn nur, wenn sich der Ordner lesen lässt und `data.json` fehlt.
installWindowTimers();
const noFile = { exists: () => Promise.resolve(false), list: () => Promise.resolve({ files: [], folders: [] }) };

describe("ShadowTreePlugin (Verdrahtung)", () => {
  it("mounts the kit app on load: command, setting tab, controller", async () => {
    const root = { path: "/", children: [], isRoot: () => true };
    const app = {
      vault: { getRoot: () => root, on: () => ({}), adapter: noFile },
      workspace: { onLayoutReady: () => {}, rootSplit: { doc: {} }, on: () => ({}) },
    };
    const plugin = new ShadowTreePlugin(app as never, { id: "shadow-tree", name: "Shadow Tree", version: "0.0.0" } as never);
    await plugin.onload();
    expect((plugin as unknown as { commands: { id: string }[] }).commands.map((c) => c.id)).toEqual(["toggle-hidden-folders"]);
    expect((plugin as unknown as { settingTabs: unknown[] }).settingTabs).toHaveLength(1);
    expect(plugin.controller.settings.hideEmpty).toBe(true);
    (plugin as unknown as { registered: (() => unknown)[] }).registered.forEach((cb) => cb());
  });
  it("binds the commands for the Obsidian CLI without a defect", async () => {
    const root = { path: "/", children: [], isRoot: () => true };
    const app = {
      vault: { getRoot: () => root, on: () => ({}), adapter: noFile },
      workspace: { onLayoutReady: () => {}, rootSplit: { doc: {} }, on: () => ({}) },
    };
    const plugin = new ShadowTreePlugin(app as never, { id: "shadow-tree", name: "Shadow Tree", version: "0.0.0" } as never);
    await plugin.onload();
    expect(plugin.controller.cli.defects).toEqual([]);
    expect(plugin.controller.cli.commands).toEqual(["shadow-tree:status", "shadow-tree:hidden", "shadow-tree:reveal", "shadow-tree:pin", "shadow-tree:unpin", "shadow-tree:sync-apply", "shadow-tree:sync-exclude"]);
    expect(validateCliStatus(JSON.parse(await runCli(plugin, "shadow-tree:status", { format: "json" })))).toEqual([]);
    (plugin as unknown as { registered: (() => unknown)[] }).registered.forEach((cb) => cb());
  });
  it("styles.css carries every vendored kit stylesheet constant (SHADOW_TREE_CSS)", () => {
    expect(findVendoredCss("src/vendor").map((v) => v.name)).toContain("SHADOW_TREE_CSS");
    expect(missingKitCss("src/vendor", readFileSync("styles.css", "utf8"))).toEqual([]);
  });
});
