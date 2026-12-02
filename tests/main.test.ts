import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findVendoredCss, missingKitCss } from "./vendor/kit/kit-css";
import ShadowTreePlugin from "../src/main";

describe("ShadowTreePlugin (Verdrahtung)", () => {
  it("mounts the kit app on load: command, setting tab, controller", async () => {
    const root = { path: "/", children: [], isRoot: () => true };
    const app = {
      vault: { getRoot: () => root, on: () => ({}) },
      workspace: { onLayoutReady: () => {}, rootSplit: { doc: {} }, on: () => ({}) },
    };
    const plugin = new ShadowTreePlugin(app as never, { id: "shadow-tree", name: "Shadow Tree", version: "0.0.0" } as never);
    await plugin.onload();
    expect((plugin as unknown as { commands: { id: string }[] }).commands.map((c) => c.id)).toEqual(["toggle-hidden-folders"]);
    expect((plugin as unknown as { settingTabs: unknown[] }).settingTabs).toHaveLength(1);
    expect(plugin.controller.settings.hideEmpty).toBe(true);
    (plugin as unknown as { registered: (() => unknown)[] }).registered.forEach((cb) => cb());
  });
  it("styles.css carries every vendored kit stylesheet constant (SHADOW_TREE_CSS)", () => {
    expect(findVendoredCss("src/vendor").map((v) => v.name)).toContain("SHADOW_TREE_CSS");
    expect(missingKitCss("src/vendor", readFileSync("styles.css", "utf8"))).toEqual([]);
  });
});
