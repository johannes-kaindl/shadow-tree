// vendored from obsidian-kit@0.116.0, src/apps/shadow-tree/core/tree.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Der Eingabebaum des Evaluators: schlicht, ohne Obsidian-Typen, damit src/core pur bleibt. */
export interface FolderNode {
  /** Vault-relativer Pfad ohne führenden und ohne abschließenden Slash; "" ist der Root. */
  path: string;
  folders: FolderNode[];
  /** Endungen der Dateien direkt in diesem Ordner, klein geschrieben, ohne Punkt. */
  fileExtensions: string[];
}
