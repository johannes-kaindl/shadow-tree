// vendored from obsidian-kit@0.158.0, src/obsidian/sync-exclude.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Fassade auf die Ausschlussliste des Sync-Core-Plugins. `setIgnoreFolders` ersetzt die GANZE Liste: wer schreibt, plant mit `planSyncExclusions` (`../pure/sync-exclusion-plan`) aus dem eben gelesenen Stand,
// damit fremde Einträge bleiben. Herkunft: App `shadow-tree` `obsidian/sync-exclude.ts` (gehoben Welle 48, D18).
import type { App } from "obsidian";
import { isRecord } from "../kit/is-record";

/** Fassade auf die Ausschlussliste des Sync-Core-Plugins.
 *
 *  ⚠️ INTERNE API OHNE VERTRAG — gemessen an obsidian-1.14.3.asar (2026-09-30): die Sync-Instanz hält
 *  `filter.ignoreFolders: string[]` (Vault-relative Pfade ohne abschließenden Slash) und
 *  `setIgnoreFolders(paths)` ruft `changeFilter`, `forceSaveData` und `requestSync` — derselbe Aufruf, den der
 *  Dialog „Manage excluded folders“ benutzt; `vaultId` ist die Kennung des verbundenen Remote-Vaults (null ohne
 *  Konto). Ändert ein Obsidian-Update die Form, liefert `syncFacade`
 *  `no-api`, und der Aufrufer arbeitet ohne Sync-Ausschluss weiter; nichts bricht. */
export type SyncUnavailable = "no-plugin" | "disabled" | "no-api" | "no-account";
export type SyncFacade =
  | { available: true; getIgnoreFolders(): string[]; setIgnoreFolders(paths: string[]): void }
  | { available: false; reason: SyncUnavailable };

interface SyncInstanceShape { filter: { ignoreFolders: string[] }; setIgnoreFolders(paths: string[]): void; vaultId?: unknown; }

function asInstance(x: unknown): SyncInstanceShape | null {
  if (!isRecord(x) || typeof x.setIgnoreFolders !== "function") return null;
  const filter = x.filter;
  if (!isRecord(filter) || !Array.isArray(filter.ignoreFolders)) return null;
  return x as unknown as SyncInstanceShape;
}

export function syncFacade(app: App): SyncFacade {
  const internal = (app as unknown as { internalPlugins?: unknown }).internalPlugins;
  const plugins = isRecord(internal) ? internal.plugins : undefined;
  const sync = isRecord(plugins) ? plugins.sync : undefined;
  if (!isRecord(sync)) return { available: false, reason: "no-plugin" };
  if (sync.enabled !== true) return { available: false, reason: "disabled" };
  const instance = asInstance(sync.instance);
  if (instance === null) return { available: false, reason: "no-api" };
  // Gemessen 2026-09-30 an einer Zweitinstanz ohne Konto: das Core-Plugin ist `enabled`, `setIgnoreFolders` existiert,
  // aber `vaultId` ist null und `getStatus()` meldet "disconnected". Ohne Remote-Vault gibt es nichts auszuschließen.
  if (typeof instance.vaultId !== "string" || instance.vaultId === "") return { available: false, reason: "no-account" };
  return {
    available: true,
    getIgnoreFolders: () => instance.filter.ignoreFolders.filter((p): p is string => typeof p === "string").slice(),
    setIgnoreFolders: (paths) => { instance.setIgnoreFolders(paths); },
  };
}
