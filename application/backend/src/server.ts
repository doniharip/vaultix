import { openBackend } from "./backend.ts";
import { config } from "./config.ts";

const { app, db, indexer, keeper, updateRate } = await openBackend();

const running = new Set<Promise<void>>();
function every(ms: number, name: string, task: () => Promise<void>) {
  const run = () => {
    const job: Promise<void> = task()
      .catch((error: Error) => app.log.error(`${name}: ${error.message.split("\n")[0]}`))
      .finally(() => running.delete(job));
    running.add(job);
  };
  run();
  return setInterval(run, ms);
}
const timers = [
  every(2_000, "indexer", () => indexer.tick()),
  every(10_000, "keeper", () => keeper.tick()),
  every(15 * 60_000, "rate", updateRate),
];

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, async () => {
    timers.forEach(clearInterval);
    await app.close();
    await Promise.all(running);
    await db.close();
    process.exit(0);
  });

await app.listen({ port: config.port, host: config.host });
