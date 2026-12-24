/**
 * Aufnahmen für die Store-Bilder und den README-Clip (clipwerk): dunkel, am Desktop nur Ribbon und Datei-Explorer, am Telefon in der
 * Mobil-Emulation. Die README-Bilder bleiben bei `shots.ts`. Vertrag: `docs/images/README.md` § Store listing.
 * Gemeinsame Schritte (dunkel, Herkunft, Bild samt JSON, Sequenz): `tools/obsidian-cdp/` im Dach.
 *
 * ```bash
 * export VAULT=Home          # Name unter dem Dateibaum; messlauf.sh öffnet $STAGING_VAULTS_DIR/$VAULT
 * npm run build && npm run shots -- --setup
 * # Zweitinstanz mit eigenem Profil und Port, Lock holen, Arbeitsbaum committet (Dach: tools/obsidian-cdp/messlauf.sh mit RUNNER=listing)
 * npm run listing -- --port <port> [--only verstecken,gruende]
 * ```
 *
 * Jeder Stand wird vor dem Bild geprüft (sichtbare Zeilen, Pin, Gründe, Dateibestand); passt er nicht, entsteht kein Bild.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { argv, cwd, env, exit } from "node:process";

import { type Cdp, attachTo, bereiteInstanzVor, oeffnePluginEinstellungen, requireVisible, schliesseEinstellungen } from "../../../tools/obsidian-cdp/cdp.js";
import { mobilAus, mobilEin } from "../../../tools/obsidian-cdp/chat-layout.js";
import { dunkelBereit, herkunftAus, nimmMotiv, sequenzSchrift, type Herkunft, type Motiv } from "../../../tools/obsidian-cdp/listing.js";
import type { Schritt } from "../../../tools/obsidian-cdp/sequenz.js";
import { aufnehmen, ergebnisSchreiben } from "../../../tools/obsidian-cdp/sequenz-aufnahme.js";
import { capture, type Rect } from "../../../tools/obsidian-cdp/shot.js";
import { requireEigenerBuild, stagingVaultDir } from "../../../tools/obsidian-cdp/vault.js";
import { baueListingVault, LISTING_VAULT } from "./listing-vault.js";

const PLUGIN_ID = "shadow-tree";
const OUT_DIR = "out/listing";
/** Ribbon plus Seitenleiste in CSS-Pixeln; die Höhe ist die des Fensters. Clipfenster höchstens 438 × 408, 13-px-Schrift braucht höchstens 444 Höhe. */
const SPALTE = 300;
const HOEHE = 408;
const FENSTER_BREITE = 800;
const DICHTE = 3;
const TELEFON: Rect = { x: 0, y: 0, width: 440, height: 956 };
const SEQUENZ = "verstecken";

const MUSTER = "node_modules\ndist\nbuild\ncoverage\n__pycache__\n*backup*";
const PIN = "Trips/Archive";
const NOTIZ = { chore: "Household/Chore plan.md", japan: "Trips/Japan trip.md", gift: "Buy gift for Robin.md" };
/** Sichtbare Zeilen je Stand, in Explorer-Reihenfolge. `offen`: Household und Trips aufgeklappt. */
const OFFEN = {
  alles: ["Attachments", "Household", "Household/Manuals", NOTIZ.chore, "Old backup", "Recipes", "Trips", PIN, NOTIZ.japan, NOTIZ.gift],
  regeln: ["Household", NOTIZ.chore, "Trips", PIN, NOTIZ.japan, NOTIZ.gift],
  fertig: ["Household", NOTIZ.chore, "Trips", NOTIZ.japan, NOTIZ.gift],
};
/** Am Telefon zugeklappt: in den Kasten für Vorher/Nachher passen nur drei bis vier Zeilen. */
const ZU = {
  alles: ["Attachments", "Household", "Old backup", "Recipes", "Trips", NOTIZ.gift],
  regeln: ["Household", "Trips", NOTIZ.gift],
};
const GRUENDE = [["Attachments", "empty"], ["Household/Manuals", "empty"], ["Old backup", "pattern *backup*"], ["Recipes", "empty"], [PIN, "pinned"]];

