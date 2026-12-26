// vendored from obsidian-kit@0.171.2, src/apps/shadow-tree/obsidian/controller.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { Notice, TFolder, setIcon, type Plugin } from "obsidian";
import { t } from "../../../kit/i18n";
import { debounced, type Debounced } from "../../../kit/debounce";
import { errorMessage } from "../../../kit/error-message";
import { normalizeFolderPath } from "../../../kit/ignore";
import { isRecord } from "../../../kit/is-record";
import { createDeviceStore, type DeviceValue } from "../../../kit-obsidian/device-store";
import { watchFolder, type FolderWatch } from "../../../kit-obsidian/watch-folder";
import { startedOver } from "../../../kit-obsidian/external-settings";
import { installFolderHide, type FolderHideHandle } from "../../../kit-obsidian/folder-hide";
import type { CliRegistration } from "../../../kit-obsidian/cli-actions";
import { tn } from "../strings";
import { evaluate, evaluateSyncTargets, rulesFromSettings, type HiddenFolder } from "../core/evaluate";
import { ribbonState } from "../core/hidden-view";
import { loadSettings, pinOf, withPin, type PinState, type ShadowTreeSettings } from "../core/settings";
import { planSyncExclusions } from "../../../kit/sync-exclusion-plan";
import { registerShadowTreeCli } from "./cli";
import { addPinMenuItems } from "./folder-menu";
import { syncFacade, type SyncUnavailable } from "../../../kit-obsidian/sync-exclude";
import { snapshotVault } from "./tree-snapshot";
import { ShadowTreeSettingTab } from "./settings-tab";

export type SyncStatus =
  | { kind: "pending" }
  | { kind: "unavailable"; reason: SyncUnavailable }
  | { kind: "ok"; managed: number; total: number }
  | { kind: "partial"; arrived: number; wanted: number }
  | { kind: "error"; message: string };

/** Was ein Abgleich mit Syncs Ausschlussliste ändern würde, ohne zu schreiben (Probelauf des CLI). `add`/`remove` sind Pfade; `remove` sind nur eigene Einträge. */
export type SyncPreview =
  | { kind: "unavailable"; reason: SyncUnavailable }
  | { kind: "plan"; add: string[]; remove: string[]; changed: boolean };

/** Ansicht: Vault-Events werden auf 250 ms entprellt; der Sync-Schreibpfad wartet weitere 3 s Ruhe,
 *  damit ein Ordner, der während einer Umbenennung kurz leer ist, keinen Sync-Schreibvorgang erzeugt (Spec § 7). */
export const VIEW_DEBOUNCE_MS = 250;
export const SYNC_DEBOUNCE_MS = 3000;
/** Name im gerätelokalen Speicher (Schlüssel `shadow-tree-sync-managed`). Nicht ändern: der Wert liegt nur auf dem Gerät, ein neuer Name verwaiste ihn. */
const SYNC_MANAGED_KEY = "sync-managed";
/** Die Kennung der Einstellungen, mit denen dieses Gerät zuletzt gearbeitet hat (`settingsId`). */
const KNOWN_SETTINGS_KEY = "known-settings";
/** Shadow Tree schreibt immer alle Werte: Ohne einen einzigen fehlt die Datei, oder sie ist leer. */
const noValues = (raw: unknown): boolean => !isRecord(raw) || Object.keys(raw).length === 0;

/** Zeitgeber, injizierbar für Tests (`window.setTimeout` im Plugin). */
export interface Timers { set: (cb: () => void, ms: number) => number; clear: (id: number) => void; }

/** Der Zustand und die Abläufe von Shadow Tree; `mountShadowTree` legt sie an, die Plugin-Klasse im Repo ruft nur das. */
export class ShadowTreeController {
  settings: ShadowTreeSettings = loadSettings(null);
  /** Oberste ausgeblendete Ordner der letzten Berechnung. */
  hidden: HiddenFolder[] = [];
  /** Muster- und Pin-Treffer für Obsidian Sync, auch unter „leer“ ausgeblendeten Vorfahren; leer, solange der Opt-in aus ist. */
  syncTargets: HiddenFolder[] = [];
  invalidPatterns: string[] = [];
  /** Was Shadow Tree auf diesem Gerät in die Sync-Ausschlussliste eingetragen hat — nur diese werden je entfernt. */
  syncManaged: string[] = [];
  /** Sitzungszustand „alles einblenden“; nicht persistiert (Spec § 6). */
  revealed = false;
  sheetSupported = true;
  /** Ergebnis der Anmeldung am Obsidian-CLI (`load`). */
  cli!: CliRegistration;
  /** Injizierbar für Tests. */
  installSheet: typeof installFolderHide = installFolderHide;
  timers: Timers = { set: (cb, ms) => window.setTimeout(cb, ms), clear: (id) => window.clearTimeout(id) };

