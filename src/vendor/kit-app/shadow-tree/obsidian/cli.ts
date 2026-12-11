// vendored from obsidian-kit@0.149.0, src/apps/shadow-tree/obsidian/cli.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Die Befehle von Shadow Tree am Obsidian-CLI (Vertrag: code-kit `cli-contract`, Anmeldung: obsidian-kit `cli-actions`). Jede Aktion übersetzt
 *  nur: Umschalten und Pins gehen durch dieselben Methoden des Controllers wie Befehl, Ribbon und Ordnermenü, der Probelauf eines Pins rechnet
 *  mit `planPin`. Die Texte sind Englisch und laufen nicht über die Sprachtexte des Plugins.
 *  Nicht angebunden: der Schalter für Syncs Ausschlussliste und ihr Abgleich (`applySync` gibt seinen Stand zurück, ein Befehl dafür wartet auf
 *  einen Beweislauf mit echtem Sync-Konto). */
import type { Plugin } from "obsidian";
import { registerCliActions, type CliAction, type CliCall, type CliRegistration } from "../../../kit-obsidian/cli-actions";
import { CliActionError, cliNumberParam, type CliOutcome, type CliParamSpec } from "../../../kit/cli-contract";
import { normalizeFolderPath } from "../../../kit/ignore";
import type { HiddenFolder } from "../core/evaluate";
import { hiddenView, type HiddenRow } from "../core/hidden-view";
import { hiddenEntryFor, planPin } from "../core/plan";
import type { PinState } from "../core/settings";
import type { ShadowTreeController } from "./controller";
import { snapshotVault } from "./tree-snapshot";

const DEFAULT_LIMIT = 50;

const LIMIT: CliParamSpec = { name: "limit", value: "<n>", description: `At most this many folders (default ${DEFAULT_LIMIT}).` };

const SYNC_FOLLOWS = "A few seconds after the call the plugin brings Obsidian Sync's exclusion list of this device up to date; that is not part of this answer, shadow-tree:status shows the result under sync.";

const REASON: Record<HiddenRow["reasonKey"], HiddenFolder["reason"]["kind"]> = { "reason.empty": "empty", "reason.pattern": "pattern", "reason.pinned": "pinned" };

const folders = (n: number): string => `${n} ${n === 1 ? "folder" : "folders"}`;
const why = (h: HiddenFolder): string => (h.reason.kind === "pattern" ? `pattern ${h.reason.pattern}` : h.reason.kind);

function requireReady(host: ShadowTreeController): void {
  if (host.ready) return;
  throw new CliActionError("refused", "the plugin is not running over the vault yet (Obsidian is still loading, or the plugin is being unloaded)", "Try again in a moment.");
}

function listHidden(host: ShadowTreeController, call: CliCall): CliOutcome {
  const limit = cliNumberParam(call.values, "limit", { fallback: DEFAULT_LIMIT, min: 1, whole: true });
  requireReady(host);
  const view = hiddenView(host.hidden, limit);
  const items = view.rows.map((r) => ({ path: r.path, reason: REASON[r.reasonKey], ...(r.detail === "" ? {} : { pattern: r.detail }) }));
  const shownNow = host.revealed ? "; all folders are shown at the moment" : "";
  const unsupported = host.sheetSupported ? "" : " This Obsidian cannot install the style sheet, so nothing is hidden on screen.";
  return {
    summary: view.total === 0
      ? `The hide list of Shadow Tree is empty.${unsupported}`
      : `${folders(view.total)} on the hide list of Shadow Tree (folders below a listed one are not listed)${shownNow}.${unsupported}`,
    effect: "none",
    details: [
      ...items.map((i) => `${i.path} (${i.reason}${i.pattern === undefined ? "" : ` ${i.pattern}`})`),
      ...(view.more > 0 ? [`${view.more} more not shown (limit=${limit})`] : []),
    ],
    data: { total: view.total, truncated: view.more > 0, revealed: host.revealed, stylesheet_supported: host.sheetSupported, items },
  };
}

/** `state=show|hide` eines Aufrufs; `undefined`, wenn der Parameter fehlt. */
function stateOf(call: CliCall): PinState | undefined {
  const state = call.values.state;
  if (state === undefined || state === "show" || state === "hide") return state;
  throw new CliActionError("usage", `state "${state.slice(0, 40)}" is not show or hide`);
}