const EXPLORER = `.workspace-leaf-content[data-type='file-explorer']`;
const ZEILEN = `${EXPLORER} .nav-folder-title[data-path], ${EXPLORER} .nav-file-title[data-path]`;
const AUGE = `.side-dock-ribbon-action[aria-label^="Shadow Tree"]`;
const STELLE = ".nav-folder-title-content";
const PLUGIN = `app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]`;

/** Selektoren am App-Code von Obsidian 1.16.2 geprüft: das linke Ribbon und die linke Seitenleiste heißen `mod-primary…`. */
const RIBBON = ".workspace-ribbon.mod-primary";
const SPLIT = ".workspace-split.mod-left-split";
const FUSS = ".workspace-sidedock-vault-profile";
/** Kopf für Ausdrücke im Renderer: `muss(selektor, was)` liefert das Element oder bricht mit einem Satz ab, der sagt, was fehlt. */
const MUSS = `const muss = (sel, was) => { const e = document.querySelector(sel); if (!e) throw new Error(was + " fehlt (" + sel + ")"); return e; };`;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const q = (s: unknown): string => JSON.stringify(s);
/** Node-seitig warten, bis `pruefe` einen Wert liefert; `null` nach Ablauf der Frist. */
async function warte<T>(pruefe: () => Promise<T | null>, fristMs: number, schrittMs = 150): Promise<T | null> {
  for (const ende = Date.now() + fristMs; Date.now() < ende; await sleep(schrittMs)) {
    const wert = await pruefe();
    if (wert) return wert;
  }
  return null;
}
const flag = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

/** Alle Dateien und Ordner des Vaults ohne `.obsidian`, mit Prüfsumme: Ausblenden darf nichts davon ändern. */
function bestand(wurzel: string, rel = ""): string[] {
  return readdirSync(join(wurzel, rel), { withFileTypes: true }).filter((e) => e.name !== ".obsidian" && e.name !== ".DS_Store").flatMap((e) => {
    const p = rel ? `${rel}/${e.name}` : e.name;
    return e.isDirectory() ? [`${p}/`, ...bestand(wurzel, p)] : [`${p} ${createHash("sha256").update(readFileSync(join(wurzel, p))).digest("hex")}`];
  }).sort();
}

const sichtbar = (cdp: Cdp): Promise<string[]> => cdp.evaluate<string[]>(`
  return [...document.querySelectorAll(${q(ZEILEN)})].filter((e) => e.dataset.path !== "/" && e.getBoundingClientRect().height > 1).map((e) => e.dataset.path);
`);

async function zeilenSind(cdp: Cdp, soll: string[]): Promise<void> {
  let ist: string[] = [];
  const ok = await warte(async () => { ist = await sichtbar(cdp); return q(ist) === q(soll) ? true : null; }, 8000, 200);
  if (!ok) throw new Error(`Explorer zeigt ${q(ist)} statt ${q(soll)}`);
}

/** Zeiger in die leere Fläche rechts neben die Spalte: kein Hover, kein Tooltip im Bild. */
const zeigerWeg = (cdp: Cdp): Promise<unknown> => cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: FENSTER_BREITE - 20, y: HOEHE - 20, buttons: 0 });

async function klick(cdp: Cdp, x: number, y: number, button: "left" | "right" = "left"): Promise<void> {
  const m = { x, y, button, clickCount: 1 };
  await cdp.send("Input.dispatchMouseEvent", { ...m, type: "mouseMoved", button: "none" });
  await cdp.send("Input.dispatchMouseEvent", { ...m, type: "mousePressed" });
  await cdp.send("Input.dispatchMouseEvent", { ...m, type: "mouseReleased" });
}

const rechteck = (cdp: Cdp, ausdruck: string): Promise<Rect | null> => cdp.evaluate<Rect | null>(`
  const e = ${ausdruck}; if (!e) return null; const r = e.getBoundingClientRect();
  return r.height > 1 ? { x: r.x, y: r.y, width: r.width, height: r.height } : null;
`);

async function menueZu(cdp: Cdp): Promise<void> {
  if (!(await cdp.evaluate<boolean>(`return !!document.querySelector(".menu");`))) return;
  const k = { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 };
  await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", ...k });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...k });
  await sleep(400);
}

