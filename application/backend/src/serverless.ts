import { openBackend } from "./backend.ts";

type Backend = Awaited<ReturnType<typeof openBackend>>;

/** Batas menunggu blok terbaru sebelum menjawab. Sisanya dilanjutkan setelah jawaban dikirim. */
const MAX_WAIT = 3_000;
const SYNC_EVERY = 1_500;

let opening: Promise<Backend> | undefined;
export function open() {
  // Kegagalan tidak disimpan, supaya permintaan berikutnya mencoba lagi.
  return (opening ??= openBackend().catch((error) => {
    opening = undefined;
    throw error;
  }));
}

let syncing: Promise<void> | undefined;
let syncedAt = 0;
/** Menggantikan jadwal di server.ts: pekerjaan berkala dijalankan saat ada permintaan. */
function sync({ app, store, indexer, keeper, updateRate }: Backend) {
  const attempt = (name: string, task: () => Promise<void>) =>
    task().catch((error: Error) => app.log.error(`${name}: ${error.message.split("\n")[0]}`));
  if (!syncing && Date.now() - syncedAt >= SYNC_EVERY)
    syncing = Promise.all([
      attempt("indexer", () => indexer.tick()),
      attempt("rate", async () => {
        if (await store.claim("rate", 15 * 60_000)) await updateRate();
      }),
    ]).then(() => {
      syncedAt = Date.now();
      syncing = undefined;
    });
  const synced = syncing ?? Promise.resolve();
  const done = synced.then(() =>
    attempt("keeper", async () => {
      if (await store.claim("keeper", 60_000)) await keeper.tick();
    }),
  );
  return { synced, done };
}

/**
 * Menjawab satu permintaan tanpa server yang terus menyala. `later` harus menjaga prosesnya tetap hidup
 * sampai pekerjaan yang diberikan selesai, walaupun jawabannya sudah dikirim.
 */
export async function handle(request: Request, later: (task: Promise<unknown>) => void): Promise<Response> {
  let backend: Backend;
  try {
    backend = await open();
  } catch (error) {
    console.error(`backend: ${(error as Error).message.split("\n")[0]}`);
    return Response.json({ error: "The backend could not start. Try again in a moment." }, { status: 503 });
  }
  if (request.method === "GET") {
    const { synced, done } = sync(backend);
    later(done);
    await Promise.race([synced, new Promise((resolve) => setTimeout(resolve, MAX_WAIT))]);
  }

  const { pathname, search } = new URL(request.url);
  const headers = Object.fromEntries(request.headers);
  delete headers["transfer-encoding"];
  delete headers["content-length"]; // dihitung ulang dari isinya
  const reply = await backend.app.inject({
    method: request.method as "GET",
    url: pathname.replace(/^\/api(?=\/|$)/, "") + search || "/",
    headers,
    // Vercel mengisi header ini sendiri, jadi pengunjung tidak bisa memalsukannya untuk lolos dari batas permintaan.
    remoteAddress: headers["x-real-ip"],
    payload: request.body ? Buffer.from(await request.arrayBuffer()) : undefined,
  });
  const answer = new Headers();
  for (const [name, value] of Object.entries(reply.headers))
    if (value !== undefined && !["content-length", "connection", "transfer-encoding"].includes(name))
      for (const item of Array.isArray(value) ? value : [value]) answer.append(name, String(item));
  return new Response(reply.rawPayload.length ? new Uint8Array(reply.rawPayload) : null, { status: reply.statusCode, headers: answer });
}