  private sheet: FolderHideHandle | null = null;
  private ribbon: HTMLElement | null = null;
  private viewWatch: FolderWatch | null = null;
  private syncDebounce!: Debounced<[], void>;
  private managedStore!: DeviceValue<string[]>;
  private knownSettings!: DeviceValue<string>;
  private lastSync: SyncStatus = { kind: "pending" };
  /** Nach einem Wurf von `setIgnoreFolders` ist unklar, ob Sync die Liste gespeichert hat: der nächste Lauf schreibt
   *  dieselbe Liste noch einmal, auch wenn der Plan „unverändert“ sagt. */
  private retryWrite = false;
  private noticed = false;
  private unloaded = false;
  private settingTab: ShadowTreeSettingTab | null = null;

  constructor(readonly plugin: Plugin) {}

  /** Läuft das Plugin über dem Vault? Erst ab Layout-Bereitschaft (Blatt eingesetzt) und bis zum Entladen. */
  get ready(): boolean {
    return this.sheet !== null;
  }

  /** Lädt die Einstellungen und registriert Ribbon, Befehl, Ordnermenü, Vault-Beobachtung, Einstellungen und die CLI-Befehle; die Sprache setzt der Aufrufer vorher (`mountShadowTree`). */
  async load(): Promise<void> {
    const stored: unknown = await this.plugin.loadData();
    this.settings = loadSettings(stored);
    // Fehlt der Wert auf diesem Gerät (oder ist er kaputt), gilt die Liste aus `data.json` (Altbestand bis 0.4.0) und wird sofort hier abgelegt;
    // auch eine leere Liste ist danach ein eigener Stand, der alte Einträge nicht zurückholt.
    const device = createDeviceStore(this.plugin.app, this.plugin.manifest.id, { onFinding: (f) => { console.warn(`shadow-tree: ${f.message}`); } });
    this.managedStore = device.value<string[]>(SYNC_MANAGED_KEY, {
      fallback: () => [...this.settings.syncManaged],
      parse: (raw) => (Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").map(normalizeFolderPath).filter((x) => x !== "") : undefined),
      persistFallback: true,
    });
    this.knownSettings = device.value<string>(KNOWN_SETTINGS_KEY, { fallback: () => "", parse: (raw) => (typeof raw === "string" ? raw : undefined) });
    this.syncManaged = this.managedStore.get();
    // Fehlt die Datei nur, steht die Kennung erst mit dem nächsten Speichern darin: Eine neue Installation schreibt beim Start nichts.
    if (noValues(stored)) this.settings.settingsId = crypto.randomUUID();
    // `saveData` und nicht `saveSettings`: das rechnete schon neu, bevor hier alles steht.
    if (startedOver(this.plugin)) await this.plugin.saveData(this.settings);
    this.releaseUnknown();
    this.syncDebounce = debounced(() => { this.applySync(); }, SYNC_DEBOUNCE_MS, {
      setTimeout: (cb: () => void, ms: number) => this.timers.set(cb, ms),
      clearTimeout: (id: number) => { this.timers.clear(id); },
    });

    this.ribbon = this.plugin.addRibbonIcon("eye-off", tn("ribbon.hiding", 0), () => { this.toggleReveal(); });
    this.ribbon.setAttribute("aria-pressed", "true");
    this.plugin.addCommand({ id: "toggle-hidden-folders", name: t("cmd.toggle"), callback: () => { this.toggleReveal(); } });

    // Ganzer Vault (Wurzel), nur Struktur-Ereignisse; obsidian-kit `watchFolder` meldet sich ab Layout-Bereitschaft und entprellt über code-kit `debounced`.
    this.viewWatch = watchFolder(this.plugin.app, this.plugin, {
      folder: "", root: true, events: ["create", "delete", "rename"], delayMs: VIEW_DEBOUNCE_MS,
      timer: { set: (cb, ms) => this.timers.set(cb, ms), clear: (id) => { this.timers.clear(id as number); } },
    }, () => { this.recompute(); });
    this.plugin.registerEvent(this.plugin.app.workspace.on("file-menu", (menu, file) => {
      if (!(file instanceof TFolder) || file.isRoot()) return;
      addPinMenuItems(menu, pinOf(this.settings, file.path), (state) => { void this.setPin(file.path, state); });
    }));
    this.settingTab = new ShadowTreeSettingTab(this.plugin.app, this);
    this.plugin.addSettingTab(this.settingTab);
    this.cli = registerShadowTreeCli(this.plugin, this);

    this.plugin.app.workspace.onLayoutReady(() => {
      if (this.unloaded) return;
      this.sheet = this.installSheet(this.plugin.app, [], true, (e) => { this.onSheetError(e); });
      this.sheetSupported = this.sheet.supported;
      this.recompute();
    });
  }

  unload(): void {
    this.unloaded = true;
    this.viewWatch?.stop();
    // `cancel`, nicht `flush`: der Sync-Ausschluss ist aus Vault und Einstellungen abgeleitet, der nächste Start rechnet ihn neu; nach dem Entladen wird nicht geschrieben.
    this.syncDebounce.cancel();
    this.sheet?.remove();
    this.sheet = null;
  }

  /** Speichern rechnet immer neu: Regeln, Pins und Schalter wirken sofort. */
  async saveSettings(): Promise<void> {
    await this.plugin.saveData(this.settings);
    this.recompute();
  }

  /** Ging die Einstellungsdatei verloren, steht der Schalter auf „aus“ und die Pins fehlen, ohne dass die Person das wollte. Die eigenen Einträge in Syncs Liste gehören dann ihr: Shadow Tree nimmt sie nicht mehr zurück,
   *  sonst lüde Obsidian Sync Ordner hoch, die ausgeschlossen waren. Das gilt je Kennung und Gerät einmal, danach trägt der Schalter wieder ein und aus. */
  private releaseUnknown(): void {
    const id = this.settings.settingsId;
    if (id === "" || id === this.knownSettings.get()) return;
    this.syncManaged = [];
    this.managedStore.set([]);
    this.knownSettings.set(id);
  }

  /** data.json kam von außen (Sync): derselbe Prüfweg wie beim Start, ohne zu speichern. */
  reloadSettings(data: Record<string, unknown>): void {
    this.settings = loadSettings(data);
    if (noValues(data)) this.settings.settingsId = crypto.randomUUID();
    this.releaseUnknown();
    // Vor der Layout-Bereitschaft rechnet `onLayoutReady` ohnehin.
    if (this.ready) this.recompute();
    this.settingTab?.update();
  }

  async setPin(path: string, state: PinState | null): Promise<void> {
    this.settings = withPin(this.settings, path, state);
    await this.saveSettings();
  }

  recompute(): void {
    const { rules, invalidPatterns } = rulesFromSettings(this.settings);
    this.invalidPatterns = invalidPatterns;
    const snapshot = snapshotVault(this.plugin.app.vault.getRoot());
    this.hidden = evaluate(snapshot, rules);
    this.syncTargets = this.settings.syncExclude ? evaluateSyncTargets(snapshot, rules) : [];
    this.applyView();
    this.syncDebounce.schedule();
  }

  toggleReveal(): void {
    this.revealed = !this.revealed;
    this.applyView();
  }

  /** Verfügbarkeit live (billig), Ergebnis des letzten Schreibversuchs aus dem Cache — sonst zeigte der Tab bis zu
   *  3 s den alten Zustand und sperrte den Schalter, obwohl Sync inzwischen an ist (Review 2026-09-30, Befund 6). */
  syncStatus(): SyncStatus {
    const facade = syncFacade(this.plugin.app);
    if (!facade.available) return { kind: "unavailable", reason: facade.reason };
    return this.lastSync.kind === "unavailable" ? { kind: "pending" } : this.lastSync;
  }

  /** Was `applySync` jetzt schreiben würde (rein lesend). Dieselbe Planung wie dort: der Probelauf von `sync-apply` darf nichts anderes behaupten. */
  planSync(): SyncPreview {
    const facade = syncFacade(this.plugin.app);
    if (!facade.available) return { kind: "unavailable", reason: facade.reason };
    const current = facade.getIgnoreFolders();
    const plan = planSyncExclusions(current, this.syncManaged, this.syncTargets.map((h) => h.path));
    const next = new Set(plan.next);
    const before = new Set(current);
    return { kind: "plan", add: plan.next.filter((p) => !before.has(p)), remove: current.filter((p) => !next.has(p)), changed: plan.changed };
  }

  private applyView(): void {
    // Kit 0.46.0: eine Liste statt eines Ordners; `hide=true` mit leerer Liste ergibt ein leeres Blatt.
    this.sheet?.update(this.revealed ? [] : this.hidden.map((h) => h.path), true);
    if (this.ribbon) {
      const st = ribbonState(this.hidden.length, this.revealed);
      setIcon(this.ribbon, st.icon);
      this.ribbon.setAttribute("aria-label", st.labelKey === "ribbon.hiding" ? tn("ribbon.hiding", st.count) : t(st.labelKey));
      this.ribbon.setAttribute("aria-pressed", String(!this.revealed));
    }
  }

  /** Sync-Ausschluss (Opt-in, Spec § 7). Schreibt nur bei echter Änderung; eigene Einträge stehen in
   *  `syncManaged` (gerätelokal), fremde werden nie entfernt. Rückgabe ist der Stand nach diesem Lauf. */
  applySync(): SyncStatus {
    const facade = syncFacade(this.plugin.app);
    if (!facade.available) return (this.lastSync = { kind: "unavailable", reason: facade.reason });
    // Nur Muster- und Pin-Treffer wandern in die Sync-Liste. Ein bloß „leerer“ Ordner kann Anhänge tragen, die der
    // Nutzer auf anderen Geräten will, und ein auf Gerät B leerer Ordner bekäme dort nie die Notizen von Gerät A
    // (Selbstsperre) — Review 2026-09-30, Befund 3. Die Treffer kommen aus `evaluateSyncTargets`, nicht aus `hidden`:
    // dort verschluckt ein „leerer“ Elternordner alle Muster-Kinder darunter (`__pycache__` in `scripts/` ohne Notizen).
    const desired = this.syncTargets.map((h) => h.path);
    const plan = planSyncExclusions(facade.getIgnoreFolders(), this.syncManaged, desired);
    let managed = plan.managed;
    let failure: string | null = null;
    if (plan.changed || this.retryWrite) {
      try {
        facade.setIgnoreFolders(plan.next);
        this.retryWrite = false;
      } catch (e) {
        failure = errorMessage(e);
        this.retryWrite = true;
      }
      // Zurücklesen: gültig ist, was in Syncs Liste steht, nicht was wir schreiben wollten (CORE-DATA-01). Auch nach einem
      // Wurf, denn Sync ändert seine Liste im Speicher, bevor `changeFilter` fertig ist und `forceSaveData` läuft
      // (Messung 2026-10-23, Welle 26: `RangeError` aus `unshift.apply`, Liste im Speicher neu, Ablage alt).
      const arrived = new Set(facade.getIgnoreFolders());
      managed = plan.managed.filter((p) => arrived.has(p));
    }
    if (managed.join("\n") !== this.syncManaged.join("\n")) {
      this.syncManaged = managed;
      this.managedStore.set(managed); // Ein Fehlschlag kommt als Befund (onFinding oben).
    }
    if (failure !== null) {
      this.lastSync = { kind: "error", message: failure };
      new Notice(t("sync.error", failure), 8000);
    } else if (managed.length < plan.managed.length) {
      const was = this.lastSync;
      this.lastSync = { kind: "partial", arrived: managed.length, wanted: plan.managed.length };
      if (was.kind !== "partial" || was.arrived !== managed.length || was.wanted !== plan.managed.length) {
        new Notice(t("sync.partial", String(managed.length), String(plan.managed.length)), 8000);
      }
    } else {
      this.lastSync = { kind: "ok", managed: managed.length, total: facade.getIgnoreFolders().length };
    }
    return this.lastSync;
  }

  private onSheetError(e: unknown): void {
    console.error("shadow-tree: stylesheet failed — folders stay visible (cosmetic)", e);
    if (this.noticed) return;
    this.noticed = true;
    new Notice(t("notice.sheetFailed"), 8000);
  }
}