/** Muster, Pin und Sitzungsschalter herstellen und die Ordner auf- oder zuklappen; prüft danach die sichtbaren Zeilen. */
async function zustand(cdp: Cdp, o: { alles: boolean; pin: boolean; offen: boolean; soll: string[] }): Promise<void> {
  await menueZu(cdp);
  await cdp.evaluate(`
    const c = ${PLUGIN}?.controller;
    if (!c) throw new Error("Plugin shadow-tree ist nicht geladen");
    c.settings.ignorePatterns = ${q(MUSTER)};
    await c.saveSettings();
    await c.setPin(${q(PIN)}, ${o.pin ? q("hide") : "null"});
    if (c.revealed !== ${String(o.alles)}) c.toggleReveal();
    app.workspace.leftSplit.expand();
    const leaf = app.workspace.getLeavesOfType("file-explorer")[0];
    if (!leaf) throw new Error("Datei-Explorer fehlt (Kern-Plugin file-explorer aus?)");
    await app.workspace.revealLeaf(leaf);
    await new Promise((r) => setTimeout(r, 400));
    for (const [path, item] of Object.entries(leaf.view.fileItems)) {
      if (typeof item.setCollapsed === "function") await item.setCollapsed(!(${String(o.offen)} && (path === "Household" || path === "Trips")), false);
    }
    await new Promise((r) => setTimeout(r, 500));
    return true;
  `);
  await zeilenSind(cdp, o.soll);
}

/** Fenster auf FENSTER_BREITE × HOEHE, Ribbon sichtbar, Seitenleiste so breit, dass beide zusammen SPALTE messen; der Vault-Name unten liegt im Bild. */
async function desktopBereit(cdp: Cdp): Promise<void> {
  await cdp.evaluate(`app.vault.setConfig("showRibbon", true); app.vault.setConfig("nativeMenus", false); return true;`);
  await dunkelBereit(cdp, { zoom: 1 });
  const ist = await cdp.evaluate<{ w: number; h: number; spalte: number }>(`
    const win = window.require("electron").remote.getCurrentWindow();
    if (win.isFullScreen()) { win.setFullScreen(false); await new Promise((r) => setTimeout(r, 1200)); }
    win.setMinimumSize(200, 200);
    for (let i = 0; i < 4; i++) {
      const [w, h] = win.getSize();
      win.setSize(w + ${FENSTER_BREITE} - innerWidth, h + ${HOEHE} - innerHeight);
      await new Promise((r) => setTimeout(r, 500));
    }
    app.workspace.leftSplit.expand();
    await new Promise((r) => setTimeout(r, 400));
    ${MUSS}
    const ribbon = muss(${q(RIBBON)}, "Das linke Ribbon").getBoundingClientRect().width;
    if (!(ribbon > 0)) throw new Error("Das linke Ribbon ist ausgeblendet (Breite 0)");
    app.workspace.leftSplit.setSize(${SPALTE} - ribbon);
    await new Promise((r) => setTimeout(r, 600));
    return { w: innerWidth, h: innerHeight, spalte: muss(${q(SPLIT)}, "Die linke Seitenleiste").getBoundingClientRect().right };
  `);
  if (Math.abs(ist.h - HOEHE) > 1 || Math.abs(ist.spalte - SPALTE) > 2) throw new Error(`Fenster ${ist.w} × ${ist.h}, Spalte ${ist.spalte} statt Höhe ${HOEHE} und Spalte ${SPALTE}`);
}

/** Alle Zeilen liegen über der Fußzeile, die Fußzeile mit dem Vault-Namen liegt im Fenster. */
async function fussImBild(cdp: Cdp): Promise<void> {
  const l = await cdp.evaluate<{ letzte: number; fuss: number; unten: number; name: string }>(`
    ${MUSS}
    const profil = muss(${q(FUSS)}, "Die Fußzeile mit dem Vault-Namen");
    const f = profil.getBoundingClientRect();
    const z = [...document.querySelectorAll(${q(ZEILEN)})].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 1);
    if (z.length === 0) throw new Error("Im Datei-Explorer ist keine Zeile sichtbar");
    return { letzte: Math.max(...z.map((r) => r.bottom)), fuss: f.top, unten: f.bottom, name: profil.textContent };
  `);
  if (l.letzte > l.fuss + 1 || l.unten > HOEHE + 1 || !l.name.includes(LISTING_VAULT)) throw new Error(`Zeilen oder Fußzeile passen nicht: ${q(l)}`);
}

const GANZ: Rect = { x: 0, y: 0, width: SPALTE, height: HOEHE };