function reveal(host: ShadowTreeController, call: CliCall, dryRun: boolean): CliOutcome {
  const state = stateOf(call);
  requireReady(host);
  const was = host.revealed;
  const want = state === undefined ? !was : state === "show";
  const changed = want !== was;
  if (changed && !dryRun) host.toggleReveal();
  const listed = `${folders(host.hidden.length)} on the hide list`;
  const summary = !changed
    ? (want ? `All folders are already shown (${listed}).` : `The folders on the hide list are already hidden (${listed}).`)
    : want
      ? (dryRun ? `Would show all folders (${listed}).` : `All folders are shown now (${listed}).`)
      : (dryRun ? `Would hide the folders on the hide list again (${listed}).` : `The folders on the hide list are hidden again (${listed}).`);
  return {
    summary,
    effect: changed ? "changed" : "unchanged",
    data: { revealed: want, was_revealed: was, hidden_folders: host.hidden.length, stylesheet_supported: host.sheetSupported },
  };
}

/** Der Ordner eines Pins. Der Vertrag verlangt bei einer Zustandsaktion keinen Geltungsbereich, diese Aktion schon. */
function pinFolder(call: CliCall): string {
  if (call.target?.kind !== "folder") throw new CliActionError("usage", `"${call.command}" needs folder=<folder path>`);
  const path = call.target.folder.path;
  // Pins werden beim Speichern beschnitten; ein Pin auf einen beschnittenen Pfad träfe einen anderen Ordner oder keinen.
  if (normalizeFolderPath(path) !== path) throw new CliActionError("refused", `a pin cannot name "${path}": its path begins or ends with white space`, "Rename the folder first.");
  return path;
}

function pinOutcome(host: ShadowTreeController, folder: string, state: PinState | null, previous: PinState | null, hidden: readonly HiddenFolder[], changed: boolean, dryRun: boolean): CliOutcome {
  const entry = hiddenEntryFor(hidden, folder);
  const syncFollows = changed && (host.settings.syncExclude || host.syncManaged.length > 0) && host.syncStatus().kind !== "unavailable";
  const what = state === null
    ? (changed ? `${dryRun ? "Would remove" : "Removed"} the ${previous} pin of ${folder}.` : `${folder} has no pin.`)
    : (changed ? `${dryRun ? "Would pin" : "Pinned"} ${folder} to ${state}${previous === null ? "" : ` (was ${previous})`}.` : `${folder} already has a ${state} pin.`);
  const planned = dryRun && changed;
  const outcome = entry === null
    ? `${folder} ${planned ? "would not be" : "is not"} on the hide list.${state === "hide" ? " A show pin on a folder below it keeps it visible." : ""}`
    : `${folder} ${planned ? "would be" : "is"} hidden${entry.path === folder ? "" : ` with ${entry.path}`} (${why(entry)}).`;
  return {
    summary: `${what} ${outcome}`,
    effect: changed ? "changed" : "unchanged",
    details: [
      ...(host.revealed ? ["All folders are shown at the moment (shadow-tree:reveal), so nothing disappears on screen."] : []),
      ...(syncFollows ? [SYNC_FOLLOWS] : []),
    ],
    data: {
      folder, pin: state ?? "none", previous_pin: previous ?? "none", folder_hidden: entry !== null,
      ...(entry === null ? {} : { hidden_by: entry.path, reason: entry.reason.kind }),
      hidden_folders: hidden.length, sync_follows: syncFollows,
    },
  };
}

/** Der Pin eines `unpin`: `folder=` (ein vorhandener Ordner) oder `id=` (der Pfad, den der Pin nennt, auch wenn es den Ordner nicht mehr gibt). */
function unpinFolder(host: ShadowTreeController, call: CliCall): string {
  const id = call.values.id;
  if (id === undefined) {
    if (call.target?.kind !== "folder") throw new CliActionError("usage", `"${call.command}" needs folder=<folder path> or id=<pin path>`);
    return pinFolder(call);
  }
  if (call.target !== null) throw new CliActionError("usage", `"${call.command}" takes folder= or id=, not both`);
  const path = normalizeFolderPath(id);
  if (path === "") throw new CliActionError("usage", "id= takes the folder path a pin names, not the vault root");
  if (!Object.keys(host.settings.pins).includes(path)) throw new CliActionError("not-found", `no pin names "${path}"`, "The settings tab of the plugin lists the pins.");
  return path;
}

function previewPin(host: ShadowTreeController, folder: string, state: PinState | null): CliOutcome {
  requireReady(host);
  const plan = planPin(host.settings, snapshotVault(host.plugin.app.vault.getRoot()), folder, state);
  return pinOutcome(host, folder, state, plan.previous, plan.hidden, plan.changed, true);
}

