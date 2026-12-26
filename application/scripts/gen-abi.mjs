// Menyalin ABI hasil compile Foundry ke backend, web, dan sdk. Jalankan setelah kontrak berubah.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const root = new URL("..", import.meta.url);
const abi = (name) =>
  JSON.stringify(JSON.parse(readFileSync(new URL(`contracts/out/${name}.sol/${name}.json`, root))).abi, null, 1);
const code = `// Dibuat oleh scripts/gen-abi.mjs. Jangan diubah manual.
export const escrowAbi = ${abi("VaultixEscrow")} as const;

export const optionsAbi = ${abi("VaultixOptions")} as const;

export const usdcAbi = ${abi("MockUSDC")} as const;

export const idrAbi = ${abi("MockIDR")} as const;
`;
for (const target of ["backend/src/abi.ts", "web/lib/abi.ts", "sdk/src/abi.ts"]) {
  const url = new URL(target, root);
  if (existsSync(new URL(".", url))) writeFileSync(url, code);
}