/** Oberer Ausschnitt des Baums für Vorher/Nachher (Kasten 508 × 324): ganze Zeilen, Breite höchstens 253 CSS-Pixel. */
async function zeilenAusschnitt(cdp: Cdp): Promise<Rect> {
  const m = await cdp.evaluate<{ x: number; y: number; h: number }>(`
    const z = [...document.querySelectorAll(${q(ZEILEN)})].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 1);
    ${MUSS}
    if (z.length < 2) throw new Error("Im Datei-Explorer sind weniger als zwei Zeilen sichtbar");
    return { x: muss(${q(SPLIT)}, "Die linke Seitenleiste").getBoundingClientRect().x, y: z[0].top, h: z[1].top - z[0].top };
  `);
  const n = Math.min(6, Math.floor((253 * 0.638 + 3) / m.h));
  const hoehe = n * m.h;
  const breite = Math.min(253, Math.round(hoehe / 0.638));
  return { x: m.x, y: m.y - 1, width: breite, height: hoehe };
}

async function menueAufArchiv(cdp: Cdp): Promise<void> {
  const r = await rechteck(cdp, `document.querySelector('.nav-folder-title[data-path=${q(PIN)}]')`);
  if (!r) throw new Error("Zeile Archive fehlt");
  // Links in der Zeile, damit das Menü innerhalb der Spalte aufgeht.
  await klick(cdp, r.x + 24, r.y + r.height / 2, "right");
  const lage = await warte(() => cdp.evaluate<{ titel: string[]; r: number; o: number; u: number } | null>(`
    const m = document.querySelector(".menu"); if (!m) return null; const b = m.getBoundingClientRect();
    return { titel: [...m.querySelectorAll(".menu-item-title")].map((e) => e.textContent), r: b.right, o: b.top, u: b.bottom };
  `), 4000);
  if (!lage) throw new Error("Rechtsklick auf Archive öffnet kein Menü (nativeMenus?)");
  for (const t of ["Shadow Tree: always show", "Shadow Tree: always hide"]) if (!lage.titel.includes(t)) throw new Error(`Menü ohne „${t}“: ${q(lage.titel)}`);
  if (lage.r > SPALTE || lage.o < 0 || lage.u > HOEHE) throw new Error(`Menü ragt aus dem Bild: ${q(lage)}`);
  await sleep(400);
}

const eintrag = (titel: string): string => `[...document.querySelectorAll(".menu .menu-item")].find((e) => e.querySelector(".menu-item-title")?.textContent === ${q(titel)})`;

/** Ränder, die keine Textzeile schneiden: verschiebt den Ausschnitt fester Höhe um höchstens 60 px. */
async function inZeilenluecke(cdp: Cdp, box: Rect): Promise<Rect> {
  const texte = await cdp.evaluate<{ o: number; u: number }[]>(`
    const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), r = document.createRange();
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.textContent.trim()) continue;
      r.selectNodeContents(n);
      for (const b of r.getClientRects()) if (b.height > 1 && b.right > ${box.x} && b.left < ${box.x + box.width}) out.push({ o: b.top, u: b.bottom });
    }
    return out;
  `);
  const frei = (y: number): boolean => texte.every((t) => y <= t.o + 1 || y >= t.u - 1);
  for (let d = 0; d <= 60; d++) {
    for (const y of [box.y - d, box.y + d]) if (y >= 0 && frei(y) && frei(y + box.height)) return { ...box, y };
  }
  console.log("      · keine Lage ohne angeschnittene Zeile gefunden, Bild ansehen");
  return box;
}

interface Einst { sicht: Cdp; schliessen(): Promise<void> }

/** Plugin-Einstellungen öffnen: am Desktop das eigene Fenster, am Telefon der Dialog. */
const einstellungen = (cdp: Cdp): Promise<Einst> => oeffnePluginEinstellungen(cdp, PLUGIN_ID);

async function gruendeStehen(sicht: Cdp): Promise<void> {
  const ist = await sicht.evaluate<string[][]>(`
    return [...document.querySelectorAll(".sht-hidden-row")].map((r) => [r.querySelector(".sht-hidden-path")?.textContent ?? "", r.querySelector(".sht-hidden-reason")?.textContent ?? ""]);
  `);
  if (q(ist) !== q(GRUENDE)) throw new Error(`Liste „Currently hidden“: ${q(ist)} statt ${q(GRUENDE)}`);
}