async function runPin(host: ShadowTreeController, folder: string, state: PinState | null): Promise<CliOutcome> {
  requireReady(host);
  const plan = planPin(host.settings, snapshotVault(host.plugin.app.vault.getRoot()), folder, state);
  if (!plan.changed) return pinOutcome(host, folder, state, plan.previous, plan.hidden, false, false);
  await host.setPin(folder, state);
  return pinOutcome(host, folder, state, plan.previous, host.hidden, true, false);
}

/** Der Pin eines `pin`-Aufrufs: `state=` ist Pflicht, die Kit-Hilfe weist sein Fehlen ab. */
function wantedPin(call: CliCall): PinState {
  const state = stateOf(call);
  if (state === undefined) throw new CliActionError("usage", 'parameter "state" is missing');
  return state;
}

export function shadowTreeCliActions(host: ShadowTreeController): CliAction[] {
  return [
    {
      name: "hidden",
      description: "List the folders Shadow Tree hides, each with the reason (empty, pattern or pinned), as the settings tab shows them. Reads only: writes nothing.",
      writes: false,
      params: [LIMIT],
      run: (call) => listHidden(host, call),
    },
    {
      name: "reveal",
      description: "Show every folder (state=show) or hide the listed ones again (state=hide); without state= the switch is flipped, like the command \"Toggle hidden folders\". The switch lasts until the plugin is reloaded, is not saved and writes no file.",
      writes: true,
      dryRun: true,
      stateOnly: true,
      params: [{ name: "state", value: "show|hide", description: "show: show every folder; hide: hide the listed ones again." }],
      preview: (call) => reveal(host, call, true),
      run: (call) => reveal(host, call, false),
    },
    {
      name: "pin",
      description: "Pin one folder (folder=, required, not the vault root): state=show keeps it and the folders above it visible whatever the rules say, state=hide hides it unless a show pin below it wins. The pin sits on this one folder and sets none on its subfolders. Saves the settings of the plugin; while the Sync exclusion switch is on, the plugin updates Obsidian Sync's exclusion list of this device a few seconds later.",
      writes: true,
      dryRun: true,
      stateOnly: true,
      scope: ["folder"],
      params: [{ name: "state", value: "show|hide", required: true, description: "The pin to set." }],
      preview: (call) => { const state = wantedPin(call); return previewPin(host, pinFolder(call), state); },
      run: (call) => { const state = wantedPin(call); return runPin(host, pinFolder(call), state); },
    },
    {
      name: "unpin",
      description: "Remove one pin so that the rules decide again: folder= for an existing folder, or id= (the path the pin names) for a folder that no longer exists; give exactly one of them. Saves the settings of the plugin; while the Sync exclusion switch is on, the plugin updates Obsidian Sync's exclusion list of this device a few seconds later.",
      writes: true,
      dryRun: true,
      stateOnly: true,
      scope: ["folder"],
      params: [{ name: "id", value: "<pin path>", description: "The folder path of a saved pin, also when that folder no longer exists." }],
      preview: (call) => previewPin(host, unpinFolder(host, call), null),
      run: (call) => runPin(host, unpinFolder(host, call), null),
    },
  ];
}

/** Was der Statusbefehl zeigt: Schalter, Zahlen und kurze Wörter. Keine Pfade, keine Muster, keine Sync-Kennung, kein Fehlertext aus Sync.
 *  Die Zahlen der Ansicht erst, wenn das Plugin über dem Vault läuft (vorher wäre 0 gelogen). */
export function shadowTreeCliState(host: ShadowTreeController): Record<string, unknown> {
  const s = host.settings;
  const sync = host.syncStatus();
  const of = (kind: HiddenFolder["reason"]["kind"]): number => host.hidden.filter((h) => h.reason.kind === kind).length;
  return {
    ready: host.ready,
    ...(host.ready
      ? {
        revealed: host.revealed, hidden_folders: host.hidden.length, hidden_empty: of("empty"), hidden_pattern: of("pattern"), hidden_pinned: of("pinned"),
        invalid_patterns: host.invalidPatterns.length, stylesheet_supported: host.sheetSupported,
      }
      : {}),
    hide_empty: s.hideEmpty,
    pins: Object.keys(s.pins).length,
    sync_exclude: s.syncExclude,
    sync: sync.kind,
    ...(sync.kind === "unavailable" ? { sync_reason: sync.reason } : {}),
    ...(sync.kind === "ok" ? { sync_managed: sync.managed, sync_total: sync.total } : {}),
    ...(sync.kind === "partial" ? { sync_arrived: sync.arrived, sync_wanted: sync.wanted } : {}),
  };
}

export function registerShadowTreeCli(plugin: Plugin, host: ShadowTreeController): CliRegistration {
  return registerCliActions(plugin, shadowTreeCliActions(host), { state: () => shadowTreeCliState(host) });
}
