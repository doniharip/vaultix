// Menghapus blockchain dan database lokal, supaya npm run dev mulai dari kosong.
import { existsSync, rmSync } from "node:fs";
import { createConnection } from "node:net";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../.data/", import.meta.url));
const busy = await new Promise((resolve) => {
  const socket = createConnection(4000, "127.0.0.1");
  socket.on("connect", () => (socket.destroy(), resolve(true)));
  socket.on("error", () => resolve(false));
});
if (busy) {
  console.error("Vaultix is still running. Stop npm run dev first.");
  process.exit(1);
}
if (existsSync(dir)) rmSync(dir, { recursive: true });
console.log("The local blockchain and database are empty again.");