/** Das Einstellungsfenster so schmal ziehen, dass die Liste rund 270 CSS-Pixel misst: Ausschnitt = Liste + 24, bei 12-px-Schrift und Kasten 652 × 680 höchstens 300 CSS-Pixel. */
async function listeSchmal(sicht: Cdp): Promise<number> {
  const breite = await sicht.evaluate<number>(`
    const win = window.require("electron").remote.getCurrentWindow();
    win.setMinimumSize(200, 200);
    ${MUSS}
    const messen = () => muss(".sht-hidden-list", "Die Liste „Currently hidden“").getBoundingClientRect().width;
    win.setSize(900, 800);
    await new Promise((r) => setTimeout(r, 700));
    for (let i = 0; i < 8; i++) {
      const d = 268 - messen();
      if (Math.abs(d) < 6) break;
      const [w, h] = win.getSize();
      win.setSize(Math.round(w + d), h);
      await new Promise((r) => setTimeout(r, 500));
    }
    return messen();
  `);
  if (breite > 276 || breite < 220) throw new Error(`Liste „Currently hidden“ ist ${Math.round(breite)} px breit, gebraucht 220 bis 276 (Ersatz für Bild 4: drei Textkacheln)`);
  return breite;
}

/** Zum Abschnitt mit `selektor` rollen und warten, bis er steht. */
const zeigeAbschnitt = (sicht: Cdp, selektor: string, abstand: number): Promise<unknown> => sicht.evaluate(`
  ${MUSS}
  const e = muss(${q(selektor)}, "Der Abschnitt in den Einstellungen");
  e.scrollIntoView({ block: "start", behavior: "instant" });
  let p = e.parentElement;
  while (p && !(p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
  if (p) p.scrollTop -= ${abstand};
  await new Promise((r) => setTimeout(r, 600));
  return true;
`);

const BAUM = { alles: false, pin: true, offen: true, soll: OFFEN.fertig };
const VORHER = { alles: true, pin: false, offen: true, soll: OFFEN.alles };
const NACHHER = { alles: false, pin: false, offen: true, soll: OFFEN.regeln };

function desktopMotiv(name: string, stand: typeof BAUM, ausschnitt: (cdp: Cdp) => Promise<Rect>): Motiv<Cdp> {
  return {
    name, mobil: false, hauptstelle: STELLE,
    async run(cdp) {
      await zustand(cdp, stand);
      await zeigerWeg(cdp);
      await fussImBild(cdp);
      await sleep(400);
      return ausschnitt(cdp);
    },
  };
}

function mobilMotiv(name: string, stand: typeof BAUM): Motiv<Cdp> {
  return {
    name, mobil: true, hauptstelle: STELLE,
    async run(cdp) {
      await zustand(cdp, stand);
      const r = await rechteck(cdp, `document.querySelector(${q(EXPLORER)})`);
      if (!r || r.x < 0 || r.x + 100 > TELEFON.width) throw new Error(`Drawer mit dem Baum ist nicht im Bild: ${q(r)}`);
      await sleep(600);
      return TELEFON;
    },
  };
}

const BEDIENUNG: Motiv<Cdp> = {
  name: "bedienung", mobil: false, hauptstelle: ".menu .menu-item-title",
  async run(cdp) {
    await zustand(cdp, NACHHER);
    await menueAufArchiv(cdp);
    // Ausschnitte für stueck.json: Menü und die zwei Einträge in Bildpixeln.
    for (const [was, ausdruck] of [["Menü", `document.querySelector(".menu")`], ["always show", eintrag("Shadow Tree: always show")], ["always hide", eintrag("Shadow Tree: always hide")]] as const) {
      const r = await rechteck(cdp, ausdruck);
      if (r) console.log(`      · ${was}: [${[r.x, r.y, r.width, r.height].map((v) => Math.round(v * DICHTE)).join(", ")}]`);
    }
    return GANZ;
  },
};

const DESKTOP: Motiv<Cdp>[] = [
  desktopMotiv("ergebnis", BAUM, async () => GANZ),
  desktopMotiv("vorher", VORHER, zeilenAusschnitt),
  desktopMotiv("nachher", NACHHER, zeilenAusschnitt),
  BEDIENUNG,
];

