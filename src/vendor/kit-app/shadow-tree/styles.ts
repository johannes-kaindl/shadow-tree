// vendored from obsidian-kit@0.170.0, src/apps/shadow-tree/styles.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Das Stylesheet von Shadow Tree (Präfix `sht-`): Settings-Tab, nur Theme-Variablen, kein `!important`, kein `:has()` (UI-STANDARD §3). Das Plugin kopiert die Konstante in seine `styles.css` (Store-Artefakt); `tests/apps/shadow-tree/styles.test.ts` hält Konstante und Regelmenge zusammen. */
export const SHADOW_TREE_CSS = `.sht-desc {
  color: var(--text-muted);
  font-size: var(--font-ui-small);
  margin-bottom: var(--size-4-2);
}
.sht-status {
  color: var(--text-muted);
  font-size: var(--font-ui-small);
  margin: var(--size-4-1) 0;
}
.sht-warning {
  color: var(--text-warning);
}
.sht-empty {
  color: var(--text-muted);
  font-size: var(--font-ui-small);
  padding: var(--size-4-2) 0;
}
/* Am Telefon gibt Obsidian jedem Element der Zeile die volle Breite: ohne Umbruch teilen sich Pfad, Auswahl und Knopf eine Zeile und „Always show“ ist abgeschnitten. */
.is-phone .sht-pin-add .setting-item-control {
  flex-wrap: wrap;
}
.sht-hidden-list {
  font-size: var(--font-ui-small);
  margin: var(--size-4-1) 0;
}
.sht-hidden-row {
  display: flex;
  gap: var(--size-4-2);
  justify-content: space-between;
  padding: var(--size-2-1) 0;
  border-bottom: 1px solid var(--background-modifier-border);
}
.sht-hidden-path {
  font-family: var(--font-monospace);
  overflow-wrap: anywhere;
}
.sht-hidden-reason {
  color: var(--text-muted);
  white-space: nowrap;
}
.sht-hidden-more {
  color: var(--text-muted);
  border-bottom: none;
}
`;
