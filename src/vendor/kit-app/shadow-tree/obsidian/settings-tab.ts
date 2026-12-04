// vendored from obsidian-kit@0.122.0, src/apps/shadow-tree/obsidian/settings-tab.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { App, PluginSettingTab, Setting, type SettingDefinitionItem } from "obsidian";
import { getLang, t } from "../../../kit/i18n";
import { normalizeFolderPath } from "../../../kit/ignore";
import { settingBodyHost, refreshSettingsTab } from "../../../kit-obsidian/settings_walker";
import { helpSettingDefinitionFor } from "../../../kit-obsidian/help-setting";
import { FolderSuggest } from "../../../kit-obsidian/folder-suggest";
import { hiddenView } from "../core/hidden-view";
import { withPin, type PinState } from "../core/settings";
import { tn } from "../strings";
import type { ShadowTreeController } from "./controller";

type ItemDef = { name?: string; desc?: string; visible?: () => boolean; control?: { type: string; key: string; rows?: number }; render?: (setting: Setting) => void };
type GroupDef = { type: "group"; heading: string; items: ItemDef[] };

export class ShadowTreeSettingTab extends PluginSettingTab {
  constructor(app: App, readonly ctl: ShadowTreeController) {
    super(app, ctl.plugin);
  }

  /** Deklarativ: Obsidian zeichnet die Seite selbst (Floor 1.15.1), ein `display()` gibt es nicht. Hilfe-Zeile (UI-STANDARD §8) ist immer das ERSTE Element. */
  getSettingDefinitions(): SettingDefinitionItem[] {
    const defs: (GroupDef | ReturnType<typeof helpSettingDefinitionFor>)[] = [
      helpSettingDefinitionFor({ repo: "shadow-tree", lang: getLang() }),
      { type: "group", heading: t("group.rules"), items: [
        { name: t("set.hideEmpty"), desc: t("set.hideEmptyDesc"), control: { type: "toggle", key: "hideEmpty" } },
        { name: t("set.extensions"), desc: t("set.extensionsDesc"), render: (s) => { this.renderTextField(s, "relevantExtensions", "set.extensions", "set.extensionsDesc", false); } },
        { name: t("set.patterns"), desc: t("set.patternsDesc"), render: (s) => { this.renderTextField(s, "ignorePatterns", "set.patterns", "set.patternsDesc", true); } },
        { name: t("set.patterns"), visible: () => this.ctl.invalidPatterns.length > 0, render: (s) => { this.renderInvalid(s); } },
      ] },
      { type: "group", heading: t("group.pins"), items: [
        { name: t("group.pins"), desc: t("set.pinsDesc"), render: (s) => { this.renderPins(s); } },
      ] },
      { type: "group", heading: t("group.hidden"), items: [
        { name: t("group.hidden"), render: (s) => { this.renderHidden(s); } },
      ] },
      { type: "group", heading: t("group.sync"), items: [
        { name: t("set.syncExclude"), desc: t("set.syncExcludeDesc"), render: (s) => { this.renderSyncToggle(s); } },
        { name: t("group.sync"), render: (s) => { this.renderSyncStatus(s); } },
      ] },
    ];
    return defs as unknown as SettingDefinitionItem[];
  }

  /** Host-Vertrag der deklarativen Controls. */
  getControlValue(key: string): unknown {
    return (this.ctl.settings as unknown as Record<string, unknown>)[key];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    const s = this.ctl.settings;
    switch (key) {
      case "hideEmpty": s.hideEmpty = Boolean(value); break;
      case "relevantExtensions": s.relevantExtensions = typeof value === "string" ? value : ""; break;
      case "ignorePatterns": s.ignorePatterns = typeof value === "string" ? value : ""; break;
      case "syncExclude": s.syncExclude = Boolean(value); break;
      default: return;
    }
    await this.ctl.saveSettings();
    this.refreshUi();
  }

  private refreshUi(): void {
    refreshSettingsTab(this);
  }

  private async setPin(path: string, state: PinState | null): Promise<void> {
    this.ctl.settings = withPin(this.ctl.settings, path, state);
    await this.ctl.saveSettings();
    this.refreshUi();
  }

  /** Text- und Textarea-Felder speichern bei `blur`, nicht je Tastendruck (UI-STANDARD §8, Spec § 6): ein Speichern
   *  löst Snapshot, Evaluator und Tab-Neuaufbau aus — je Zeichen würde das Feld unter dem Cursor zerstört
   *  (Review 2026-09-30, Befund 2). Name und Beschreibung setzt der Hatch selbst, weil ungemessen ist, ob der native
   *  Host sie vor `render` setzt (Kit-Kommentar help-setting). */
  private renderTextField(setting: Setting, key: "relevantExtensions" | "ignorePatterns", nameKey: string, descKey: string, multiline: boolean): void {
    setting.setName(t(nameKey)).setDesc(t(descKey));
    const commit = (value: string): void => {
      if (value === this.ctl.settings[key]) return;
      void this.setControlValue(key, value);
    };
    if (multiline) {
      setting.addTextArea((ta) => {
        ta.setValue(this.ctl.settings[key]);
        ta.inputEl.rows = 6;
        ta.inputEl.setAttribute("aria-label", t(nameKey));
        ta.inputEl.addEventListener("blur", () => { commit(ta.getValue()); });
      });
    } else {
      setting.addText((tx) => {
        tx.setValue(this.ctl.settings[key]);
        tx.inputEl.setAttribute("aria-label", t(nameKey));
        tx.inputEl.addEventListener("blur", () => { commit(tx.getValue()); });
      });
    }
  }