const MOBIL: Motiv<Cdp>[] = [
  mobilMotiv("ergebnis-mobil", BAUM),
  mobilMotiv("vorher-mobil", { ...VORHER, offen: false, soll: ZU.alles }),
  mobilMotiv("nachher-mobil", { ...NACHHER, offen: false, soll: ZU.regeln }),
];

const NAMEN = [SEQUENZ, "gruende", ...DESKTOP.map((m) => m.name), ...MOBIL.map((m) => m.name), "pins-mobil", "gruende-mobil"];

/** `gruende`, `pins-mobil`, `gruende-mobil`: erst den Stand im Hauptfenster, dann das Bild aus den Einstellungen. */
async function ausEinstellungen(cdp: Cdp, name: string, herkunft: Herkunft): Promise<string> {
  const mobil = name.endsWith("-mobil");
  await zustand(cdp, mobil ? { ...BAUM, offen: false, soll: ZU.regeln } : BAUM);
  const e = await einstellungen(cdp);
  try {
    const motiv: Motiv<Cdp> = {
      name, mobil,
      hauptstelle: name === "pins-mobil" ? ".sht-desc" : ".sht-hidden-path",
      async run(sicht) {
        await requireVisible(sicht).catch(() => undefined);
        if (name === "pins-mobil") {
          await zeigeAbschnitt(sicht, ".sht-desc", 90);
          const ok = await sicht.evaluate<boolean>(`
            ${MUSS}
            const host = muss(".sht-desc", "Der Abschnitt „Pinned folders“").parentElement;
            const knopf = [...host.querySelectorAll("button")].find((b) => b.textContent === "Add")?.getBoundingClientRect();
            return host.textContent.includes(${q(PIN)}) && !!knopf && knopf.bottom < innerHeight && knopf.top > 0;
          `);
          if (!ok) throw new Error("Abschnitt „Pinned folders“ mit Pin und Add-Knopf ist nicht im Bild");
          return TELEFON;
        }
        await gruendeStehen(sicht);
        if (mobil) {
          await zeigeAbschnitt(sicht, ".sht-hidden-list", 140);
          const r = await rechteck(sicht, `document.querySelector(".sht-hidden-list")`);
          if (!r || r.y < 0 || r.y + r.height > TELEFON.height) throw new Error(`Liste nicht ganz im Bild: ${q(r)}`);
          return TELEFON;
        }
        const breite = await listeSchmal(sicht);
        const w = Math.round(breite + 24);
        const h = Math.ceil(w * 1.045);
        await zeigeAbschnitt(sicht, ".sht-hidden-list", 110);
        const l = await rechteck(sicht, `document.querySelector(".sht-hidden-list")`);
        if (!l) throw new Error("Liste fehlt");
        const box = await inZeilenluecke(sicht, { x: l.x - 12, y: Math.max(0, l.y - 80), width: w, height: h });
        const hoehe = await sicht.evaluate<number>(`return innerHeight;`);
        if (box.y > l.y || box.y + box.height < l.y + l.height || box.y + box.height > hoehe) throw new Error(`Liste passt nicht in den Ausschnitt: ${q({ box, liste: l, hoehe })}`);
        return box;
      },
    };
    return await nimmMotiv(e.sicht, motiv, { outDir: OUT_DIR, dichte: mobil ? 4 : DICHTE, herkunft });
  } finally {
    await e.schliessen();
  }
}

