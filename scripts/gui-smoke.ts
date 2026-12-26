/**
 * GUI-Smoke — fährt die Prüfpunkte aus docs/SMOKE.md gegen ein LAUFENDES Obsidian
 * (CORE-TEST-02 b), Zweitinstanz-Rezept aus der Dach-AGENTS.md § Staging-Vaults.
 *
 * A  repo-empty ist ausgeblendet (display none) — Leere-Regel
 * B  repo-notes/node_modules ist ausgeblendet trotz README — Muster-Regel; repo-notes/docs sichtbar; B2 dist per Standard-Muster
 * C  repo-deep/a/b/c ist samt Pfad sichtbar — Tiefe
 * D  Pin „immer anzeigen“ macht repo-empty sichtbar, Pin weg macht es wieder unsichtbar
 * E  Umschalter (Command) blendet alles ein, Ribbon nennt den Zustand, aria-pressed wechselt
 * F  Notiz anlegen lässt repo-empty erscheinen, Löschen lässt es verschwinden
 * G  Settings-Tab: Hilfe-Zeile zuerst, „Currently hidden“ nennt 3, Sync-Statuszeile nennt einen der drei Zustände (welcher, steht im Detail)
 * H  Verdeckungsprobe: elementFromPoint auf repo-notes trifft die Titelzeile
 * Einstellungsdatei 1 bis 8: halb geschrieben, leer, Neubeginn über den Knopf, Umbenennen gescheitert, fehlend, nur {} (Dach, README § Einstellungsdatei). Ausgeschlossene Ordner bleiben dabei in Syncs Liste; Sync ist dafür eine Attrappe,
 *    gemessen wird, was Shadow Tree Sync aufträgt, nicht was Sync daraus macht.
 * Zweites Gerät 1 bis 4: Auf dem anderen Gerät wurde mit Standardwerten neu begonnen, hier kommt nur dessen Datei an. Ein hier angepinnter Ordner bleibt in Syncs Liste; ein gewöhnlich entfernter Pin nimmt ihn weiter heraus.
 * Der Sync-SCHREIBPFAD wird nicht gemessen (kein Sync-Konto im Staging-Vault) und als „übersprungen“ ausgewiesen.
 *
 * ## Zweitinstanz (eigenes Profil, eigener Port — NICHT die reguläre Instanz anfassen; `--port` ist Pflicht)
 *
 * Lauf: `tools/obsidian-cdp/messlauf.sh` (Dach, README § Messlauf in einem Aufruf) startet die Zweitinstanz, hält den Lock (`--exclusive focus`, davor, mit `export`)
 * und räumt auf; das Rezept steht nur dort. Für diesen Treiber: `REPO=shadow-tree PORT=9390` (Port als Vorschlag, jeder freie geht).
 *
 * Ein frisches Profil fragt „Trust author?“ und startet im Restricted Mode — `bereiteInstanzVor` bestätigt
 * den Dialog und hebt den Modus auf, bevor etwas gemessen wird. Prozess der Zweitinstanz je Messlauf neu
 * starten (Dach-Regel Welle 11, recycelte Fenster altern); der erste Lauf nach der Profilanlage ist ein Aufwärmlauf.
 *
 * Bilanz: `createBilanz` mit Soll-Liste `PUNKTE` als Nenner. Exit 1 bei Rot ODER „nichts gemessen“, Exit 2 bei
 * Abbruch. Der Sync-Schreibpfad G2 ist im Staging-Vault nicht anwendbar (kein Sync-Konto) und steht als
 * „übersprungen“ im Protokoll, Exit 0.
 *
 * Typen: `tsconfig.scripts.json` (im `gate` über `npm run typecheck:scripts`).
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { cwd } from "node:process";

import { createBilanz, parseArgs, runDriver } from "../../../tools/obsidian-cdp/bilanz.js";
import { Cdp, attachTo, beimAbbruch, bereiteInstanzVor, istAbgebrochen, klicke, mitAufraeumen, pollUntil, requireVisible, schliesseEinstellungen } from "../../../tools/obsidian-cdp/cdp.js";
import { buildVault, requireEigenerBuild, stagingVaultDir } from "../../../tools/obsidian-cdp/vault.js";
import { messeErreichbarkeit, zeichnePflicht } from "../../../tools/obsidian-cdp/pflichtpunkte.js";
import { EINSTELLUNGSDATEI_PUNKTE, pruefeEinstellungsdatei } from "../../../tools/obsidian-cdp/einstellungsdatei.js";

const REPO_NAME = "shadow-tree";
const PLUGIN_ID = "shadow-tree";
const REPO_ROOT = cwd();
const FIXTURE_DIR = join(REPO_ROOT, "fixtures/vault");

/** Soll-Liste aller Prüfpunkte — der Nenner der Bilanz (CORE-TEST-19). */
const PUNKTE = [
  "0 Plugin geladen (Restricted-Mode-Guard)",
  "A repo-empty ausgeblendet (display none)",
  "B node_modules ausgeblendet trotz README, repo-notes und docs sichtbar",
  "B2 repo-notes/dist ausgeblendet (Standard-Muster dist; die Leere-Regel misst A)",
  "C repo-deep bis a/b/c sichtbar",
  "D Pin „immer anzeigen“ zeigt repo-empty, Pin weg blendet wieder aus",
  "E Umschalter: alles sichtbar, Ribbon nennt Zustand, zurück ausgeblendet",
  "F Notiz anlegen zeigt repo-empty, Löschen blendet wieder aus",
  "H elementFromPoint auf repo-notes trifft die Titelzeile",
  "G Settings: Hilfe-Zeile zuerst, „3 folder(s) are hidden“, Sync-Statuszeile vorhanden",
  "G2 Sync-Schreibpfad (setIgnoreFolders)",
  ...EINSTELLUNGSDATEI_PUNKTE,
  "Zweites Gerät 1 Kontrolle: ein Pin, der auf dem anderen Gerät gewöhnlich entfernt wurde, nimmt den Ordner aus Syncs Liste",
  "Zweites Gerät 2 Neubeginn auf dem anderen Gerät, Schalter noch aus: der hier angepinnte Ordner bleibt in Syncs Liste",
  "Zweites Gerät 3 Neubeginn, Schalter wieder an, nur diese Fassung kommt an: der hier angepinnte Ordner bleibt in Syncs Liste",
  "Zweites Gerät 4 wie 3, die Datei kommt an, während das Plugin aus ist: der hier angepinnte Ordner bleibt in Syncs Liste",
] as const;

