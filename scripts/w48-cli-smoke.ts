/**
 * W48-Smoke: Laden (Konsole) und CLI-Vertrag von shadow-tree gegen eine Zweitinstanz (Lauf über `messlauf.sh` mit RUNNER=smoke:w48-cli).
 * Die Handler werden im Renderer beim Neuladen des Plugins über `registerCliHandler` abgegriffen und mit denselben Parametern gerufen wie die CLI.
 */
import { createBilanz, parseArgs, runDriver } from "../../tools/obsidian-cdp/bilanz.js";
import { attachTo, bereiteInstanzVor } from "../../tools/obsidian-cdp/cdp.js";

const ID = "shadow-tree";
const PUNKTE = [
  "1 Plugin lädt ohne Fehler (Konsole, Neuladen)",
  "3a Befehle pin, unpin, sync-apply, sync-exclude, status registriert",
  "3b pin/unpin laufen",
  "3c sync-apply ohne overwrite: Probelauf, schreibt nichts",
  "3d sync-exclude ohne Sync-Konto: verständlicher Fehler",
] as const;
const bilanz = createBilanz({ punkte: PUNKTE });
const { record } = bilanz;

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const port = Number(args.value("port"));
  if (!Number.isInteger(port)) throw new Error("--port <Port> ist Pflicht");
  const cdp = await attachTo("workspace", port, ID);
  if (!cdp) throw new Error("kein Hauptfenster");
  await bereiteInstanzVor(cdp, { pluginIds: [ID], nurVault: ID, sprache: "en" });

  const load = await cdp.evaluate<{ errors: string[]; loaded: boolean; names: string[] }>(`
    const errors = []; const origErr = console.error;
    console.error = (...a) => { errors.push(a.map(String).join(" ")); };
    const onErr = (e) => errors.push("window.error: " + (e.message || e)); window.addEventListener("error", onErr);
    const p0 = app.plugins.plugins[${JSON.stringify(ID)}];
    let proto = p0; while (proto && !Object.prototype.hasOwnProperty.call(proto, "registerCliHandler")) proto = Object.getPrototypeOf(proto);
    const orig = proto.registerCliHandler; window.__w48 = {};
    proto.registerCliHandler = function (c, d, f, h) { window.__w48[c] = h; return orig.call(this, c, d, f, h); };
    try { await app.plugins.disablePlugin(${JSON.stringify(ID)}); await app.plugins.enablePlugin(${JSON.stringify(ID)}); } catch (e) { errors.push("reload: " + e); }
    await new Promise(r => setTimeout(r, 1500));
    proto.registerCliHandler = orig; console.error = origErr; window.removeEventListener("error", onErr);
    return { errors, loaded: !!app.plugins.plugins[${JSON.stringify(ID)}], names: Object.keys(window.__w48) };
  `);
  record("1 Plugin lädt ohne Fehler (Konsole, Neuladen)", load.loaded && load.errors.length === 0, `geladen=${load.loaded} · Fehler=${JSON.stringify(load.errors)}`);
  const need = ["pin", "unpin", "sync-apply", "sync-exclude", "status"].map((n) => `${ID}:${n}`);
  const missing = need.filter((n) => !load.names.includes(n));
  record("3a Befehle pin, unpin, sync-apply, sync-exclude, status registriert", missing.length === 0, `registriert=${load.names.join(", ")} · fehlt=${missing.join(", ") || "-"}`);

  const call = async (cmd: string, params: Record<string, string>): Promise<string> =>
    (await cdp.evaluate<string>(`return await window.__w48[${JSON.stringify(cmd)}](${JSON.stringify(params)});`));
  const pin = await call(`${ID}:pin`, { folder: "repo-empty", state: "show", format: "json" });
  const unpin = await call(`${ID}:unpin`, { folder: "repo-empty", format: "json" });
  const pj = JSON.parse(pin) as { status?: string }, uj = JSON.parse(unpin) as { status?: string };
  record("3b pin/unpin laufen", pj.status === "ok" && uj.status === "ok" || (pj.status === "changed" && uj.status === "changed"), `pin=${pin.slice(0, 160)} · unpin=${unpin.slice(0, 160)}`);

  const before = await cdp.evaluate<string>(`return JSON.stringify(app.plugins.plugins[${JSON.stringify(ID)}].settings ?? null);`);
  const apply = await call(`${ID}:sync-apply`, { format: "json" });
  const after = await cdp.evaluate<string>(`return JSON.stringify(app.plugins.plugins[${JSON.stringify(ID)}].settings ?? null);`);
  record("3c sync-apply ohne overwrite: Probelauf, schreibt nichts", before === after && apply.length > 0, `Einstellungen gleich=${before === after} · Antwort=${apply.slice(0, 300)}`);

  const excl = await call(`${ID}:sync-exclude`, { state: "on", "dry-run": "true", format: "json" });
  const exclReal = await call(`${ID}:sync-exclude`, { state: "on", format: "json" });
  await call(`${ID}:sync-exclude`, { state: "off", format: "json" });
  record("3d sync-exclude ohne Sync-Konto: verständlicher Fehler", /no-account|refused|account|remote|unavailable|Sync/i.test(excl + exclReal), `dry-run=${excl.slice(0, 250)} · real=${exclReal.slice(0, 250)}`);
  cdp.close();
  bilanz.abschluss();
}
runDriver(main);