/** Die Sequenz für den Clip: alles sichtbar, Klick auf das Auge, Rechtsklick auf Archive, „always hide“. Schreibt erst nach allen Prüfungen. */
async function sequenz(cdp: Cdp, herkunft: Herkunft): Promise<string> {
  await zustand(cdp, VORHER);
  await zeigerWeg(cdp);
  await fussImBild(cdp);
  await sleep(600);
  const klicks: { key: string; x: number; y: number }[] = [];
  const stellen: Record<string, number[]> = {};
  const herk: Record<string, unknown> = { ...herkunft, license: "AGPL-3.0-or-later", theme: "Standard dunkel (Obsidian)", inhalt: `Fixture docs/images/fixture/listing, Muster *backup*`, klicks, stellen };
  /** Ziel messen, Ort und Lichtfläche notieren, echt klicken, Zeiger weg. `rand` vergrößert die Lichtfläche (das Auge ist klein). */
  const ziel = async (key: string, ausdruck: string, o: { button?: "right"; dx?: number; rand?: number } = {}): Promise<void> => {
    const r = await rechteck(cdp, ausdruck);
    if (!r) throw new Error(`${key}: Klickziel fehlt`);
    const x = o.dx === undefined ? r.x + r.width / 2 : r.x + o.dx;
    const y = r.y + r.height / 2;
    const rand = o.rand ?? 0;
    const links = Math.max(0, r.x - rand);
    stellen[key] = [links, Math.max(0, r.y - rand), Math.min(SPALTE - links, r.width + 2 * rand), r.height + 2 * rand].map((v) => Math.round(v * DICHTE));
    klicks.push({ key, x: Number((x / SPALTE).toFixed(4)), y: Number((y / HOEHE).toFixed(4)) });
    await klick(cdp, x, y, o.button);
  };
  const schritte: Schritt[] = [
    {
      key: "Eye", kind: "key", target: "ribbon", halt: 0.8,
      aktion: async () => { await ziel("Eye", `document.querySelector(${q(AUGE)})`, { rand: 10 }); await zeigerWeg(cdp); await zeilenSind(cdp, OFFEN.regeln); await sleep(300); },
    },
    {
      key: "Menu", kind: "key", target: "archive", halt: 0.8,
      aktion: async () => {
        await ziel("Menu", `document.querySelector('.nav-folder-title[data-path=${q(PIN)}]')`, { button: "right", dx: 24 });
        const offen = await warte(() => cdp.evaluate<boolean>(`return !!(${eintrag("Shadow Tree: always hide")});`), 4000);
        if (!offen) throw new Error("Rechtsklick auf Archive öffnet kein Menü mit „always hide“");
        await zeigerWeg(cdp);
        await sleep(400);
        const r = await rechteck(cdp, `document.querySelector(".menu")`);
        if (!r || r.x + r.width > SPALTE || r.y < 0 || r.y + r.height > HOEHE) throw new Error(`Menü ragt aus dem Bild: ${q(r)}`);
      },
    },
    {
      key: "Hide", kind: "key", target: "always-hide", halt: 0.8,
      aktion: async () => { await ziel("Hide", eintrag("Shadow Tree: always hide")); await zeigerWeg(cdp); await zeilenSind(cdp, OFFEN.fertig); await sleep(300); },
    },
  ];
  const dpr = await cdp.evaluate<number>("return window.devicePixelRatio;");
  const ergebnis = await aufnehmen(cdp, SEQUENZ, schritte, { outDir: join(OUT_DIR, SEQUENZ), modus: "schritt", clip: GANZ, scale: DICHTE / dpr, anschlag: 0.1, vorhalt: 1, herkunft: herk });
  const pins = await cdp.evaluate<string>(`const c = ${PLUGIN}.controller; return JSON.stringify([c.settings.pins, c.revealed]);`);
  if (pins !== q([{ [PIN]: "hide" }, false])) throw new Error(`nach der Sequenz steht ${pins}, erwartet ein Pin auf ${PIN}`);
  const schrift = await sequenzSchrift(cdp, STELLE, ergebnis.pixel_je_css);
  console.log(`      · Lichtflächen (Bildpixel): ${q(stellen)}`);
  return ergebnisSchreiben(join(OUT_DIR, SEQUENZ), { ...ergebnis, ...schrift });
}

/** Alte Ausgabe eines Motivs löschen: nach einem roten Lauf darf kein früheres Bild liegen bleiben. */
function alteWeg(name: string): void {
  for (const p of [join(OUT_DIR, `${name}.png`), join(OUT_DIR, `${name}.json`), join(OUT_DIR, name)]) rmSync(p, { recursive: true, force: true });
}

async function diagnose(cdp: Cdp, name: string): Promise<void> {
  if (!env.LISTING_DIAGNOSE) return;
  mkdirSync(env.LISTING_DIAGNOSE, { recursive: true });
  writeFileSync(join(env.LISTING_DIAGNOSE, `${name}.png`), await capture(cdp));
}

