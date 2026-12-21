import { guard, send } from "@/lib/http.ts";
import { step, watchedVaults, type Done } from "@/lib/server.ts";
export const maxDuration = 60;

/** Once a day, the agent goes through every vault it looks after until each has nothing left to do. */
export const GET = (req: Request) => guard(async () => {
  const key = process.env.CRON_SECRET;
  if (key && req.headers.get("authorization") !== `Bearer ${key}`) return send({ error: "Not allowed." }, 401);
  const end = Date.now() + 45_000;
  const report: Record<string, string[]> = {};
  for (const vault of await watchedVaults()) {
    const log: string[] = (report[vault] = []);
    let burn: string | undefined;
    while (Date.now() < end) {
      const done: Done | { error: string } = await step(vault, undefined, burn).then((r) => r.done, (e: Error) => ({ error: e.message }));
      if (!("action" in done)) { log.push("stopped: " + done.error); break; }
      burn = done.pending;
      log.push(`${done.action.kind}${done.hash ? " " + done.hash : ""}${done.error ? " refused: " + done.error : ""}${burn ? " waiting for " + burn : ""}`);
      if (done.error || ["wait", "ask", "paused"].includes(done.action.kind)) break;
    }
  }
  return send(report);
});
