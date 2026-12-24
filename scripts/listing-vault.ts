/**
 * Der Wegwerf-Vault der Listing-Aufnahmen. Er heißt „Home“, weil der Name unter dem Dateibaum steht; `messlauf.sh` öffnet
 * `$STAGING_VAULTS_DIR/$VAULT`, deshalb laufen die Aufnahmen mit `VAULT=Home`. Gebaut wird er von `shots.ts --setup` (oder
 * `listing.ts --setup`) aus `docs/images/fixture/listing/`.
 */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { cwd } from "node:process";

import { buildVault, stagingVaultDir } from "../../../tools/obsidian-cdp/vault.js";

export const LISTING_VAULT = "Home";
export const LISTING_FIXTURE = "docs/images/fixture/listing";

export function baueListingVault(): void {
  const vaultDir = stagingVaultDir(LISTING_VAULT);
  // „Home“ ist kein Plugin-Name: liegt dort ein fremder Vault, wird er nicht überschrieben (buildVault leert den Ordner).
  const plugins = join(vaultDir, ".obsidian", "plugins");
  const fremd = existsSync(plugins) ? readdirSync(plugins).filter((n) => n !== "shadow-tree" && !n.startsWith(".")) : [];
  const unbekannt = existsSync(vaultDir) && !existsSync(join(plugins, "shadow-tree")) && readdirSync(vaultDir).length > 0;
  if (fremd.length > 0 || unbekannt) throw new Error(`${vaultDir} gehört nicht zu shadow-tree (${fremd.join(", ") || "kein shadow-tree darin"}), nichts geändert.`);
  console.log(`Vault: ${vaultDir}`);
  for (const zeile of buildVault({ repoRoot: cwd(), vaultDir, fixtureDir: LISTING_FIXTURE, pluginId: "shadow-tree", generator: "beilagen.mjs" })) console.log(" ·", zeile);
}