  private renderInvalid(setting: Setting): void {
    const host = settingBodyHost(setting);
    const bad = this.ctl.invalidPatterns;
    host.createDiv({ cls: "sht-status sht-warning", text: tn("set.patternsInvalid", bad.length, bad.join(", ")) });
  }

  private renderPins(setting: Setting): void {
    const host = settingBodyHost(setting);
    host.createDiv({ cls: "sht-desc", text: t("set.pinsDesc") });
    const entries = Object.entries(this.ctl.settings.pins).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    if (entries.length === 0) host.createDiv({ cls: "sht-empty", text: t("pin.empty") });
    for (const [path, state] of entries) {
      const row = new Setting(host).setName(path);
      row.addDropdown((d) => {
        d.addOption("show", t("pin.show")).addOption("hide", t("pin.hide")).setValue(state);
        d.selectEl.setAttribute("aria-label", t("pin.ariaState"));
        d.onChange((v) => { void this.setPin(path, v === "hide" ? "hide" : "show"); });
      });
      row.addExtraButton((b) => b.setIcon("trash-2").setTooltip(t("pin.remove")).onClick(() => { void this.setPin(path, null); }));
    }
    let newPath = "";
    let newState: PinState = "show";
    const adder = new Setting(host).setName(t("pin.add"));
    adder.addText((tx) => {
      tx.setPlaceholder(t("pin.addPlaceholder"));
      tx.inputEl.setAttribute("aria-label", t("pin.ariaPath"));
      tx.onChange((v) => { newPath = v; });
      new FolderSuggest(this.app, tx.inputEl);
    });
    adder.addDropdown((d) => {
      d.addOption("show", t("pin.show")).addOption("hide", t("pin.hide")).setValue("show");
      d.selectEl.setAttribute("aria-label", t("pin.ariaState"));
      d.onChange((v) => { newState = v === "hide" ? "hide" : "show"; });
    });
    adder.addButton((b) => b.setButtonText(t("pin.add")).setCta().onClick(() => {
      if (normalizeFolderPath(newPath) === "") return;
      void this.setPin(newPath, newState);
    }));
  }

  private renderHidden(setting: Setting): void {
    const host = settingBodyHost(setting);
    const view = hiddenView(this.ctl.hidden);
    if (!this.ctl.sheetSupported) host.createDiv({ cls: "sht-status sht-warning", text: t("hidden.unsupported") });
    if (this.ctl.revealed) host.createDiv({ cls: "sht-status", text: t("hidden.revealed") });
    host.createDiv({ cls: "sht-status", text: view.total === 0 ? t("hidden.none") : tn("hidden.count", view.total) });
    const list = host.createDiv({ cls: "sht-hidden-list" });
    for (const row of view.rows) {
      const r = list.createDiv({ cls: "sht-hidden-row" });
      r.createSpan({ cls: "sht-hidden-path", text: row.path });
      r.createSpan({ cls: "sht-hidden-reason", text: row.detail !== "" ? t(row.reasonKey, row.detail) : t(row.reasonKey) });
    }
    if (view.more > 0) list.createDiv({ cls: "sht-hidden-row sht-hidden-more", text: t("hidden.more", String(view.more)) });
    host.createDiv({ cls: "sht-status", text: t("hidden.searchNote") });
  }

  /** §8 Zustands-Knopf: ein nativer Toggle erfüllt die Regel; gesperrt sagt der Tooltip, warum. */
  private renderSyncToggle(setting: Setting): void {
    const status = this.ctl.syncStatus();
    setting.setName(t("set.syncExclude")).setDesc(t("set.syncExcludeDesc"));
    setting.addToggle((tg) => {
      tg.setValue(this.ctl.settings.syncExclude);
      tg.toggleEl.setAttribute("aria-label", t("set.syncExclude"));
      if (status.kind === "unavailable") {
        tg.setDisabled(true);
        tg.setTooltip(t(`sync.unavailable.${status.reason}`));
      }
      tg.onChange((v) => { void this.setControlValue("syncExclude", v); });
    });
  }

  private renderSyncStatus(setting: Setting): void {
    const host = settingBodyHost(setting);
    const status = this.ctl.syncStatus();
    const text = status.kind === "pending" ? t("sync.pending")
      : status.kind === "unavailable" ? t(`sync.unavailable.${status.reason}`)
      : status.kind === "error" ? t("sync.error", status.message)
      : status.kind === "partial" ? t("sync.partial", String(status.arrived), String(status.wanted))
      : tn("sync.managed", status.managed, status.total);
    host.createDiv({ cls: status.kind === "error" || status.kind === "partial" ? "sht-status sht-warning" : "sht-status", text });
  }
}