async function main(): Promise<void> {
  if (argv.includes("--list")) { console.log(NAMEN.join("\n")); return; }
  if (argv.includes("--setup")) { baueListingVault(); return; }
  const port = Number(flag("--port"));
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 9222) throw new Error("--port <1024-65535> ist Pflicht (Port der eigenen Zweitinstanz, nie 9222).");
  const nur = flag("--only")?.split(",");
  const unbekannt = (nur ?? []).filter((n) => !NAMEN.includes(n));
  if (unbekannt.length > 0) throw new Error(`Unbekanntes Motiv ${unbekannt.join(", ")}; bekannt: ${NAMEN.join(", ")}`);
  const dran = NAMEN.filter((n) => !nur || nur.includes(n));
  const vault = stagingVaultDir(LISTING_VAULT);
  if (!existsSync(join(vault, ".obsidian"))) throw new Error(`${vault} fehlt: erst VAULT=${LISTING_VAULT} npm run shots -- --setup`);
  requireEigenerBuild(join(vault, ".obsidian", "plugins", PLUGIN_ID, "main.js"), join(cwd(), "main.js"));

  const haenge = async (): Promise<Cdp> => {
    const c = await attachTo("workspace", port, LISTING_VAULT);
    if (!c) throw new Error(`Kein Obsidian-Fenster mit dem Vault "${LISTING_VAULT}" auf Port ${port} (Instanz mit VAULT=${LISTING_VAULT} starten).`);
    // „Home“ ist ein häufiger Name: nur der Wegwerf-Vault wird angefasst.
    const pfad = await c.evaluate<string>(`return app.vault.adapter.basePath;`);
    if (realpathSync(pfad) !== realpathSync(vault)) throw new Error(`Auf Port ${port} ist ein anderer Vault offen als der Wegwerf-Vault`);
    await requireVisible(c);
    console.log(`Instanz: ${(await bereiteInstanzVor(c, { pluginIds: [PLUGIN_ID], nurVault: LISTING_VAULT, sprache: "en" })).hinweis}`);
    return c;
  };

  let cdp = await haenge();
  let mobil = false;
  let fehler = 0;
  try {
    const herkunft = await herkunftAus(cdp, cwd(), PLUGIN_ID);
    const vorher = q(bestand(vault));
    if (dran.some((n) => !n.endsWith("-mobil"))) await desktopBereit(cdp);
    for (const name of dran) {
      try {
        alteWeg(name);
        if (name.endsWith("-mobil") && !mobil) {
          mobil = true;
          cdp = await mobilEin(cdp, haenge, { dichte: 4, breite: TELEFON.width, hoehe: TELEFON.height });
          await dunkelBereit(cdp, {});
        }
        let bild: string;
        if (name === SEQUENZ) bild = await sequenz(cdp, herkunft);
        else if (name === "gruende" || name === "pins-mobil" || name === "gruende-mobil") bild = await ausEinstellungen(cdp, name, herkunft);
        else bild = await nimmMotiv(cdp, [...DESKTOP, ...MOBIL].find((m) => m.name === name) as Motiv<Cdp>, { outDir: OUT_DIR, dichte: name.endsWith("-mobil") ? 4 : DICHTE, herkunft });
        if (q(bestand(vault)) !== vorher) { alteWeg(name); throw new Error("der Dateibestand des Vaults hat sich geändert"); }
        console.log(`  ✓ ${bild}`);
      } catch (e) {
        fehler++;
        console.log(`  ✗ ${name}: ${(e as Error).message}`);
        await diagnose(cdp, name).catch(() => undefined);
      }
    }
  } finally {
    // Auslieferungszustand: kein Pin, Standard-Muster, Schalter aus.
    await menueZu(cdp).catch(() => undefined);
    await schliesseEinstellungen(cdp).catch(() => undefined);
    await cdp.evaluate(`
      const c = ${PLUGIN}.controller;
      c.settings.ignorePatterns = ${q(MUSTER.replace("\n*backup*", ""))};
      await c.setPin(${q(PIN)}, null);
      if (c.revealed) c.toggleReveal();
      return true;
    `).catch((e: Error) => { fehler++; console.log(`  ✗ Einstellungen nicht zurückgesetzt: ${e.message}`); });
    if (mobil) await mobilAus(cdp);
    cdp.close();
  }
  if (fehler > 0) throw new Error(`${fehler} Motiv(e) offen`);
  console.log("\nJetzt die Bilder ANSEHEN.");
}

main().then(() => exit(0), (e: Error) => { console.error(e.message); exit(1); });
