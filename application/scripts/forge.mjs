// Menjalankan Foundry walaupun folder ~/.foundry/bin belum ada di PATH.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const installed = join(homedir(), ".foundry", "bin", process.platform === "win32" ? "forge.exe" : "forge");
const result = spawnSync(existsSync(installed) ? installed : "forge", process.argv.slice(2), {
  cwd: new URL("../contracts/", import.meta.url),
  stdio: "inherit",
});
if (result.error) console.error("Foundry was not found. See the README.");
process.exit(result.status ?? 1);