const bilanz = createBilanz({ punkte: PUNKTE });
const { record, skipped } = bilanz;

const q = (s: unknown): string => JSON.stringify(s);

/** display-Wert der Titelzeile eines Ordners; null, wenn der Explorer sie (noch) nicht rendert. */
function displayExpr(path: string): string {
  return `(() => { const el = document.querySelector('.nav-folder-title[data-path=' + ${q(q(path))} + ']'); return el ? { d: getComputedStyle(el).display } : null; })()`;
}
async function display(cdp: Cdp, path: string): Promise<string | null> {
  const r = await cdp.evaluate<{ d: string } | null>(`return ${displayExpr(path)};`);
  return r?.d ?? null;
}
async function waitDisplay(cdp: Cdp, path: string, want: (d: string) => boolean, ms = 4000): Promise<string | null> {
  const r = await pollUntil<{ d: string }>(cdp, `const r = ${displayExpr(path)}; return r && (${want.toString()})(r.d) ? r : null;`, ms, 200);
  return r?.d ?? null;
}

/** Ordner im Explorer aufklappen: erst über die interne Baumstruktur, sonst per Klick auf die Titelzeile. */
async function expand(cdp: Cdp, path: string): Promise<boolean> {
  return (await cdp.evaluate<{ ok: boolean }>(`
    const leaf = app.workspace.getLeavesOfType("file-explorer")[0];
    const item = leaf && leaf.view && leaf.view.fileItems ? leaf.view.fileItems[${q(path)}] : null;
    if (item && typeof item.setCollapsed === "function") { await item.setCollapsed(false, false); return { ok: true }; }
    const el = document.querySelector('.nav-folder-title[data-path=' + ${q(q(path))} + ']');
    if (!el) return { ok: false };
    const folder = el.closest(".nav-folder");
    if (folder && folder.classList.contains("is-collapsed")) el.click();
    return { ok: true };
  `)).ok;
}

