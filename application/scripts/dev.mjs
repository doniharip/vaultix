// Menyalakan Vaultix di komputer sendiri: blockchain Anvil, backend, lalu website. Tekan Ctrl+C untuk mematikan semuanya.
// Dengan argumen "testnet", backend memakai kontrak di Base Sepolia dan tidak ada blockchain lokal.
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const dir = (name) => fileURLToPath(new URL(`../${name}/`, import.meta.url));
const testnet = process.argv[2] === "testnet";
const env = testnet ? { ...process.env, CHAIN_ID: "84532", DATA_DIR: dir(".data-testnet") } : process.env;
const children = [];
let stopping = false;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    // Next.js membuat proses anak sendiri, jadi di Windows seluruh pohon prosesnya dimatikan.
    if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    else child.kill("SIGTERM");
  }
  process.exit(code);
}

function start(name, cwd, args, readyText) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: dir(cwd), env, stdio: ["ignore", "pipe", "inherit"] });
    children.push(child);
    child.stdout.on("data", (chunk) => {
      const text = String(chunk);
      // Log setiap permintaan API terlalu ramai untuk ditampilkan.
      if (name !== "backend") process.stdout.write(text);
      else for (const line of text.split("\n")) if (/"level":[56]0|keeper:/.test(line)) console.log(line);
      if (text.includes(readyText)) resolve();
    });
    child.on("exit", (code) => {
      if (!stopping) console.error(`${name} stopped (code ${code}).`);
      stop(1);
    });
  });
}

process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

if (!testnet) await start("blockchain", "backend", ["scripts/dev-chain.ts"], "Anvil is ready");
await start("backend", "backend", [...(testnet ? ["--env-file-if-exists=.env.testnet"] : []), "src/server.ts"], "Server listening");
await start("web", "web", ["node_modules/next/dist/bin/next", "dev", "-p", "3000"], "Ready");
console.log(`\nVaultix is ready at http://localhost:3000${testnet ? " (Base Sepolia testnet)" : ""}`);
