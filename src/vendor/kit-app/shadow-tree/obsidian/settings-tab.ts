// vendored from obsidian-kit@0.171.2, src/apps/shadow-tree/obsidian/settings-tab.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { App, PluginSettingTab, Setting, type SettingDefinitionItem } from "obsidian";
import { getLang, t } from "../../../kit/i18n";
import { normalizeFolderPath, parsePatterns } from "../../../kit/ignore";
import { settingBodyHost, refreshSettingsTab } from "../../../kit-obsidian/settings_walker";
import { lineListSettingDefinition } from "../../../kit-obsidian/line-list-setting";
import { installSettingsOverviewRefresh, settingsOverviewDefinitions, type SettingsArea } from "../../../kit-obsidian/settings-overview";
import { FolderSuggest } from "../../../kit-obsidian/folder-suggest";
import { hiddenView } from "../core/hidden-view";
import { withPin, type PinState } from "../core/settings";
import { tn } from "../strings";
import type { ShadowTreeController } from "./controller";

// Die Seite baut die Kit-Übersicht (`settings-overview`) aus vier Fachbereichen: Regeln, Angepinnte Ordner, Derzeit ausgeblendet, Obsidian Sync (neun Zeilen: Abschnitte, keine Unterseiten, kein fester Bereich).
// K1: die Ausschlussmuster sind die Kit-Zeilenliste (eine Regel je Zeile, Hinweis je Zeile, die beim Auswerten übersprungen würde).

export class ShadowTreeSettingTab extends PluginSettingTab {
  constructor(app: App, readonly ctl: ShadowTreeController) {
    super(app, ctl.plugin);
    installSettingsOverviewRefresh(this, () => this.areas());
  }

  /** Die Zeilen nach Fachbereichen. */
  private areas(): SettingsArea[] {
    return [
      {
        kind: "fach", name: t("group.rules"), desc: t("area.rulesDesc"),
        items: [
          { name: t("set.hideEmpty"), desc: t("set.hideEmptyDesc"), control: { type: "toggle", key: "hideEmpty" } },
          // Deklaratives Textfeld: ein Neuzeichnen nach dem Speichern lässt Fokus und ungespeicherten Text stehen (gemessen 1.15.1), anders als eine Hatch-Zeile.
          { name: t("set.extensions"), desc: t("set.extensionsDesc"), control: { type: "text", key: "relevantExtensions" } },
          lineListSettingDefinition({
            name: t("set.patterns"),
            desc: t("set.patternsDesc"),
            lang: getLang(),
            rows: 6,
            value: () => this.ctl.settings.ignorePatterns,
            validate: (entry) => (parsePatterns(entry).invalid.length > 0 ? t("set.patternInvalid") : null),
            // Die Liste „Derzeit ausgeblendet“ darunter zeigt die Wirkung: nach dem Speichern zeichnet der Tab neu (gespeichert wird beim Verlassen des Felds, nie je Tastendruck).
            onChange: (text) => this.setControlValue("ignorePatterns", text),
          }),
        ],
      },
      {
        kind: "fach", name: t("group.pins"), desc: t("area.pinsDesc"),
        items: [{ name: t("group.pins"), desc: t("set.pinsDesc"), render: (s) => { this.renderPins(s); } }],
      },
      {
        kind: "fach", name: t("group.hidden"), desc: t("area.hiddenDesc"),
        items: [{ name: t("group.hidden"), render: (s) => { this.renderHidden(s); } }],
      },
      {
        kind: "fach", name: t("group.sync"), desc: t("area.syncDesc"),
        items: [
          { name: t("set.syncExclude"), desc: t("set.syncExcludeDesc"), render: (s) => { this.renderSyncToggle(s); } },
          { name: t("group.sync"), render: (s) => { this.renderSyncStatus(s); } },
        ],
      },
    ];
  }

  /** Deklarativ: Obsidian zeichnet die Seite selbst (Floor 1.15.1), ein `display()` gibt es nicht. Hilfe-Zeile (UI-STANDARD §8) ist immer das ERSTE Element; die Übersicht setzt sie. */
  getSettingDefinitions(): SettingDefinitionItem[] {
    return settingsOverviewDefinitions({ help: { repo: "shadow-tree" }, areas: this.areas(), lang: getLang() });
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
    const adder = new Setting(host).setName(t("pin.add")).setClass("sht-pin-add");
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