/** Obsidian Sync mit Konto gibt es im Staging-Vault nicht: Nur der Eintrag in `internalPlugins` ist ersetzt, die Liste beginnt mit einem fremden Eintrag. */
const SYNC_ATTRAPPE = `window.__echtesSync ??= app.internalPlugins.plugins.sync; const filter = { ignoreFolders: ["Eigenes"] };
  app.internalPlugins.plugins.sync = { enabled: true, instance: { vaultId: "probe", filter, setIgnoreFolders: (p) => { filter.ignoreFolders = [...p]; } } };`;
const SYNC_ZURUECK = `if (window.__echtesSync) app.internalPlugins.plugins.sync = window.__echtesSync; delete window.__echtesSync;`;

/** Dieses Fenster ist das zweite Gerät: eigene Einträge in Syncs Liste und im Gerätespeicher, der Ordner `repo-notes/docs` ist hier angepinnt. Vom anderen Gerät kommt nur die Datei an, über das Dateisystem wie bei einem Abgleich. */
async function zweitesGeraet(cdp: Cdp, datei: string): Promise<void> {
  const PIN = "repo-notes/docs", MUSTER = "repo-notes/node_modules", FREMD = "Eigenes";
  const [KONTROLLE, AUS, AN, BEIM_START] = PUNKTE.filter((p) => p.startsWith("Zweites Gerät"));
  if (KONTROLLE === undefined || AUS === undefined || AN === undefined || BEIM_START === undefined) throw new Error("Die Punkte „Zweites Gerät“ fehlen in PUNKTE.");
  const pfad = `app.vault.configDir + ${q(`/plugins/${PLUGIN_ID}/data.json`)}`;
  const warte = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const liste = (): Promise<string[]> => cdp.evaluate<string[]>(`return [...app.internalPlugins.plugins.sync.instance.filter.ignoreFolders];`);
  const schalte = (an: boolean): Promise<boolean> => cdp.evaluate<boolean>(`await app.plugins.${an ? "enablePlugin" : "disablePlugin"}(${q(PLUGIN_ID)}); return true;`);
  const original = await cdp.evaluate<string | null>(`return (await app.vault.adapter.exists(${pfad})) ? await app.vault.adapter.read(${pfad}) : null;`);

  /** Stellt das zweite Gerät her und liefert seine Einstellungen. `null`, wenn die Einträge nicht in der Liste stehen. */
  const richteEin = async (kennung: string): Promise<Record<string, unknown> | null> => {
    await schalte(false);
    await cdp.evaluate(`${SYNC_ATTRAPPE} return true;`);
    writeFileSync(datei, JSON.stringify({ syncExclude: true, settingsId: kennung, pins: { [PIN]: "hide" } }));
    await warte(500);
    await schalte(true);
    await warte(4500);
    const l = await liste();
    return [PIN, MUSTER, FREMD].every((x) => l.includes(x)) ? cdp.evaluate<Record<string, unknown>>(`return JSON.parse(JSON.stringify(app.plugins.plugins[${q(PLUGIN_ID)}].controller.settings));`) : null;
  };
  const fahre = async (punkt: (typeof PUNKTE)[number], kennung: string, neu: Record<string, unknown>, o: { aus: boolean; pinBleibt: boolean; musterBleibt: boolean }): Promise<void> => {
    const vorher = await richteEin(kennung);
    if (vorher === null) { bilanz.unmeasured(punkt, `Ausgangslage steht nicht: ${q(await liste())}`); return; }
    if (o.aus) await schalte(false);
    writeFileSync(datei, JSON.stringify({ ...vorher, pins: {}, ...neu }, undefined, 2));
    if (o.aus) { await warte(500); await schalte(true); }
    // Erst wenn das Plugin mit der neuen Datei arbeitet, sagt die Liste etwas.
    const da = await pollUntil<{ ok: boolean }>(cdp, `const s = app.plugins.plugins[${q(PLUGIN_ID)}]?.controller?.settings; return s && Object.keys(s.pins).length === 0 && s.syncExclude === ${q(neu["syncExclude"] ?? true)} ? { ok: true } : null;`, 15_000, 200);
    if (da === null) { bilanz.unmeasured(punkt, "die Datei des anderen Geräts kam im Plugin nicht an"); return; }
    await warte(4500);
    const l = await liste();
    record(punkt, l.includes(PIN) === o.pinBleibt && l.includes(MUSTER) === o.musterBleibt && l.includes(FREMD), `Syncs Liste: ${q(l)}`);
  };

  await mitAufraeumen(async () => {
    await fahre(KONTROLLE, "probe-alt-1", {}, { aus: false, pinBleibt: false, musterBleibt: true });
    await fahre(AUS, "probe-alt-2", { settingsId: "probe-neu-2", syncExclude: false }, { aus: false, pinBleibt: true, musterBleibt: true });
    await fahre(AN, "probe-alt-3", { settingsId: "probe-neu-3" }, { aus: false, pinBleibt: true, musterBleibt: true });
    await fahre(BEIM_START, "probe-alt-4", { settingsId: "probe-neu-4" }, { aus: true, pinBleibt: true, musterBleibt: true });
  }, () => cdp.evaluate(`
    await app.plugins.disablePlugin(${q(PLUGIN_ID)});
    ${SYNC_ZURUECK}
    if (${q(original)} === null) { if (await app.vault.adapter.exists(${pfad})) await app.vault.adapter.remove(${pfad}); } else await app.vault.adapter.write(${pfad}, ${q(original)});
    await app.plugins.enablePlugin(${q(PLUGIN_ID)});
    return true;
  `), "Einstellungen und Obsidian Sync zurück");
}

