import { Plugin } from "obsidian";
import { mountShadowTree, type ShadowTreeController } from "./vendor/kit-app/shadow-tree";

/** Alles Fachliche liegt im Kit (`obsidian-kit` `src/apps/shadow-tree/`, vendort unter `src/vendor/kit-app/`); dieses Plugin ruft nur den Einstieg. */
export default class ShadowTreePlugin extends Plugin {
  /** Zustand und Abläufe; der GUI-Smoke und die README-Bilder lesen sie über `app.plugins.plugins["shadow-tree"].controller`. */
  controller!: ShadowTreeController;

  async onload(): Promise<void> {
    this.controller = await mountShadowTree(this);
  }
}
