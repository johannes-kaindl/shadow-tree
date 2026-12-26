// vendored from obsidian-kit@0.171.2, src/apps/shadow-tree/core/settings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { arrayThen, validateSettings } from "../../../kit/settings_schema";
import { isRecord } from "../../../kit/is-record";
import { normalizeFolderPath } from "../../../kit/ignore";

export type PinState = "show" | "hide";

export interface ShadowTreeSettings {
  version: 1;
  hideEmpty: boolean;
  /** Rohtext des Feldes, z. B. "md, canvas, base" — geparst über parseExtensions. */
  relevantExtensions: string;
  /** Rohtext, eine Regel je Zeile — geparst über parsePatterns. */
  ignorePatterns: string;
  pins: Record<string, PinState>;
  /** Opt-in: ausgeblendete Ordner auch aus Obsidian Sync ausschließen (Spec § 7). */
  syncExclude: boolean;
  /** Kennung dieser Einstellungen: neu, wenn es beim Start keine Datei gab (neue Installation, Neubeginn mit Standardwerten, Datei weg oder leer); leer bei einem Bestand, dem das nie passiert ist. Ein Gerät, das eine neue Kennung sieht,
   *  nimmt seine Einträge in Syncs Ausschlussliste nicht zurück: Von ihnen weiß diese Datei nichts. Kein Schalter, den die nächste Einstellung zurücksetzt, denn ein anderes Gerät bekommt nur die letzte Fassung der Datei. */
  settingsId: string;
  /** Altbestand bis 0.4.0: die eigenen Einträge in Syncs Ausschlussliste. Seitdem ist das Zustand des Geräts (`ShadowTreeController.syncManaged`,
   *  gerätelokaler Speicher), weil `data.json` zwischen Geräten abgeglichen wird. Der Wert wird nur noch gelesen, um ein Gerät ohne eigenen Stand
   *  einmal zu füllen, und unverändert zurückgeschrieben: ein anderes Gerät hat ihn vielleicht noch nicht gelesen. */
  syncManaged: string[];
}

export const DEFAULT_PATTERNS = "node_modules\ndist\nbuild\ncoverage\n__pycache__";

export const DEFAULT_SETTINGS: ShadowTreeSettings = {
  version: 1,
  hideEmpty: true,
  relevantExtensions: "md, canvas, base",
  ignorePatterns: DEFAULT_PATTERNS,
  pins: {},
  syncExclude: false,
  settingsId: "",
  syncManaged: [],
};

/** Komma oder Leerzeichen getrennt, klein, ohne führende Punkte, eindeutig, leere raus. Nicht `splitList` (code-kit): das trennt an EINEM Zeichen und entdoppelt nicht. */
export function parseExtensions(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(/[\s,]+/)) {
    const ext = part.trim().replace(/^\.+/, "").toLowerCase();
    if (ext !== "" && !out.includes(ext)) out.push(ext);
  }
  return out;
}

function sanitizePins(raw: unknown): Record<string, PinState> {
  const out: Record<string, PinState> = {};
  if (!isRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    const path = normalizeFolderPath(k);
    if (path !== "" && (v === "show" || v === "hide")) out[path] = v;
  }
  return out;
}

/** code-kit `validateSettings`: jedes Feld wird einzeln auf die Form seiner Vorgabe geprüft, ein kaputtes Feld setzt nur sich selbst zurück
 *  (CORE-DATA-01: nicht still alles verwerfen); Pins und die verwaltete Sync-Liste haben eigene Prüfer. */
export function loadSettings(raw: unknown): ShadowTreeSettings {
  return validateSettings(DEFAULT_SETTINGS, raw, {
    version: () => 1,
    pins: (v) => sanitizePins(v),
    syncManaged: arrayThen((items) => items.filter((x): x is string => typeof x === "string").map(normalizeFolderPath).filter((x) => x !== "")),
  });
}

export function withPin(s: ShadowTreeSettings, path: string, state: PinState | null): ShadowTreeSettings {
  const p = normalizeFolderPath(path);
  if (p === "") return s;
  const pins = { ...s.pins };
  if (state === null) delete pins[p]; else pins[p] = state;
  return { ...s, pins };
}

export function pinOf(s: ShadowTreeSettings, path: string): PinState | undefined {
  return s.pins[normalizeFolderPath(path)];
}
