// Beilagen des Listing-Vaults, die git nicht tragen soll oder kann: Anhang-Attrappen (nie geöffnet, die Ordner bleiben zu) und ein wirklich leerer Ordner.
// Aufruf durch `buildVault` (`generator`): node beilagen.mjs <vaultDir>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { argv, stdout } from "node:process";

const vault = argv[2];
if (!vault) throw new Error("Aufruf: node beilagen.mjs <vaultDir>");
const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
for (const [ordner, name, inhalt] of [
  ["Attachments", "Lake.jpg", jpg],
  ["Attachments", "Beach.jpg", jpg],
  ["Household/Manuals", "Dishwasher.pdf", "%PDF-1.4\n%%EOF\n"],
]) {
  mkdirSync(join(vault, ordner), { recursive: true });
  writeFileSync(join(vault, ordner, name), inhalt);
}
mkdirSync(join(vault, "Recipes"), { recursive: true });
stdout.write("Attachments (2 jpg), Household/Manuals (1 pdf), Recipes (leer)\n");
