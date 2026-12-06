// vendored from obsidian-kit@0.136.0, src/apps/shadow-tree/core/plan.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Plan eines Pins, ohne zu schreiben: dieselben reinen Funktionen wie beim Speichern (`withPin`, `evaluate`), gerechnet am übergebenen Baum.
 *  Der Probelauf am CLI ruft nur das. */
import { evaluate, rulesFromSettings, type HiddenFolder } from "./evaluate";
import { pinOf, withPin, type PinState, type ShadowTreeSettings } from "./settings";
import type { FolderNode } from "./tree";

export interface PinPlan {
  /** Ändert sich der Pin dieses Ordners überhaupt? */
  changed: boolean;
  previous: PinState | null;
  /** Ausblendliste nach der Änderung. */
  hidden: HiddenFolder[];
}

export function planPin(settings: ShadowTreeSettings, tree: FolderNode, folder: string, state: PinState | null): PinPlan {
  const previous = pinOf(settings, folder) ?? null;
  const next = withPin(settings, folder, state);
  return { changed: previous !== state, previous, hidden: evaluate(tree, rulesFromSettings(next).rules) };
}

/** Der Eintrag der Ausblendliste, mit dem der Ordner verschwindet: er selbst oder ein Vorfahre; sonst `null`. */
export function hiddenEntryFor(hidden: readonly HiddenFolder[], folder: string): HiddenFolder | null {
  return hidden.find((h) => folder === h.path || folder.startsWith(`${h.path}/`)) ?? null;
}
