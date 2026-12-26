// vendored from obsidian-kit@0.171.2, src/apps/shadow-tree/index.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Shadow Tree als App im Kit: blendet Ordner im Datei-Explorer aus, unter denen keine relevante Datei liegt oder die ein Ignore-Muster trifft.
 *  Das Plugin im Repo trägt nur Manifest, `main.ts` (Klasse `extends Plugin`, ruft `mountShadowTree`) und `styles.css` (Kopie von `SHADOW_TREE_CSS`).
 *  Kein Export über das Haupt-Barrel; vendort wird `src/apps/shadow-tree/` über `tools/kit-sync` nach `src/vendor/kit-app/shadow-tree/`. */
import type { Plugin } from "obsidian";
import { initPluginLanguage } from "../../kit-obsidian/plugin-language";
import { SHADOW_TREE_STRINGS, START_OVER } from "./strings";
import { ShadowTreeController } from "./obsidian/controller";
import { watchExternalSettings } from "../../kit-obsidian/external-settings";

export { SHADOW_TREE_STRINGS, SHADOW_TREE_STRINGS_EN, SHADOW_TREE_STRINGS_DE } from "./strings";
export { ShadowTreeController } from "./obsidian/controller";

/** Registriert Texte, Einstellungen, Ribbon, Befehl, Ordnermenü, Vault-Beobachtung, Einstellungs-Tab und die Befehle am Obsidian-CLI; die Abmeldung hängt an `plugin.register`.
 *  Rückgabe ist der Controller (Zustand und Abläufe) für Verdrahtungstest und GUI-Smoke. Aufrufort: `onload`. */
export async function mountShadowTree(plugin: Plugin): Promise<ShadowTreeController> {
  initPluginLanguage({ strings: SHADOW_TREE_STRINGS });
  const controller = new ShadowTreeController(plugin);
  // Vor dem ersten loadData: Sync vom anderen Gerät neu einlesen (Kit `external-settings`).
  const external = watchExternalSettings(plugin, () => controller.settings, (data) => { controller.reloadSettings(data); }, { startOver: START_OVER });
  await external.start(async () => {
    await controller.load();
    plugin.register(() => { controller.unload(); });
  });
  return controller;
}