function setup(): void {
  const vaultDir = stagingVaultDir(REPO_NAME);
  const log = buildVault({ repoRoot: REPO_ROOT, vaultDir, fixtureDir: FIXTURE_DIR, pluginId: PLUGIN_ID });
  console.log(`Staging-Vault gebaut: ${vaultDir}`);
  for (const l of log) console.log(`  · ${l}`);
  console.log("\nZweitinstanz starten (Rezept im Dateikopf), dann:\n  npm run smoke:gui -- --port <Port>");
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.has("setup")) { setup(); return; }
  // Kein Standardport: die reguläre Instanz (9222) gehört anderen Sessions.
  const portArg = args.value("port");
  if (!portArg || !Number.isInteger(Number(portArg))) throw new Error("--port <Port> ist Pflicht (Zweitinstanz, z. B. --port 9390) — kein Standardport.");
  const port = Number(portArg);

  console.log(`GUI-Smoke shadow-tree — Obsidian auf Port ${port}`);
  const cdp = await attachTo("workspace", port, REPO_NAME);
  if (!cdp) throw new Error(`Kein Obsidian-Hauptfenster auf Port ${port} für Vault „${REPO_NAME}“. Läuft die Zweitinstanz mit --remote-debugging-port? (siehe Kopfkommentar)`);

  const warnungen: string[] = [];
  let pinnedForTest = false;
  let createdNote = false;
  // Idempotent, im Abbruch ohne Warten. Vor der ersten Mutation angemeldet (Pin, Reveal, Notiz, Einstellungsfenster).
  const zustandZurueck = async (): Promise<void> => {
    try {
      await cdp.evaluate(`
        const p = app.plugins.plugins[${q(PLUGIN_ID)}];
        if (p) { if (${pinnedForTest}) await p.controller.setPin("repo-empty", null); if (p.controller.revealed) p.controller.toggleReveal(); }
        if (${createdNote}) { const f = app.vault.getAbstractFileByPath("repo-empty/smoke-note.md"); if (f) await app.fileManager.trashFile(f); }
        return true;
      `);
      await schliesseEinstellungen(cdp);
    } catch { console.log("  ! Aufräumen im Renderer fehlgeschlagen — Pins/Notiz im Staging-Vault von Hand prüfen"); }
  };
  const zustand = beimAbbruch(zustandZurueck, "Pin, Reveal, Test-Notiz und Einstellungsfenster zurücksetzen");
  try {
    await requireVisible(cdp);

    // Vertrauensdialog und Restricted Mode eines frischen Profils (Dach-AGENTS § Staging-Vaults (b)/(c)).
    const klar = await bereiteInstanzVor(cdp, { pluginIds: [PLUGIN_ID], nurVault: REPO_NAME, sprache: "en" });
    console.log(`  (${klar.hinweis})`);

    const vaultInfo = await cdp.evaluate<{ name: string; basePath: string; configDir: string }>(`
      return window.app ? { name: app.vault.getName(), basePath: app.vault.adapter.basePath, configDir: app.vault.configDir } : { name: "", basePath: "", configDir: "" };
    `);
    if (!vaultInfo.name) throw new Error("Obsidians `app` ist im Renderer nicht erreichbar.");
    console.log(`Vault: ${vaultInfo.name} (${vaultInfo.basePath})\n`);

    requireEigenerBuild(join(vaultInfo.basePath, vaultInfo.configDir, "plugins", PLUGIN_ID, "main.js"), join(REPO_ROOT, "main.js"), (m) => warnungen.push(m));

    // Restricted-Mode-Guard + frischer Reload des Bundles.
    console.log("0 · Grundlage");
    await cdp.evaluate(`try { await app.plugins.disablePlugin(${q(PLUGIN_ID)}); await app.plugins.enablePlugin(${q(PLUGIN_ID)}); } catch {} return true;`);
    const geladen = (await cdp.evaluate<{ g: boolean }>(`return { g: Boolean(app.plugins.plugins[${q(PLUGIN_ID)}]) };`)).g;
    record("0 Plugin geladen (Restricted-Mode-Guard)", geladen, geladen ? `Vault ${vaultInfo.name} (${klar.hinweis})` : `app.plugins.plugins.${PLUGIN_ID} fehlt — ${klar.hinweis}`);
    if (!geladen) throw new Error("Ohne geladenes Plugin ist jeder weitere Punkt gegenstandslos.");

    // Auslieferungszustand sicherstellen (ein abgebrochener Vorlauf könnte Pins hinterlassen haben).
    const restPins = await cdp.evaluate<number>(`const p = app.plugins.plugins[${q(PLUGIN_ID)}]; const n = Object.keys(p.controller.settings.pins).length; if (n) { p.controller.settings.pins = {}; await p.controller.saveSettings(); } if (p.controller.revealed) p.controller.toggleReveal(); return n;`);
    if (restPins > 0) warnungen.push(`${restPins} Pin(s) aus einem Vorlauf weggeräumt`);
    await new Promise((r) => setTimeout(r, 600));

    // --- A ---------------------------------------------------------------------
    console.log("\nA · Leere-Regel");
    const dA = await waitDisplay(cdp, "repo-empty", (d) => d === "none");
    record("A repo-empty ausgeblendet (display none)", dA === "none", `display=${q(dA)}`);

    // --- B ---------------------------------------------------------------------
    console.log("\nB · Muster-Regel");
    const expanded = await expand(cdp, "repo-notes");
    const dNm = await waitDisplay(cdp, "repo-notes/node_modules", (d) => d === "none");
    const dDocs = await waitDisplay(cdp, "repo-notes/docs", (d) => d !== "none");
    const dNotes = await display(cdp, "repo-notes");
    record("B node_modules ausgeblendet trotz README, repo-notes und docs sichtbar", expanded && dNm === "none" && dDocs !== null && dDocs !== "none" && dNotes !== null && dNotes !== "none", `aufgeklappt=${expanded}, node_modules=${q(dNm)}, docs=${q(dDocs)}, repo-notes=${q(dNotes)}`);
    const dDist = await display(cdp, "repo-notes/dist");
    record("B2 repo-notes/dist ausgeblendet (Standard-Muster dist; die Leere-Regel misst A)", dDist === "none", `display=${q(dDist)}`);

    // --- C ---------------------------------------------------------------------
    console.log("\nC · Tiefe");
    for (const p of ["repo-deep", "repo-deep/a", "repo-deep/a/b"]) await expand(cdp, p);
    const dC = await waitDisplay(cdp, "repo-deep/a/b/c", (d) => d !== "none");
    const dC0 = await display(cdp, "repo-deep");
    record("C repo-deep bis a/b/c sichtbar", dC !== null && dC !== "none" && dC0 !== null && dC0 !== "none", `repo-deep=${q(dC0)}, a/b/c=${q(dC)}`);

    // --- D ---------------------------------------------------------------------
    console.log("\nD · Pin");
    pinnedForTest = true; // vor der Mutation (Abbruch dazwischen räumt; setPin(null) auf nicht gepinnt ist folgenlos)
    await cdp.evaluate(`await app.plugins.plugins[${q(PLUGIN_ID)}].controller.setPin("repo-empty", "show"); return true;`);
    const dPin = await waitDisplay(cdp, "repo-empty", (d) => d !== "none");
    await cdp.evaluate(`await app.plugins.plugins[${q(PLUGIN_ID)}].controller.setPin("repo-empty", null); return true;`);
    pinnedForTest = false;
    const dUnpin = await waitDisplay(cdp, "repo-empty", (d) => d === "none");
    record("D Pin „immer anzeigen“ zeigt repo-empty, Pin weg blendet wieder aus", dPin !== null && dPin !== "none" && dUnpin === "none", `gepinnt=${q(dPin)}, entpinnt=${q(dUnpin)}`);

    // --- E ---------------------------------------------------------------------
    console.log("\nE · Umschalter");
    const ribbonExpr = `Array.from(document.querySelectorAll(".side-dock-ribbon-action")).find((b) => /Shadow Tree/.test(b.getAttribute("aria-label") || ""))`;
    await cdp.evaluate(`app.commands.executeCommandById(${q(`${PLUGIN_ID}:toggle-hidden-folders`)}); return true;`);
    const dRev = await waitDisplay(cdp, "repo-empty", (d) => d !== "none");
    const ribbonOn = await cdp.evaluate<{ label: string | null; pressed: string | null; icon: string | null }>(`const b = ${ribbonExpr}; return b ? { label: b.getAttribute("aria-label"), pressed: b.getAttribute("aria-pressed"), icon: b.querySelector("svg") ? b.querySelector("svg").getAttribute("class") : null } : { label: null, pressed: null, icon: null };`);
    await cdp.evaluate(`app.commands.executeCommandById(${q(`${PLUGIN_ID}:toggle-hidden-folders`)}); return true;`);
    const dBack = await waitDisplay(cdp, "repo-empty", (d) => d === "none");
    const ribbonOff = await cdp.evaluate<{ label: string | null; pressed: string | null }>(`const b = ${ribbonExpr}; return b ? { label: b.getAttribute("aria-label"), pressed: b.getAttribute("aria-pressed") } : { label: null, pressed: null };`);
    record("E Umschalter: alles sichtbar, Ribbon nennt Zustand, zurück ausgeblendet",
      dRev !== null && dRev !== "none" && /all folders visible|alle Ordner sichtbar/.test(ribbonOn.label ?? "") && ribbonOn.pressed === "false" && dBack === "none" && /hiding 3 folder|3 Ordner ausgeblendet/.test(ribbonOff.label ?? "") && ribbonOff.pressed === "true",
      `sichtbar=${q(dRev)} · Ribbon an=${q(ribbonOn.label)}/${ribbonOn.pressed} · zurück=${q(dBack)} · Ribbon aus=${q(ribbonOff.label)}/${ribbonOff.pressed}`);

    // --- F ---------------------------------------------------------------------
    console.log("\nF · Dynamik");
    createdNote = true; // vor der Mutation: ein Abbruch dazwischen räumt (der Schritt prüft, ob die Notiz existiert)
    await cdp.evaluate(`await app.vault.create("repo-empty/smoke-note.md", "# smoke"); return true;`);
    const dNew = await waitDisplay(cdp, "repo-empty", (d) => d !== "none", 5000);
    await cdp.evaluate(`const f = app.vault.getAbstractFileByPath("repo-empty/smoke-note.md"); if (f) await app.fileManager.trashFile(f); return true;`);
    createdNote = false;
    const dGone = await waitDisplay(cdp, "repo-empty", (d) => d === "none", 5000);
    record("F Notiz anlegen zeigt repo-empty, Löschen blendet wieder aus", dNew !== null && dNew !== "none" && dGone === "none", `nach create=${q(dNew)}, nach trash=${q(dGone)}`);

    // --- H ---------------------------------------------------------------------
    console.log("\nH · Verdeckungsprobe");
    // Baustein der Dach-Brücke statt eigener `elementFromPoint`-Probe (Meldestelle TREIBER-PFLICHT, Welle 27). Ohne wachsenden Bereich:
    // die Titelzeile liegt in einem festen Baum, also `scrollen: false` und ein ausdrücklicher Grund statt Füllen und Gegenprobe.
    const TITELZEILE = '.nav-folder-title[data-path="repo-notes"]';
    zeichnePflicht(bilanz, "H elementFromPoint auf repo-notes trifft die Titelzeile", await messeErreichbarkeit(cdp, {
      selektoren: [TITELZEILE],
      scrollen: false,
      ohneUeberlauf: "Datei-Explorer: kein wachsender Ausgabebereich, die Titelzeile liegt in einem festen Baum",
      erforderlich: [TITELZEILE],
    }));
    // --- G ---------------------------------------------------------------------
    console.log("\nG · Settings-Tab");
    await cdp.evaluate(`app.setting.open(); await new Promise((r) => setTimeout(r, 500)); app.setting.openTabById(${q(PLUGIN_ID)}); await new Promise((r) => setTimeout(r, 1000)); return true;`);
    let sCdp: Cdp = cdp;
    const asModal = await cdp.evaluate<boolean>(`return Boolean(document.querySelector(".modal.mod-settings"));`);
    let ownWindow = false;
    if (!asModal) { const w = await attachTo("settings", port, REPO_NAME); if (w) { sCdp = w; ownWindow = true; } }
    const g = await sCdp.evaluate<{ first: string | null; hidden: string | null; sync: string | null; syncDisabled: boolean | null }>(`
      const root = document.querySelector(".modal.mod-settings") || document.body;
      const items = Array.from(root.querySelectorAll(".vertical-tab-content .setting-item, .setting-item"));
      const first = items.length ? (items[0].querySelector(".setting-item-name") || {}).textContent || null : null;
      const all = root.textContent || "";
      const hidden = (all.match(/(\\d+) folders? (?:is|are) hidden right now|(\\d+) Ordner (?:ist|sind) gerade ausgeblendet/) || [null])[0];
      const sync = (all.match(/Obsidian Sync is not (enabled|available)[^.]*\\.|Obsidian Sync ist in diese[mr] (Vault|App) nicht [^.]*\\.|Obsidian Sync is enabled, but[^.]*\\.|Obsidian Sync ist aktiv, aber[^.]*\\.|\\d+ folders? (?:is|are) excluded from Sync by Shadow Tree\\.|\\d+ Ordner (?:ist|sind) durch Shadow Tree von Sync ausgeschlossen\\.|Sync status has not been checked yet[^.]*\\.|Der Sync-Status wurde noch nicht geprüft[^.]*\\./) || [null])[0];
      const toggle = Array.from(root.querySelectorAll(".checkbox-container")).find((t) => /exclude hidden folders|Ordner auch aus Obsidian Sync/i.test((t.closest(".setting-item") || {}).textContent || ""));
      return { first, hidden, sync, syncDisabled: toggle ? toggle.classList.contains("is-disabled") || toggle.hasAttribute("disabled") || toggle.getAttribute("aria-disabled") === "true" : null };
    `);
    record("G Settings: Hilfe-Zeile zuerst, „3 folder(s) are hidden“, Sync-Statuszeile vorhanden", (g.first === "Help" || g.first === "Hilfe") && /^3 /.test(g.hidden ?? "") && g.sync !== null, `erste Zeile=${q(g.first)} · hidden=${q(g.hidden)} · sync=${q(g.sync)} · Toggle gesperrt=${q(g.syncDisabled)}`);
    // Nicht anwendbar in der Staging-Lage, nicht „nicht erreicht“: `syncFacade` liefert ohne verbundenen Remote-Vault
    // (`instance.vaultId` null) `no-account`, und den gibt es nur mit einem Sync-Konto. Messbar wäre der Schreibpfad
    // in einem Vault mit aktiver Sync-Verbindung (Handover); ein vorgetäuschtes `vaultId` würde einen erfundenen Zustand messen.
    skipped("G2 Sync-Schreibpfad (setIgnoreFolders)", "in der Staging-Lage nicht anwendbar: kein Sync-Konto, kein verbundener Remote-Vault (vaultId null → no-account); messbar nur in einem Vault mit aktiver Sync-Verbindung (Handover)");
    if (ownWindow) sCdp.close();
    // Das Einstellungen-Fenster (ab 1.13 eigenes Fenster) schließt nur `app.setting.close()` im Hauptfenster; die
    // CDP-Verbindung zu schließen lässt es offen stehen (gemessen 2026-09-30: Zielliste zeigte es nach dem Lauf).
    await schliesseEinstellungen(cdp).catch(() => undefined);
    await pollUntil<{ ok: boolean }>(cdp, `return document.querySelector(".modal-container") ? null : { ok: true };`, 4000, 200);

    // --- Einstellungsdatei --------------------------------------------------------
    // Zuletzt: Das Plugin startet dabei sechzehnmal neu.
    console.log("\nEinstellungsdatei · beschädigt, leer, fehlend, {}");
    await pruefeEinstellungsdatei(cdp, { klicke: (a) => klicke(cdp, a, args.klickModus()), mitAufraeumen }, bilanz, {
      pluginId: PLUGIN_ID,
      gut: { syncExclude: true },
      nachNeubeginn: { syncExclude: false },
      vorher: SYNC_ATTRAPPE,
      nachher: SYNC_ZURUECK,
      probe: `return app.internalPlugins.plugins.sync.instance.filter.ignoreFolders.includes("repo-notes/node_modules");`,
      probeNachMs: 4500,
    });

    console.log("\nZweites Gerät · Neubeginn auf dem anderen");
    await zweitesGeraet(cdp, join(vaultInfo.basePath, vaultInfo.configDir, "plugins", PLUGIN_ID, "data.json"));
  } finally {
    // Aufräumen auf den Vorwert — im Normalweg über `schliesse()`, nach Ctrl-C ruft das Abbruch-Modul den Schritt.
    await zustand.schliesse();
    if (istAbgebrochen()) return;
    cdp.close();
  }

  for (const w of warnungen) console.log(`  ⚠ ${w}`);
  bilanz.abschluss();
}

runDriver(main);
